'use strict';
const crypto = require('crypto');
const { forbidden } = require('../errors');

const camelKey = k => k.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
/** snake_case row -> camelCase object (shallow). */
const camel = o => {
  if (Array.isArray(o)) return o.map(camel);
  if (!o || typeof o !== 'object' || o instanceof Date) return o;
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [camelKey(k), v]));
};

/** "College Cricket Championship 2026" -> "college-cricket-championship-2026"; attempt > 0 adds a short suffix to resolve clashes. */
function slugify(name, attempt = 0) {
  const base = String(name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'tournament';
  return attempt === 0 ? base : `${base}-${crypto.randomBytes(2).toString('hex')}`;
}

const isAdmin = u => !!u && u.role === 'admin';
/** The organizer who created the tournament, or an admin. */
const canManage = (user, t) => !!user && (user.role === 'admin' || t.organizer_id === user.id);
function assertManage(user, t) {
  if (!canManage(user, t)) throw forbidden('Only the organizer of this tournament can do that');
}

async function logActivity(c, tournamentId, userId, type, message) {
  await c.query('INSERT INTO activity_log (tournament_id, user_id, type, message) VALUES ($1,$2,$3,$4)',
    [tournamentId, userId || null, type, String(message).slice(0, 300)]);
}

module.exports = { camel, slugify, isAdmin, canManage, assertManage, logActivity };
