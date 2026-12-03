'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { BYE, isReal, generate, recompute, championOf, downstreamStarted, seedOrder } = require('../src/engine/bracket');

const ids = n => Array.from({ length: n }, (_, i) => 100 + i);   // participant ids, seed 1 = 100

/** Plays the bracket to the end. pick(m) -> 1 or 2 decides who wins each playable match. */
function play(matches, opts, pick) {
  for (let guard = 0; guard < 1000; guard++) {
    const m = matches.find(x => !x.isBye && x.status !== 'cancelled' && x.status !== 'completed' && isReal(x.p1) && isReal(x.p2));
    if (!m) return;
    const w = pick(m);                       // decide once: pick() may have side effects
    m.score1 = w === 1 ? 2 : 0; m.score2 = w === 2 ? 2 : 0;
    m.status = 'completed'; m.winnerSlot = w;
    recompute(matches, opts);
  }
  throw new Error('did not finish');
}
const higherSeedWins = m => (m.p1 < m.p2 ? 1 : 2);
const realMatches = ms => ms.filter(m => !m.isBye && m.status !== 'cancelled');

test('seed order puts 1 against the weakest', () => {
  assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual(seedOrder(4), [1, 4, 2, 3]);
});

test('rejects too few participants', () => {
  assert.throws(() => generate(ids(1), { format: 'single' }));
  assert.throws(() => generate(ids(2), { format: 'double' }));
});

for (const n of [2, 3, 4, 5, 6, 7, 8, 9, 12, 16, 17, 32, 64]) {
  test(`single elimination with ${n} participants: n-1 real matches, top seed is champion`, () => {
    const ms = generate(ids(n), { format: 'single' });
    assert.equal(championOf(ms, 'single'), null);
    assert.equal(realMatches(ms).length, n - 1);
    play(ms, {}, higherSeedWins);
    assert.equal(championOf(ms, 'single'), 100);
    assert.ok(realMatches(ms).every(m => m.status === 'completed'));
  });
}

test('byes go to the top seeds and are resolved automatically', () => {
  const ms = generate(ids(6), { format: 'single' });   // bracket of 8 -> 2 byes (seeds 1 and 2)
  const byes = ms.filter(m => m.isBye);
  assert.equal(byes.length, 2);
  assert.deepEqual(byes.map(m => m.winner).sort(), [100, 101]);
  // seeds 1 and 2 are already waiting in round 2
  const r2 = ms.filter(m => m.side === 'W' && m.round === 2);
  const waiting = r2.flatMap(m => [m.p1, m.p2]).filter(isReal);
  assert.deepEqual(waiting.sort(), [100, 101]);
});

test('semifinalists and finalists are determined automatically', () => {
  const ms = generate(ids(8), { format: 'single' });
  play(ms, {}, higherSeedWins);
  const semis = ms.filter(m => m.roundName === 'Semifinals');
  assert.equal(semis.length, 2);
  assert.deepEqual(semis.flatMap(m => [m.p1, m.p2]).sort(), [100, 101, 102, 103]);
  const final = ms.find(m => m.roundName === 'Final');
  assert.deepEqual([final.p1, final.p2].sort(), [100, 101]);
});

for (const n of [3, 4, 5, 6, 7, 8, 9, 10, 16, 20, 32]) {
  test(`double elimination with ${n} participants: 2n-2 real matches, no reset needed`, () => {
    const ms = generate(ids(n), { format: 'double' });
    play(ms, {}, higherSeedWins);
    assert.equal(championOf(ms, 'double'), 100);
    assert.equal(realMatches(ms).length, 2 * n - 2 + 0);
    assert.ok(realMatches(ms).every(m => m.status === 'completed'));
  });
}

test('double elimination: a team only leaves after two losses', () => {
  const n = 8, ms = generate(ids(n), { format: 'double' });
  const losses = new Map(ids(n).map(i => [i, 0]));
  for (let g = 0; g < 100; g++) {
    const m = ms.find(x => !x.isBye && x.status !== 'completed' && x.status !== 'cancelled' && isReal(x.p1) && isReal(x.p2));
    if (!m) break;
    const w = higherSeedWins(m);
    losses.set(w === 1 ? m.p2 : m.p1, losses.get(w === 1 ? m.p2 : m.p1) + 1);
    m.status = 'completed'; m.winnerSlot = w; recompute(ms);
  }
  assert.equal(losses.get(100), 0);
  assert.ok([...losses.values()].every(v => v <= 2));
  assert.equal([...losses.values()].filter(v => v === 2).length, n - 1);   // everybody but the champion lost twice
});

