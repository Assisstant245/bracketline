'use strict';
const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { parse, bad, conflict, forbidden, notFound } = require('../errors');
const { requireAuth, requireRole } = require('../auth');
const { assertManage, canManage, slugify, logActivity, camel } = require('../services/util');
const T = require('../services/tournaments');
const bracket = require('../services/bracket');
const participants = require('../services/participants');
const registrations = require('../services/registrations');
const { notify } = require('../services/notify');
const realtime = require('../realtime');

const r = express.Router();

const SPORTS = ['football', 'cricket', 'basketball', 'volleyball', 'tennis', 'badminton', 'table_tennis', 'pubg', 'valorant', 'cs2', 'dota2', 'custom'];
const STATUSES = ['draft', 'registration_open', 'registration_closed', 'upcoming', 'ongoing', 'completed', 'cancelled'];
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD').nullable();
const deadline = z.string().regex(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/, 'Enter a valid date and time').nullable();
const url = z.string().max(300).nullable();

const fields = z.object({
  name: z.string().trim().min(3, 'Name must be at least 3 characters').max(100),
  description: z.string().trim().max(2000),
  sport: z.enum(SPORTS),
  customGame: z.string().trim().max(60).nullable(),
  organizationName: z.string().trim().max(100).nullable(),
  venue: z.string().trim().max(150).nullable(),
  rules: z.string().trim().max(4000),
  logoUrl: url, bannerUrl: url,
  format: z.enum(['single', 'double']),
  grandFinalReset: z.boolean(),
  participantType: z.enum(['team', 'individual']),
  startDate: date, endDate: date, registrationDeadline: deadline,
  status: z.enum(STATUSES),
  maxParticipants: z.number().int().min(2, 'At least 2').max(128, 'At most 128'),
  minPlayers: z.number().int().min(0).max(100),
  maxPlayers: z.number().int().min(1, 'At least 1').max(100),
  registrationType: z.enum(['organizer', 'participant', 'both']),
  allowMultiTeamPlayers: z.boolean(),
  scoringLabel: z.string().trim().max(30).nullable(),
  isPublic: z.boolean(),
});
const createSchema = fields.partial().required({ name: true, sport: true, format: true, maxParticipants: true });
const updateSchema = fields.partial();

const COLS = {
  name: 'name', description: 'description', sport: 'sport', customGame: 'custom_game', organizationName: 'organization_name', venue: 'venue', rules: 'rules',
  logoUrl: 'logo_url', bannerUrl: 'banner_url', format: 'format', grandFinalReset: 'grand_final_reset', participantType: 'participant_type',
  startDate: 'start_date', endDate: 'end_date', registrationDeadline: 'registration_deadline', status: 'status', maxParticipants: 'max_participants',
  minPlayers: 'min_players', maxPlayers: 'max_players', registrationType: 'registration_type', allowMultiTeamPlayers: 'allow_multi_team_players',
  scoringLabel: 'scoring_label', isPublic: 'is_public',
};
/** Statuses an organizer can pick by hand. "ongoing" and "completed" follow the bracket. */
const MANUAL = ['draft', 'registration_open', 'registration_closed', 'upcoming', 'cancelled'];

function crossCheck(d, current = {}) {
  const sport = d.sport ?? current.sport;
  const custom = d.customGame !== undefined ? d.customGame : current.custom_game;
  if (sport === 'custom' && !(custom && custom.trim())) throw bad('Please check the highlighted fields', { customGame: 'Enter the name of the game' });
  const start = d.startDate !== undefined ? d.startDate : current.start_date;
  const end = d.endDate !== undefined ? d.endDate : current.end_date;
  if (start && end && end < start) throw bad('Please check the highlighted fields', { endDate: 'End date cannot be before the start date' });
  const min = d.minPlayers ?? current.min_players ?? 0, max = d.maxPlayers ?? current.max_players ?? 30;
  if (min > max) throw bad('Please check the highlighted fields', { minPlayers: 'Cannot be more than the maximum players per team' });
}

async function uniqueSlug(name) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const slug = slugify(name, attempt);
    const { rows } = await db.query('SELECT 1 FROM tournaments WHERE slug = $1', [slug]);
    if (!rows.length) return slug;
  }
  return slugify(name, 99) + Date.now().toString(36);
}

/* ----- list / create ----- */

