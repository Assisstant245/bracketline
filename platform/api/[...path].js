'use strict';

const db = require('../server/src/db');
const { config } = require('../server/src/config');
const { hashPassword } = require('../server/src/auth');
const { createApp } = require('../server/src/app');

const app = createApp();
let initialization;

async function initialize() {
  if (!initialization) {
    initialization = (async () => {
      await db.init({ createIfMissing: false, runMigrations: false });
      if (!config.adminEmail || !config.adminPassword) return;
      const { rows: [user] } = await db.query(
        'SELECT id FROM users WHERE lower(email) = lower($1)',
        [config.adminEmail],
      );
      if (!user) {
        await db.query(
          'INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
          ['Administrator', config.adminEmail, await hashPassword(config.adminPassword), 'admin'],
        );
      }
    })().catch(error => {
      initialization = null;
      db.close().catch(closeError => console.error('Could not close the failed database pool:', closeError));
      throw error;
    });
  }
  return initialization;
}

module.exports = async function handler(req, res) {
  try {
    await initialize();
    const url = req.url || '/';
    if (!url.startsWith('/api/')) req.url = `/api${url.startsWith('/') ? '' : '/'}${url}`;
    return app(req, res);
  } catch (error) {
    console.error('Vercel API initialization failed:', error);
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({
      error: { code: 'server_error', message: 'The API could not start.' },
    }));
  }
};
