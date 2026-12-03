'use strict';
const crypto = require('crypto'), { promisify } = require('util');
const jwt = require('jsonwebtoken');
const { config } = require('./config');
const { HttpError } = require('./errors');
const db = require('./db');

const scrypt = promisify(crypto.scrypt);

async function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt$${salt}$${(await scrypt(pw, salt, 64)).toString('hex')}`;
}
async function verifyPassword(pw, stored) {
  const [alg, salt, hash] = String(stored).split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex'), actual = await scrypt(pw, salt, 64);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

const signToken = user => jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: '7d' });

/** Reads the Bearer token if there is one. Never rejects: public routes call this to know who is looking. */
async function authenticate(req, _res, next) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m) return next();
  try {
    const payload = jwt.verify(m[1], config.jwtSecret);
    const { rows: [u] } = await db.query('SELECT id, name, email, role, organization, created_at FROM users WHERE id = $1', [payload.sub]);
    if (u) req.user = u;
  } catch { /* invalid or expired token: treated as a public visitor */ }
  next();
}

const requireAuth = (req, _res, next) =>
  req.user ? next() : next(new HttpError(401, 'unauthorized', 'Please log in to continue'));

const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'unauthorized', 'Please log in to continue'));
  return roles.includes(req.user.role) ? next() : next(new HttpError(403, 'forbidden', 'Your account type cannot do that'));
};

/** Tiny in-memory limiter for login / register. */
const hits = new Map();
function rateLimit(max, windowMs) {
  return (req, _res, next) => {
    if (config.isTest) return next();
    const key = req.ip + req.path, now = Date.now();
    const list = (hits.get(key) || []).filter(t => now - t < windowMs);
    list.push(now); hits.set(key, list);
    return list.length > max ? next(new HttpError(429, 'rate_limited', 'Too many attempts. Please wait a few minutes.')) : next();
  };
}

module.exports = { hashPassword, verifyPassword, signToken, authenticate, requireAuth, requireRole, rateLimit };
