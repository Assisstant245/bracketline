'use strict';
/**
 * Team registration workflow.
 *   participant submits  -> pending  -> organizer approves / rejects (reason) / waitlists
 *   organizer adds directly          -> approved immediately
 * Only approved registrations become tournament participants, and only participants go into the bracket.
 */
const db = require('../db');
const { bad, conflict, forbidden, notFound } = require('../errors');
const { canManage, isAdmin, logActivity } = require('./util');
const { notify, teamUsers } = require('./notify');
const realtime = require('../realtime');

const ACTIVE = ['pending', 'approved', 'waitlisted'];

/* ---------- helpers ---------- */

async function lockTournament(c, id) {
  const { rows: [t] } = await c.query('SELECT * FROM tournaments WHERE id = $1 FOR UPDATE', [id]);
  if (!t) throw notFound('Tournament');
  return t;
}
const hasBracket = async (c, tid) => !!(await c.query('SELECT 1 FROM brackets WHERE tournament_id = $1', [tid])).rows.length;
const approvedCount = async (c, tid) => (await c.query('SELECT COUNT(*) AS n FROM tournament_participants WHERE tournament_id = $1', [tid])).rows[0].n;
const teamPlayers = async (c, teamId) => (await c.query('SELECT id, name, user_id, is_captain FROM players WHERE team_id = $1 ORDER BY id', [teamId])).rows;
const deadlinePassed = t => !!t.registration_deadline && new Date(t.registration_deadline) <= new Date();
const link = t => `/tournaments/${t.slug}`;

/** Players per team must respect the tournament limits (individual entries are always one person). */
function checkRoster(t, team, players) {
  if (t.participant_type === 'individual') return;
  if (players.length > t.max_players) throw conflict(`${team.name} has ${players.length} players, but this tournament allows at most ${t.max_players} per team`);
  if (players.length < t.min_players) throw conflict(`${team.name} has ${players.length} players. At least ${t.min_players} are needed to register`);
}

/** A person may only be in one team of a tournament, unless the organizer allowed it. */
async function checkDuplicatePlayers(c, t, team, players) {
  if (t.allow_multi_team_players || t.participant_type === 'individual') return;
  const { rows } = await c.query(
    `SELECT p.name, p.user_id, tm.name AS team FROM players p
     JOIN teams tm ON tm.id = p.team_id
     JOIN tournament_registrations r ON r.team_id = tm.id AND r.tournament_id = $1 AND r.status = ANY($3::text[])
     WHERE p.team_id <> $2`, [t.id, team.id, ACTIVE]);
  for (const mine of players) {
    const hit = rows.find(o => (mine.user_id && o.user_id === mine.user_id) || o.name.trim().toLowerCase() === mine.name.trim().toLowerCase());
    if (hit) throw conflict(`${mine.name} is already registered with "${hit.team}" in this tournament`);
  }
}

async function checkDuplicateTeam(c, t, team) {
  const { rows } = await c.query(
    `SELECT 1 FROM tournament_registrations r JOIN teams tm ON tm.id = r.team_id
     WHERE r.tournament_id = $1 AND r.status = ANY($3::text[]) AND (r.team_id = $2 OR lower(tm.name) = lower($4))`, [t.id, team.id, ACTIVE, team.name]);
  if (rows.length) throw conflict(`"${team.name}" is already registered in this tournament`);
}

async function createParticipant(c, t, reg) {
  const { rows: [{ s }] } = await c.query('SELECT COALESCE(MAX(seed), 0) AS s FROM tournament_participants WHERE tournament_id = $1', [t.id]);
  await c.query(
    `INSERT INTO tournament_participants (tournament_id, team_id, seed, registered_by, registration_id) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (tournament_id, team_id) DO UPDATE SET registration_id = EXCLUDED.registration_id`, [t.id, reg.team_id, s + 1, reg.submitted_by, reg.id]);
}

async function removeParticipant(c, tid, regId) {
  await c.query('DELETE FROM tournament_participants WHERE registration_id = $1', [regId]);
  await c.query(`UPDATE tournament_participants tp SET seed = x.n FROM (
      SELECT id, ROW_NUMBER() OVER (ORDER BY seed NULLS LAST, id) AS n FROM tournament_participants WHERE tournament_id = $1) x
    WHERE tp.id = x.id`, [tid]);
}

async function loadTeam(c, teamId) {
  const { rows: [team] } = await c.query('SELECT * FROM teams WHERE id = $1', [teamId]);
  if (!team) throw notFound('Team');
  return team;
}

/** Owners and admins manage a team; active members only view it. */
function assertTeamManager(user, team) {
  if (team.owner_id !== user.id && !isAdmin(user)) throw forbidden('Only the team manager can register this team');
}

