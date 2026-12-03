'use strict';
/**
 * Pure bracket engine (no database, no I/O).
 *
 * A match is a plain object:
 *   { key, side:'W'|'L'|'GF', round, pos, roundName,
 *     p1, p2,              participant ids; null = still to be decided, BYE = nobody (bye)
 *     score1, score2, status, winnerSlot (1|2|null)  <- the only "result" that is persisted
 *     winner, loser, isBye, fixed,                    <- derived by recompute()
 *     nextWin:{key,slot}|null, nextLose:{key,slot}|null }
 *
 * generate() builds the structure from seeded participants.
 * recompute() derives every later pairing from the first round + the declared results, so editing or
 * re-opening a result simply re-derives the rest of the bracket.
 */

const BYE = -1;
const isReal = v => v !== null && v !== undefined && v !== BYE;
const ceilLog2 = n => { let k = 0; while ((1 << k) < n) k++; return k; };

function seedOrder(size) {
  let s = [1];
  while (s.length < size) {
    const n = s.length * 2;
    s = s.flatMap(x => [x, n + 1 - x]);
  }
  return s;
}

const MIN_PARTICIPANTS = { single: 2, double: 3 };

function generate(ids, { format = 'single', resetFinal = false } = {}) {
  const n = ids.length;
  const double = format === 'double';
  if (n < MIN_PARTICIPANTS[format]) {
    throw new Error(`${double ? 'Double' : 'Single'} elimination needs at least ${MIN_PARTICIPANTS[format]} participants`);
  }
  const k = ceilLog2(n), size = 1 << k;
  const matches = [];

  const mk = (side, round, pos, roundName) => {
    const m = {
      key: `${side}${round}-${pos}`, side, round, pos, roundName,
      p1: null, p2: null, score1: 0, score2: 0, status: 'upcoming', winnerSlot: null,
      winner: null, loser: null, isBye: false, fixed: false, nextWin: null, nextLose: null,
    };
    matches.push(m);
    return m;
  };

  const wName = r => {
    const left = k - r;
    if (double) return left === 0 ? 'Winners final' : left === 1 ? 'Winners semifinals' : `Winners round ${r}`;
    return left === 0 ? 'Final' : left === 1 ? 'Semifinals' : left === 2 ? 'Quarterfinals' : `Round ${r}`;
  };

  const W = [], L = [];
  for (let r = 1; r <= k; r++) {
    const row = [];
    for (let i = 0; i < size >> r; i++) row.push(mk('W', r, i, wName(r)));
    W.push(row);
  }
  let gf1 = null, gf2 = null;
  if (double) {
    for (let j = 1; j <= 2 * (k - 1); j++) {
      const cnt = 1 << (k - 1 - Math.ceil(j / 2));
      const row = [];
      for (let i = 0; i < cnt; i++) row.push(mk('L', j, i, j === 2 * (k - 1) ? 'Losers final' : `Losers round ${j}`));
      L.push(row);
    }
    gf1 = mk('GF', 1, 0, 'Grand final');
    if (resetFinal) gf2 = mk('GF', 2, 0, 'Grand final reset');
  }

  // winners bracket wiring
  W.forEach((row, ri) => row.forEach(m => {
    const r = ri + 1;
    if (r < k) m.nextWin = { key: W[ri + 1][m.pos >> 1].key, slot: (m.pos & 1) + 1 };
    else if (double) m.nextWin = { key: gf1.key, slot: 1 };
    if (double) {
      m.nextLose = r === 1
        ? { key: L[0][m.pos >> 1].key, slot: (m.pos & 1) + 1 }
        : { key: L[2 * (r - 1) - 1][m.pos].key, slot: 2 };
    }
  }));
  // losers bracket wiring
  L.forEach((row, li) => row.forEach(m => {
    const j = li + 1;
    if (j === 2 * (k - 1)) m.nextWin = { key: gf1.key, slot: 2 };
    else if (j % 2 === 1) m.nextWin = { key: L[li + 1][m.pos].key, slot: 1 };
    else m.nextWin = { key: L[li + 1][m.pos >> 1].key, slot: (m.pos & 1) + 1 };
  }));

  // seeding: 1 meets the weakest, byes go to the top seeds
  const so = seedOrder(size);
  W[0].forEach((m, i) => {
    m.fixed = true;
    const s1 = so[2 * i], s2 = so[2 * i + 1];
    m.p1 = s1 <= n ? ids[s1 - 1] : BYE;
    m.p2 = s2 <= n ? ids[s2 - 1] : BYE;
  });

  recompute(matches, { resetFinal });
  return matches;
}

