'use strict';
/** Everything here works without an account: it is what the shareable public tournament page uses. */
const express = require('express');
const db = require('../db');
const T = require('../services/tournaments');
const bracket = require('../services/bracket');
const participants = require('../services/participants');

const r = express.Router();

r.get('/tournaments', async (req, res) => {
  const { status, sport, q } = req.query;
  const list = await T.list({ user: null, scope: 'public', status, sport, q: q ? String(q).slice(0, 80) : undefined });
  res.json({ tournaments: list.map(t => ({ ...t, canManage: false })) });
});

/** The whole public page in one request: tournament, teams, bracket, matches, champion and stats. */
r.get('/tournaments/:slug', async (req, res) => {
  const t = await T.getVisible(req.params.slug, null);        // user = null: private tournaments are hidden even from the owner here
  const [parts, matches, stats] = await Promise.all([participants.list(t.id), t.has_bracket ? bracket.listMatches(db, t.id) : [], bracket.stats(t.id)]);
  const champion = t.champion_participant_id ? parts.find(p => p.id === t.champion_participant_id) || null : null;
  res.json({
    tournament: T.out(t, null),
    participants: parts.map(({ registeredBy, ...p }) => p),
    matches,
    champion: champion && { id: champion.id, name: champion.name, logoUrl: champion.logoUrl, players: champion.players },
    stats,
  });
});

/** Matches being played right now across every public tournament. */
r.get('/live', async (_req, res) => {
  res.json({ matches: await bracket.matchesAcross(`m.status IN ('live','paused') AND t.is_public = true`, [], { order: 'm.started_at DESC NULLS LAST', limit: 40 }) });
});

/** Scheduled matches that have not started yet, soonest first. */
r.get('/upcoming', async (_req, res) => {
  res.json({
    matches: await bracket.matchesAcross(
      `m.status = 'upcoming' AND NOT m.is_bye AND m.p1_id IS NOT NULL AND m.p2_id IS NOT NULL AND m.scheduled_at IS NOT NULL AND t.is_public = true`,
      [], { order: 'm.scheduled_at', limit: 30 }),
  });
});

module.exports = r;
