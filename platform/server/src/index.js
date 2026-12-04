'use strict';
const http = require('http');
const { config } = require('./config');
const db = require('./db');
const realtime = require('./realtime');
const { createApp } = require('./app');
const { hashPassword } = require('./auth');

async function ensureAdmin() {
  if (!config.adminEmail || !config.adminPassword) return;
  const { rows: [u] } = await db.query('SELECT id FROM users WHERE lower(email) = lower($1)', [config.adminEmail]);
  if (u) return;
  await db.query('INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
    ['Administrator', config.adminEmail, await hashPassword(config.adminPassword), 'admin']);
  console.log(`Created admin account ${config.adminEmail}`);
}

async function main() {
  try {
    await db.init();
    await ensureAdmin();
  } catch (e) {
    const hints = {
      NO_DB: 'Set DATABASE_URL in D:\\bracketline\\.env (or PLATFORM_DATABASE_URL in platform/server/.env).',
      '28P01': 'Wrong username or password in DATABASE_URL.',
      ECONNREFUSED: 'PostgreSQL is not reachable at that host/port. Is the service running and the port right?',
      '42501': 'The database user is not allowed to create the database / tables.',
    };
    console.error(`\nCould not start: ${e.message || e.code}`);
    if (hints[e.code]) console.error(hints[e.code]);
    process.exit(1);
  }
  const server = http.createServer(createApp());
  realtime.init(server);
  server.listen(config.port, () => {
    console.log(`Bracketline platform running at http://localhost:${config.port}`);
    console.log('Database: PostgreSQL connected, schema ready');
  });
}

main();
