// Bracket engine: a direct port of build() from public/index.html.
// Player index: null = TBD, -1 = BYE, otherwise index into Tournament.players.

class Result {
  int a, b, sa, sb; // sa / sb = goals, points or (cricket) runs
  int? wa, wb; // cricket: wickets lost by each side
  String? oa, ob; // cricket: overs faced, like "14.2"
  String state; // 'live' | 'final'
  Result(
      {required this.a,
      required this.b,
      this.sa = 0,
      this.sb = 0,
      this.wa,
      this.wb,
      this.oa,
      this.ob,
      this.state = 'live'});

  Result copy() => Result(a: a, b: b, sa: sa, sb: sb, wa: wa, wb: wb, oa: oa, ob: ob, state: state);

  factory Result.fromJson(Map<String, dynamic> j) => Result(
        a: j['a'] as int,
        b: j['b'] as int,
        sa: (j['sa'] ?? 0) as int,
        sb: (j['sb'] ?? 0) as int,
        wa: j['wa'] as int?,
        wb: j['wb'] as int?,
        oa: j['oa'] as String?,
        ob: j['ob'] as String?,
        state: (j['state'] ?? 'live') as String,
      );

  Map<String, dynamic> toJson() => {
        'a': a,
        'b': b,
        'sa': sa,
        'sb': sb,
        if (wa != null) 'wa': wa,
        if (wb != null) 'wb': wb,
        if (oa != null) 'oa': oa,
        if (ob != null) 'ob': ob,
        'state': state,
      };
}

/// When and where a match is played. [at] is local wall-clock time 'YYYY-MM-DDTHH:mm'.
class Sched {
  int a, b;
  String at, venue;
  Sched({required this.a, required this.b, required this.at, this.venue = ''});

  factory Sched.fromJson(Map<String, dynamic> j) =>
      Sched(a: j['a'] as int, b: j['b'] as int, at: j['at'] as String, venue: (j['venue'] ?? '') as String);
  Map<String, dynamic> toJson() => {'a': a, 'b': b, 'at': at, 'venue': venue};
}

String isoLocal(DateTime d) {
  String p(int n) => n.toString().padLeft(2, '0');
  return '${d.year}-${p(d.month)}-${p(d.day)}T${p(d.hour)}:${p(d.minute)}';
}

/// "Today · 3:30 PM", "Tomorrow · 3:30 PM" or "Sat 14 Nov · 3:30 PM".
String formatWhen(String at) {
  final d = DateTime.tryParse(at);
  if (d == null) return at;
  const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  final time = '$h:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'AM' : 'PM'}';
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final day = DateTime(d.year, d.month, d.day).difference(today).inDays;
  final label = day == 0 ? 'Today' : day == 1 ? 'Tomorrow' : '${wd[d.weekday - 1]} ${d.day} ${mo[d.month - 1]}';
  return '$label · $time';
}

class Tournament {
  String id, name, game, format;
  List<String> players;
  Map<String, Result> results;
  Map<String, Sched> schedule;
  int created, updated;
  int? owner;
  String ownerName;
  int? overs; // cricket: overs per side (T20 = 20)

  Tournament({
    required this.id,
    required this.name,
    this.game = '',
    this.format = 'single',
    required this.players,
    Map<String, Result>? results,
    Map<String, Sched>? schedule,
    int? created,
    int? updated,
    this.owner,
    this.ownerName = '',
    this.overs,
  })  : schedule = schedule ?? {},
        results = results ?? {},
        created = created ?? DateTime.now().millisecondsSinceEpoch,
        updated = updated ?? DateTime.now().millisecondsSinceEpoch;

  factory Tournament.fromJson(Map<String, dynamic> j) => Tournament(
        id: j['id'] as String,
        name: (j['name'] ?? '') as String,
        game: (j['game'] ?? '') as String,
        format: (j['format'] ?? 'single') as String,
        players: List<String>.from(j['players'] as List),
        results: {
          for (final e in ((j['results'] ?? {}) as Map).entries)
            e.key as String: Result.fromJson(Map<String, dynamic>.from(e.value as Map)),
        },
        schedule: {
          for (final e in ((j['schedule'] ?? {}) as Map).entries)
            e.key as String: Sched.fromJson(Map<String, dynamic>.from(e.value as Map)),
        },
        created: (j['created'] ?? 0) as int,
        updated: (j['updated'] ?? 0) as int,
        owner: j['owner'] as int?,
        overs: j['overs'] as int?,
        ownerName: (j['ownerName'] ?? '') as String,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'game': game,
        'format': format,
        'players': players,
        'results': {for (final e in results.entries) e.key: e.value.toJson()},
        'created': created,
        'updated': updated,
        'schedule': {for (final e in schedule.entries) e.key: e.value.toJson()},
        'owner': owner,
        'ownerName': ownerName,
        if (overs != null) 'overs': overs,
      };

