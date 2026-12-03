'use strict';
/** In-app notifications: stored in PostgreSQL and pushed to the user's open browser tabs over Socket.IO. */
const db = require('../db');
const realtime = require('../realtime');

const out = n => ({
  id: n.id, type: n.type, title: n.title, message: n.message, link: n.link,
  tournamentId: n.tournament_id, read: !!n.read_at, createdAt: n.created_at,
});

/**
 * Creates one notification per user. Inside a transaction the socket push waits until the commit,
 * so a client never hears about something that was rolled back.
 */
async function notify(c, userIds, { type, title, message, link, tournamentId }) {
  const ids = [...new Set((userIds || []).filter(Number.isInteger))];
  if (!ids.length) return [];
  const { rows } = await c.query(
    `INSERT INTO notifications (user_id, type, title, message, link, tournament_id)
     SELECT u, $2, $3, $4, $5, $6 FROM unnest($1::int[]) AS u RETURNING *`,
    [ids, type, String(title).slice(0, 120), String(message).slice(0, 300), link || null, tournamentId || null]);
  db.after(c, () => rows.forEach(n => realtime.emitUser(n.user_id, 'notification', out(n))));
  return rows;
}

/** Every account attached to these teams: owners and active members. */
async function teamUsers(c, teamIds) {
  const ids = [...new Set((teamIds || []).filter(Number.isInteger))];
  if (!ids.length) return [];
  const { rows } = await c.query(
    `SELECT owner_id AS uid FROM teams WHERE id = ANY($1::int[])
     UNION SELECT user_id FROM team_members WHERE team_id = ANY($1::int[]) AND status = 'active'`, [ids]);
  return rows.map(r => r.uid);
}

const adminIds = async c => (await c.query(`SELECT id FROM users WHERE role = 'admin'`)).rows.map(r => r.id);

module.exports = { notify, out, teamUsers, adminIds };