r.get('/', async (req, res) => {
  const { scope, status, sport, q } = req.query;
  if (['mine', 'registered', 'scoring'].includes(scope) && !req.user) throw bad('Please log in');
  res.json({ tournaments: await T.list({ user: req.user, scope, status, sport, q: q ? String(q).slice(0, 80) : undefined }) });
});

r.post('/', requireRole('organizer', 'admin'), async (req, res) => {
  const d = parse(createSchema, req.body);
  crossCheck(d);
  const status = d.status ?? 'draft';
  if (!MANUAL.includes(status)) throw bad('Please check the highlighted fields', { status: 'A tournament becomes ongoing when its bracket is generated' });
  const individual = d.participantType === 'individual';
  const { rows: [t] } = await db.query(
    `INSERT INTO tournaments (slug, organizer_id, name, description, sport, custom_game, organization_name, venue, rules, logo_url, banner_url, format,
       grand_final_reset, participant_type, start_date, end_date, registration_deadline, status, max_participants, min_players, max_players,
       registration_type, allow_multi_team_players, scoring_label, is_public)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25) RETURNING id`,
    [await uniqueSlug(d.name), req.user.id, d.name, d.description ?? '', d.sport, d.sport === 'custom' ? d.customGame : null,
      d.organizationName ?? req.user.organization ?? null, d.venue ?? null, d.rules ?? '', d.logoUrl ?? null, d.bannerUrl ?? null, d.format,
      d.grandFinalReset ?? false, d.participantType ?? 'team', d.startDate ?? null, d.endDate ?? null, d.registrationDeadline ?? null, status,
      d.maxParticipants, individual ? 1 : (d.minPlayers ?? 0), individual ? 1 : (d.maxPlayers ?? 30), d.registrationType ?? 'both',
      d.allowMultiTeamPlayers ?? false, d.scoringLabel ?? null, d.isPublic ?? true]);
  await logActivity(db, t.id, req.user.id, 'tournament', `Tournament created: ${d.name}`);
  res.status(201).json({ tournament: T.out(await T.get(t.id), req.user) });
});

/* ----- one tournament ----- */

r.get('/:id', async (req, res) => {
  res.json({ tournament: T.out(await T.getVisible(req.params.id, req.user), req.user) });
});

