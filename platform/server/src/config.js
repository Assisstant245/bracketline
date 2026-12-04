'use strict';
const path = require('path'), fs = require('fs'), crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
// platform/server/.env wins; the repository's root .env is used as a fallback (for the PostgreSQL credentials).
for (const f of [path.join(ROOT, '.env'), path.join(ROOT, '..', '..', '.env')]) {
  try { process.loadEnvFile(f); } catch (e) { if (e.code !== 'ENOENT') throw e; }
}

/** Same server and credentials, different database name. */
function withDatabase(url, name) {
  const u = new URL(url);
  u.pathname = '/' + name;
  return u.toString();
}

const databaseUrl = process.env.PLATFORM_DATABASE_URL ||
  (process.env.DATABASE_URL ? withDatabase(process.env.DATABASE_URL, process.env.PLATFORM_DB_NAME || 'bracketline_platform') : null);

function jwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.VERCEL) throw new Error('Set JWT_SECRET in the Vercel project environment variables.');
  const file = path.join(ROOT, '.jwt-secret');   // generated once so logins survive restarts
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { /* create below */ }
  const s = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, s, { mode: 0o600 });
  return s;
}

const config = {
  root: ROOT,
  port: Number(process.env.PLATFORM_PORT || 4000),
  databaseUrl,
  databaseSsl: process.env.DATABASE_SSL === 'true',
  jwtSecret: jwtSecret(),
  uploadsDir: path.join(ROOT, 'uploads'),
  webDist: path.join(ROOT, '..', 'web', 'dist'),
  corsOrigin: process.env.CORS_ORIGIN || '',
  adminEmail: process.env.ADMIN_EMAIL || '',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  appUrl: (process.env.APP_URL || `http://localhost:${process.env.PLATFORM_PORT || 4000}`).replace(/\/+$/, ''),   // used in e-mailed links
  smtpUrl: process.env.SMTP_URL || '',                     // e.g. smtps://user:pass@smtp.example.com; empty = print mails to the console
  mailFrom: process.env.MAIL_FROM || 'Bracketline <no-reply@bracketline.local>',
  isTest: process.env.NODE_ENV === 'test',
};
if (!process.env.VERCEL) fs.mkdirSync(config.uploadsDir, { recursive: true });
module.exports = { config };