  bool get isCricket => game.toLowerCase().contains('cricket');
  int get oversPerSide => overs ?? 20;

  String pname(int? v) => v == null ? 'TBD' : (v == -1 ? 'BYE' : players[v]);
}

class Ref {
  final String id;
  final int slot;
  Ref(this.id, this.slot);
}

class BMatch {
  final String id, b;
  final int r, i;
  int? a, bb, w, l;
  Ref? nw, nl;
  bool done = false, bye = false;
  int number = 0; // league only: Match 1, Match 2, ...
  int sa = 0, sb = 0;
  int? wa, wb;
  String? oa, ob;
  String? state;
  BMatch(this.b, this.r, this.i) : id = '$b$r-$i';

  void load(Result r) {
    sa = r.sa;
    sb = r.sb;
    wa = r.wa;
    wb = r.wb;
    oa = r.oa;
    ob = r.ob;
    state = r.state;
  }

  bool get ready => a != null && bb != null && a != -1 && bb != -1;
  bool get isLive => !done && state == 'live' && ready;
}

class Bracket {
  final int k;
  final bool dbl;
  final List<BMatch> ms;
  final Map<String, BMatch> by;
  final List<List<BMatch>> W, L;
  final BMatch? G;
  final int? champ, runner;
  final int total, played;
  final List<BMatch> real;
  final bool league;
  Bracket(this.k, this.dbl, this.ms, this.by, this.W, this.L, this.G, this.champ, this.runner,
      this.total, this.played, this.real,
      {this.league = false});

  /// Knockouts say "Semifinals"; leagues just say "Match 7" (no rounds).
  String matchName(BMatch m) => league ? 'Match ${m.number}' : roundName(m.b, m.r);

  String roundName(String b, int r) {
    if (b == 'R') return 'Round $r';
    if (b == 'G') return 'Grand final';
    if (b == 'L') return 'Losers round $r';
    final left = k - r;
    if (left == 0) return dbl ? 'Winners final' : 'Final';
    if (left == 1) return 'Semifinals';
    if (left == 2) return 'Quarterfinals';
    return 'Round $r';
  }

  bool downstreamPlayed(BMatch m) => [m.nw?.id, m.nl?.id]
      .whereType<String>()
      .any((id) => by[id]?.state != null);
}

List<int> seedOrder(int size) {
  var s = [1];
  while (s.length < size) {
    final n = s.length * 2;
    s = s.expand((x) => [x, n + 1 - x]).toList();
  }
  return s;
}

