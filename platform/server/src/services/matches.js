'use strict';
/**
 * Match actions.
 *   organizer or the scorekeeper assigned to the match:  start, score, pause, resume, complete, live, event
 *   organizer only:                                       schedule, assign, cancel, restore, reopen
 * Live state is sport specific and kept in matches.live (cricket: innings / wickets / overs, football and basketball:
 * period and a server-side clock). Every score change is kept in score_history, every notable moment in match_events.
 */
const db = require('../db');
const engine = require('../engine/bracket');
const { bad, conflict, forbidden, notFound } = require('../errors');
const { canManage, logActivity } = require('./util');
const bracket = require('./bracket');
const { notify, teamUsers } = require('./notify');
const realtime = require('../realtime');

const { isReal } = engine;
const MAX_SCORE = 9999;
const SCORER_ACTIONS = new Set(['start', 'score', 'pause', 'resume', 'complete', 'live', 'event']);

const int = (v, name) => {
  if (!Number.isInteger(v) || v < 0 || v > MAX_SCORE) throw bad(`${name} must be a whole number between 0 and ${MAX_SCORE}`);
  return v;
};

/* ---------- live state ---------- */

const elapsed = c => Math.floor((c.baseSeconds || 0) + (c.running && c.startedAt ? (Date.now() - new Date(c.startedAt).getTime()) / 1000 : 0));
const fmtClock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const PERIOD = { halftime: 'Half time', ot: 'Overtime', full_time: 'Full time', final: 'Final' };
const periodLabel = p => PERIOD[p] || (/^q\d$/.test(p) ? `Quarter ${p[1]}` : p.replace(/_/g, ' ').replace(/^./, ch => ch.toUpperCase()));

/** "12:34" for timed sports, "14.2 ov" for cricket: stamped on timeline events. */
function timelineClock(live) {
  if (live.clock) { const s = elapsed(live.clock); return fmtClock(live.clock.direction === 'down' ? Math.max(0, (live.clock.limitSeconds || 0) - s) : s); }
  if (live.overs && live.batting) { const o = live.overs[live.batting - 1]; if (o && o !== '0') return `${o} ov`; }
  return null;
}

function setClock(live, a) {
  const c = { running: false, baseSeconds: 0, startedAt: null, direction: 'up', limitSeconds: 0, ...(live.clock || {}) };
  if (a.direction) c.direction = a.direction;
  if (a.limitSeconds !== undefined) c.limitSeconds = a.limitSeconds;
  if (a.action === 'start') { if (!c.running) { c.running = true; c.startedAt = new Date().toISOString(); } }
  else if (a.action === 'pause') { if (c.running) { c.baseSeconds = elapsed(c); c.running = false; c.startedAt = null; } }
  else if (a.action === 'reset') { c.baseSeconds = 0; c.running = false; c.startedAt = null; }
  else if (a.action === 'set') { c.baseSeconds = a.seconds ?? 0; c.running = false; c.startedAt = null; }
  live.clock = c;
}

/** Merges a validated patch into the match's live state; returns the period label when the period changed. */
function applyLive(m, patch) {
  const live = { ...(m.live || {}) };
  let periodChanged = null;
  if (patch.period !== undefined && patch.period !== live.period) { live.period = patch.period; periodChanged = periodLabel(patch.period); }
  if (patch.innings !== undefined) live.innings = patch.innings;
  if (patch.batting !== undefined) live.batting = patch.batting;
  if (patch.wickets1 !== undefined || patch.wickets2 !== undefined) {
    const w = [...(live.wickets || [0, 0])];
    if (patch.wickets1 !== undefined) w[0] = patch.wickets1;
    if (patch.wickets2 !== undefined) w[1] = patch.wickets2;
    live.wickets = w;
  }
  if (patch.overs1 !== undefined || patch.overs2 !== undefined) {
    const o = [...(live.overs || ['0', '0'])];
    if (patch.overs1 !== undefined) o[0] = patch.overs1;
    if (patch.overs2 !== undefined) o[1] = patch.overs2;
    live.overs = o;
  }
  if (patch.clock) setClock(live, patch.clock);
  m.live = live;
  return periodChanged;
}

async function addEvent(c, m, user, e) {
  await c.query('INSERT INTO match_events (match_id, user_id, type, side, label, detail, clock) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)',
    [m._id, user?.id || null, e.type, e.side || null, e.label || null, JSON.stringify(e.detail || {}), e.clock || timelineClock(m.live || {})]);
}

