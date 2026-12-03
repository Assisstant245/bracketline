'use strict';
const express = require('express');
const crypto = require('crypto');
const { z } = require('zod');
const db = require('../db');
const { config } = require('../config');
const { parse, conflict, HttpError } = require('../errors');
const { hashPassword, verifyPassword, signToken, requireAuth, rateLimit } = require('../auth');
const { notify, adminIds } = require('../services/notify');
const mailer = require('../mailer');

const r = express.Router();

const email = z.string().trim().toLowerCase().max(120).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address');
const password = z.string().min(8, 'Use at least 8 characters').max(100);
const name = z.string().trim().min(2, 'Enter your name').max(60);

const userOut = (u, extra = {}) => ({ id: u.id, name: u.name, email: u.email, role: u.role, organization: u.organization || null, createdAt: u.created_at, ...extra });

/**
 * Anyone can sign up as a participant (team manager) or a scorekeeper.
 * Organizer accounts are never self-assigned: a participant asks for organizer access and an administrator approves it.
 */
r.post('/register', rateLimit(20, 15 * 60 * 1000), async (req, res) => {
  if (req.body?.role === 'organizer' || req.body?.role === 'admin') {
    throw new HttpError(400, 'validation', 'Organizer accounts need approval. Sign up as a participant, then request organizer access from your profile.', { role: 'Organizer access must be approved by an administrator' });
  }
  const d = parse(z.object({ name, email, password, role: z.enum(['participant', 'scorekeeper']).default('participant') }), req.body);
  const { rows: [exists] } = await db.query('SELECT 1 AS x FROM users WHERE lower(email) = $1', [d.email]);
  if (exists) throw conflict('An account with that email already exists');
  const { rows: [u] } = await db.query(
    'INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,$3,$4) RETURNING *',
    [d.name, d.email, await hashPassword(d.password), d.role]);
  res.status(201).json({ token: signToken(u), user: userOut(u) });
});

r.post('/login', rateLimit(30, 15 * 60 * 1000), async (req, res) => {
  const d = parse(z.object({ email, password: z.string().min(1, 'Enter your password').max(100) }), req.body);
  const { rows: [u] } = await db.query('SELECT * FROM users WHERE lower(email) = $1', [d.email]);
  if (!u || !(await verifyPassword(d.password, u.password_hash))) {
    throw new HttpError(401, 'invalid_credentials', 'Wrong email or password');
  }
  res.json({ token: signToken(u), user: userOut(u) });
});

async function organizerRequestOf(userId) {
  const { rows: [q] } = await db.query('SELECT id, organization, message, status, reason, created_at FROM organizer_requests WHERE user_id = $1 ORDER BY id DESC LIMIT 1', [userId]);
  return q ? { id: q.id, organization: q.organization, message: q.message, status: q.status, reason: q.reason, createdAt: q.created_at } : null;
}

r.get('/me', requireAuth, async (req, res) => {
  res.json({ user: userOut(req.user, { organizerRequest: await organizerRequestOf(req.user.id) }) });
});

r.put('/me', requireAuth, async (req, res) => {
  const d = parse(z.object({ name: name.optional(), email: email.optional(), organization: z.string().trim().max(100).nullable().optional() }), req.body);
  if (d.email) {
    const { rows: [x] } = await db.query('SELECT 1 AS x FROM users WHERE lower(email) = $1 AND id <> $2', [d.email, req.user.id]);
    if (x) throw conflict('That email is used by another account');
  }
  const { rows: [u] } = await db.query(
    `UPDATE users SET name = COALESCE($2, name), email = COALESCE($3, email),
       organization = CASE WHEN $5 THEN $4 ELSE organization END WHERE id = $1 RETURNING *`,
    [req.user.id, d.name ?? null, d.email ?? null, d.organization ?? null, d.organization !== undefined]);
  res.json({ user: userOut(u) });
});

