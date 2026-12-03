'use strict';
/** Administrator tools: accounts, organizer access requests, password reset links. */
const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { parse, notFound, conflict, bad } = require('../errors');
const { requireRole } = require('../auth');
const { notify } = require('../services/notify');
const { createResetLink } = require('./auth');

const r = express.Router();
r.use(requireRole('admin'));

r.get('/users', async (req, res) => {
  const p = [], where = [];
  if (req.query.role) { p.push(String(req.query.role)); where.push(`role = $${p.length}`); }
  if (req.query.q) { p.push(`%${String(req.query.q).slice(0, 80)}%`); where.push(`(name ILIKE $${p.length} OR email ILIKE $${p.length})`); }
  const { rows } = await db.query(
    `SELECT id, name, email, role, organization, created_at FROM users ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC LIMIT 200`, p);
  res.json({ users: rows.map(u => ({ id: u.id, name: u.name, email: u.email, role: u.role, organization: u.organization, createdAt: u.created_at })) });
});

r.put('/users/:id/role', async (req, res) => {
  const d = parse(z.object({ role: z.enum(['admin', 'organizer', 'participant', 'scorekeeper']) }), req.body);
  const id = Number(req.params.id);
  if (id === req.user.id) throw bad('You cannot change your own role');
  const { rows: [u] } = await db.query('UPDATE users SET role = $2 WHERE id = $1 RETURNING id, name, email, role', [id, d.role]);
  if (!u) throw notFound('User');
  res.json({ user: u });
});

r.post('/users/:id/reset-link', async (req, res) => {
  const { rows: [u] } = await db.query('SELECT id, name, email FROM users WHERE id = $1', [Number(req.params.id)]);
  if (!u) throw notFound('User');
  res.json({ link: await createResetLink(u.id), email: u.email, expiresInMinutes: 60 });
});

r.get('/organizer-requests', async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : null;
  const { rows } = await db.query(
    `SELECT q.*, u.name AS user_name, u.email AS user_email FROM organizer_requests q JOIN users u ON u.id = q.user_id
     ${status ? 'WHERE q.status = $1' : ''} ORDER BY (q.status = 'pending') DESC, q.id DESC LIMIT 200`, status ? [status] : []);
  res.json({ requests: rows.map(q => ({ id: q.id, userId: q.user_id, userName: q.user_name, userEmail: q.user_email, organization: q.organization, message: q.message, status: q.status, reason: q.reason, createdAt: q.created_at })) });
});

async function review(req, res, approve) {
  const d = parse(z.object({ reason: z.string().trim().max(300).optional() }), req.body);
  if (!approve && !d.reason) throw bad('Please give a reason for rejecting', { reason: 'Required' });
  const out = await db.tx(async c => {
    const { rows: [q] } = await c.query('SELECT * FROM organizer_requests WHERE id = $1 FOR UPDATE', [Number(req.params.id)]);
    if (!q) throw notFound('Request');
    if (q.status !== 'pending') throw conflict('This request has already been reviewed');
    await c.query('UPDATE organizer_requests SET status = $2, reason = $3, reviewed_by = $4, reviewed_at = now() WHERE id = $1', [q.id, approve ? 'approved' : 'rejected', d.reason || null, req.user.id]);
    if (approve) await c.query(`UPDATE users SET role = 'organizer', organization = $2 WHERE id = $1 AND role IN ('participant', 'scorekeeper')`, [q.user_id, q.organization]);
    await notify(c, [q.user_id], approve
      ? { type: 'organizer_approved', title: 'You are now an organizer', message: `Your request for ${q.organization} was approved. You can create tournaments now.`, link: '/tournaments/new' }
      : { type: 'organizer_rejected', title: 'Organizer request declined', message: d.reason, link: '/profile' });
    return q;
  });
  res.json({ ok: true, id: out.id, status: approve ? 'approved' : 'rejected' });
}
r.post('/organizer-requests/:id/approve', (req, res) => review(req, res, true));
r.post('/organizer-requests/:id/reject', (req, res) => review(req, res, false));

module.exports = r;