/* ---------- the action handler ---------- */

async function act(matchId, user, action, body = {}) {
  const events = [];
  const result = await db.tx(async c => {
    const { rows: [mrow] } = await c.query('SELECT tournament_id FROM matches WHERE id = $1', [matchId]);
    if (!mrow) throw notFound('Match');
    // one writer at a time per tournament keeps bracket progression consistent
    const { rows: [t] } = await c.query('SELECT * FROM tournaments WHERE id = $1 FOR UPDATE', [mrow.tournament_id]);

    const ms = await bracket.loadMatches(c, t);
    const m = ms.find(x => x._id === matchId);
    const pmap = await bracket.loadParticipants(c, t.id);

    // authorization: organizers do everything, a scorekeeper only scores the matches assigned to them
    const manager = canManage(user, t);
    const scorer = user.role === 'scorekeeper' && m.scorekeeperId === user.id;
    if (SCORER_ACTIONS.has(action)) {
      if (!manager && !scorer) throw forbidden('Only the organizer or the scorekeeper assigned to this match can do that');
    } else if (!manager) throw forbidden('Only the organizer of this tournament can do that');
    if (t.status === 'cancelled') throw conflict('This tournament was cancelled');

    const nm = id => pmap.get(id)?.name || 'TBD';
    const names = () => `${nm(m.p1)} vs ${nm(m.p2)}`;
    const bothKnown = isReal(m.p1) && isReal(m.p2);
    const manualCancel = m.status === 'cancelled' && !!m.cancelReason;
    if (m.isBye) throw conflict('This match is not played (bye)');
    if (m.status === 'cancelled' && !(manualCancel && (action === 'restore' || action === 'complete' || action === 'assign' || action === 'schedule'))) {
      throw conflict(manualCancel ? 'This match was cancelled. Restore it, or declare a winner.' : 'This match is not needed (the grand final was decided)');
    }
    const history = (event, note) => c.query(
      'INSERT INTO score_history (match_id, user_id, event, score1, score2, note) VALUES ($1,$2,$3,$4,$5,$6)', [m._id, user.id, event, m.score1, m.score2, note || null]);
    const audience = async (extra = []) => [...await teamUsers(c, [pmap.get(m.p1)?.teamId, pmap.get(m.p2)?.teamId]), ...extra];
    const now = new Date();
    const link = `/tournaments/${t.slug}`;
    let log = null, logType = 'match';
    const logEvent = e => addEvent(c, m, user, e);

    switch (action) {
      case 'start':
        if (!bothKnown) throw conflict('Both participants must be known before the match can start');
        if (m.status !== 'upcoming') throw conflict('This match has already started');
        m.status = 'live'; m.startedAt = now;
        if (body.live) applyLive(m, body.live);
        await history('start');
        await logEvent({ type: 'period', label: 'Match started', clock: '0:00' });
        log = `Match started: ${names()}`;
        await notify(c, await audience([m.scorekeeperId]), { type: 'match_starting', title: 'Match starting', message: `${names()} is starting now.`, link, tournamentId: t.id });
        break;

      case 'score': {
        if (m.status !== 'live' && m.status !== 'paused') throw conflict('Start the match before updating the score');
        m.score1 = int(body.score1, 'Score 1'); m.score2 = int(body.score2, 'Score 2');
        const period = body.live ? applyLive(m, body.live) : null;
        await history('score', body.note);
        if (period) await logEvent({ type: 'period', label: period });
        if (body.event) await logEvent(body.event);
        break;
      }

      case 'live': {
        if (m.status !== 'live' && m.status !== 'paused') throw conflict('Start the match before changing its live state');
        const period = applyLive(m, body.live || {});
        if (period) await logEvent({ type: 'period', label: period });
        if (body.event) await logEvent(body.event);
        break;
      }

      case 'event':
        if (m.status !== 'live' && m.status !== 'paused') throw conflict('Start the match before adding timeline events');
        await logEvent(body.event);
        break;

      case 'pause':
        if (m.status !== 'live') throw conflict('Only a live match can be paused');
        m.status = 'paused';
        if (m.live?.clock?.running) { applyLive(m, { clock: { action: 'pause' } }); m.live = { ...m.live, clock: { ...m.live.clock, resumeOnResume: true } }; }
        await history('pause');
        break;

      case 'resume':
        if (m.status !== 'paused') throw conflict('Only a paused match can be resumed');
        m.status = 'live';
        if (m.live?.clock?.resumeOnResume) { const { resumeOnResume, ...clock } = m.live.clock; m.live = { ...m.live, clock }; applyLive(m, { clock: { action: 'start' } }); }
        await history('resume');
        break;

      case 'complete': {
        if (!bothKnown) throw conflict('Both participants must be known before a result can be entered');
        if (body.score1 !== undefined) m.score1 = int(body.score1, 'Score 1');
        if (body.score2 !== undefined) m.score2 = int(body.score2, 'Score 2');
        let w = body.winner;
        if (w !== undefined && w !== 1 && w !== 2) throw bad('winner must be 1 or 2');
        if (!w) {
          if (m.score1 > m.score2) w = 1;
          else if (m.score2 > m.score1) w = 2;
          else throw bad('The scores are tied. Choose the winner to complete the match.');
        }
        const wasCompleted = m.status === 'completed';
        if (wasCompleted && m.winnerSlot !== w && engine.downstreamStarted(ms, m.key)) {
          throw conflict('Later matches that depend on this result have already started, so the winner cannot be changed.');
        }
        m.status = 'completed'; m.winnerSlot = w; m.completedAt = now; m.cancelReason = null;
        if (m.live?.clock?.running) applyLive(m, { clock: { action: 'pause' } });
        if (m.live && Object.keys(m.live).length && !wasCompleted) m.live = { ...m.live, period: m.live.clock?.direction === 'down' ? 'final' : (m.live.period ? 'full_time' : undefined) };
        if (m.live && m.live.period === undefined) delete m.live.period;
        await history(wasCompleted ? 'edit' : 'complete', body.note);
        if (!wasCompleted) await logEvent({ type: 'period', label: 'Final result', detail: { winner: nm(w === 1 ? m.p1 : m.p2) } });
        log = `${wasCompleted ? 'Result updated' : 'Match completed'}: ${names()} (${m.score1}-${m.score2})`;
        await notify(c, await audience(), { type: 'match_result', title: 'Match result', message: `${nm(m.p1)} ${m.score1}–${m.score2} ${nm(m.p2)}. ${nm(w === 1 ? m.p1 : m.p2)} won.`, link, tournamentId: t.id });
        break;
      }

      case 'reopen':
        if (m.status !== 'completed') throw conflict('Only a completed match can be re-opened');
        if (engine.downstreamStarted(ms, m.key)) throw conflict('Later matches that depend on this result have already started.');
        m.status = 'live'; m.winnerSlot = null; m.completedAt = null;
        await history('reopen');
        log = `Match re-opened: ${names()}`;
        break;

      case 'schedule': {
        if (m.status === 'completed') throw conflict('A completed match cannot be rescheduled');
        const before = m.scheduledAt ? new Date(m.scheduledAt).getTime() : null;
        if (body.scheduledAt === null || body.scheduledAt === '') m.scheduledAt = null;
        else if (body.scheduledAt !== undefined) {
          const d = new Date(body.scheduledAt);
          if (Number.isNaN(d.getTime())) throw bad('scheduledAt is not a valid date');
          m.scheduledAt = d;
        }
        if (body.venue !== undefined) m.venue = String(body.venue || '').trim().slice(0, 100) || null;
        if (body.details !== undefined) m.details = String(body.details || '').trim().slice(0, 1000) || null;
        const after = m.scheduledAt ? new Date(m.scheduledAt).getTime() : null;
        if (after && after !== before) {
          const when = new Date(after).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
          const verb = before ? 'rescheduled' : 'scheduled';
          log = `Match ${verb}: ${names()}`;
          logType = 'schedule';
          await notify(c, await audience([m.scorekeeperId]), { type: before ? 'match_rescheduled' : 'match_scheduled', title: before ? 'Match rescheduled' : 'Match scheduled', message: `${names()}: ${when}${m.venue ? ' at ' + m.venue : ''}.`, link, tournamentId: t.id });
        }
        break;
      }

      case 'assign': {
        const id = body.scorekeeperId ?? null;
        if (id !== null) {
          const { rows: [a] } = await c.query('SELECT 1 AS x FROM scorekeeper_assignments WHERE tournament_id = $1 AND user_id = $2', [t.id, id]);
          if (!a) throw conflict('That person is not a scorekeeper of this tournament. Add them in the tournament\'s scorekeepers first.');
        }
        if (m.scorekeeperId !== id) {
          m.scorekeeperId = id;
          log = id ? `Scorekeeper assigned: ${names()}` : `Scorekeeper removed: ${names()}`;
          logType = 'scorekeeper';
          if (id) await notify(c, [id], { type: 'scorekeeper_assigned', title: 'Match assigned to you', message: `You will score ${names()} (${m.roundName}) in ${t.name}.`, link: '/dashboard', tournamentId: t.id });
        }
        break;
      }

      case 'cancel': {
        if (!['upcoming', 'paused'].includes(m.status)) throw conflict('Only an upcoming or paused match can be cancelled');
        const reason = String(body.reason || '').trim();
        if (!reason) throw bad('Please give a reason for cancelling', { reason: 'Required' });
        m.status = 'cancelled'; m.cancelReason = reason.slice(0, 200);
        log = `Match cancelled: ${names()}`;
        await notify(c, await audience([m.scorekeeperId]), { type: 'match_cancelled', title: 'Match cancelled', message: `${names()} was cancelled. ${m.cancelReason}`, link, tournamentId: t.id });
        break;
      }

      case 'restore':
        if (!manualCancel) throw conflict('This match is not cancelled');
        m.status = 'upcoming'; m.cancelReason = null;
        log = `Match restored: ${names()}`;
        break;

      default:
        throw bad('Unknown action');
    }

    engine.recompute(ms, { resetFinal: t.grand_final_reset });
    const changedIds = await bracket.saveMatches(c, ms);
    const sync = await bracket.syncTournament(c, t, ms);
    if (sync.changed && sync.champion) {
      log = `${pmap.get(sync.champion)?.name} won the tournament`; logType = 'champion';
      const everyone = await teamUsers(c, [...pmap.values()].map(p => p.teamId));
      await notify(c, everyone, { type: 'tournament_completed', title: 'Tournament completed', message: `${pmap.get(sync.champion)?.name} won ${t.name}.`, link, tournamentId: t.id });
    }
    if (log) await logActivity(c, t.id, user.id, logType, log);

    // fresh rows for the response / broadcast
    const { rows: changedRows } = await c.query(
      'SELECT m.*, su.name AS scorekeeper_name FROM matches m LEFT JOIN users su ON su.id = m.scorekeeper_id WHERE m.id = ANY($1::int[])', [[...new Set([...changedIds, matchId])]]);
    const out = changedRows.map(r => bracket.matchOut(r, pmap));
    return { t, match: out.find(x => x.id === matchId), changed: out, tournamentChanged: sync.changed, progressed: changedIds.some(id => id !== matchId) };
  });

  const t = result.t;
  for (const m of result.changed) events.push(['match:update', { match: m }]);
  if (result.tournamentChanged || result.progressed || action === 'reopen') events.push(['tournament:update', { reason: 'progress' }]);
  for (const [ev, payload] of events) realtime.emit(t, ev, payload);
  return result.match;
}

/* ---------- reading ---------- */

async function history(matchId) {
  const { rows } = await db.query(
    `SELECT h.id, h.event, h.score1, h.score2, h.note, h.created_at, u.name AS user_name
     FROM score_history h LEFT JOIN users u ON u.id = h.user_id WHERE h.match_id = $1 ORDER BY h.id DESC LIMIT 100`, [matchId]);
  return rows.map(r => ({ id: r.id, event: r.event, score1: r.score1, score2: r.score2, note: r.note, createdAt: r.created_at, by: r.user_name }));
}

/** The match timeline (goals, wickets, cards, periods...), oldest first. */
async function timeline(matchId) {
  const { rows } = await db.query(
    `SELECT e.id, e.type, e.side, e.label, e.detail, e.clock, e.created_at, u.name AS user_name
     FROM match_events e LEFT JOIN users u ON u.id = e.user_id WHERE e.match_id = $1 ORDER BY e.id LIMIT 500`, [matchId]);
  return rows.map(r => ({ id: r.id, type: r.type, side: r.side, label: r.label, detail: r.detail || {}, clock: r.clock, createdAt: r.created_at, by: r.user_name }));
}

module.exports = { act, history, timeline };