r.put('/:id', requireAuth, async (req, res) => {
  const t = await T.get(req.params.id);
  assertManage(req.user, t);
  const d = parse(updateSchema, req.body);
  crossCheck(d, t);
  if (t.has_bracket) {
    for (const [k, col] of [['format', 'format'], ['grandFinalReset', 'grand_final_reset'], ['participantType', 'participant_type']]) {
      if (d[k] !== undefined && d[k] !== t[col]) throw conflict('The format cannot be changed after the bracket is generated. Reset the bracket first.');
    }
  }
  let statusSql = null;
  if (d.status !== undefined && d.status !== t.status) {
    if (!MANUAL.includes(d.status) && !(t.status === 'cancelled' && t.has_bracket && d.status === 'ongoing')) {
      throw bad('Please check the highlighted fields', { status: 'The status becomes ongoing / completed automatically as the bracket is played' });
    }
    if (t.status === 'completed') throw conflict('A completed tournament cannot change status. Re-open its final match first.');
    if (t.has_bracket && d.status !== 'cancelled' && !(t.status === 'cancelled' && d.status === 'ongoing')) throw conflict('Once the bracket exists the status follows it (you can only cancel the tournament).');
    // un-cancelling a tournament that has a bracket resumes it (or completes it if it already has a champion)
    statusSql = t.status === 'cancelled' && t.has_bracket ? (t.champion_participant_id ? 'completed' : 'ongoing') : d.status;
  }
  if (d.maxParticipants !== undefined && d.maxParticipants < t.participant_count) {
    throw bad('Please check the highlighted fields', { maxParticipants: `Already ${t.participant_count} approved` });
  }
  const sets = [], p = [t.id];
  for (const [k, col] of Object.entries(COLS)) {
    if (d[k] === undefined) continue;
    if (k === 'status') { if (statusSql === null) continue; p.push(statusSql); sets.push('status = $' + p.length); continue; }
    if (k === 'minPlayers' || k === 'maxPlayers') { p.push(d.participantType === 'individual' || (d.participantType ?? t.participant_type) === 'individual' ? 1 : d[k]); sets.push(`${col} = $${p.length}`); continue; }
    p.push(k === 'customGame' && (d.sport ?? t.sport) !== 'custom' ? null : d[k]);
    sets.push(`${col} = $${p.length}`);
  }
  if (sets.length) {
    await db.query(`UPDATE tournaments SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, p);
    await logActivity(db, t.id, req.user.id, 'tournament', statusSql ? `Status changed to ${statusSql.replace('_', ' ')}` : 'Tournament details updated');
  }
  const fresh = await T.get(t.id);
  if (statusSql === 'cancelled') {
    const { rows } = await db.query(`SELECT DISTINCT u FROM (SELECT tm.owner_id AS u FROM tournament_registrations r JOIN teams tm ON tm.id = r.team_id WHERE r.tournament_id = $1 AND r.status IN ('pending','approved','waitlisted')) x`, [t.id]);
    await notify(db, rows.map(x => x.u), { type: 'tournament_cancelled', title: 'Tournament cancelled', message: `${t.name} was cancelled by the organizer.`, link: `/tournaments/${t.slug}`, tournamentId: t.id });
  }
  realtime.emit(fresh, 'tournament:update', { reason: 'details' });
  res.json({ tournament: T.out(fresh, req.user) });
});

r.delete('/:id', requireAuth, async (req, res) => {
  const t = await T.get(req.params.id);
  assertManage(req.user, t);
  await db.query('DELETE FROM tournaments WHERE id = $1', [t.id]);
  realtime.emit(t, 'tournament:update', { reason: 'deleted' });
  res.status(204).end();
});

/* ----- approved participants + direct registration by the organizer ----- */

const playerSchema = z.object({
  name: z.string().trim().min(1, 'Player name is required').max(60),
  inGameName: z.string().trim().max(40).nullable().optional(),
  role: z.string().trim().max(40).nullable().optional(),
  jerseyNumber: z.number().int().min(0).max(999).nullable().optional(),
  isCaptain: z.boolean().optional(),
});
const teamPayload = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
  logoUrl: z.string().max(300).nullable().optional(),
  description: z.string().trim().max(500).optional(),
  players: z.array(playerSchema).max(100).optional(),
});
const registerSchema = z.object({ teamId: z.number().int().positive().optional(), team: teamPayload.optional() })
  .refine(v => v.teamId || v.team, { message: 'Choose an existing team or enter a new one' });

r.get('/:id/participants', async (req, res) => {
  const t = await T.getVisible(req.params.id, req.user);
  res.json({ participants: await participants.list(t.id) });
});

r.post('/:id/participants', requireAuth, async (req, res) => {
  const t = await T.getVisible(req.params.id, req.user);
  const d = parse(registerSchema, req.body);
  const id = await registrations.direct(t.id, req.user, d);
  res.status(201).json({ id, participants: await participants.list(t.id) });
});

r.put('/:id/seeds', requireAuth, async (req, res) => {
  const t = await T.get(req.params.id);
  const d = parse(z.object({ order: z.array(z.number().int()).max(128) }), req.body);
  await participants.setSeeds(t.id, req.user, d.order);
  res.json({ participants: await participants.list(t.id) });
});

r.delete('/:id/participants/:pid', requireAuth, async (req, res) => {
  const t = await T.get(req.params.id);
  await participants.remove(t.id, Number(req.params.pid), req.user);
  res.json({ participants: await participants.list(t.id) });
});

/* ----- registration requests (the approval workflow) ----- */

r.get('/:id/registrations', requireAuth, async (req, res) => {
  const t = await T.getVisible(req.params.id, req.user);
  const status = ['pending', 'approved', 'rejected', 'waitlisted', 'withdrawn'].includes(req.query.status) ? req.query.status : undefined;
  const out = { registrations: await registrations.list(t, req.user, status) };
  if (canManage(req.user, t)) out.counts = await registrations.counts(t.id);
  res.json(out);
});

/** A participant sends one of the teams they manage for approval. */
r.post('/:id/registrations', requireAuth, async (req, res) => {
  const t = await T.getVisible(req.params.id, req.user);
  const d = parse(z.object({ teamId: z.number().int().positive() }), req.body);
  const id = await registrations.submit(t.id, req.user, d.teamId);
  res.status(201).json({ id, registrations: await registrations.list(t, req.user) });
});

/* ----- scorekeepers (assigned by the organizer) ----- */

r.get('/:id/scorekeepers', requireAuth, async (req, res) => {
  const t = await T.get(req.params.id);
  assertManage(req.user, t);
  const { rows } = await db.query(
    `SELECT u.id, u.name, u.email, s.created_at,
       (SELECT COUNT(*) FROM matches m WHERE m.tournament_id = s.tournament_id AND m.scorekeeper_id = u.id) AS matches
     FROM scorekeeper_assignments s JOIN users u ON u.id = s.user_id WHERE s.tournament_id = $1 ORDER BY u.name`, [t.id]);
  res.json({ scorekeepers: rows.map(x => ({ id: x.id, name: x.name, email: x.email, matches: x.matches, createdAt: x.created_at })) });
});

r.post('/:id/scorekeepers', requireAuth, async (req, res) => {
  const t = await T.get(req.params.id);
  assertManage(req.user, t);
  const d = parse(z.object({ email: z.string().trim().toLowerCase().max(120).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address') }), req.body);
  const { rows: [u] } = await db.query('SELECT id, name, email, role FROM users WHERE lower(email) = $1', [d.email]);
  if (!u) throw notFound('No account with that email. Ask the scorekeeper to sign up first');
  if (u.role !== 'scorekeeper') throw conflict(`${u.name} does not have a scorekeeper account. Ask them to register as a scorekeeper.`);
  await db.tx(async c => {
    const ins = await c.query('INSERT INTO scorekeeper_assignments (tournament_id, user_id, assigned_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id', [t.id, u.id, req.user.id]);
    if (!ins.rows.length) throw conflict(`${u.name} is already a scorekeeper for this tournament`);
    await logActivity(c, t.id, req.user.id, 'scorekeeper', `${u.name} was added as a scorekeeper`);
    await notify(c, [u.id], { type: 'scorekeeper_added', title: 'You are a scorekeeper', message: `You can now score matches in ${t.name} when the organizer assigns them to you.`, link: '/dashboard', tournamentId: t.id });
  });
  res.status(201).json({ scorekeeper: { id: u.id, name: u.name, email: u.email } });
});

r.delete('/:id/scorekeepers/:userId', requireAuth, async (req, res) => {
  const t = await T.get(req.params.id);
  assertManage(req.user, t);
  await db.tx(async c => {
    await c.query('DELETE FROM scorekeeper_assignments WHERE tournament_id = $1 AND user_id = $2', [t.id, Number(req.params.userId)]);
    await c.query('UPDATE matches SET scorekeeper_id = NULL WHERE tournament_id = $1 AND scorekeeper_id = $2 AND status <> \'completed\'', [t.id, Number(req.params.userId)]);
  });
  res.status(204).end();
});

/* ----- bracket & matches ----- */

r.get('/:id/bracket', async (req, res) => {
  const t = await T.getVisible(req.params.id, req.user);
  res.json({
    format: t.format, grandFinalReset: t.grand_final_reset, hasBracket: t.has_bracket,
    championParticipantId: t.champion_participant_id, championName: t.champion_name,
    matches: t.has_bracket ? await bracket.listMatches(db, t.id) : [],
  });
});

r.post('/:id/bracket', requireAuth, async (req, res) => {
  const t = await T.get(req.params.id);
  assertManage(req.user, t);
  if (t.status === 'cancelled') throw conflict('This tournament was cancelled');   // a completed one can still be reset with force
  const out = await bracket.generate(t.id, req.user, { force: req.body?.force === true });
  res.status(201).json({ ...out, tournament: T.out(await T.get(t.id), req.user), matches: await bracket.listMatches(db, t.id) });
});

r.delete('/:id/bracket', requireAuth, async (req, res) => {
  const t = await T.get(req.params.id);
  assertManage(req.user, t);
  await bracket.reset(t.id, req.user);
  res.json({ tournament: T.out(await T.get(t.id), req.user) });
});

r.get('/:id/matches', async (req, res) => {
  const t = await T.getVisible(req.params.id, req.user);
  const { status, round, side } = req.query;
  res.json({ matches: await bracket.listMatches(db, t.id, { status, round, side }) });
});

r.get('/:id/stats', async (req, res) => {
  const t = await T.getVisible(req.params.id, req.user);
  res.json({ stats: await bracket.stats(t.id) });
});

r.get('/:id/activity', requireAuth, async (req, res) => {
  const t = await T.get(req.params.id);
  assertManage(req.user, t);
  const { rows } = await db.query(
    `SELECT a.id, a.type, a.message, a.created_at, u.name AS user_name FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
     WHERE a.tournament_id = $1 ORDER BY a.id DESC LIMIT 50`, [t.id]);
  res.json({ activity: camel(rows) });
});

module.exports = r;
module.exports.SPORTS = SPORTS;