test('double elimination: losers-bracket finalist beating the grand final forces the reset match', () => {
  const opts = { format: 'double', resetFinal: true };
  const ms = generate(ids(8), opts);
  let metBefore = false;
  const pick = m => {
    // seed 1 (id 100) loses the winners final to seed 2 (id 101), then wins everything else
    if (!metBefore && m.side === 'W' && ((m.p1 === 100 && m.p2 === 101) || (m.p1 === 101 && m.p2 === 100))) {
      metBefore = true; return m.p1 === 101 ? 1 : 2;
    }
    return higherSeedWins(m);
  };
  play(ms, { resetFinal: true }, pick);
  const gf1 = ms.find(m => m.key === 'GF1-0'), gf2 = ms.find(m => m.key === 'GF2-0');
  assert.equal(gf1.winner, 100);
  assert.notEqual(gf2.status, 'cancelled');
  assert.equal(gf2.status, 'completed');
  assert.equal(championOf(ms, 'double'), 100);
});

test('reset match is cancelled when the winners-bracket finalist wins the grand final', () => {
  const ms = generate(ids(8), { format: 'double', resetFinal: true });
  play(ms, { resetFinal: true }, higherSeedWins);
  assert.equal(ms.find(m => m.key === 'GF2-0').status, 'cancelled');
  assert.equal(championOf(ms, 'double'), 100);
});

test('no reset match exists when the option is off', () => {
  const ms = generate(ids(8), { format: 'double', resetFinal: false });
  assert.equal(ms.find(m => m.key === 'GF2-0'), undefined);
});

test('editing a result re-derives the bracket; downstreamStarted guards finished branches', () => {
  const ms = generate(ids(8), { format: 'single' });
  const w1 = ms.find(m => m.key === 'W1-0');          // seed 1 v seed 8
  w1.status = 'completed'; w1.winnerSlot = 1; w1.score1 = 3; w1.score2 = 1; recompute(ms);
  const semi = ms.find(m => m.key === 'W2-0');
  assert.equal(semi.p1, 100);
  assert.equal(downstreamStarted(ms, 'W1-0'), false);
  // upset corrected: the other side actually won
  w1.winnerSlot = 2; recompute(ms);
  assert.equal(semi.p1, 107);
  // once the next round has started, changing the result is no longer safe
  const w1b = ms.find(m => m.key === 'W1-1'); w1b.status = 'completed'; w1b.winnerSlot = 1; recompute(ms);
  semi.status = 'live'; recompute(ms);
  assert.equal(downstreamStarted(ms, 'W1-0'), true);
  assert.equal(downstreamStarted(ms, 'W1-2'), false);
});

test('re-opening a result clears the participants it had advanced', () => {
  const ms = generate(ids(4), { format: 'single' });
  const a = ms.find(m => m.key === 'W1-0'), b = ms.find(m => m.key === 'W1-1');
  for (const m of [a, b]) { m.status = 'completed'; m.winnerSlot = 1; }
  recompute(ms);
  const final = ms.find(m => m.key === 'W2-0');
  assert.deepEqual([final.p1, final.p2], [100, 101]);
  a.status = 'live'; a.winnerSlot = null; recompute(ms);
  assert.equal(final.p1, null);
  assert.equal(final.p2, 101);
});

test('byes in the losers bracket are skipped (3 participants, double elimination)', () => {
  const ms = generate(ids(3), { format: 'double' });
  // seed 4 does not exist: seed 1 has a bye, so winners round 1 has only one real match
  assert.equal(ms.filter(m => m.side === 'W' && m.round === 1 && !m.isBye).length, 1);
  play(ms, {}, higherSeedWins);
  assert.equal(championOf(ms, 'double'), 100);
  assert.equal(realMatches(ms).length, 4);
});

test('BYE marker is not a real participant', () => {
  assert.equal(isReal(BYE), false);
  assert.equal(isReal(null), false);
  assert.equal(isReal(0), true);
});
