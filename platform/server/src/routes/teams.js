'use strict';
/**
 * Teams, players and team membership.
 *  - The team manager (owner) edits everything. Organizers can manage teams registered in their tournaments. Members only view.
 *  - Members join by invitation (the manager invites by e-mail) or by a join request the manager approves.
 *  - Participants can edit their team until the registration deadline of a tournament it is registered in.
 */
const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { parse, notFound, forbidden, conflict } = require('../errors');
const { requireAuth } = require('../auth');
const { isAdmin } = require('../services/util');
const { notify } = require('../services/notify');

const teams = express.Router();
const players = express.Router();
const members = express.Router();
teams.use(requireAuth); players.use(requireAuth); members.use(requireAuth);

const playerSchema = z.object({
  name: z.string().trim().min(1, 'Player name is required').max(60),
  inGameName: z.string().trim().max(40).nullable().optional(),
  role: z.string().trim().max(40).nullable().optional(),
  jerseyNumber: z.number().int().min(0).max(999).nullable().optional(),
  isCaptain: z.boolean().optional(),
});
const teamSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
  logoUrl: z.string().max(300).nullable().optional(),
  description: z.string().trim().max(500).optional(),
  players: z.array(playerSchema).max(100).optional(),
});

const playerOut = p => ({ id: p.id, teamId: p.team_id, name: p.name, inGameName: p.in_game_name, role: p.role, jerseyNumber: p.jersey_number, isCaptain: p.is_captain, userId: p.user_id });

async function withPlayers(rows, userId) {
  if (!rows.length) return [];
  const ids = rows.map(r => r.id);
  const { rows: pl } = await db.query('SELECT * FROM players WHERE team_id = ANY($1::int[]) ORDER BY id', [ids]);
  const { rows: tc } = await db.query(`SELECT team_id, COUNT(*) AS n FROM tournament_registrations WHERE team_id = ANY($1::int[]) AND status IN ('pending','approved','waitlisted') GROUP BY team_id`, [ids]);
  return rows.map(r => ({
    id: r.id, ownerId: r.owner_id, name: r.name, logoUrl: r.logo_url, description: r.description || '', createdAt: r.created_at,
    myRole: r.owner_id === userId ? 'owner' : 'member',
    players: pl.filter(p => p.team_id === r.id).map(playerOut),
    tournaments: tc.find(x => x.team_id === r.id)?.n || 0,
  }));
}

/**
 * What the current user may do with a team: 'owner' (or admin) edits and manages members, 'organizer' edits the roster
 * of a team registered in a tournament they organize, 'member' views. Anything else is hidden.
 */
async function access(user, teamId) {
  const { rows: [team] } = await db.query('SELECT * FROM teams WHERE id = $1', [teamId]);
  if (!team) throw notFound('Team');
  if (team.owner_id === user.id || isAdmin(user)) return { team, level: 'owner' };
  const { rows: [m] } = await db.query(`SELECT 1 AS x FROM team_members WHERE team_id = $1 AND user_id = $2 AND status = 'active'`, [teamId, user.id]);
  const { rows: [o] } = await db.query(
    `SELECT 1 AS x FROM tournament_registrations r JOIN tournaments t ON t.id = r.tournament_id
     WHERE r.team_id = $1 AND t.organizer_id = $2 AND r.status IN ('pending','approved','waitlisted')`, [teamId, user.id]);
  if (o) return { team, level: 'organizer' };
  if (m) return { team, level: 'member' };
  throw forbidden('This team belongs to someone else');
}

const canEdit = a => a.level === 'owner' || a.level === 'organizer';

/** Team managers cannot change a team once the registration deadline of a tournament it joined has passed. */
async function assertUnlocked(user, a) {
  if (a.level !== 'owner' || isAdmin(user)) return;
  const { rows } = await db.query(
    `SELECT t.name, t.status, t.registration_deadline, EXISTS (SELECT 1 FROM brackets b WHERE b.tournament_id = t.id) AS has_bracket
     FROM tournament_registrations r JOIN tournaments t ON t.id = r.tournament_id
     WHERE r.team_id = $1 AND r.status IN ('pending','approved','waitlisted')`, [a.team.id]);
  for (const t of rows) {
    const closed = t.has_bracket || ['ongoing', 'completed'].includes(t.status) || (t.registration_deadline && new Date(t.registration_deadline) <= new Date());
    if (closed) throw conflict(`Team details are locked: the registration deadline for "${t.name}" has passed. Contact the organizer to make changes.`);
  }
}