/* ---------- participant: submit a registration request ---------- */

async function submit(tid, user, teamId) {
  const out = await db.tx(async c => {
    const t = await lockTournament(c, tid);
    if (user.role === 'scorekeeper') throw forbidden('Scorekeeper accounts cannot register teams');
    if (canManage(user, t)) throw conflict('You organize this tournament: add teams directly instead of submitting a request');
    if (t.registration_type === 'organizer') throw conflict('This tournament only accepts teams added by the organizer');
    if (!t.is_public || t.status === 'draft') throw notFound('Tournament');
    if (t.status !== 'registration_open') {
      throw conflict(t.status === 'registration_closed' ? 'Registration is closed for this tournament' : t.status === 'cancelled' ? 'This tournament was cancelled' : 'Registration is not open for this tournament');
    }
    if (deadlinePassed(t)) throw conflict('The registration deadline has passed');
    if (await hasBracket(c, tid)) throw conflict('The bracket has already been generated, so registration is closed');

    const team = await loadTeam(c, teamId);
    assertTeamManager(user, team);
    const players = await teamPlayers(c, team.id);
    checkRoster(t, team, players);
    await checkDuplicateTeam(c, t, team);
    await checkDuplicatePlayers(c, t, team, players);

    const { rows: [reg] } = await c.query(
      `INSERT INTO tournament_registrations (tournament_id, team_id, submitted_by, status) VALUES ($1,$2,$3,'pending') RETURNING *`, [tid, team.id, user.id]);
    await logActivity(c, tid, user.id, 'registration', `${team.name} applied to join`);
    await notify(c, [t.organizer_id], { type: 'registration_submitted', title: 'New team registration', message: `${team.name} applied to join ${t.name}.`, link: `/tournaments/${t.id}/registrations`, tournamentId: tid });
    return { reg, t };
  });
  realtime.emit(out.t, 'tournament:update', { reason: 'registrations' });
  return out.reg.id;
}

/* ---------- organizer: add a team directly (approved at once) ---------- */

async function addTeam(c, ownerId, team, individual) {
  const { rows: [tm] } = await c.query('INSERT INTO teams (owner_id, name, logo_url, description) VALUES ($1,$2,$3,$4) RETURNING *', [ownerId, team.name, team.logoUrl || null, team.description || '']);
  const players = team.players && team.players.length ? team.players : (individual ? [{ name: team.name }] : []);
  let captainSet = false;
  for (const p of players) {
    const cap = !!p.isCaptain && !captainSet; captainSet = captainSet || cap;
    await c.query('INSERT INTO players (team_id, name, in_game_name, role, jersey_number, is_captain) VALUES ($1,$2,$3,$4,$5,$6)', [tm.id, p.name, p.inGameName || null, p.role || null, p.jerseyNumber ?? null, cap]);
  }
  return tm;
}

async function direct(tid, user, body) {
  const out = await db.tx(async c => {
    const t = await lockTournament(c, tid);
    if (!canManage(user, t)) throw forbidden('Only the organizer of this tournament can add teams directly');
    if (t.registration_type === 'participant') throw conflict('This tournament only accepts self-registration from participants. Approve their requests instead.');
    if (['cancelled', 'completed'].includes(t.status)) throw conflict(`This tournament is ${t.status}`);
    if (await hasBracket(c, tid)) throw conflict('The bracket has already been generated, so no more teams can be added');
    if ((await approvedCount(c, tid)) >= t.max_participants) throw conflict(`This tournament is full (${t.max_participants} ${t.participant_type === 'individual' ? 'players' : 'teams'})`);

    let team;
    if (body.teamId) {
      team = await loadTeam(c, body.teamId);
      if (team.owner_id !== user.id && !isAdmin(user)) throw forbidden('You can only add teams you manage. Ask the team manager to register it.');
    } else team = await addTeam(c, user.id, body.team, t.participant_type === 'individual');
    const players = await teamPlayers(c, team.id);
    checkRoster(t, team, players);
    await checkDuplicateTeam(c, t, team);
    await checkDuplicatePlayers(c, t, team, players);

    const { rows: [reg] } = await c.query(
      `INSERT INTO tournament_registrations (tournament_id, team_id, submitted_by, status, reviewed_by, reviewed_at) VALUES ($1,$2,$3,'approved',$3,now()) RETURNING *`, [tid, team.id, user.id]);
    await createParticipant(c, t, reg);
    await logActivity(c, tid, user.id, 'registration', `${team.name} was added`);
    return { reg, t };
  });
  realtime.emit(out.t, 'tournament:update', { reason: 'participants' });
  return out.reg.id;
}

