'use strict';
/** Test helpers: a throwaway PostgreSQL cluster (never your real one), the app on a random port, and a tiny API client. */
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const http = require('http');
const assert = require('node:assert/strict');

const PG_BIN = process.env.PG_BIN || 'C:\\Program Files\\PostgreSQL\\16\\bin';
const exe = n => path.join(PG_BIN, process.platform === 'win32' ? `${n}.exe` : n);

async function startTempPostgres() {
  if (process.env.TEST_DATABASE_URL) return { url: process.env.TEST_DATABASE_URL, stop() {} };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'blplat-'));
  const dataDir = path.join(tmp, 'data');
  const port = 5600 + (process.pid % 300);
  execFileSync(exe('initdb'), ['-D', dataDir, '-U', 'tester', '--auth=trust', '-E', 'UTF8'], { stdio: 'ignore' });
  execFileSync(exe('pg_ctl'), ['-D', dataDir, '-o', `-p ${port}`, '-l', path.join(tmp, 'pg.log'), '-w', 'start'], { stdio: 'ignore' });
  return {
    url: `postgres://tester@localhost:${port}/platform_test`,
    stop() {
      try { execFileSync(exe('pg_ctl'), ['-D', dataDir, '-m', 'immediate', 'stop'], { stdio: 'ignore' }); } catch { /* already stopped */ }
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* best effort */ }
    },
  };
}

function client(base) {
  const call = async (method, p, body, token) => {
    const r = await fetch(base + p, {
      method,
      headers: { ...(body !== undefined && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
    const text = await r.text();
    let json = null; try { json = text ? JSON.parse(text) : null; } catch { json = text; }
    return { status: r.status, body: json };
  };
  return { call, get: (p, t) => call('GET', p, undefined, t), post: (p, b, t) => call('POST', p, b ?? {}, t), put: (p, b, t) => call('PUT', p, b, t), del: (p, t) => call('DELETE', p, undefined, t) };
}

/**
 * Starts PostgreSQL + the whole app. Call it first in a test file (before requiring anything from ../src),
 * because the configuration is read from the environment when src/config.js is first loaded.
 */
async function startApp() {
  process.env.NODE_ENV = 'test';
  const pg = await startTempPostgres();
  process.env.PLATFORM_DATABASE_URL = pg.url;
  const db = require('../src/db');
  await db.init();
  const realtime = require('../src/realtime');
  const { createApp } = require('../src/app');
  const server = http.createServer(createApp());
  const io = realtime.init(server);
  await new Promise(r => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  const api = client(base);

  /** Registers an account. Organizer / admin accounts cannot be self-registered, so those are promoted in the database. */
  async function user(name, email, role = 'participant') {
    const asked = ['organizer', 'admin'].includes(role) ? 'participant' : role;
    const r = await api.post('/api/auth/register', { name, email, password: 'password123', role: asked });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    if (asked !== role) await db.query('UPDATE users SET role = $2 WHERE id = $1', [r.body.user.id, role]);
    return { token: r.body.token, id: r.body.user.id, name, email };
  }
  async function stop() {
    try { io.close(); } catch { /* closed */ }
    await new Promise(r => server.close(r));
    await db.close();
    pg.stop();
  }
  return { api, base, db, user, stop, server };
}

module.exports = { startTempPostgres, client, startApp };