/* ---------- teams ---------- */

teams.get('/', async (req, res) => {
  const all = isAdmin(req.user) && req.query.all === '1';
  const { rows } = all
    ? await db.query('SELECT * FROM teams ORDER BY name')
    : await db.query(`SELECT * FROM teams WHERE owner_id = $1 OR id IN (SELECT team_id FROM team_members WHERE user_id = $1 AND status = 'active') ORDER BY name`, [req.user.id]);
  res.json({ teams: await withPlayers(rows, req.user.id) });
});

teams.post('/', async (req, res) => {
  if (req.user.role === 'scorekeeper') throw forbidden('Scorekeeper accounts cannot create teams');
  const d = parse(teamSchema, req.body);
  const out = await db.tx(async c => {
    const { rows: [t] } = await c.query('INSERT INTO teams (owner_id, name, logo_url, description) VALUES ($1,$2,$3,$4) RETURNING *', [req.user.id, d.name, d.logoUrl ?? null, d.description ?? '']);
    let captain = false;
    for (const p of d.players || []) {
      const cap = !!p.isCaptain && !captain; captain = captain || cap;
      await c.query('INSERT INTO players (team_id, name, in_game_name, role, jersey_number, is_captain) VALUES ($1,$2,$3,$4,$5,$6)', [t.id, p.name, p.inGameName ?? null, p.role ?? null, p.jerseyNumber ?? null, cap]);
    }
    return t;
  });
  res.status(201).json({ team: (await withPlayers([out], req.user.id))[0] });
});

/** Find a team to ask to join (public listing: name, logo, description, manager). */
teams.get('/search', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (q.length < 2) return res.json({ teams: [] });
  const { rows } = await db.query(
    `SELECT t.id, t.name, t.logo_url, t.description, u.name AS owner_name,
       (SELECT COUNT(*) FROM players p WHERE p.team_id = t.id) AS players,
       (SELECT status FROM team_members m WHERE m.team_id = t.id AND m.user_id = $2) AS my_status
     FROM teams t JOIN users u ON u.id = t.owner_id
     WHERE t.name ILIKE $1 AND t.owner_id <> $2 ORDER BY t.name LIMIT 20`, [`%${q}%`, req.user.id]);
  res.json({ teams: rows.map(t => ({ id: t.id, name: t.name, logoUrl: t.logo_url, description: t.description, ownerName: t.owner_name, players: t.players, myStatus: t.my_status })) });
});

/** Invitations sent to me, and the join requests I made. */
teams.get('/invitations/mine', async (req, res) => {
  const { rows } = await db.query(
    `SELECT m.id, m.status, m.created_at, t.id AS team_id, t.name AS team_name, t.logo_url, o.name AS owner_name
     FROM team_members m JOIN teams t ON t.id = m.team_id JOIN users o ON o.id = t.owner_id
     WHERE m.user_id = $1 AND m.status IN ('invited','requested') ORDER BY m.created_at DESC`, [req.user.id]);
  res.json({ invitations: rows.filter(r => r.status === 'invited').map(x => ({ id: x.id, teamId: x.team_id, teamName: x.team_name, logoUrl: x.logo_url, from: x.owner_name, createdAt: x.created_at })),
    requests: rows.filter(r => r.status === 'requested').map(x => ({ id: x.id, teamId: x.team_id, teamName: x.team_name, logoUrl: x.logo_url, to: x.owner_name, createdAt: x.created_at })) });
});

teams.get('/:id', async (req, res) => {
  const a = await access(req.user, Number(req.params.id));
  res.json({ team: { ...(await withPlayers([a.team], req.user.id))[0], myLevel: a.level } });
});

