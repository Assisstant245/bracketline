// Bracketline server: static files + JSON API + PostgreSQL.
// Configure in .env (see .env.example), then run: node server.js
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

try { process.loadEnvFile(path.join(__dirname, '.env')); }
catch (e) { if (e.code !== 'ENOENT') console.error('Could not read .env:', e.message); }

const { Pool, Client, types } = require('pg');
types.setTypeParser(20, v => parseInt(v, 10)); // BIGINT -> number

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'admin';          // superuser key (old web UI, and edit-anything access)
const LEGACY_JSON = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const LEGACY_SQLITE = process.env.SQLITE_FILE || path.join(__dirname, 'bracketline.db');
const PUB = path.join(__dirname, 'public');
const FLUTTER_WEB = path.join(__dirname, 'mobile', 'build', 'web'); // optional, served at /app/
const SESSION_MS = 30 * 24 * 3600 * 1000;
const FORMATS = ['single', 'double', 'league'];

/* ---------------- database ---------------- */
const connectionString = process.env.DATABASE_URL;
const cfg = connectionString ? { connectionString } : (process.env.PGDATABASE ? {} : null);
if (!cfg) {
  console.error('\nNo database configured.\n' +
    'Copy .env.example to .env and set DATABASE_URL, e.g.\n' +
    '  DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/bracketline\n');
  process.exit(1);
}
if (process.env.DATABASE_SSL === 'true') cfg.ssl = { rejectUnauthorized: false };
let pool;

/** Creates the database itself if the server is reachable but the database does not exist yet. */
async function ensureDatabase() {
  const probe = new Client(cfg);
  try { await probe.connect(); await probe.end(); return; }
  catch (e) { if (e.code !== '3D000') throw e; }
  const dbName = connectionString ? decodeURIComponent(new URL(connectionString).pathname.slice(1)) : process.env.PGDATABASE;
  if (!/^[A-Za-z0-9_]+$/.test(dbName)) throw new Error(`Refusing to auto-create database with name "${dbName}"`);
  let adminCfg;
  if (connectionString) { const u = new URL(connectionString); u.pathname = '/postgres'; adminCfg = { ...cfg, connectionString: u.toString() }; }
  else adminCfg = { ...cfg, database: 'postgres' };
  const c = new Client(adminCfg);
  await c.connect();
  await c.query(`CREATE DATABASE "${dbName}"`);
  await c.end();
  console.log(`Created database "${dbName}"`);
}

