'use strict';
const db = require('../db');
const { notFound } = require('../errors');
const { camel, canManage } = require('./util');

const BASE = `
  SELECT t.*, u.name AS organizer_name,
    (SELECT COUNT(*) FROM tournament_participants p WHERE p.tournament_id = t.id) AS participant_count,
    (SELECT COUNT(*) FROM tournament_registrations r WHERE r.tournament_id = t.id AND r.status = 'pending') AS pending_count,
    (SELECT COUNT(*) FROM tournament_registrations r WHERE r.tournament_id = t.id AND r.status = 'waitlisted') AS waitlist_count,
    (SELECT COUNT(*) FROM players pl JOIN tournament_participants p ON p.team_id = pl.team_id WHERE p.tournament_id = t.id) AS player_count,
    EXISTS (SELECT 1 FROM brackets b WHERE b.tournament_id = t.id) AS has_bracket,
    (SELECT tm.name FROM tournament_participants p JOIN teams tm ON tm.id = p.team_id WHERE p.id = t.champion_participant_id) AS champion_name
  FROM tournaments t JOIN users u ON u.id = t.organizer_id`;

const deadlinePassed = r => !!r.registration_deadline && new Date(r.registration_deadline) <= new Date();

/** Participants can send a registration request. */
const registrationOpen = r =>
  r.status === 'registration_open' && !r.has_bracket && !deadlinePassed(r) && r.registration_type !== 'organizer';

/** The organizer can add teams directly (until the bracket exists). */
const organizerCanAdd = r =>
  !r.has_bracket && !['cancelled', 'completed'].includes(r.status) && r.registration_type !== 'participant';

/** Database row -> API object. `user` decides the canManage flag the UI uses to show controls. */
function out(r, user) {
  const o = camel(r);
  const manager = canManage(user, r);
  o.registrationOpen = registrationOpen(r);
  o.organizerCanAdd = organizerCanAdd(r);
  o.registrationClosedByDeadline = r.status === 'registration_open' && deadlinePassed(r);
  o.isFull = r.participant_count >= r.max_participants;
  o.canManage = manager;
  if (!manager) { delete o.pendingCount; delete o.waitlistCount; }
  return o;
}

/** Finds by numeric id or public slug. Returns the row (with counts) or throws 404. */
async function get(idOrSlug, c = db) {
  const byId = /^\d+$/.test(String(idOrSlug));
  const { rows: [t] } = await c.query(`${BASE} WHERE ${byId ? 't.id' : 't.slug'} = $1`, [byId ? Number(idOrSlug) : String(idOrSlug)]);
  if (!t) throw notFound('Tournament');
  return t;
}

/**
 * Same as get(), but private tournaments and drafts look like they do not exist
 * to everybody except their organizer / an admin.
 */
async function getVisible(idOrSlug, user, c = db) {
  const t = await get(idOrSlug, c);
  if ((!t.is_public || t.status === 'draft') && !canManage(user, t)) throw notFound('Tournament');
  return t;
}

async function list({ user, scope, status, sport, q, limit = 60, offset = 0 }) {
  const where = [], p = [];
  const add = (sql, v) => { p.push(v); where.push(sql.replace('?', `$${p.length}`)); };
  if (scope === 'mine' && user) {
    if (user.role !== 'admin') add('t.organizer_id = ?', user.id);
  } else if (scope === 'registered' && user) {
    add(`t.id IN (SELECT r.tournament_id FROM tournament_registrations r JOIN teams tm ON tm.id = r.team_id
        WHERE r.status IN ('pending','approved','waitlisted')
          AND (tm.owner_id = ? OR EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = tm.id AND m.user_id = ? AND m.status = 'active')))`.replace('?', `$${p.length + 1}`).replace('?', `$${p.length + 1}`), user.id);
  } else if (scope === 'scoring' && user) {
    add(`t.id IN (SELECT tournament_id FROM scorekeeper_assignments WHERE user_id = ?)`, user.id);
  } else {
    where.push(`t.is_public = true AND t.status <> 'draft'`);
  }
  if (status) add('t.status = ?', status);
  if (sport) add('t.sport = ?', sport);
  if (q) {
    p.push(`%${q}%`);
    where.push(`(t.name ILIKE $${p.length} OR COALESCE(t.custom_game, '') ILIKE $${p.length} OR COALESCE(t.organization_name, '') ILIKE $${p.length})`);
  }
  const sql = `${BASE} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY
      CASE t.status WHEN 'ongoing' THEN 0 WHEN 'registration_open' THEN 1 WHEN 'upcoming' THEN 2 WHEN 'registration_closed' THEN 3 WHEN 'draft' THEN 4 WHEN 'completed' THEN 5 ELSE 6 END, t.created_at DESC
      LIMIT ${Number(limit) || 60} OFFSET ${Number(offset) || 0}`;
  const { rows } = await db.query(sql, p);
  return rows.map(r => out(r, user));
}

module.exports = { BASE, get, getVisible, list, out, registrationOpen, organizerCanAdd, deadlinePassed };