/** Re-derives every pairing / winner / bye from the first round and the declared results. Mutates and returns matches. */
function recompute(matches, { resetFinal = false } = {}) {
  const by = new Map(matches.map(m => [m.key, m]));
  for (const m of matches) {
    if (m.isBye) { m.status = 'upcoming'; m.winnerSlot = null; }
    if (!m.fixed) { m.p1 = null; m.p2 = null; }
    m.isBye = false; m.winner = null; m.loser = null;
  }
  const place = (ref, v) => {
    if (!ref) return;
    const t = by.get(ref.key);
    if (ref.slot === 1) t.p1 = v; else t.p2 = v;
  };
  const done = new Set();
  const settle = () => {
    let changed = true, guard = 0;
    while (changed && guard++ < 5000) {
      changed = false;
      for (const m of matches) {
        if (done.has(m.key) || m.status === 'cancelled') continue;
        if (m.p1 === null || m.p2 === null) continue;           // still waiting for a feeder match
        if (m.p1 === BYE || m.p2 === BYE) {
          m.isBye = true; m.status = 'completed';
          m.winner = m.p1 === BYE ? m.p2 : m.p1;
          m.loser = BYE;
        } else if (m.status === 'completed' && (m.winnerSlot === 1 || m.winnerSlot === 2)) {
          m.winner = m.winnerSlot === 1 ? m.p1 : m.p2;
          m.loser = m.winnerSlot === 1 ? m.p2 : m.p1;
        } else continue;
        done.add(m.key);
        place(m.nextWin, m.winner);
        place(m.nextLose, m.loser);
        changed = true;
      }
    }
  };
  settle();

  // Grand final: the optional reset match is only played if the losers-bracket finalist wins the first one.
  const gf1 = by.get('GF1-0'), gf2 = by.get('GF2-0');
  if (gf2) {
    if (gf1 && done.has(gf1.key) && gf1.winner === gf1.p2 && resetFinal) {
      gf2.p1 = gf1.p1; gf2.p2 = gf1.p2;
      if (gf2.status === 'cancelled') gf2.status = 'upcoming';
      settle();
    } else if (gf1 && done.has(gf1.key)) {
      gf2.status = 'cancelled'; gf2.p1 = null; gf2.p2 = null;
    } else {
      if (gf2.status === 'cancelled') gf2.status = 'upcoming';
      gf2.p1 = null; gf2.p2 = null;
    }
  }

  // a match whose players are not both known yet cannot have been played
  for (const m of matches) {
    if (done.has(m.key) || m.status === 'cancelled') continue;
    if (!(isReal(m.p1) && isReal(m.p2)) && m.status !== 'upcoming') { m.status = 'upcoming'; m.winnerSlot = null; }
    if (m.status === 'completed' && !m.winnerSlot) m.status = 'live';
  }
  return matches;
}

/** Winner of the whole tournament, or null while it is still going. */
function championOf(matches, format) {
  if (format === 'double') {
    const gf1 = matches.find(m => m.key === 'GF1-0'), gf2 = matches.find(m => m.key === 'GF2-0');
    if (gf2 && gf2.status !== 'cancelled') return isReal(gf2.winner) ? gf2.winner : null;
    return gf1 && isReal(gf1.winner) ? gf1.winner : null;
  }
  const W = matches.filter(m => m.side === 'W');
  if (!W.length) return null;
  const last = W.reduce((a, b) => (b.round > a.round ? b : a));
  return isReal(last.winner) ? last.winner : null;
}

/** True if any match that depends on this one has already started (so its result can no longer be changed safely). */
function downstreamStarted(matches, key) {
  const by = new Map(matches.map(m => [m.key, m]));
  const start = by.get(key);
  if (!start) return false;
  const seen = new Set(), stack = [];
  const push = ref => { if (ref) stack.push(ref.key); };
  push(start.nextWin); push(start.nextLose);
  if (key === 'GF1-0' && by.has('GF2-0')) stack.push('GF2-0');
  while (stack.length) {
    const k = stack.pop();
    if (seen.has(k)) continue;
    seen.add(k);
    const m = by.get(k);
    if (!m) continue;
    if (!m.isBye && ['live', 'paused', 'completed'].includes(m.status)) return true;
    push(m.nextWin); push(m.nextLose);
  }
  return false;
}

module.exports = { BYE, isReal, seedOrder, generate, recompute, championOf, downstreamStarted, MIN_PARTICIPANTS };