async function initSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL,
      salt TEXT NOT NULL, hash TEXT NOT NULL, created BIGINT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower ON users (lower(username));
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      owner INTEGER REFERENCES users(id) ON DELETE SET NULL,
      data JSONB NOT NULL,
      updated BIGINT NOT NULL);
    CREATE TABLE IF NOT EXISTS events (
      id BIGSERIAL PRIMARY KEY, ts BIGINT NOT NULL,
      tid TEXT NOT NULL, tname TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL);
  `);
  await pool.query('DELETE FROM sessions WHERE expires < $1', [Date.now()]);
}

// One-time import of data from the previous storage (SQLite file, or the very old data.json).
async function importLegacy() {
  const { rows: [c] } = await pool.query('SELECT (SELECT COUNT(*) FROM users) AS u, (SELECT COUNT(*) FROM tournaments) AS t');
  if (c.u > 0 || c.t > 0) return;
  const client = await pool.connect();
  try {
    if (fs.existsSync(LEGACY_SQLITE)) {
      const { DatabaseSync } = require('node:sqlite');
      const s = new DatabaseSync(LEGACY_SQLITE, { readOnly: true });
      await client.query('BEGIN');
      const users = s.prepare('SELECT * FROM users').all();
      for (const u of users) await client.query('INSERT INTO users (id, username, salt, hash, created) VALUES ($1,$2,$3,$4,$5)', [u.id, u.username, u.salt, u.hash, u.created]);
      const ts = s.prepare('SELECT * FROM tournaments').all();
      for (const t of ts) await client.query('INSERT INTO tournaments (id, owner, data, updated) VALUES ($1,$2,$3::jsonb,$4)', [t.id, t.owner, t.data, t.updated]);
      for (const se of s.prepare('SELECT * FROM sessions').all()) await client.query('INSERT INTO sessions (token, user_id, expires) VALUES ($1,$2,$3)', [se.token, se.user_id, se.expires]);
      await client.query(`SELECT setval(pg_get_serial_sequence('users','id'), GREATEST((SELECT COALESCE(MAX(id),0) FROM users), 1), (SELECT COUNT(*) > 0 FROM users))`);
      await client.query('COMMIT');
      s.close();
      console.log(`Imported ${users.length} user(s) and ${ts.length} tournament(s) from ${path.basename(LEGACY_SQLITE)}`);
    } else if (fs.existsSync(LEGACY_JSON)) {
      const old = JSON.parse(fs.readFileSync(LEGACY_JSON, 'utf8'));
      await client.query('BEGIN');
      let n = 0;
      for (const t of Object.values(old)) {
        if (!t || !t.id) continue;
        t.owner = null; t.ownerName = t.ownerName || '';
        await client.query('INSERT INTO tournaments (id, owner, data, updated) VALUES ($1,NULL,$2::jsonb,$3)', [t.id, JSON.stringify(t), t.updated || Date.now()]);
        n++;
      }
      await client.query('COMMIT');
      if (n) console.log(`Imported ${n} tournament(s) from ${path.basename(LEGACY_JSON)}`);
    }
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Legacy import failed (continuing with an empty database):', e.message);
  } finally { client.release(); }
}

/* ---------------- auth ---------------- */
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');
async function makeSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await pool.query('INSERT INTO sessions (token, user_id, expires) VALUES ($1,$2,$3)', [token, userId, Date.now() + SESSION_MS]);
  return token;
}
const bearer = req => { const m = /^Bearer (\w+)$/.exec(req.headers.authorization || ''); return m ? m[1] : null; };
async function userOf(req) {
  const tok = bearer(req);
  if (!tok) return null;
  const { rows } = await pool.query(
    'SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1 AND s.expires > $2', [tok, Date.now()]);
  return rows[0] || null;
}
const isSuper = req => {
  const k = req.headers['x-admin-key'];
  if (typeof k !== 'string' || k.length !== ADMIN_KEY.length) return false;
  return crypto.timingSafeEqual(Buffer.from(k), Buffer.from(ADMIN_KEY));
};
const attempts = new Map(); // ip -> [timestamps]
function tooMany(req) {
  const ip = req.socket.remoteAddress, now = Date.now();
  const list = (attempts.get(ip) || []).filter(t => now - t < 5 * 60 * 1000);
  list.push(now); attempts.set(ip, list);
  return list.length > 20;
}

/* ---------------- helpers ---------------- */
const send = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(body === undefined ? '' : JSON.stringify(body));
};
function readBody(req) {
  return new Promise(resolve => {
    let body = '', dead = false;
    req.on('data', c => { body += c; if (body.length > 1e6 && !dead) { dead = true; req.destroy(); resolve(null); } });
    req.on('end', () => { if (dead) return; try { resolve(JSON.parse(body)); } catch (e) { resolve(null); } });
    req.on('error', () => resolve(null));
  });
}
const types_ = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon',
  '.wasm': 'application/wasm', '.otf': 'font/otf', '.ttf': 'font/ttf', '.map': 'application/json' };

const AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/; // local wall-clock time chosen by the organizer, no timezone

function validTournament(t) {
  if (!t || typeof t.name !== 'string' || !t.name.trim() || t.name.length > 80) return 'bad name';
  if (!Array.isArray(t.players) || t.players.some(p => typeof p !== 'string' || !p.trim() || p.length > 60)) return 'bad players';
  if (t.players.length < 2 || t.players.length > 64) return 'between 2 and 64 players required';
  if (!FORMATS.includes(t.format || 'single')) return 'bad format';
  if (t.format === 'league' && t.players.length > 24) return 'league supports up to 24 players';
  if (t.overs !== undefined && t.overs !== null && !(Number.isInteger(t.overs) && t.overs >= 1 && t.overs <= 100)) return 'bad overs';
  if (t.results && typeof t.results !== 'object') return 'bad results';
  for (const r of Object.values(t.results || {})) {
    if (!r || typeof r !== 'object') return 'bad result';
    for (const k of ['wa', 'wb']) if (r[k] !== undefined && !(Number.isInteger(r[k]) && r[k] >= 0 && r[k] <= 10)) return 'bad wickets';
    for (const k of ['oa', 'ob']) if (r[k] !== undefined && !(typeof r[k] === 'string' && /^\d{1,3}(\.[0-5])?$/.test(r[k]))) return 'bad overs value';
  }
  if (t.schedule !== undefined) {
    if (!t.schedule || typeof t.schedule !== 'object' || Array.isArray(t.schedule)) return 'bad schedule';
    const es = Object.values(t.schedule);
    if (es.length > 3000) return 'too many scheduled matches';
    for (const s of es) {
      if (!s || typeof s.at !== 'string' || !AT.test(s.at)) return 'bad schedule time';
      if (s.venue !== undefined && (typeof s.venue !== 'string' || s.venue.length > 60)) return 'bad venue';
    }
  }
  return null;
}

const fmtAt = at => new Date(at + ':00Z').toLocaleString('en-GB',
  { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' });

// Notification events: match went live, match finished, match (re)scheduled.
async function emitEvents(oldT, newT) {
  const nm = i => (i >= 0 && newT.players[i]) || '?';
  const add = (kind, text) => pool.query('INSERT INTO events (ts, tid, tname, kind, text) VALUES ($1,$2,$3,$4,$5)', [Date.now(), newT.id, newT.name, kind, text]);
  const before = (oldT && oldT.results) || {}, after = newT.results || {};
  for (const [mid, r] of Object.entries(after)) {
    const prev = before[mid];
    if (prev && prev.state === r.state && prev.a === r.a && prev.b === r.b) continue;
    if (r.state === 'live' && (!prev || prev.state !== 'live')) await add('live', `${nm(r.a)} vs ${nm(r.b)} is live`);
    else if (r.state === 'final' && (!prev || prev.state !== 'final')) {
      const hasW = r.wa != null || r.wb != null; // cricket: 165/4 – 142/10
      const sc = (runs, w) => (w == null ? `${runs}` : `${runs}/${w}`);
      await add('final', hasW ? `Final: ${nm(r.a)} ${sc(r.sa, r.wa)} – ${sc(r.sb, r.wb)} ${nm(r.b)}` : `Final: ${nm(r.a)} ${r.sa}–${r.sb} ${nm(r.b)}`);
    }
  }
  const sb = (oldT && oldT.schedule) || {}, sa = newT.schedule || {};
  for (const [mid, s] of Object.entries(sa)) {
    const prev = sb[mid];
    if (prev && prev.at === s.at && (prev.venue || '') === (s.venue || '')) continue;
    await add('schedule', `${nm(s.a)} vs ${nm(s.b)} scheduled: ${fmtAt(s.at)}${s.venue ? ' · ' + s.venue : ''}`);
  }
  await pool.query('DELETE FROM events WHERE id <= (SELECT COALESCE(MAX(id), 0) - 2000 FROM events)');
}

/* ---------------- request handler ---------------- */
async function handle(req, res) {
  const p = new URL(req.url, 'http://x').pathname;
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', 'content-type, x-admin-key, authorization');
  res.setHeader('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  if (p === '/api/health') { await pool.query('SELECT 1'); return send(res, 200, { ok: true, db: 'postgres' }); }

  /* --- auth --- */
  if (p === '/api/me') return send(res, 200, { admin: isSuper(req), user: await userOf(req) });

  if ((p === '/api/register' || p === '/api/login') && req.method === 'POST') {
    if (tooMany(req)) return send(res, 429, { error: 'Too many attempts, try again later' });
    const b = await readBody(req);
    const username = b && typeof b.username === 'string' ? b.username.trim() : '';
    const password = b && typeof b.password === 'string' ? b.password : '';
    if (p === '/api/register') {
      if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) return send(res, 400, { error: 'Username: 3-24 letters, numbers or _' });
      if (password.length < 6 || password.length > 100) return send(res, 400, { error: 'Password must be at least 6 characters' });
      const salt = crypto.randomBytes(16).toString('hex');
      try {
        const { rows: [u] } = await pool.query('INSERT INTO users (username, salt, hash, created) VALUES ($1,$2,$3,$4) RETURNING id',
          [username, salt, hashPw(password, salt), Date.now()]);
        return send(res, 200, { token: await makeSession(u.id), user: { id: u.id, username } });
      } catch (e) {
        if (e.code === '23505') return send(res, 409, { error: 'That username is taken' });
        throw e;
      }
    }
    const { rows: [u] } = username ? await pool.query('SELECT * FROM users WHERE lower(username) = lower($1)', [username]) : { rows: [] };
    if (!u || !crypto.timingSafeEqual(Buffer.from(hashPw(password, u.salt), 'hex'), Buffer.from(u.hash, 'hex'))) {
      return send(res, 401, { error: 'Wrong username or password' });
    }
    return send(res, 200, { token: await makeSession(u.id), user: { id: u.id, username: u.username } });
  }
  if (p === '/api/logout' && req.method === 'POST') {
    const tok = bearer(req);
    if (tok) await pool.query('DELETE FROM sessions WHERE token = $1', [tok]);
    return send(res, 204);
  }

  /* --- notifications feed --- */
  if (p === '/api/events' && req.method === 'GET') {
    const since = new URL(req.url, 'http://x').searchParams.get('since');
    const { rows: [l] } = await pool.query('SELECT COALESCE(MAX(id), 0) AS n FROM events');
    if (since === null) return send(res, 200, { latest: l.n, events: [] });
    const { rows } = await pool.query('SELECT * FROM events WHERE id > $1 ORDER BY id LIMIT 100', [Number(since) || 0]);
    return send(res, 200, { latest: l.n, events: rows });
  }

  /* --- tournaments --- */
  if (p === '/api/tournaments' && req.method === 'GET') {
    const { rows } = await pool.query('SELECT data FROM tournaments');
    return send(res, 200, rows.map(r => r.data));
  }
  const m = /^\/api\/tournaments\/([a-z0-9]{1,40})$/.exec(p);
  if (m) {
    const id = m[1];
    const { rows: [row] } = await pool.query('SELECT owner, data FROM tournaments WHERE id = $1', [id]);
    if (req.method === 'GET') return row ? send(res, 200, row.data) : send(res, 404, { error: 'not found' });
    const user = await userOf(req), sup = isSuper(req);
    if (!user && !sup) return send(res, 401, { error: 'Please log in' });
    // Owners and the superuser key may change a tournament. Tournaments with no owner (imported) are open to any logged-in user.
    const may = sup || !row || row.owner === null || (user && row.owner === user.id);
    if (!may) return send(res, 403, { error: 'Only the organizer who created this tournament can change it' });
    if (req.method === 'DELETE') { if (row) await pool.query('DELETE FROM tournaments WHERE id = $1', [id]); return send(res, 204); }
    if (req.method === 'PUT') {
      const t = await readBody(req);
      const err = validTournament(t);
      if (err) return send(res, 400, { error: err });
      const oldT = row ? row.data : null;
      const owner = row && row.owner !== null ? row.owner : (user ? user.id : null);
      const ownerName = row && row.owner !== null ? (oldT.ownerName || '') : (user ? user.username : 'admin');
      t.id = id; t.owner = owner; t.ownerName = ownerName; t.format = t.format || 'single';
      t.results = t.results || {};
      await pool.query(
        'INSERT INTO tournaments (id, owner, data, updated) VALUES ($1,$2,$3::jsonb,$4) ' +
        'ON CONFLICT (id) DO UPDATE SET owner = EXCLUDED.owner, data = EXCLUDED.data, updated = EXCLUDED.updated',
        [id, owner, JSON.stringify(t), Date.now()]);
      await emitEvents(oldT, t);
      return send(res, 200, t);
    }
  }

  /* --- static files --- */
  let root = PUB, rel = p === '/' ? '/index.html' : p;
  if (p === '/app') { res.writeHead(302, { location: '/app/' }); return res.end(); }
  if (p.startsWith('/app/')) { root = FLUTTER_WEB; rel = p === '/app/' ? '/index.html' : p.slice(4); }
  const file = path.join(root, path.normalize(rel));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': types_[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}

/* ---------------- start ---------------- */
(async () => {
  try {
    await ensureDatabase();
    pool = new Pool(cfg);
    pool.on('error', e => console.error('Postgres pool error:', e.message));
    await initSchema();
    await importLegacy();
  } catch (e) {
    const hints = {
      '28P01': 'Wrong username or password in DATABASE_URL.',
      '28000': 'PostgreSQL rejected the login. Check the user in DATABASE_URL.',
      ECONNREFUSED: 'PostgreSQL is not reachable at that host/port. Is the PostgreSQL service running, and is the port right?',
      ENOTFOUND: 'The database host name could not be found.',
      '42501': 'The database user is not allowed to do this (needs CREATE rights on the database).',
    };
    console.error('\nCould not connect to PostgreSQL: ' + (e.message || e.code));
    if (hints[e.code]) console.error(hints[e.code]);
    console.error('Check DATABASE_URL in your .env file.\n');
    process.exit(1);
  }
  setInterval(() => pool.query('DELETE FROM sessions WHERE expires < $1', [Date.now()]).catch(() => {}), 3600 * 1000).unref();
  http.createServer((req, res) => {
    handle(req, res).catch(e => {
      console.error(e);
      if (!res.headersSent) send(res, 500, { error: 'Server error' }); else res.end();
    });
  }).listen(PORT, () => {
    console.log(`Bracketline running at http://localhost:${PORT}`);
    console.log('Database: PostgreSQL connected');
    console.log(`Superuser key (old web UI / edit anything): ${ADMIN_KEY}  (set ADMIN_KEY to change it)`);
  });
})();