/* ---------- organizer: review ---------- */

async function review(regId, user, action, reason) {
  const out = await db.tx(async c => {
    const { rows: [reg0] } = await c.query('SELECT tournament_id FROM tournament_registrations WHERE id = $1', [regId]);
    if (!reg0) throw notFound('Registration');
    const t = await lockTournament(c, reg0.tournament_id);
    if (!canManage(user, t)) throw forbidden('Only the organizer of this tournament can review registrations');
    const { rows: [reg] } = await c.query('SELECT * FROM tournament_registrations WHERE id = $1 FOR UPDATE', [regId]);
    const team = await loadTeam(c, reg.team_id);
    if (reg.status === 'withdrawn') throw conflict('The team withdrew this registration');
    if (await hasBracket(c, t.id)) throw conflict('The bracket has already been generated, so registrations can no longer change');

    const next = { approve: 'approved', reject: 'rejected', waitlist: 'waitlisted' }[action];
    if (reg.status === next) throw conflict(`This registration is already ${next}`);
    if (action === 'reject' && !reason) throw bad('Please give a reason for rejecting', { reason: 'Required' });

    if (action === 'approve') {
      if (['cancelled', 'completed'].includes(t.status)) throw conflict(`This tournament is ${t.status}`);
      if ((await approvedCount(c, t.id)) >= t.max_participants) throw conflict(`The tournament is full (${t.max_participants}). Put this team on the waitlist, or free a spot first.`);
      const players = await teamPlayers(c, team.id);
      checkRoster(t, team, players);
      // approving a previously rejected / withdrawn registration must not break the one-active-registration rule
      await checkDuplicatePlayers(c, t, team, players);
    }
    if (reg.status === 'approved') await removeParticipant(c, t.id, reg.id);          // approved -> rejected / waitlisted frees the seed

    await c.query('UPDATE tournament_registrations SET status = $2, reason = $3, reviewed_by = $4, reviewed_at = now(), updated_at = now() WHERE id = $1',
      [reg.id, next, action === 'approve' ? null : (reason || null), user.id]);
    if (action === 'approve') await createParticipant(c, t, { ...reg, id: reg.id });

    const who = await teamUsers(c, [team.id]);
    const copy = {
      approve: { type: 'registration_approved', title: 'Registration approved', message: `${team.name} was approved for ${t.name}.` },
      reject: { type: 'registration_rejected', title: 'Registration rejected', message: `${team.name} was not accepted into ${t.name}. Reason: ${reason}` },
      waitlist: { type: 'registration_waitlisted', title: 'You are on the waitlist', message: `${team.name} is on the waitlist for ${t.name}.${reason ? ' ' + reason : ''}` },
    }[action];
    await notify(c, who, { ...copy, link: link(t), tournamentId: t.id });
    await logActivity(c, t.id, user.id, 'registration', `${team.name} was ${next}`);
    return t;
  });
  realtime.emit(out, 'tournament:update', { reason: 'registrations' });
}

/* ---------- team manager or organizer: withdraw ---------- */

async function withdraw(regId, user) {
  const t = await db.tx(async c => {
    const { rows: [reg0] } = await c.query('SELECT tournament_id FROM tournament_registrations WHERE id = $1', [regId]);
    if (!reg0) throw notFound('Registration');
    const t = await lockTournament(c, reg0.tournament_id);
    const { rows: [reg] } = await c.query('SELECT * FROM tournament_registrations WHERE id = $1 FOR UPDATE', [regId]);
    const team = await loadTeam(c, reg.team_id);
    if (team.owner_id !== user.id && !isAdmin(user)) throw forbidden('Only the team manager can withdraw this registration');
    if (!ACTIVE.includes(reg.status)) throw conflict(`This registration is already ${reg.status}`);
    if (reg.status === 'approved' && await hasBracket(c, t.id)) throw conflict('The bracket has already been generated. Ask the organizer to remove the team.');
    if (reg.status === 'approved') await removeParticipant(c, t.id, reg.id);
    await c.query(`UPDATE tournament_registrations SET status = 'withdrawn', updated_at = now() WHERE id = $1`, [reg.id]);
    await logActivity(c, t.id, user.id, 'registration', `${team.name} withdrew`);
    await notify(c, [t.organizer_id], { type: 'registration_withdrawn', title: 'Team withdrew', message: `${team.name} withdrew from ${t.name}.`, link: `/tournaments/${t.id}/registrations`, tournamentId: t.id });
    return t;
  });
  realtime.emit(t, 'tournament:update', { reason: 'registrations' });
}