teams.put('/:id', async (req, res) => {
  const a = await access(req.user, Number(req.params.id));
  if (!canEdit(a)) throw forbidden('Only the team manager can edit the team');
  await assertUnlocked(req.user, a);
  const d = parse(teamSchema.pick({ name: true, logoUrl: true, description: true }).partial(), req.body);
  const { rows: [u] } = await db.query(
    `UPDATE teams SET name = COALESCE($2, name), logo_url = CASE WHEN $4 THEN $3 ELSE logo_url END, description = COALESCE($5, description) WHERE id = $1 RETURNING *`,
    [a.team.id, d.name ?? null, d.logoUrl ?? null, d.logoUrl !== undefined, d.description ?? null]);
  res.json({ team: (await withPlayers([u], req.user.id))[0] });
});

teams.delete('/:id', async (req, res) => {
  const a = await access(req.user, Number(req.params.id));
  if (a.level !== 'owner') throw forbidden('Only the team manager can delete the team');
  const { rows: [b] } = await db.query(
    `SELECT 1 AS x FROM tournament_registrations r JOIN brackets b ON b.tournament_id = r.tournament_id WHERE r.team_id = $1 AND r.status IN ('pending','approved','waitlisted') LIMIT 1`, [a.team.id]);
  if (b) throw conflict('This team is in a tournament whose bracket has been generated, so it cannot be deleted');
  await db.query('DELETE FROM teams WHERE id = $1', [a.team.id]);
  res.status(204).end();
});

/* ---------- players ---------- */

