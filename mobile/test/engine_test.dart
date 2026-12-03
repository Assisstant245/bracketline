import 'dart:math';
import 'package:flutter_test/flutter_test.dart';
import 'package:bracketline/engine.dart';

// Plays every ready match (higher seed index lower wins) until no more can be played.
Tournament playAll(Tournament t) {
  for (var g = 0; g < 200; g++) {
    final bk = buildBracket(t);
    final next = bk.real.where((m) => m.ready && !m.done).toList();
    if (next.isEmpty) break;
    final m = next.first;
    t.results[m.id] = Result(a: m.a!, b: m.bb!, sa: m.a! < m.bb! ? 2 : 1, sb: m.a! < m.bb! ? 1 : 2, state: 'final');
  }
  return t;
}

void main() {
  for (final fmt in ['single', 'double']) {
    for (final n in [2, 3, 5, 8, 11, 16]) {
      if (fmt == 'double' && n < 3) continue;
      test('$fmt $n players finishes with seed 1 champion', () {
        final t = Tournament(id: 'x', name: 'n', format: fmt, players: List.generate(n, (i) => 'P$i'));
        playAll(t);
        final bk = buildBracket(t);
        expect(bk.champ, 0);
        expect(bk.played, bk.total);
      });
    }
  }
  test('json round trip', () {
    final t = Tournament(id: 'x', name: 'n', players: ['a', 'b', 'c']);
    t.results['W1-0'] = Result(a: 0, b: 1, sa: 1, sb: 0, state: 'final');
    final t2 = Tournament.fromJson(t.toJson());
    expect(t2.results['W1-0']!.sa, 1);
  });

  group('league', () {
    for (final n in [2, 3, 4, 5, 8, 11]) {
      test('$n players: every pair meets exactly once', () {
        final t = Tournament(id: 'x', name: 'n', format: 'league', players: List.generate(n, (i) => 'P$i'));
        final bk = buildBracket(t);
        expect(bk.league, true);
        expect(bk.ms.length, n * (n - 1) ~/ 2);
        final pairs = bk.ms.map((m) => ([m.a!, m.bb!]..sort()).join('-')).toSet();
        expect(pairs.length, bk.ms.length);
        // nobody plays twice in the same round
        for (final round in bk.W) {
          final seen = <int>{};
          for (final m in round) {
            expect(seen.add(m.a!), true);
            expect(seen.add(m.bb!), true);
          }
        }
      });
    }

    test('draws give 1 point each, wins 3, champion decided when all played', () {
      final t = Tournament(id: 'x', name: 'n', format: 'league', players: ['A', 'B', 'C']);
      var bk = buildBracket(t);
      expect(bk.champ, null);
      for (final m in bk.ms) {
        // A beats everyone, B and C draw
        final aIn = m.a == 0 || m.bb == 0;
        final sa = aIn ? (m.a == 0 ? 2 : 0) : 1;
        final sb = aIn ? (m.bb == 0 ? 2 : 0) : 1;
        t.results[m.id] = Result(a: m.a!, b: m.bb!, sa: sa, sb: sb, state: 'final');
      }
      bk = buildBracket(t);
      expect(bk.champ, 0);
      final table = standings(t, bk);
      expect(table[0].pts, 6);
      expect(table[1].pts, 1);
      expect(table[2].pts, 1);
      expect(statusOf(t, bk), 'done');
    });

    test('a live league match does not count as played', () {
      final t = Tournament(id: 'x', name: 'n', format: 'league', players: ['A', 'B', 'C', 'D']);
      final m = buildBracket(t).ms.first;
      t.results[m.id] = Result(a: m.a!, b: m.bb!, sa: 1, sb: 0, state: 'live');
      final bk = buildBracket(t);
      expect(bk.played, 0);
      expect(bk.ms.first.isLive, true);
      expect(statusOf(t, bk), 'live');
    });

    test('owner fields survive json round trip', () {
      final t = Tournament(id: 'x', name: 'n', players: ['a', 'b'], owner: 7, ownerName: 'ali');
      final t2 = Tournament.fromJson(t.toJson());
      expect(t2.owner, 7);
      expect(t2.ownerName, 'ali');
    });
  });

  group('schedule', () {
    test('json round trip keeps date, time and venue', () {
      final t = Tournament(id: 'x', name: 'n', players: ['a', 'b', 'c', 'd']);
      t.schedule['W1-0'] = Sched(a: 0, b: 3, at: '2026-11-14T15:30', venue: 'Court 1');
      final t2 = Tournament.fromJson(t.toJson());
      expect(t2.schedule['W1-0']!.at, '2026-11-14T15:30');
      expect(t2.schedule['W1-0']!.venue, 'Court 1');
    });

    test('old tournaments without a schedule load fine', () {
      final j = Tournament(id: 'x', name: 'n', players: ['a', 'b']).toJson()..remove('schedule');
      expect(Tournament.fromJson(j).schedule, isEmpty);
    });

    test('schedule is ignored once the entrants of that match change', () {
      final t = Tournament(id: 'x', name: 'n', players: ['a', 'b', 'c', 'd']);
      final m = buildBracket(t).by['W1-0']!;
      t.schedule[m.id] = Sched(a: m.a!, b: m.bb!, at: '2026-11-14T15:30');
      expect(scheduleFor(t, buildBracket(t).by['W1-0']!), isNotNull);
      t.players.shuffle(Random(3)); // different seeding -> different pairing
      final m2 = buildBracket(t).by['W1-0']!;
      if (m2.a != m.a || m2.bb != m.bb) expect(scheduleFor(t, m2), isNull);
    });

    test('formatWhen', () {
      final now = DateTime.now();
      expect(formatWhen(isoLocal(DateTime(now.year, now.month, now.day, 15, 30))), 'Today · 3:30 PM');
      final tm = now.add(const Duration(days: 1));
      expect(formatWhen(isoLocal(DateTime(tm.year, tm.month, tm.day, 0, 5))), 'Tomorrow · 12:05 AM');
      expect(formatWhen('2031-01-04T09:00'), 'Sat 4 Jan · 9:00 AM');
      expect(isoLocal(DateTime(2026, 3, 5, 7, 4)), '2026-03-05T07:04');
    });
  });

  test('league matches are numbered Match 1..N with no round names', () {
    final t = Tournament(id: 'x', name: 'n', format: 'league', players: List.generate(6, (i) => 'P$i'));
    final bk = buildBracket(t);
    expect([for (final m in bk.ms) m.number], List.generate(15, (i) => i + 1));
    expect(bk.matchName(bk.ms.first), 'Match 1');
    expect(bk.matchName(bk.ms.last), 'Match 15');
    final ko = buildBracket(Tournament(id: 'y', name: 'n', players: List.generate(8, (i) => 'P$i')));
    expect(ko.matchName(ko.by['W2-0']!), 'Semifinals');
  });

  group('cricket', () {
    test('overs are read as overs.balls', () {
      expect(ballsOf('14.2'), 86);
      expect(ballsOf('20'), 120);
      expect(ballsOf('0.5'), 5);
      expect(ballsOf('14.6'), isNull); // only 6 balls to an over
      expect(ballsOf('abc'), isNull);
      expect(ballsOf(null), isNull);
    });

    test('runs above 200, wickets and overs survive json', () {
      final r = Result(a: 0, b: 1, sa: 243, sb: 241, wa: 5, wb: 10, oa: '20', ob: '19.4', state: 'final');
      final r2 = Result.fromJson(r.toJson());
      expect([r2.sa, r2.sb, r2.wa, r2.wb, r2.oa, r2.ob], [243, 241, 5, 10, '20', '19.4']);
      // football results stay compact
      expect(Result(a: 0, b: 1, sa: 2, sb: 1).toJson().containsKey('wa'), false);
    });

    test('scoreOf shows runs/wickets for cricket only', () {
      final t = Tournament(id: 'x', name: 'n', game: 'Cricket', format: 'league', players: ['A', 'B', 'C']);
      final m = buildBracket(t).ms.first;
      t.results[m.id] = Result(a: m.a!, b: m.bb!, sa: 165, sb: 142, wa: 4, wb: 10, state: 'final');
      final m2 = buildBracket(t).ms.first;
      expect(scoreOf(t, m2, true), '165/4');
      expect(scoreOf(t, m2, false), '142/10');
      final f = Tournament(id: 'y', name: 'n', game: 'Football', players: ['A', 'B']);
      final fm = buildBracket(f).ms.first;
      expect(scoreOf(f, fm, true), '0');
    });

    test('cricket league: win = 2 points, ranked by net run rate', () {
      // A 160/5 (20 ov) beats B 150/8 (20 ov). B then beats C. C beats A.
      final t = Tournament(id: 'x', name: 'n', game: 'T20 Cricket', format: 'league', overs: 20, players: ['A', 'B', 'C']);
      final ms = buildBracket(t).ms;
      Result res(BMatch m, int sx, int wx, String ox, int sy, int wy, String oy) =>
          Result(a: m.a!, b: m.bb!, sa: sx, sb: sy, wa: wx, wb: wy, oa: ox, ob: oy, state: 'final');
      for (final m in ms) {
        final pair = {m.a, m.bb};
        if (pair.containsAll([0, 1])) {
          // A is `a` or `b`; keep the scores attached to the right team
          t.results[m.id] = m.a == 0 ? res(m, 160, 5, '20', 150, 8, '20') : res(m, 150, 8, '20', 160, 5, '20');
        } else if (pair.containsAll([1, 2])) {
          t.results[m.id] = m.a == 1 ? res(m, 140, 3, '18.0', 139, 10, '19.0') : res(m, 139, 10, '19.0', 140, 3, '18.0');
        } else {
          t.results[m.id] = m.a == 2 ? res(m, 170, 6, '20', 120, 10, '17.0') : res(m, 120, 10, '17.0', 170, 6, '20');
        }
      }
      final bk = buildBracket(t);
      expect(bk.champ, isNotNull);
      final table = standings(t, bk);
      for (final r in table) {
        expect(r.wins, 1);
        expect(r.pts, 2); // everyone won one: 2 points each, so NRR decides
      }
      // sorted by NRR, descending
      expect(table[0].nrr >= table[1].nrr && table[1].nrr >= table[2].nrr, true);
      // all-out sides are charged the full 20 overs: C's 120 all out in 17.0 counts as 120/20
      final a = table.firstWhere((r) => r.player == 0);
      expect(a.rf, 160 + 120);
      expect(a.bf, 120 + 120); // 20 overs + (C all out -> quota 20 overs)
    });

    test('tournament overs round trip', () {
      final t = Tournament(id: 'x', name: 'n', game: 'Cricket', players: ['a', 'b'], overs: 50);
      expect(Tournament.fromJson(t.toJson()).overs, 50);
      expect(Tournament(id: 'y', name: 'n', players: ['a', 'b']).oversPerSide, 20);
    });
  });
}