/** The organizer removes an approved team (before the bracket): recorded as a rejection with a reason. */
async function removeApproved(c, t, participantId, user) {
  const { rows: [tp] } = await c.query(
    'SELECT tp.id, tp.registration_id, tm.name, tm.id AS team_id FROM tournament_participants tp JOIN teams tm ON tm.id = tp.team_id WHERE tp.id = $1 AND tp.tournament_id = $2', [participantId, t.id]);
  if (!tp) throw notFound('Participant');
  if (tp.registration_id) {
    await c.query(`UPDATE tournament_registrations SET status = 'rejected', reason = 'Removed by the organizer', reviewed_by = $2, reviewed_at = now(), updated_at = now() WHERE id = $1`, [tp.registration_id, user.id]);
    await removeParticipant(c, t.id, tp.registration_id);
  } else {
    await c.query('DELETE FROM tournament_participants WHERE id = $1', [tp.id]);
  }
  await notify(c, await teamUsers(c, [tp.team_id]), { type: 'registration_rejected', title: 'Team removed', message: `${tp.name} was removed from ${t.name} by the organizer.`, link: link(t), tournamentId: t.id });
  return tp;
}

/* ---------- reading ---------- */

const regOut = r => ({
  id: r.id, tournamentId: r.tournament_id, status: r.status, reason: r.reason, createdAt: r.created_at, reviewedAt: r.reviewed_at,
  submittedBy: r.submitted_by ? { id: r.submitted_by, name: r.submitter_name } : null,
  reviewedBy: r.reviewed_by ? { id: r.reviewed_by, name: r.reviewer_name } : null,
  team: { id: r.team_id, name: r.team_name, logoUrl: r.team_logo, description: r.team_description, players: r.players || [] },
  ...(r.t_name ? { tournament: { id: r.tournament_id, name: r.t_name, slug: r.t_slug, status: r.t_status, sport: r.t_sport } } : {}),
});

async function attachPlayers(rows) {
  const ids = [...new Set(rows.map(r => r.team_id))];
  const { rows: pl } = ids.length ? await db.query('SELECT id, team_id, name, in_game_name, role, jersey_number, is_captain FROM players WHERE team_id = ANY($1::int[]) ORDER BY id', [ids]) : { rows: [] };
  for (const r of rows) r.players = pl.filter(p => p.team_id === r.team_id).map(p => ({ id: p.id, name: p.name, inGameName: p.in_game_name, role: p.role, jerseyNumber: p.jersey_number, isCaptain: p.is_captain }));
  return rows;
}

const SELECT = `SELECT r.*, tm.name AS team_name, tm.logo_url AS team_logo, tm.description AS team_description,
    su.name AS submitter_name, ru.name AS reviewer_name, t.name AS t_name, t.slug AS t_slug, t.status AS t_status, t.sport AS t_sport
  FROM tournament_registrations r JOIN teams tm ON tm.id = r.team_id JOIN tournaments t ON t.id = r.tournament_id
  LEFT JOIN users su ON su.id = r.submitted_by LEFT JOIN users ru ON ru.id = r.reviewed_by`;

/** Everything for the organizer; a participant only sees registrations of teams they manage. */
async function list(t, user, status) {
  const p = [t.id], where = ['r.tournament_id = $1'];
  if (status) { p.push(status); where.push(`r.status = $${p.length}`); }
  if (!canManage(user, t)) {
    p.push(user.id);
    where.push(`(tm.owner_id = $${p.length} OR EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = tm.id AND m.user_id = $${p.length} AND m.status = 'active'))`);
  }
  const { rows } = await db.query(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'waitlisted' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END, r.created_at DESC`, p);
  return (await attachPlayers(rows)).map(regOut);
}

async function counts(tid) {
  const { rows } = await db.query('SELECT status, COUNT(*) AS n FROM tournament_registrations WHERE tournament_id = $1 GROUP BY status', [tid]);
  return Object.fromEntries(['pending', 'approved', 'rejected', 'waitlisted', 'withdrawn'].map(s => [s, rows.find(r => r.status === s)?.n || 0]));
}

/** All registrations of the teams a user manages or belongs to (participant dashboard). */
async function mine(user) {
  const { rows } = await db.query(
    `${SELECT} WHERE tm.owner_id = $1 OR EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = tm.id AND m.user_id = $1 AND m.status = 'active')
     ORDER BY r.created_at DESC LIMIT 100`, [user.id]);
  return (await attachPlayers(rows)).map(regOut);
}

module.exports = { submit, direct, review, withdraw, removeApproved, list, counts, mine, addTeam, removeParticipant, approvedCount, hasBracket, deadlinePassed, lockTournament, ACTIVE };