r.put('/me/password', requireAuth, rateLimit(20, 15 * 60 * 1000), async (req, res) => {
  const d = parse(z.object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword: password }), req.body);
  const { rows: [u] } = await db.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
  if (!(await verifyPassword(d.currentPassword, u.password_hash))) {
    throw new HttpError(400, 'validation', 'Your current password is not correct', { currentPassword: 'Not correct' });
  }
  await db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [u.id, await hashPassword(d.newPassword)]);
  res.json({ ok: true });
});

/* ---------- password reset ---------- */

const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const RESET_MS = 60 * 60 * 1000;

/** Creates a one-hour reset link for a user (also used by administrators). Only a hash of the token is stored. */
async function createResetLink(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await db.query('DELETE FROM password_resets WHERE user_id = $1 AND used_at IS NULL', [userId]);
  await db.query('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1,$2,$3)', [userId, sha(token), new Date(Date.now() + RESET_MS)]);
  return `${config.appUrl}/reset-password?token=${token}`;
}

/** Always answers the same way, so the form cannot be used to find out which e-mail addresses have accounts. */
r.post('/forgot', rateLimit(10, 15 * 60 * 1000), async (req, res) => {
  const d = parse(z.object({ email }), req.body);
  const { rows: [u] } = await db.query('SELECT id, name, email FROM users WHERE lower(email) = $1', [d.email]);
  if (u) {
    const link = await createResetLink(u.id);
    await mailer.send({ to: u.email, subject: 'Reset your Bracketline password', text: `Hi ${u.name},\n\nUse this link to choose a new password (valid for 1 hour):\n${link}\n\nIf you did not ask for this, you can ignore this message.` });
  }
  res.json({ ok: true, message: 'If an account exists for that email, a reset link has been sent.' });
});

r.post('/reset', rateLimit(20, 15 * 60 * 1000), async (req, res) => {
  const d = parse(z.object({ token: z.string().min(20).max(200), password }), req.body);
  const out = await db.tx(async c => {
    const { rows: [t] } = await c.query(
      'SELECT id, user_id FROM password_resets WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() FOR UPDATE', [sha(d.token)]);
    if (!t) throw new HttpError(400, 'invalid_token', 'This reset link is invalid or has expired. Request a new one.');
    await c.query('UPDATE users SET password_hash = $2 WHERE id = $1', [t.user_id, await hashPassword(d.password)]);
    await c.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [t.user_id]);
    return t.user_id;
  });
  res.json({ ok: true, userId: out });
});

/* ---------- organizer access ---------- */

r.get('/organizer-request', requireAuth, async (req, res) => res.json({ request: await organizerRequestOf(req.user.id) }));

r.post('/organizer-request', requireAuth, rateLimit(10, 60 * 60 * 1000), async (req, res) => {
  if (req.user.role === 'organizer' || req.user.role === 'admin') throw conflict('Your account already has organizer access');
  if (req.user.role === 'scorekeeper') throw conflict('Scorekeeper accounts cannot become organizers. Create a participant account instead.');
  const d = parse(z.object({ organization: z.string().trim().min(2, 'Enter your school, club or organization').max(100), message: z.string().trim().max(500).optional() }), req.body);
  const out = await db.tx(async c => {
    const { rows: [pending] } = await c.query(`SELECT 1 AS x FROM organizer_requests WHERE user_id = $1 AND status = 'pending'`, [req.user.id]);
    if (pending) throw conflict('You already have a request waiting for review');
    const { rows: [q] } = await c.query('INSERT INTO organizer_requests (user_id, organization, message) VALUES ($1,$2,$3) RETURNING *', [req.user.id, d.organization, d.message || '']);
    await notify(c, await adminIds(c), { type: 'organizer_request', title: 'New organizer request', message: `${req.user.name} asked for organizer access (${d.organization}).`, link: '/admin' });
    return q;
  });
  res.status(201).json({ request: { id: out.id, organization: out.organization, message: out.message, status: out.status, createdAt: out.created_at } });
});

module.exports = r;
module.exports.createResetLink = createResetLink;
module.exports.userOut = userOut;
