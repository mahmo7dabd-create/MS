'use strict';
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const { config } = require('./config');
const session = require('./auth/session');
const settings = require('./lib/settings');
const { HttpError } = require('./lib/errors');

function buildApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(self), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', [
      "default-src 'self'",
      "img-src 'self' data: blob:",
      "media-src 'self' blob:",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '));
    if (config.isProd) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });

  app.use(express.json({ limit: config.limits.jsonBody }));
  app.use(express.urlencoded({ extended: false, limit: config.limits.jsonBody }));
  app.use(cookieParser());

  // منع الطلبات المتغيرة من أصول أخرى (خط دفاع إضافي بجانب CSRF)
  app.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (!origin) return next();
    try {
      const host = new URL(origin).host;
      if (host === req.get('host')) return next();
    } catch { /* أصل غير صالح */ }
    return next(new HttpError(403, 'طلب من أصل غير مسموح'));
  });

  app.use('/assets', express.static(path.join(config.root, 'public/assets'), { maxAge: '7d', immutable: false }));
  app.use('/css', express.static(path.join(config.root, 'public/css'), { maxAge: '1h' }));
  app.use('/js', express.static(path.join(config.root, 'public/js'), { maxAge: '1h' }));
  app.use(express.static(path.join(config.root, 'public'), { index: false, maxAge: 0 }));

  app.use(session.attach);

  app.get('/healthz', async (req, res) => {
    try {
      await settings.load();
      res.json({ ok: true, uptime: Math.round(process.uptime()), driver: require('./db').db.dialect });
    } catch (err) {
      res.status(503).json({ ok: false, error: err.message });
    }
  });

  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/files', require('./routes/files'));
  app.use('/api/chats', require('./routes/chat'));
  app.use('/api/admin', require('./routes/admin'));

  app.use('/api', (req, res) => res.status(404).json({ error: 'المسار غير موجود' }));

  const page = (name) => (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(config.root, 'public', name), (err) => (err ? next(err) : undefined));
  };

  const requireLoginPage = (req, res, next) => {
    if (!req.user) return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
    next();
  };

  app.get('/', (req, res) => {
    if (req.user) return res.redirect('/chat');
    page('index.html')(req, res, () => {});
  });
  app.get('/login', (req, res) => (req.user ? res.redirect('/chat') : page('login.html')(req, res, () => {})));
  app.get('/signup', (req, res) => (req.user ? res.redirect('/chat') : page('signup.html')(req, res, () => {})));
  app.get('/forgot', page('forgot.html'));
  app.get('/reset', page('reset.html'));
  app.get('/verify', page('verify.html'));
  app.get('/chat', requireLoginPage, page('chat.html'));
  app.get('/files', requireLoginPage, page('files.html'));
  app.get('/dashboard', requireLoginPage, page('dashboard.html'));
  app.get('/admin', (req, res, next) => {
    if (!req.user) return res.redirect('/login?next=%2Fadmin');
    if (req.user.role !== 'admin') return res.status(403).sendFile(path.join(config.root, 'public/403.html'));
    page('admin.html')(req, res, next);
  });

  app.use((req, res) => {
    if (req.path.startsWith('/api')) return res.status(404).json({ error: 'المسار غير موجود' });
    res.status(404).sendFile(path.join(config.root, 'public/404.html'));
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    let status = err instanceof HttpError ? err.status : err.status || 500;
    let message = err.message || 'حدث خطأ غير متوقع';
    if (err && err.code === 'LIMIT_FILE_SIZE') {
      status = 413;
      message = `حجم الملف أكبر من الحد المسموح (${Math.floor(config.limits.maxFileBytes / 1048576)} ميجابايت)`;
    } else if (err && err.code === 'LIMIT_FILE_COUNT') {
      status = 400;
      message = 'عدد الملفات في الطلب أكبر من المسموح';
    } else if (err && err.type === 'entity.too.large') {
      status = 413;
      message = 'الطلب أكبر من الحد المسموح';
    } else if (err && err.type === 'entity.parse.failed') {
      status = 400;
      message = 'صيغة الطلب غير صحيحة';
    }
    if (status >= 500) console.error('[error]', req.method, req.originalUrl, err);
    if (req.path.startsWith('/api') || req.xhr || (req.get('accept') || '').includes('application/json')) {
      const payload = { error: message };
      if (err && err.extra) Object.assign(payload, err.extra);
      return res.status(status).json(payload);
    }
    return res.status(status).sendFile(path.join(config.root, 'public/error.html'), (e) => {
      if (e) res.type('text/plain; charset=utf-8').send(message);
    });
  });

  return app;
}

module.exports = { buildApp };
