'use strict';
const express = require('express');
const db = require('../db');
const { requireAuth } = require('../auth');
const bracket = require('../services/bracket');
const registrations = require('../services/registrations');
const T = require('../services/tournaments');
const { out: notificationOut } = require('../services/notify');
const { camel, isAdmin } = require('../services/util');

const r = express.Router();
r.use(requireAuth);

const PLAYABLE = `NOT m.is_bye AND m.p1_id IS NOT NULL AND m.p2_id IS NOT NULL`;

/** Organizer / admin: numbers across their tournaments. Participant: their teams and registrations. Scorekeeper: assigned matches. */
r.get('/', async (req, res) => {
  const u = req.user;
  if (u.role === 'participant') return res.json(await participantDashboard(u));
  if (u.role === 'scorekeeper') return res.json(await scorekeeperDashboard(u));

  const all = isAdmin(u);
  const scopeT = all ? 'TRUE' : 't.organizer_id = $1';
  const p = all ? [] : [u.id];
  const { rows: [totals] } = await db.query(
    `SELECT COUNT(*) AS total,
            COUNT(*) FILTER (WHERE t.status = 'ongoing') AS active,
            COUNT(*) FILTER (WHERE t.status = 'completed') AS completed,
            COUNT(*) FILTER (WHERE t.status IN ('draft','registration_open','registration_closed','upcoming')) AS upcoming
     FROM tournaments t WHERE ${scopeT}`, p);
  const { rows: [reg] } = await db.query(
    `SELECT COUNT(*) FILTER (WHERE r.status = 'pending') AS pending, COUNT(*) FILTER (WHERE r.status = 'approved') AS approved
     FROM tournament_registrations r JOIN tournaments t ON t.id = r.tournament_id WHERE ${scopeT}`, p);
  const { rows: [pl] } = await db.query(
    `SELECT COUNT(*) AS n FROM players pl JOIN tournament_participants tp ON tp.team_id = pl.team_id JOIN tournaments t ON t.id = tp.tournament_id WHERE ${scopeT}`, p);
  const { rows: [mc] } = await db.query(
    `SELECT COUNT(*) FILTER (WHERE m.status = 'upcoming' AND ${PLAYABLE}) AS upcoming, COUNT(*) FILTER (WHERE m.status IN ('live','paused')) AS live
     FROM matches m JOIN tournaments t ON t.id = m.tournament_id WHERE ${scopeT}`, p);
  const upcomingMatches = await bracket.matchesAcross(`${scopeT} AND m.status = 'upcoming' AND ${PLAYABLE}`, p,
    { order: '(m.scheduled_at IS NULL), m.scheduled_at, m.id', limit: 8 });
  const liveMatches = await bracket.matchesAcross(`${scopeT} AND m.status IN ('live','paused')`, p, { order: 'm.started_at DESC NULLS LAST', limit: 12 });
  const { rows: activity } = await db.query(
    `SELECT a.id, a.type, a.message, a.created_at, t.name AS tournament_name, t.slug AS tournament_slug, u.name AS user_name
     FROM activity_log a JOIN tournaments t ON t.id = a.tournament_id LEFT JOIN users u ON u.id = a.user_id
     WHERE ${scopeT} ORDER BY a.id DESC LIMIT 12`, p);
  const { rows: pending } = await db.query(
    `SELECT r.id, r.created_at, tm.name AS team_name, t.id AS tournament_id, t.name AS tournament_name
     FROM tournament_registrations r JOIN tournaments t ON t.id = r.tournament_id JOIN teams tm ON tm.id = r.team_id
     WHERE ${scopeT} AND r.status = 'pending' ORDER BY r.created_at LIMIT 6`, p);
  res.json({
    role: u.role,
    totals: { tournaments: totals.total, active: totals.active, completed: totals.completed, upcoming: totals.upcoming, teams: reg.approved,
      pendingRegistrations: reg.pending, players: pl.n, upcomingMatches: mc.upcoming, liveMatches: mc.live },
    upcomingMatches, liveMatches, recentActivity: camel(activity), pendingRegistrations: camel(pending),
    recentTournaments: await T.list({ user: u, scope: 'mine', limit: 5 }),
  });
});

