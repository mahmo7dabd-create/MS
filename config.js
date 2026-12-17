'use strict';
const path = require('path');

const bool = (v, d) => {
  if (v === undefined || v === null || v === '') return d;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
};
const num = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
};

const env = process.env;
const isProd = env.NODE_ENV === 'production';
const root = path.resolve(__dirname, '..');

const config = {
  root,
  isProd,
  port: num(env.PORT, 3000),
  appUrl: (env.APP_URL || `http://localhost:${num(env.PORT, 3000)}`).replace(/\/+$/, ''),
  sessionSecret: env.SESSION_SECRET || (isProd ? '' : 'dev-only-secret-change-me-please-32chars'),
  sessionDays: num(env.SESSION_DAYS, 30),
  databaseUrl: env.DATABASE_URL || '',
  sqlitePath: path.resolve(root, env.SQLITE_PATH || './data/ms.db'),
  admin: {
    email: (env.ADMIN_EMAIL || '').trim().toLowerCase(),
    password: env.ADMIN_PASSWORD || '',
    name: env.ADMIN_NAME || 'مدير المنصة',
  },
  gemini: {
    apiKey: env.GEMINI_API_KEY || '',
    model: env.GEMINI_MODEL || 'gemini-4-hydrogen',
    baseUrl: (env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, ''),
  },
  storage: {
    driver: (env.STORAGE_DRIVER || 'local').toLowerCase(),
    dir: path.resolve(root, env.STORAGE_DIR || './data/storage'),
    s3: {
      endpoint: env.S3_ENDPOINT || '',
      region: env.S3_REGION || 'auto',
      bucket: env.S3_BUCKET || '',
      accessKeyId: env.S3_ACCESS_KEY_ID || '',
      secretAccessKey: env.S3_SECRET_ACCESS_KEY || '',
      forcePathStyle: bool(env.S3_FORCE_PATH_STYLE, true),
    },
  },
  mail: {
    host: env.SMTP_HOST || '',
    port: num(env.SMTP_PORT, 587),
    secure: bool(env.SMTP_SECURE, false),
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || 'MS <no-reply@ms.local>',
  },
  limits: {
    maxFileBytes: Math.floor(num(env.MAX_FILE_MB, 200) * 1024 * 1024),
    defaultQuotaBytes: Math.floor(num(env.DEFAULT_QUOTA_MB, 2048) * 1024 * 1024),
    maxFilesPerRequest: num(env.MAX_FILES_PER_REQUEST, 20),
    jsonBody: '1mb',
  },
  devShowLinks: bool(env.DEV_SHOW_LINKS, !isProd),
  mailEnabled: false,
};

config.mailEnabled = Boolean(config.mail.host && config.mail.user);

function assertConfig() {
  const problems = [];
  if (config.isProd && !config.sessionSecret) problems.push('SESSION_SECRET مطلوب في الإنتاج');
  if (config.isProd && config.sessionSecret && config.sessionSecret.length < 32) problems.push('SESSION_SECRET يجب أن يكون 32 حرفًا على الأقل');
  if (config.isProd && !config.appUrl.startsWith('https://')) problems.push('APP_URL يجب أن يبدأ بـ https:// في الإنتاج');
  if (config.storage.driver === 's3' && !(config.storage.s3.bucket && config.storage.s3.accessKeyId)) {
    problems.push('STORAGE_DRIVER=s3 يتطلب S3_BUCKET و S3_ACCESS_KEY_ID و S3_SECRET_ACCESS_KEY');
  }
  if (problems.length) {
    console.error('[config] مشاكل في الإعدادات:\n - ' + problems.join('\n - '));
    process.exit(1);
  }
}

module.exports = { config, assertConfig };
