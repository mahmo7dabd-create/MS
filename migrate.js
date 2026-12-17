'use strict';
const { config, assertConfig } = require('../src/config');
assertConfig();
const { db } = require('../src/db');
const settings = require('../src/lib/settings');
const { ensureAdmin } = require('../src/lib/bootstrap');

(async () => {
  await db.init();
  await settings.ensureDefaults();
  await ensureAdmin();
  console.log(`تم تجهيز قاعدة البيانات (${db.dialect}) على ${config.databaseUrl ? 'PostgreSQL' : config.sqlitePath}`);
  await db.close();
})().catch((err) => { console.error(err); process.exit(1); });
