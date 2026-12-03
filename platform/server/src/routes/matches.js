'use strict';
const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { parse, notFound } = require('../errors');
const { requireAuth } = require('../auth');
const matches = require('../services/matches');
const bracket = require('../services/bracket');
const T = require('../services/tournaments');

const r = express.Router();

const score = z.number().int().min(0).max(9999);
const side = z.union([z.literal(1), z.literal(2)]);
const overs = z.string().regex(/^\d{1,3}(\.[0-5])?$/, 'Overs look like 14.2 (14 overs and 2 balls)');
const WICKET_METHODS = ['bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket', 'retired', 'obstructing'];

/** Sport specific live state: cricket (innings, wickets, overs), football / basketball (period, clock). */
const livePatch = z.object({
  period: z.string().regex(/^[a-z0-9_]{1,20}$/, 'Invalid period').optional(),
  innings: z.number().int().min(1).max(4).optional(),
  batting: side.optional(),
  wickets1: z.number().int().min(0).max(10).optional(), wickets2: z.number().int().min(0).max(10).optional(),
  overs1: overs.optional(), overs2: overs.optional(),
  clock: z.object({
    action: z.enum(['start', 'pause', 'reset', 'set']),
    seconds: z.number().int().min(0).max(86400).optional(),
    direction: z.enum(['up', 'down']).optional(),
    limitSeconds: z.number().int().min(0).max(86400).optional(),
  }).optional(),
});

/** A moment on the match timeline: a goal, a wicket (who was out, how, bowled by), a card, a period change... */
const eventSchema = z.object({
  type: z.enum(['goal', 'own_goal', 'card', 'foul', 'substitution', 'timeout', 'wicket', 'four', 'six', 'boundary', 'note', 'period']),
  side: side.optional(),
  label: z.string().trim().max(120).optional(),
  detail: z.record(z.string().max(30), z.union([z.string().max(80), z.number()])).optional(),
  clock: z.string().max(12).optional(),
}).superRefine((e, ctx) => {
  if (e.detail && Object.keys(e.detail).length > 10) ctx.addIssue({ code: 'custom', message: 'Too many details', path: ['detail'] });
  if (e.type === 'wicket' && e.detail?.method !== undefined && !WICKET_METHODS.includes(String(e.detail.method))) {
    ctx.addIssue({ code: 'custom', message: `How out must be one of: ${WICKET_METHODS.join(', ')}`, path: ['detail', 'method'] });
  }
});

const bodySchemas = {
  start: z.object({ live: livePatch.optional() }),
  pause: z.object({}),
  resume: z.object({}),
  reopen: z.object({}),
  restore: z.object({}),
  score: z.object({ score1: score, score2: score, note: z.string().trim().max(200).optional(), live: livePatch.optional(), event: eventSchema.optional() }),
  live: z.object({ live: livePatch, event: eventSchema.optional() }),
  event: z.object({ event: eventSchema }),
  complete: z.object({ score1: score.optional(), score2: score.optional(), winner: side.optional(), note: z.string().trim().max(200).optional() }),
  schedule: z.object({ scheduledAt: z.string().max(40).nullable().optional(), venue: z.string().max(100).nullable().optional(), details: z.string().max(1000).nullable().optional() }),
  assign: z.object({ scorekeeperId: z.number().int().positive().nullable() }),
  cancel: z.object({ reason: z.string().trim().min(1, 'Please give a reason').max(200) }),
};

/** One match with its timeline and score history. Visible whenever its tournament is. */
r.get('/:id', async (req, res) => {
  const { rows: [m] } = await db.query(
    'SELECT m.*, su.name AS scorekeeper_name FROM matches m LEFT JOIN users su ON su.id = m.scorekeeper_id WHERE m.id = $1', [Number(req.params.id)]);
  if (!m) throw notFound('Match');
  const t = await T.getVisible(m.tournament_id, req.user);
  const pmap = await bracket.loadParticipants(db, t.id);
  res.json({
    match: bracket.matchOut(m, pmap, { tournamentName: t.name, tournamentSlug: t.slug, sport: t.sport }),
    timeline: await matches.timeline(m.id),
    history: await matches.history(m.id),
  });
});

/** Actions: start | score | live | event | pause | resume | complete | reopen | schedule | assign | cancel | restore */
r.post('/:id/:action', requireAuth, async (req, res) => {
  const action = req.params.action;
  const schema = bodySchemas[action];
  if (!schema) throw notFound('Action');
  const body = parse(schema, req.body);
  const match = await matches.act(Number(req.params.id), req.user, action, body);
  res.json({ match });
});

module.exports = r;