Bracket buildBracket(Tournament t) {
  if (t.format == 'league') return _buildLeague(t);
  final n = t.players.length;
  var k = 1;
  while ((1 << k) < n) {
    k++;
  }
  final size = 1 << k;
  final dbl = t.format == 'double' && k >= 2;
  final ms = <BMatch>[];
  final by = <String, BMatch>{};
  final W = <List<BMatch>>[], L = <List<BMatch>>[];
  BMatch? G;

  BMatch mk(String b, int r, int i) {
    final m = BMatch(b, r, i);
    by[m.id] = m;
    ms.add(m);
    return m;
  }

  for (var r = 1; r <= k; r++) {
    W.add([for (var i = 0; i < size >> r; i++) mk('W', r, i)]);
  }
  if (dbl) {
    for (var j = 1; j <= 2 * (k - 1); j++) {
      final cnt = 1 << (k - 1 - (j / 2).ceil());
      L.add([for (var i = 0; i < cnt; i++) mk('L', j, i)]);
    }
    G = mk('G', 1, 0);
  }
  for (var ri = 0; ri < W.length; ri++) {
    for (final m in W[ri]) {
      final r = ri + 1;
      if (r < k) {
        m.nw = Ref(W[ri + 1][m.i ~/ 2].id, m.i % 2);
      } else {
        m.nw = dbl ? Ref(G!.id, 0) : null;
      }
      if (dbl) {
        m.nl = r == 1
            ? Ref(L[0][m.i ~/ 2].id, m.i % 2)
            : Ref(L[2 * (r - 1) - 1][m.i].id, 1);
      }
    }
  }
  if (dbl) {
    for (var li = 0; li < L.length; li++) {
      for (final m in L[li]) {
        final j = li + 1;
        if (j == 2 * (k - 1)) {
          m.nw = Ref(G!.id, 1);
        } else if (j % 2 == 1) {
          m.nw = Ref(L[li + 1][m.i].id, 0);
        } else {
          m.nw = Ref(L[li + 1][m.i ~/ 2].id, m.i % 2);
        }
      }
    }
  }
  final so = seedOrder(size);
  for (var i = 0; i < W[0].length; i++) {
    final s1 = so[2 * i], s2 = so[2 * i + 1];
    W[0][i].a = s1 <= n ? s1 - 1 : -1;
    W[0][i].bb = s2 <= n ? s2 - 1 : -1;
  }
  void put(Ref? ref, int v) {
    if (ref == null) return;
    final x = by[ref.id]!;
    if (ref.slot == 0) {
      x.a = v;
    } else {
      x.bb = v;
    }
  }

  var changed = true, guard = 0;
  while (changed && guard++ < 200) {
    changed = false;
    for (final m in ms) {
      if (m.done) continue;
      final a = m.a, b = m.bb;
      if (a == null || b == null) continue;
      if (a == -1 || b == -1) {
        m.bye = true;
        m.done = true;
        m.w = a == -1 ? b : a;
        m.l = -1;
        put(m.nw, m.w!);
        put(m.nl, m.l!);
        changed = true;
        continue;
      }
      final res = t.results[m.id];
      if (res != null && res.a == a && res.b == b) {
        m.load(res);
      }
      if (m.state == 'final' && m.sa != m.sb) {
        m.done = true;
        m.w = m.sa > m.sb ? a : b;
        m.l = m.sa > m.sb ? b : a;
        put(m.nw, m.w!);
        put(m.nl, m.l!);
        changed = true;
      }
    }
  }
  final fin = dbl ? G! : W[k - 1][0];
  final champ = fin.done ? fin.w : null;
  final runner = fin.done ? fin.l : null;
  final real = ms.where((m) => m.a != -1 && m.bb != -1).toList();
  return Bracket(k, dbl, ms, by, W, L, G, champ, runner, real.length,
      real.where((m) => m.done).length, real);
}

/// 'new' | 'live' | 'done'
String statusOf(Tournament t, Bracket bk) {
  if (bk.champ != null) return 'done';
  if (bk.real.any((m) => m.isLive) || bk.played > 0 || t.results.isNotEmpty) return 'live';
  return 'new';
}

class Standing {
  final int player;
  int played = 0, wins = 0, losses = 0, draws = 0, pts = 0, pf = 0, pa = 0;
  int rf = 0, bf = 0, ra = 0, ba = 0; // cricket: runs/balls for and against (for net run rate)
  double nrr = 0;
  Standing(this.player);
  int get diff => pf - pa;
}

/// Wins / losses / points per player from finished matches (byes ignored).
List<Standing> standings(Tournament t, Bracket bk) {
  final rows = [for (var i = 0; i < t.players.length; i++) Standing(i)];
  if (bk.league) {
    // Round robin table: 3 points for a win, 1 for a draw (cricket: 2 for a win, 1 for a tie / no result).
    final win = t.isCricket ? 2 : 3;
    final quota = t.oversPerSide * 6;
    for (final m in bk.ms) {
      if (!m.done) continue;
      final a = rows[m.a!], b = rows[m.bb!];
      a.played++;
      b.played++;
      a.pf += m.sa;
      a.pa += m.sb;
      b.pf += m.sb;
      b.pa += m.sa;
      if (t.isCricket) {
        // A side that was all out is charged the full quota of overs.
        final balls1 = m.wa == 10 ? quota : (ballsOf(m.oa) ?? quota);
        final balls2 = m.wb == 10 ? quota : (ballsOf(m.ob) ?? quota);
        a.rf += m.sa;
        a.bf += balls1;
        a.ra += m.sb;
        a.ba += balls2;
        b.rf += m.sb;
        b.bf += balls2;
        b.ra += m.sa;
        b.ba += balls1;
      }
      if (m.sa == m.sb) {
        a.draws++;
        b.draws++;
        a.pts++;
        b.pts++;
      } else if (m.sa > m.sb) {
        a.wins++;
        b.losses++;
        a.pts += win;
      } else {
        b.wins++;
        a.losses++;
        b.pts += win;
      }
    }
    if (t.isCricket) {
      for (final r in rows) {
        r.nrr = (r.bf > 0 ? r.rf / (r.bf / 6) : 0) - (r.ba > 0 ? r.ra / (r.ba / 6) : 0);
      }
    }
    rows.sort((x, y) {
      var c = y.pts.compareTo(x.pts);
      if (c != 0) return c;
      if (t.isCricket) {
        c = y.nrr.compareTo(x.nrr);
        if (c != 0) return c;
      }
      c = y.diff.compareTo(x.diff);
      if (c != 0) return c;
      c = y.pf.compareTo(x.pf);
      return c != 0 ? c : x.player.compareTo(y.player);
    });
    return rows;
  }
  for (final m in bk.ms) {
    if (!m.done || m.bye || m.a == null || m.bb == null) continue;
    final a = rows[m.a!], b = rows[m.bb!];
    a.played++;
    b.played++;
    a.pf += m.sa;
    a.pa += m.sb;
    b.pf += m.sb;
    b.pa += m.sa;
    if (m.w == m.a) {
      a.wins++;
      b.losses++;
    } else {
      b.wins++;
      a.losses++;
    }
  }
  rows.sort((x, y) {
    final c = y.wins.compareTo(x.wins);
    if (c != 0) return c;
    final d = y.diff.compareTo(x.diff);
    return d != 0 ? d : x.player.compareTo(y.player);
  });
  return rows;
}

