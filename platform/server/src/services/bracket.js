'use strict';
/** Bridges the pure bracket engine and the database: load / save matches, generate, reset, statistics. */
const db = require('../db');
const engine = require('../engine/bracket');
const { bad, conflict, notFound } = require('../errors');
const { assertManage, logActivity } = require('./util');
const realtime = require('../realtime');

const { BYE, isReal } = engine;

/* ---------- participants ---------- */

/** Map of tournamentParticipantId -> {id, teamId, seed, name, logoUrl} */
async function loadParticipants(c, tid) {
  const { rows } = await c.query(
    `SELECT tp.id, tp.team_id, tp.seed, tm.name, tm.logo_url FROM tournament_participants tp
     JOIN teams tm ON tm.id = tp.team_id WHERE tp.tournament_id = $1`, [tid]);
  return new Map(rows.map(r => [r.id, { id: r.id, teamId: r.team_id, seed: r.seed, name: r.name, logoUrl: r.logo_url }]));
}

/* ---------- matches <-> engine ---------- */

const rowToEngine = r => ({
  _id: r.id, key: r.key, side: r.side, round: r.round, pos: r.pos, roundName: r.round_name,
  p1: r.p1_bye ? BYE : r.p1_id, p2: r.p2_bye ? BYE : r.p2_id,
  score1: r.score1, score2: r.score2, status: r.status, winnerSlot: r.winner_slot,
  winner: null, loser: null, isBye: r.is_bye, fixed: r.fixed,
  nextWin: r.next_win_key ? { key: r.next_win_key, slot: r.next_win_slot } : null,
  nextLose: r.next_lose_key ? { key: r.next_lose_key, slot: r.next_lose_slot } : null,
  scheduledAt: r.scheduled_at, venue: r.venue, details: r.details, startedAt: r.started_at, completedAt: r.completed_at,
  scorekeeperId: r.scorekeeper_id, live: r.live || {}, cancelReason: r.cancel_reason,
});

/** The columns that change while a tournament is played, as a flat list (also used to detect changes). */
const columns = m => [
  isReal(m.p1) ? m.p1 : null, isReal(m.p2) ? m.p2 : null, m.p1 === BYE, m.p2 === BYE,
  m.score1, m.score2, m.status, m.winnerSlot || null, isReal(m.winner) ? m.winner : null, !!m.isBye,
  m.scheduledAt || null, m.venue || null, m.details || null, m.startedAt || null, m.completedAt || null,
  m.scorekeeperId || null, m.live || {}, m.cancelReason || null,
];
const sig = m => JSON.stringify(columns(m));

/** Loads matches and derives winners/byes using the tournament's options. */
async function loadMatches(c, t) {
  const { rows } = await c.query('SELECT * FROM matches WHERE tournament_id = $1 ORDER BY side DESC, round, pos', [t.id]);
  const ms = rows.map(rowToEngine);
  engine.recompute(ms, { resetFinal: t.grand_final_reset });
  // baseline = what is stored right now (loaded rows), so a later save only writes real differences
  rows.forEach((r, i) => { ms[i]._sig = JSON.stringify([
    r.p1_id, r.p2_id, r.p1_bye, r.p2_bye, r.score1, r.score2, r.status, r.winner_slot, r.winner_id, r.is_bye,
    r.scheduled_at, r.venue, r.details, r.started_at, r.completed_at, r.scorekeeper_id, r.live || {}, r.cancel_reason]); });
  return ms;
}

/** Writes every match whose stored columns differ; returns the ids that changed. */
async function saveMatches(c, ms) {
  const changed = [];
  for (const m of ms) {
    const next = columns(m);
    if (m._sig === JSON.stringify(next)) continue;
    await c.query(
      `UPDATE matches SET p1_id=$2, p2_id=$3, p1_bye=$4, p2_bye=$5, score1=$6, score2=$7, status=$8, winner_slot=$9,
         winner_id=$10, is_bye=$11, scheduled_at=$12, venue=$13, details=$14, started_at=$15, completed_at=$16,
         scorekeeper_id=$17, live=$18::jsonb, cancel_reason=$19, updated_at=now()
       WHERE id=$1`, [m._id, ...next.slice(0, 16), JSON.stringify(next[16]), next[17]]);
    m._sig = JSON.stringify(next);
    changed.push(m._id);
  }
  return changed;
}

