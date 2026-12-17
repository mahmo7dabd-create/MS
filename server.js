'use strict';
const { config, assertConfig } = require('./src/config');
assertConfig();

const { db } = require('./src/db');
const settings = require('./src/lib/settings');
const { ensureAdmin } = require('./src/lib/bootstrap');
const { buildApp } = require('./src/app');
const { storage } = require('./src/storage');

async function main() {
  await db.init();
  await settings.ensureDefaults();
  await ensureAdmin();

  const app = buildApp();
  const server = app.listen(config.port, () => {
    const s = storage();
    console.log(`[ms] يعمل على المنفذ ${config.port} — قاعدة البيانات: ${db.dialect} — التخزين: ${s.name}`);
    console.log(`[ms] ${config.gemini.apiKey ? 'مفتاح Gemini مضبوط' : 'مفتاح Gemini غير مضبوط (المحادثة ستعرض رسالة توضيحية)'}`);
  });

  const shutdown = async (signal) => {
    console.log(`[ms] إيقاف (${signal})...`);
    server.close(async () => {
      try { await db.close(); } catch { /* ignore */ }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('[ms] فشل بدء التشغيل:', err);
  process.exit(1);
});
