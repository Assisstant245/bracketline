'use strict';
const express = require('express');
const db = require('../db');
const { notFound } = require('../errors');
const { requireAuth } = require('../auth');
const { out } = require('../services/notify');

const r = express.Router();
r.use(requireAuth);

r.get('/', async (req, res) => {
  const unreadOnly = req.query.unread === '1';
  const { rows } = await db.query(
    `SELECT * FROM notifications WHERE user_id = $1 ${unreadOnly ? 'AND read_at IS NULL' : ''} ORDER BY id DESC LIMIT 100`, [req.user.id]);
  const { rows: [c] } = await db.query('SELECT COUNT(*) AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [req.user.id]);
  res.json({ notifications: rows.map(out), unread: c.n });
});

r.get('/unread-count', async (req, res) => {
  const { rows: [c] } = await db.query('SELECT COUNT(*) AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [req.user.id]);
  res.json({ unread: c.n });
});

r.post('/read-all', async (req, res) => {
  await db.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [req.user.id]);
  res.json({ ok: true, unread: 0 });
});

r.post('/:id/read', async (req, res) => {
  const { rows: [n] } = await db.query('UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2 RETURNING *', [Number(req.params.id), req.user.id]);
  if (!n) throw notFound('Notification');
  res.json({ notification: out(n) });
});

r.delete('/', async (req, res) => {
  await db.query('DELETE FROM notifications WHERE user_id = $1 AND read_at IS NOT NULL', [req.user.id]);
  res.status(204).end();
});

module.exports = r;