/** API shape of one match. */
function matchOut(r, pmap, extra = {}) {
  const slot = (id, bye) => (bye ? { bye: true } : id ? (pmap.get(id) || null) : null);
  return {
    id: r.id, tournamentId: r.tournament_id, key: r.key, side: r.side, round: r.round, pos: r.pos, roundName: r.round_name,
    p1: slot(r.p1_id, r.p1_bye), p2: slot(r.p2_id, r.p2_bye), score1: r.score1, score2: r.score2,
    status: r.status, winnerSlot: r.winner_slot, winnerId: r.winner_id, isBye: r.is_bye,
    scheduledAt: r.scheduled_at, venue: r.venue, details: r.details, startedAt: r.started_at, completedAt: r.completed_at,
    nextWinKey: r.next_win_key, nextLoseKey: r.next_lose_key,
    scorekeeper: r.scorekeeper_id ? { id: r.scorekeeper_id, name: r.scorekeeper_name || null } : null,
    live: r.live || {}, cancelReason: r.cancel_reason, ...extra,
  };
}

async function listMatches(c, tid, { status, round, side } = {}) {
  const pmap = await loadParticipants(c, tid);
  const where = ['m.tournament_id = $1'], p = [tid];
  if (status) { p.push(status); where.push(`m.status = $${p.length}`); }
  if (round) { p.push(Number(round)); where.push(`m.round = $${p.length}`); }
  if (side) { p.push(side); where.push(`m.side = $${p.length}`); }
  const { rows } = await c.query(
    `SELECT m.*, su.name AS scorekeeper_name FROM matches m LEFT JOIN users su ON su.id = m.scorekeeper_id
     WHERE ${where.join(' AND ')} ORDER BY CASE m.side WHEN 'W' THEN 0 WHEN 'L' THEN 1 ELSE 2 END, m.round, m.pos`, p);
  return rows.map(r => matchOut(r, pmap));
}

/** Matches from several tournaments at once (dashboards, live board). whereSql may use alias m (matches) and t (tournaments). */
async function matchesAcross(whereSql, params, { order = 'm.id', limit = 20 } = {}) {
  const { rows } = await db.query(
    `SELECT m.*, t.name AS t_name, t.slug AS t_slug, t.sport AS t_sport, su.name AS scorekeeper_name FROM matches m
     JOIN tournaments t ON t.id = m.tournament_id LEFT JOIN users su ON su.id = m.scorekeeper_id
     WHERE ${whereSql} ORDER BY ${order} LIMIT ${Number(limit)}`, params);
  const ids = [...new Set(rows.flatMap(r => [r.p1_id, r.p2_id]).filter(Boolean))];
  const pmap = new Map();
  if (ids.length) {
    const { rows: ps } = await db.query(
      `SELECT tp.id, tp.team_id, tp.seed, tm.name, tm.logo_url FROM tournament_participants tp JOIN teams tm ON tm.id = tp.team_id WHERE tp.id = ANY($1::int[])`, [ids]);
    for (const x of ps) pmap.set(x.id, { id: x.id, teamId: x.team_id, seed: x.seed, name: x.name, logoUrl: x.logo_url });
  }
  return rows.map(r => matchOut(r, pmap, { tournamentName: r.t_name, tournamentSlug: r.t_slug, sport: r.t_sport }));
}

/* ---------- tournament state ---------- */

/** After any change: record the champion and flip the tournament between ongoing / completed. */
async function syncTournament(c, t, ms) {
  const champ = engine.championOf(ms, t.format);
  const wantStatus = champ ? 'completed' : 'ongoing';
  if (champ === null && t.champion_participant_id === null && t.status === 'ongoing') return { changed: false };
  if (t.status === wantStatus && (t.champion_participant_id || null) === (champ || null)) return { changed: false };
  await c.query('UPDATE tournaments SET status = $2, champion_participant_id = $3, updated_at = now() WHERE id = $1',
    [t.id, wantStatus, champ || null]);
  t.status = wantStatus; t.champion_participant_id = champ || null;
  return { changed: true, champion: champ || null };
}

/* ---------- generate / reset ---------- */