teams.post('/:id/players', async (req, res) => {
  const a = await access(req.user, Number(req.params.id));
  if (!canEdit(a)) throw forbidden('Only the team manager can add players');
  await assertUnlocked(req.user, a);
  const d = parse(playerSchema, req.body);
  const p = await db.tx(async c => {
    const { rows: [{ n }] } = await c.query('SELECT COUNT(*) AS n FROM players WHERE team_id = $1', [a.team.id]);
    if (n >= 100) throw conflict('A team can have at most 100 players');
    // the tournaments this team has joined set the real roster limit
    const { rows: [lim] } = await c.query(
      `SELECT t.name, t.max_players FROM tournament_registrations r JOIN tournaments t ON t.id = r.tournament_id
       WHERE r.team_id = $1 AND r.status IN ('pending','approved','waitlisted') AND t.participant_type = 'team' AND t.max_players <= $2 ORDER BY t.max_players LIMIT 1`, [a.team.id, n]);
    if (lim) throw conflict(`${lim.name} allows at most ${lim.max_players} players per team`);
    if (d.isCaptain) await c.query('UPDATE players SET is_captain = false WHERE team_id = $1', [a.team.id]);
    return (await c.query('INSERT INTO players (team_id, name, in_game_name, role, jersey_number, is_captain) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [a.team.id, d.name, d.inGameName ?? null, d.role ?? null, d.jerseyNumber ?? null, !!d.isCaptain])).rows[0];
  });
  res.status(201).json({ player: playerOut(p) });
});

async function playerAccess(req) {
  const { rows: [p] } = await db.query('SELECT * FROM players WHERE id = $1', [Number(req.params.id)]);
  if (!p) throw notFound('Player');
  const a = await access(req.user, p.team_id);
  if (!canEdit(a)) throw forbidden('Only the team manager can change players');
  await assertUnlocked(req.user, a);
  return p;
}

players.put('/:id', async (req, res) => {
  const p = await playerAccess(req);
  const d = parse(playerSchema.partial(), req.body);
  const u = await db.tx(async c => {
    if (d.isCaptain === true) await c.query('UPDATE players SET is_captain = false WHERE team_id = $1 AND id <> $2', [p.team_id, p.id]);
    return (await c.query(
      `UPDATE players SET name = COALESCE($2, name),
         in_game_name = CASE WHEN $6 THEN $3 ELSE in_game_name END, role = CASE WHEN $7 THEN $4 ELSE role END,
         jersey_number = CASE WHEN $8 THEN $5 ELSE jersey_number END, is_captain = CASE WHEN $9 THEN $10 ELSE is_captain END
       WHERE id = $1 RETURNING *`,
      [p.id, d.name ?? null, d.inGameName ?? null, d.role ?? null, d.jerseyNumber ?? null,
        d.inGameName !== undefined, d.role !== undefined, d.jerseyNumber !== undefined, d.isCaptain !== undefined, !!d.isCaptain])).rows[0];
  });
  res.json({ player: playerOut(u) });
});

players.delete('/:id', async (req, res) => {
  const p = await playerAccess(req);
  await db.query('DELETE FROM players WHERE id = $1', [p.id]);
  res.status(204).end();
});

/* ---------- members: invitations and join requests ---------- */

teams.get('/:id/members', async (req, res) => {
  const a = await access(req.user, Number(req.params.id));
  if (a.level === 'organizer') throw forbidden('Only the team manager and its members can see this');
  const { rows } = await db.query(
    `SELECT m.id, m.status, m.created_at, u.id AS user_id, u.name, u.email FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = $1 ORDER BY m.status, u.name`, [a.team.id]);
  const { rows: [o] } = await db.query('SELECT id, name, email FROM users WHERE id = $1', [a.team.owner_id]);
  res.json({
    owner: { id: o.id, name: o.name, email: a.level === 'owner' ? o.email : undefined },
    members: rows.filter(m => a.level === 'owner' || m.status === 'active').map(m => ({ id: m.id, status: m.status, userId: m.user_id, name: m.name, email: a.level === 'owner' ? m.email : undefined, createdAt: m.created_at })),
  });
});

teams.post('/:id/invitations', async (req, res) => {
  const a = await access(req.user, Number(req.params.id));
  if (a.level !== 'owner') throw forbidden('Only the team manager can invite people');
  const d = parse(z.object({ email: z.string().trim().toLowerCase().max(120).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address') }), req.body);
  const { rows: [u] } = await db.query('SELECT id, name, role FROM users WHERE lower(email) = $1', [d.email]);
  if (!u) throw notFound('No account with that email. Ask them to sign up first');
  if (u.role === 'scorekeeper') throw conflict('Scorekeeper accounts cannot join teams');
  if (u.id === a.team.owner_id) throw conflict('That person manages this team already');
  await db.tx(async c => {
    const { rows: [ex] } = await c.query('SELECT id, status FROM team_members WHERE team_id = $1 AND user_id = $2', [a.team.id, u.id]);
    if (ex?.status === 'active') throw conflict(`${u.name} is already in this team`);
    if (ex?.status === 'invited') throw conflict(`${u.name} has already been invited`);
    if (ex?.status === 'requested') {
      await c.query(`UPDATE team_members SET status = 'active' WHERE id = $1`, [ex.id]);   // they had asked to join: inviting them accepts it
      await activate(c, a.team.id, u.id);
    } else {
      await c.query(`INSERT INTO team_members (team_id, user_id, status, invited_by) VALUES ($1,$2,'invited',$3)`, [a.team.id, u.id, req.user.id]);
    }
    await notify(c, [u.id], { type: 'team_invitation', title: 'Team invitation', message: `${req.user.name} invited you to join ${a.team.name}.`, link: '/teams' });
  });
  res.status(201).json({ ok: true });
});

teams.post('/:id/join-requests', async (req, res) => {
  if (req.user.role === 'scorekeeper') throw forbidden('Scorekeeper accounts cannot join teams');
  const { rows: [team] } = await db.query('SELECT id, name, owner_id FROM teams WHERE id = $1', [Number(req.params.id)]);
  if (!team) throw notFound('Team');
  if (team.owner_id === req.user.id) throw conflict('You manage this team already');
  await db.tx(async c => {
    const { rows: [ex] } = await c.query('SELECT status FROM team_members WHERE team_id = $1 AND user_id = $2', [team.id, req.user.id]);
    if (ex?.status === 'active') throw conflict('You are already in this team');
    if (ex?.status === 'requested') throw conflict('You already asked to join this team');
    if (ex?.status === 'invited') throw conflict('You have an invitation from this team. Accept it instead.');
    await c.query(`INSERT INTO team_members (team_id, user_id, status) VALUES ($1,$2,'requested')`, [team.id, req.user.id]);
    await notify(c, [team.owner_id], { type: 'team_join_request', title: 'Request to join your team', message: `${req.user.name} wants to join ${team.name}.`, link: `/teams/${team.id}` });
  });
  res.status(201).json({ ok: true });
});

/** A member becomes a player in the team roster (linked to their account). */
async function activate(c, teamId, userId) {
  await c.query(
    `INSERT INTO players (team_id, name, user_id) SELECT $1, u.name, u.id FROM users u
     WHERE u.id = $2 AND NOT EXISTS (SELECT 1 FROM players p WHERE p.team_id = $1 AND p.user_id = $2)`, [teamId, userId]);
}

async function loadMember(req) {
  const { rows: [m] } = await db.query(
    `SELECT m.*, t.name AS team_name, t.owner_id, u.name AS user_name FROM team_members m JOIN teams t ON t.id = m.team_id JOIN users u ON u.id = m.user_id WHERE m.id = $1`, [Number(req.params.id)]);
  if (!m) throw notFound('Membership');
  return m;
}

/** The invited person answers. */
for (const action of ['accept', 'decline']) {
  members.post(`/:id/${action}`, async (req, res) => {
    const m = await loadMember(req);
    if (m.user_id !== req.user.id) throw forbidden('This invitation is not yours');
    if (m.status !== 'invited') throw conflict('This invitation is no longer open');
    await db.tx(async c => {
      if (action === 'accept') { await c.query(`UPDATE team_members SET status = 'active' WHERE id = $1`, [m.id]); await activate(c, m.team_id, m.user_id); }
      else await c.query('DELETE FROM team_members WHERE id = $1', [m.id]);
      await notify(c, [m.owner_id], { type: 'team_invitation_answer', title: action === 'accept' ? 'Invitation accepted' : 'Invitation declined', message: `${m.user_name} ${action === 'accept' ? 'joined' : 'declined to join'} ${m.team_name}.`, link: `/teams/${m.team_id}` });
    });
    res.json({ ok: true });
  });
}

/** The team manager answers a join request. */
for (const action of ['approve', 'reject']) {
  members.post(`/:id/${action}`, async (req, res) => {
    const m = await loadMember(req);
    if (m.owner_id !== req.user.id && !isAdmin(req.user)) throw forbidden('Only the team manager can answer join requests');
    if (m.status !== 'requested') throw conflict('This request is no longer open');
    await db.tx(async c => {
      if (action === 'approve') { await c.query(`UPDATE team_members SET status = 'active' WHERE id = $1`, [m.id]); await activate(c, m.team_id, m.user_id); }
      else await c.query('DELETE FROM team_members WHERE id = $1', [m.id]);
      await notify(c, [m.user_id], { type: action === 'approve' ? 'team_join_approved' : 'team_join_rejected', title: action === 'approve' ? 'You joined a team' : 'Join request declined', message: action === 'approve' ? `You are now part of ${m.team_name}.` : `${m.team_name} did not accept your request.`, link: '/teams' });
    });
    res.json({ ok: true });
  });
}

/** The manager removes a member, or a member leaves, or a pending request / invitation is cancelled. */
members.delete('/:id', async (req, res) => {
  const m = await loadMember(req);
  const manager = m.owner_id === req.user.id || isAdmin(req.user);
  if (!manager && m.user_id !== req.user.id) throw forbidden('You cannot remove this member');
  await db.tx(async c => {
    await c.query('DELETE FROM team_members WHERE id = $1', [m.id]);
    if (m.status === 'active') await c.query('DELETE FROM players WHERE team_id = $1 AND user_id = $2', [m.team_id, m.user_id]);
    if (manager && m.user_id !== req.user.id && m.status === 'active') {
      await notify(c, [m.user_id], { type: 'team_removed', title: 'Removed from a team', message: `You were removed from ${m.team_name}.`, link: '/teams' });
    }
  });
  res.status(204).end();
});

module.exports = { teams, players, members };