/// Round robin: every entrant plays every other once (circle method). Draws are allowed.
Bracket _buildLeague(Tournament t) {
  final n = t.players.length;
  final arr = <int>[for (var i = 0; i < n; i++) i];
  if (n.isOdd) arr.add(-1); // -1 = rest this round
  final rounds = arr.length - 1, half = arr.length ~/ 2;
  final ms = <BMatch>[];
  final by = <String, BMatch>{};
  final W = <List<BMatch>>[];
  for (var r = 0; r < rounds; r++) {
    final row = <BMatch>[];
    for (var i = 0; i < half; i++) {
      var x = arr[i], y = arr[arr.length - 1 - i];
      if (x == -1 || y == -1) continue;
      if (i == 0 && r.isOdd) {
        final tmp = x;
        x = y;
        y = tmp;
      }
      final m = BMatch('R', r + 1, row.length)
        ..a = x
        ..bb = y
        ..number = ms.length + 1;
      final res = t.results[m.id];
      if (res != null && res.a == x && res.b == y) {
        m.load(res);
        if (res.state == 'final') {
          m.done = true;
          m.w = res.sa > res.sb ? x : (res.sa < res.sb ? y : null);
          m.l = res.sa > res.sb ? y : (res.sa < res.sb ? x : null);
        }
      }
      by[m.id] = m;
      ms.add(m);
      row.add(m);
    }
    W.add(row);
    arr.insert(1, arr.removeLast()); // rotate everyone except the first
  }
  final played = ms.where((m) => m.done).length;
  final bk = Bracket(rounds, false, ms, by, W, [], null, null, null, ms.length, played, ms,
      league: true);
  if (ms.isNotEmpty && played == ms.length) {
    final table = standings(t, bk);
    return Bracket(rounds, false, ms, by, W, [], null, table[0].player,
        table.length > 1 ? table[1].player : null, ms.length, played, ms,
        league: true);
  }
  return bk;
}

/// The schedule entry for [m], only if it still refers to the same two entrants.
Sched? scheduleFor(Tournament t, BMatch m) {
  final s = t.schedule[m.id];
  return (s != null && s.a == m.a && s.b == m.bb) ? s : null;
}

/// "Sat 14 Nov · 3:30 PM · Court 1" or null when the match has no time.
String? scheduleLabel(Tournament t, BMatch m) {
  final s = scheduleFor(t, m);
  if (s == null) return null;
  return '${formatWhen(s.at)}${s.venue.isEmpty ? '' : ' · ${s.venue}'}';
}

/// "165" or, for cricket with wickets recorded, "165/4".
String scoreOf(Tournament t, BMatch m, bool sideA) {
  final runs = sideA ? m.sa : m.sb;
  final w = sideA ? m.wa : m.wb;
  return (t.isCricket && w != null) ? '$runs/$w' : '$runs';
}

/// Overs like "14.2" (14 overs, 2 balls) as a number of balls; null if empty or malformed.
int? ballsOf(String? overs) {
  if (overs == null) return null;
  final m = RegExp(r'^(\d{1,3})(?:\.([0-5]))?$').firstMatch(overs.trim());
  if (m == null) return null;
  return int.parse(m.group(1)!) * 6 + int.parse(m.group(2) ?? '0');
}