async function generate(tid, user, { force = false } = {}) {
  const result = await db.tx(async c => {
    const { rows: [t] } = await c.query('SELECT * FROM tournaments WHERE id = $1 FOR UPDATE', [tid]);
    if (!t) throw notFound('Tournament');
    assertManage(user, t);

    const { rows: parts } = await c.query(
      'SELECT id FROM tournament_participants WHERE tournament_id = $1 ORDER BY seed NULLS LAST, id', [tid]);
    const need = engine.MIN_PARTICIPANTS[t.format];
    if (parts.length < need) {
      throw bad(`A ${t.format}-elimination tournament needs at least ${need} participants (it has ${parts.length}).`);
    }
    if (parts.length > t.max_participants) throw bad(`Too many participants (${parts.length} of ${t.max_participants}).`);

    const { rows: [played] } = await c.query(
      `SELECT COUNT(*) AS n FROM matches WHERE tournament_id = $1 AND NOT is_bye AND status IN ('live','paused','completed')`, [tid]);
    if (played.n > 0 && !force) {
      throw conflict('Matches have already been played. Reset the bracket (this deletes all results) to generate it again.');
    }
    await c.query('DELETE FROM brackets WHERE tournament_id = $1', [tid]);   // cascades matches + history

    // seeds become 1..n in the current order
    for (let i = 0; i < parts.length; i++) {
      await c.query('UPDATE tournament_participants SET seed = $2 WHERE id = $1', [parts[i].id, i + 1]);
    }
    const ms = engine.generate(parts.map(p => p.id), { format: t.format, resetFinal: t.grand_final_reset });
    const { rows: [b] } = await c.query(
      'INSERT INTO brackets (tournament_id, format, size, generated_by) VALUES ($1,$2,$3,$4) RETURNING id',
      [tid, t.format, parts.length, user.id]);
    for (const m of ms) {
      await c.query(
        `INSERT INTO matches (tournament_id, bracket_id, key, side, round, pos, round_name, p1_id, p2_id, p1_bye, p2_bye,
           score1, score2, status, winner_slot, winner_id, is_bye, fixed, next_win_key, next_win_slot, next_lose_key, next_lose_slot)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,0,0,$12,NULL,$13,$14,$15,$16,$17,$18,$19)`,
        [tid, b.id, m.key, m.side, m.round, m.pos, m.roundName,
          isReal(m.p1) ? m.p1 : null, isReal(m.p2) ? m.p2 : null, m.p1 === BYE, m.p2 === BYE,
          m.status, isReal(m.winner) ? m.winner : null, !!m.isBye, !!m.fixed,
          m.nextWin?.key || null, m.nextWin?.slot || null, m.nextLose?.key || null, m.nextLose?.slot || null]);
    }
    await c.query(`UPDATE tournaments SET status = 'ongoing', champion_participant_id = NULL, updated_at = now() WHERE id = $1`, [tid]);
    await logActivity(c, tid, user.id, 'bracket', `Bracket generated for ${parts.length} participants`);
    return { t, count: parts.length };
  });
  const t = await require('./tournaments').get(tid);
  realtime.emit(t, 'tournament:update', { reason: 'bracket' });
  return { participants: result.count };
}

async function reset(tid, user) {
  await db.tx(async c => {
    const { rows: [t] } = await c.query('SELECT * FROM tournaments WHERE id = $1 FOR UPDATE', [tid]);
    if (!t) throw notFound('Tournament');
    assertManage(user, t);
    await c.query('DELETE FROM brackets WHERE tournament_id = $1', [tid]);
    await c.query(`UPDATE tournaments SET status = 'upcoming', champion_participant_id = NULL, updated_at = now() WHERE id = $1`, [tid]);
    await logActivity(c, tid, user.id, 'bracket', 'Bracket was reset');
  });
  const t = await require('./tournaments').get(tid);
  realtime.emit(t, 'tournament:update', { reason: 'bracket' });
}

/* ---------- statistics ---------- */

async function stats(tid) {
  const pmap = await loadParticipants(db, tid);
  const { rows } = await db.query(
    `SELECT * FROM matches WHERE tournament_id = $1 AND NOT is_bye AND status <> 'cancelled'`, [tid]);
  const completed = rows.filter(r => r.status === 'completed');
  const live = rows.filter(r => r.status === 'live' || r.status === 'paused');
  const total = rows.length;
  const points = completed.reduce((s, r) => s + r.score1 + r.score2, 0);
  const table = new Map([...pmap.values()].map(p => [p.id, { participantId: p.id, name: p.name, logoUrl: p.logoUrl, seed: p.seed, played: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0 }]));
  for (const r of completed) {
    const a = table.get(r.p1_id), b = table.get(r.p2_id);
    if (!a || !b) continue;
    a.played++; b.played++;
    a.pointsFor += r.score1; a.pointsAgainst += r.score2;
    b.pointsFor += r.score2; b.pointsAgainst += r.score1;
    if (r.winner_slot === 1) { a.wins++; b.losses++; } else { b.wins++; a.losses++; }
  }
  const top = completed.slice().sort((x, y) => (y.score1 + y.score2) - (x.score1 + x.score2))[0];
  return {
    participants: pmap.size, totalMatches: total, completedMatches: completed.length, liveMatches: live.length,
    upcomingMatches: total - completed.length - live.length,
    progress: total ? Math.round((completed.length / total) * 100) : 0,
    totalPoints: points, averagePoints: completed.length ? Math.round((points / completed.length) * 10) / 10 : 0,
    highestScoring: top ? matchOut(top, pmap) : null,
    standings: [...table.values()].sort((x, y) => y.wins - x.wins || (y.pointsFor - y.pointsAgainst) - (x.pointsFor - x.pointsAgainst) || (x.seed ?? 999) - (y.seed ?? 999)),
  };
}

module.exports = { loadParticipants, loadMatches, saveMatches, matchOut, listMatches, matchesAcross, syncTournament, generate, reset, stats };
