'use strict';
const fs = require('fs'), path = require('path');
const { Pool, Client, types } = require('pg');
const { config } = require('./config');

types.setTypeParser(20, v => parseInt(v, 10));                 // BIGINT  -> number
types.setTypeParser(1082, v => v);                              // DATE    -> 'YYYY-MM-DD' (no timezone shifting)

let pool = null;
const MIGRATIONS = path.join(__dirname, '..', 'migrations');
const clientCfg = () => ({ connectionString: config.databaseUrl, ...(config.databaseSsl ? { ssl: { rejectUnauthorized: false } } : {}) });

/** Creates the database if the server is reachable but the database does not exist yet. */
async function ensureDatabase() {
  const probe = new Client(clientCfg());
  try { await probe.connect(); await probe.end(); return; }
  catch (e) { if (e.code !== '3D000') throw e; }
  const u = new URL(config.databaseUrl);
  const name = decodeURIComponent(u.pathname.slice(1));
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error(`Refusing to auto-create a database called "${name}"`);
  u.pathname = '/postgres';
  const admin = new Client({ ...clientCfg(), connectionString: u.toString() });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();
  console.log(`Created database "${name}"`);
}

/** Applies every migrations/NNN_name.sql that has not been applied yet, in order. Returns the names it applied. */
async function migrate() {
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  const { rows } = await pool.query('SELECT name FROM schema_migrations');
  const done = new Set(rows.map(r => r.name));
  const applied = [];
  for (const file of fs.readdirSync(MIGRATIONS).filter(f => /^\d+.*\.sql$/.test(f)).sort()) {
    if (done.has(file)) continue;
    await tx(async c => {
      await c.query(fs.readFileSync(path.join(MIGRATIONS, file), 'utf8'));
      await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    });
    applied.push(file);
  }
  return applied;
}

async function init({ createIfMissing = true, runMigrations = true } = {}) {
  if (!config.databaseUrl) {
    throw Object.assign(new Error('No database configured. Set DATABASE_URL (or PLATFORM_DATABASE_URL) in .env.'), { code: 'NO_DB' });
  }
  if (createIfMissing) await ensureDatabase();
  pool = new Pool({ ...clientCfg(), max: process.env.VERCEL ? 2 : 10 });
  pool.on('error', e => console.error('Postgres pool error:', e.message));
  if (!runMigrations) {
    await pool.query('SELECT 1');
    return pool;
  }
  const applied = await migrate();
  if (applied.length && !config.isTest) console.log(`Applied migrations: ${applied.join(', ')}`);
  return pool;
}

const query = (text, params) => pool.query(text, params);

/**
 * Runs fn(client) inside a transaction; commits on success, rolls back on error.
 * Anything queued with after(client, fn) runs only once the transaction has committed (notifications, socket events).
 */
async function tx(fn) {
  const c = await pool.connect();
  c._after = [];
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    for (const f of c._after) { try { f(); } catch (e) { console.error('after-commit hook failed:', e.message); } }
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { c._after = null; c.release(); }
}

/** Run fn after the surrounding transaction commits (immediately when there is none). */
const after = (c, fn) => { if (c && c._after) c._after.push(fn); else fn(); };

async function close() { if (pool) { await pool.end(); pool = null; } }

module.exports = { init, migrate, query, tx, after, close, get pool() { return pool; } };