const MY_TEAM_MATCH = `(m.p1_id = ANY($1::int[]) OR m.p2_id = ANY($1::int[]))`;

async function participantDashboard(u) {
  const { rows: myTeams } = await db.query(
    `SELECT t.id, t.name, t.logo_url, (t.owner_id = $1) AS owner, (SELECT COUNT(*) FROM players p WHERE p.team_id = t.id) AS players
     FROM teams t WHERE t.owner_id = $1 OR t.id IN (SELECT team_id FROM team_members WHERE user_id = $1 AND status = 'active') ORDER BY t.name`, [u.id]);
  const regs = await registrations.mine(u);
  const teamIds = myTeams.map(t => t.id);
  const { rows: tps } = teamIds.length ? await db.query('SELECT id FROM tournament_participants WHERE team_id = ANY($1::int[])', [teamIds]) : { rows: [] };
  const ids = tps.length ? tps.map(x => x.id) : [0];
  const upcomingMatches = await bracket.matchesAcross(`${MY_TEAM_MATCH} AND m.status = 'upcoming' AND ${PLAYABLE}`, [ids], { order: '(m.scheduled_at IS NULL), m.scheduled_at, m.id', limit: 10 });
  const liveMatches = await bracket.matchesAcross(`${MY_TEAM_MATCH} AND m.status IN ('live','paused')`, [ids], { limit: 10 });
  const recentResults = await bracket.matchesAcross(`${MY_TEAM_MATCH} AND m.status = 'completed' AND NOT m.is_bye`, [ids], { order: 'm.completed_at DESC NULLS LAST', limit: 8 });
  const { rows: notes } = await db.query('SELECT * FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 6', [u.id]);
  const { rows: [unread] } = await db.query('SELECT COUNT(*) AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [u.id]);
  const { rows: [inv] } = await db.query(`SELECT COUNT(*) AS n FROM team_members WHERE user_id = $1 AND status = 'invited'`, [u.id]);
  const { rows: [req] } = await db.query('SELECT status FROM organizer_requests WHERE user_id = $1 ORDER BY id DESC LIMIT 1', [u.id]);
  return {
    role: 'participant',
    myTeams: myTeams.map(t => ({ id: t.id, name: t.name, logoUrl: t.logo_url, owner: t.owner, players: t.players })),
    registrations: regs, upcomingMatches, liveMatches, recentResults,
    notifications: notes.map(notificationOut), unreadNotifications: unread.n, pendingInvitations: inv.n,
    organizerRequestStatus: req?.status || null,
    openTournaments: await T.list({ user: u, scope: 'public', status: 'registration_open', limit: 6 }),
  };
}

async function scorekeeperDashboard(u) {
  const mine = `m.scorekeeper_id = $1`;
  const p = [u.id];
  const assigned = await bracket.matchesAcross(`${mine} AND m.status IN ('upcoming','live','paused','completed') AND NOT m.is_bye`, p, { order: '(m.scheduled_at IS NULL), m.scheduled_at, m.id', limit: 100 });
  const { rows: tournaments } = await db.query(
    `SELECT t.id, t.name, t.slug, t.sport, t.status FROM scorekeeper_assignments s JOIN tournaments t ON t.id = s.tournament_id WHERE s.user_id = $1 ORDER BY t.name`, [u.id]);
  const { rows: notes } = await db.query('SELECT * FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 6', [u.id]);
  const { rows: [unread] } = await db.query('SELECT COUNT(*) AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [u.id]);
  return {
    role: 'scorekeeper',
    liveMatches: assigned.filter(m => m.status === 'live' || m.status === 'paused'),
    upcomingMatches: assigned.filter(m => m.status === 'upcoming' && m.p1?.id && m.p2?.id),
    completedMatches: assigned.filter(m => m.status === 'completed').reverse().slice(0, 20),
    tournaments, totals: { assigned: assigned.length, live: assigned.filter(m => m.status === 'live' || m.status === 'paused').length, completed: assigned.filter(m => m.status === 'completed').length },
    notifications: notes.map(notificationOut), unreadNotifications: unread.n,
  };
}

module.exports = r;
