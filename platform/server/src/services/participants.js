'use strict';
/** Approved participants of a tournament (the official list the bracket is built from) and their seeding. */
const db = require('../db');
const { bad, conflict, notFound } = require('../errors');
const { canManage, assertManage, logActivity } = require('./util');
const registrations = require('./registrations');
const realtime = require('../realtime');

async function list(tid, c = db) {
  const { rows } = await c.query(
    `SELECT tp.id, tp.seed, tp.team_id, tp.registered_by, tp.created_at, tm.name, tm.logo_url, tm.description
     FROM tournament_participants tp JOIN teams tm ON tm.id = tp.team_id
     WHERE tp.tournament_id = $1 ORDER BY tp.seed NULLS LAST, tp.id`, [tid]);
  const teamIds = rows.map(r => r.team_id);
  const { rows: pl } = teamIds.length
    ? await c.query('SELECT id, team_id, name, in_game_name, role, jersey_number, is_captain FROM players WHERE team_id = ANY($1::int[]) ORDER BY id', [teamIds])
    : { rows: [] };
  return rows.map(r => ({
    id: r.id, seed: r.seed, teamId: r.team_id, name: r.name, logoUrl: r.logo_url, description: r.description, registeredBy: r.registered_by, createdAt: r.created_at,
    players: pl.filter(p => p.team_id === r.team_id).map(p => ({ id: p.id, name: p.name, inGameName: p.in_game_name, role: p.role, jerseyNumber: p.jersey_number, isCaptain: p.is_captain })),
  }));
}

/** Organizers remove any approved team; a team manager withdraws their own. Locked once the bracket exists. */
async function remove(tid, pid, user) {
  const { rows: [tp] } = await db.query('SELECT registration_id FROM tournament_participants WHERE id = $1 AND tournament_id = $2', [pid, tid]);
  if (!tp) throw notFound('Participant');
  const { rows: [t] } = await db.query('SELECT * FROM tournaments WHERE id = $1', [tid]);
  if (!canManage(user, t)) return registrations.withdraw(tp.registration_id, user);
  const locked = await db.tx(async c => {
    const tt = await registrations.lockTournament(c, tid);
    if (await registrations.hasBracket(c, tid)) throw conflict('The bracket has already been generated. Reset the bracket first to remove teams.');
    const removed = await registrations.removeApproved(c, tt, pid, user);
    await logActivity(c, tid, user.id, 'registration', `${removed.name} was removed`);
    return tt;
  });
  realtime.emit(locked, 'tournament:update', { reason: 'participants' });
  return undefined;
}

async function setSeeds(tid, user, order) {
  const t = await db.tx(async c => {
    const { rows: [t] } = await c.query('SELECT * FROM tournaments WHERE id = $1 FOR UPDATE', [tid]);
    if (!t) throw notFound('Tournament');
    assertManage(user, t);
    if (await registrations.hasBracket(c, tid)) throw conflict('The bracket has already been generated. Reset it before changing seeds.');
    const { rows } = await c.query('SELECT id FROM tournament_participants WHERE tournament_id = $1', [tid]);
    const have = new Set(rows.map(r => r.id));
    if (order.length !== have.size || new Set(order).size !== order.length || order.some(id => !have.has(id))) {
      throw bad('The seed list must contain every participant exactly once');
    }
    for (let i = 0; i < order.length; i++) await c.query('UPDATE tournament_participants SET seed = $2 WHERE id = $1', [order[i], i + 1]);
    await logActivity(c, tid, user.id, 'seeding', 'Seeds were updated');
    return t;
  });
  realtime.emit(t, 'tournament:update', { reason: 'seeds' });
}

module.exports = { list, remove, setSeeds };
