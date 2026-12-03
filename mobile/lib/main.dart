import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'engine.dart';
import 'home_screen.dart';
import 'store.dart';
import 'ui_kit.dart';

const accent = Color(0xFF0A6B4A);
const liveRed = Color(0xFFD93A3F);

void main() {
  runApp(const BracketlineApp());
}

class BracketlineApp extends StatefulWidget {
  const BracketlineApp({super.key});
  @override
  State<BracketlineApp> createState() => _BracketlineAppState();
}

class _BracketlineAppState extends State<BracketlineApp> {
  final store = Store();
  final messenger = GlobalKey<ScaffoldMessengerState>();

  @override
  void initState() {
    super.initState();
    store.onError = (m) => messenger.currentState?.showSnackBar(SnackBar(content: Text(m)));
    store.onNotify = (m) => messenger.currentState?.showSnackBar(SnackBar(
        content: Row(children: [const Icon(Icons.notifications_active, color: Colors.white), const SizedBox(width: 10), Expanded(child: Text(m))]),
        behavior: SnackBarBehavior.floating,
        duration: const Duration(seconds: 5)));
    store.init();
  }

  @override
  void dispose() {
    store.dispose();
    super.dispose();
  }

  ThemeData _theme(Brightness b) {
    final dark = b == Brightness.dark;
    final cs = ColorScheme.fromSeed(
      seedColor: accent,
      brightness: b,
      primary: dark ? const Color(0xFF3FD593) : accent,
      onPrimary: dark ? const Color(0xFF06180F) : Colors.white,
    );
    final base = ThemeData(useMaterial3: true, colorScheme: cs, brightness: b);
    TextStyle head({double? fontSize, FontWeight? fontWeight, Color? color}) =>
        TextStyle(fontSize: fontSize, fontWeight: fontWeight ?? FontWeight.w700, color: color, letterSpacing: .2);
    return base.copyWith(
      scaffoldBackgroundColor: dark ? const Color(0xFF0E1511) : const Color(0xFFEDF0EA),
      textTheme: base.textTheme.copyWith(
        headlineSmall: base.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
        headlineMedium: base.textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w700),
        titleLarge: base.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        titleTextStyle: head(fontSize: 26, fontWeight: FontWeight.w700, color: cs.onSurface),
      ),
      cardTheme: CardThemeData(
        elevation: 0,
        color: dark ? const Color(0xFF16201A) : const Color(0xFFFBFCF9),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: dark ? const Color(0xFF2B3B31) : const Color(0xFFCBD3C6)),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
            minimumSize: const Size(0, 46), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10))),
      ),
      chipTheme: ChipThemeData(shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(99))),
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: store,
        builder: (context, _) => MaterialApp(
          title: 'Bracketline',
          debugShowCheckedModeBanner: false,
          scaffoldMessengerKey: messenger,
          themeMode: store.themeMode,
          theme: _theme(Brightness.light),
          darkTheme: _theme(Brightness.dark),
          home: SplashGate(store: store, child: HomeScreen(store: store)),
        ),
      );
}

String formatName(Tournament t) => switch (t.format) {
      'double' => 'Double elimination',
      'league' => 'Round robin (league)',
      _ => 'Single elimination',
    };

class StatusChip extends StatelessWidget {
  final String status;
  const StatusChip(this.status, {super.key});
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final (label, bg, fg) = switch (status) {
      'done' => ('COMPLETE', accent, Colors.white),
      'live' => ('LIVE', liveRed, Colors.white),
      _ => ('NOT STARTED', cs.surfaceContainerHighest, cs.onSurfaceVariant),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 2),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(99)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (status == 'live') ...[PulsingDot(color: fg, size: 7), const SizedBox(width: 6)],
        Text(label, style: TextStyle(color: fg, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: .8)),
      ]),
    );
  }
}

/* ------------------------------ Detail ------------------------------ */

class DetailScreen extends StatefulWidget {
  final Store store;
  final String id;
  const DetailScreen({super.key, required this.store, required this.id});
  @override
  State<DetailScreen> createState() => _DetailScreenState();
}

class _DetailScreenState extends State<DetailScreen> {
  Store get store => widget.store;

  Future<void> _confirmDelete(Tournament t) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Delete tournament?'),
        content: Text('“${t.name}” and all its scores will be removed.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Delete')),
        ],
      ),
    );
    if (ok == true) {
      store.remove(t.id);
      if (mounted) Navigator.pop(context);
    }
  }

  Future<void> _menu(String v, Tournament t) async {
    final msg = ScaffoldMessenger.of(context);
    switch (v) {
      case 'link':
        final url = '${store.serverUrl.replaceAll(RegExp(r'/+$'), '')}/#results-${t.id}';
        await Clipboard.setData(ClipboardData(text: url));
        msg.showSnackBar(SnackBar(content: Text('Copied: $url')));
      case 'edit':
        final n = TextEditingController(text: t.name), g = TextEditingController(text: t.game);
        final ok = await showDialog<bool>(
          context: context,
          builder: (c) => AlertDialog(
            title: const Text('Edit tournament'),
            content: Column(mainAxisSize: MainAxisSize.min, children: [
              TextField(controller: n, decoration: const InputDecoration(labelText: 'Name')),
              TextField(controller: g, decoration: const InputDecoration(labelText: 'Sport or game')),
            ]),
            actions: [
              TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
              FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Save')),
            ],
          ),
        );
        if (ok == true && n.text.trim().isNotEmpty) {
          t.name = n.text.trim();
          t.game = g.text.trim();
          store.commit(t);
        }
      case 'dup':
        final c = Tournament(
            id: newTournamentId(), name: '${t.name} (copy)', game: t.game, format: t.format, players: [...t.players]);
        store.commit(c);
        if (!mounted) return;
        Navigator.pushReplacement(context, appRoute((_) => DetailScreen(store: store, id: c.id)));
      case 'reset':
        final ok = await showDialog<bool>(
          context: context,
          builder: (c) => AlertDialog(
            title: const Text('Reset all scores?'),
            content: const Text('The bracket goes back to round one.'),
            actions: [
              TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
              FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Reset')),
            ],
          ),
        );
        if (ok == true) {
          t.results.clear();
          store.commit(t);
        }
      case 'del':
        _confirmDelete(t);
    }
  }

  void _openMatch(Tournament t, String matchId) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => ScoreSheet(store: store, tid: t.id, mid: matchId),
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: store,
        builder: (context, _) {
          final t = store.cache[widget.id];
          if (t == null) {
            return Scaffold(
                appBar: AppBar(),
                body: Center(
                    child: Text(store.loaded ? 'Tournament not found' : 'Loading…')));
          }
          final edit = store.canEdit(t);
          final bk = buildBracket(t);
          final s = statusOf(t, bk);
          return DefaultTabController(
            length: bk.league ? 2 : 3,
            child: Scaffold(
              appBar: AppBar(
                title: Text(t.name),
                actions: [
                  IconButton(
                      tooltip: store.isFollowing(t.id) ? 'Stop notifications' : 'Notify me about this tournament',
                      icon: Icon(store.isFollowing(t.id) ? Icons.notifications_active : Icons.notifications_none),
                      onPressed: () {
                        store.toggleFollow(t.id);
                        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
                            content: Text(store.isFollowing(t.id)
                                ? 'You will be notified when matches go live or finish'
                                : 'Notifications off for this tournament')));
                      }),
                  if (edit && t.results.isEmpty)
                    IconButton(
                        tooltip: 'Reshuffle seeds',
                        icon: const Icon(Icons.shuffle),
                        onPressed: () {
                          t.players.shuffle(Random());
                          store.commit(t);
                        }),
                  PopupMenuButton<String>(
                    onSelected: (v) => _menu(v, t),
                    itemBuilder: (_) => [
                      const PopupMenuItem(value: 'link', child: Text('Copy results link')),
                      if (edit) ...const [
                        PopupMenuItem(value: 'edit', child: Text('Edit name & game')),
                        PopupMenuItem(value: 'dup', child: Text('Duplicate')),
                        PopupMenuItem(value: 'reset', child: Text('Reset all scores')),
                        PopupMenuItem(value: 'del', child: Text('Delete')),
                      ],
                    ],
                  ),
                ],
                bottom: TabBar(tabs: bk.league
                    ? const [Tab(text: 'Fixtures'), Tab(text: 'Table')]
                    : const [Tab(text: 'Bracket'), Tab(text: 'Matches'), Tab(text: 'Standings')]),
              ),
              body: TabBarView(children: bk.league ? [
                ListView(padding: const EdgeInsets.all(16), children: [
                  _header(context, t, bk, s, edit),
                  _fixtures(context, t, bk, edit),
                ]),
                ListView(padding: const EdgeInsets.all(16), children: [_standings(context, t, bk)]),
              ] : [
                ListView(padding: const EdgeInsets.all(16), children: [
                  _header(context, t, bk, s, edit),
                  _section(context, bk.dbl ? 'Winners bracket' : 'Bracket'),
                  BracketView(t: t, bk: bk, rows: bk.W, b: 'W', edit: edit, onTap: (m) => _openMatch(t, m)),
                  if (bk.dbl) ...[
                    _section(context, 'Losers bracket'),
                    BracketView(t: t, bk: bk, rows: bk.L, b: 'L', edit: edit, onTap: (m) => _openMatch(t, m)),
                    _section(context, 'Grand final'),
                    BracketView(
                        t: t, bk: bk, rows: [[bk.G!]], b: 'G', edit: edit, onTap: (m) => _openMatch(t, m)),
                  ],
                ]),
                ListView(padding: const EdgeInsets.all(16), children: [_feed(context, t, bk, edit)]),
                ListView(padding: const EdgeInsets.all(16), children: [_standings(context, t, bk)]),
              ]),
            ),
          );
        },
      );

  Widget _header(BuildContext context, Tournament t, Bracket bk, String s, bool edit) =>
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
          StatusChip(s),
          Text('${t.game.isEmpty ? 'Tournament' : t.game} · ${formatName(t)}${t.isCricket ? ' · ${t.oversPerSide} overs' : ''}'),
          Text('${t.players.length} entrants · ${bk.played}/${bk.total} matches'),
          if (t.ownerName.isNotEmpty) Text('by ${t.ownerName}'),
        ]),
        if (edit)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text('Tap any match to enter or update its score.', style: Theme.of(context).textTheme.bodySmall),
          ),
        if (bk.champ != null)
          _ChampionBanner(
              champion: t.pname(bk.champ),
              runnerUp: (bk.runner != null && bk.runner! >= 0) ? t.pname(bk.runner) : null),
      ]);

  /// League fixtures: a plain list of matches (Match 1, Match 2, ...) grouped by what is happening, no rounds.
  Widget _fixtures(BuildContext context, Tournament t, Bracket bk, bool edit) {
    final cs = Theme.of(context).colorScheme;
    // Scheduled matches by date/time first, then the rest in match-number order.
    int byTime(BMatch x, BMatch y) {
      final a = scheduleFor(t, x)?.at, b = scheduleFor(t, y)?.at;
      if (a != null && b != null) {
        final c = a.compareTo(b);
        if (c != 0) return c;
      } else if (a != null) {
        return -1;
      } else if (b != null) {
        return 1;
      }
      return x.number.compareTo(y.number);
    }

    final live = bk.ms.where((m) => m.isLive).toList()..sort(byTime);
    final up = bk.ms.where((m) => !m.done && !m.isLive).toList()..sort(byTime);
    final done = bk.ms.where((m) => m.done).toList()..sort((x, y) => y.number.compareTo(x.number));

    Widget card(BMatch m) => Card(
          margin: const EdgeInsets.only(bottom: 6),
          shape: m.isLive
              ? RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14), side: const BorderSide(color: liveRed, width: 1.6))
              : null,
          child: ListTile(
            dense: true,
            onTap: edit ? () => _openMatch(t, m.id) : null,
            leading: CircleAvatar(
              radius: 16,
              backgroundColor: cs.primaryContainer,
              child: Text('${m.number}',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: cs.onPrimaryContainer)),
            ),
            title: Text('${t.pname(m.a)}  v  ${t.pname(m.bb)}', maxLines: 1, overflow: TextOverflow.ellipsis),
            subtitle: Text(
                m.isLive ? '● LIVE' : (m.done ? 'Full time' : (scheduleLabel(t, m) ?? 'Date to be announced')),
                style: TextStyle(color: m.isLive ? liveRed : cs.onSurfaceVariant)),
            trailing: Text(m.state != null ? '${scoreOf(t, m, true)} – ${scoreOf(t, m, false)}' : 'vs',
                style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
          ),
        );

    Widget group(String title, List<BMatch> l) => l.isEmpty
        ? const SizedBox.shrink()
        : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            _section(context, '$title (${l.length})'),
            for (final m in l) card(m),
          ]);

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      group('Live now', live),
      group('Upcoming', up),
      group('Completed', done),
    ]);
  }

  Widget _leagueTable(BuildContext context, Tournament t, Bracket bk) {
    final rows = standings(t, bk);
    final cs = Theme.of(context).colorScheme;
    final h = TextStyle(fontSize: 11, letterSpacing: .8, color: cs.onSurfaceVariant, fontWeight: FontWeight.w700);
    Widget c(String x, double w, {bool bold = false}) =>
        SizedBox(width: w, child: Text(x, textAlign: TextAlign.center, style: TextStyle(fontWeight: bold ? FontWeight.w800 : FontWeight.w400)));
    Widget hc(String x, double w) => SizedBox(width: w, child: Text(x, textAlign: TextAlign.center, style: h));
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(children: [
          Row(children: [
            SizedBox(width: 24, child: Text('#', style: h)),
            Expanded(child: Text('TEAM', style: h)),
            hc('P', 24), hc('W', 24), hc(t.isCricket ? 'T' : 'D', 24), hc('L', 24), hc(t.isCricket ? 'NRR' : 'GD', t.isCricket ? 54 : 34), hc('PTS', 38),
          ]),
          const Divider(),
          for (var i = 0; i < rows.length; i++)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Row(children: [
                SizedBox(width: 24, child: Text('${i + 1}')),
                Expanded(
                    child: Text(t.players[rows[i].player],
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontWeight: i == 0 && rows[i].played > 0 ? FontWeight.w800 : FontWeight.w500))),
                c('${rows[i].played}', 24), c('${rows[i].wins}', 24), c('${rows[i].draws}', 24), c('${rows[i].losses}', 24),
                t.isCricket
                    ? c('${rows[i].nrr >= 0 ? '+' : ''}${rows[i].nrr.toStringAsFixed(3)}', 54)
                    : c(rows[i].diff > 0 ? '+${rows[i].diff}' : '${rows[i].diff}', 34),
                c('${rows[i].pts}', 38, bold: true),
              ]),
            ),
          const SizedBox(height: 4),
          Align(
              alignment: Alignment.centerLeft,
              child: Text(t.isCricket ? 'Win 2 pts · Tie / no result 1 pt · Ties broken by net run rate (NRR).' : 'Win 3 pts · Draw 1 pt · Ties broken by goal difference, then goals scored.', style: h.copyWith(fontWeight: FontWeight.w400))),
        ]),
      ),
    );
  }

  Widget _standings(BuildContext context, Tournament t, Bracket bk) {
    if (bk.league) return _leagueTable(context, t, bk);
    final rows = standings(t, bk);
    final cs = Theme.of(context).colorScheme;
    TextStyle h = TextStyle(fontSize: 11, letterSpacing: 1, color: cs.onSurfaceVariant, fontWeight: FontWeight.w700);
    Widget cell(String x, double w, {bool bold = false, TextAlign a = TextAlign.center}) => SizedBox(
        width: w, child: Text(x, textAlign: a, style: TextStyle(fontWeight: bold ? FontWeight.w800 : FontWeight.w400)));
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(children: [
          Row(children: [
            SizedBox(width: 28, child: Text('#', style: h)),
            Expanded(child: Text('PLAYER', style: h)),
            SizedBox(width: 30, child: Text('W', textAlign: TextAlign.center, style: h)),
            SizedBox(width: 30, child: Text('L', textAlign: TextAlign.center, style: h)),
            SizedBox(width: 46, child: Text('+/-', textAlign: TextAlign.center, style: h)),
          ]),
          const Divider(),
          for (var i = 0; i < rows.length; i++)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Row(children: [
                cell('${i + 1}', 28, a: TextAlign.left),
                Expanded(
                    child: Text(t.players[rows[i].player],
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontWeight: bk.champ == rows[i].player ? FontWeight.w800 : FontWeight.w500))),
                cell('${rows[i].wins}', 30, bold: true),
                cell('${rows[i].losses}', 30),
                cell(rows[i].diff > 0 ? '+${rows[i].diff}' : '${rows[i].diff}', 46),
              ]),
            ),
        ]),
      ),
    );
  }

  Widget _section(BuildContext c, String title) => Padding(
      padding: const EdgeInsets.only(top: 22, bottom: 8),
      child: Text(title, style: Theme.of(c).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)));

  Widget _feed(BuildContext context, Tournament t, Bracket bk, bool edit) {
    final live = bk.real.where((m) => m.isLive).toList();
    final up = bk.real.where((m) => m.ready && !m.done && m.state != 'live').toList()
      ..sort((x, y) {
        final a = scheduleFor(t, x)?.at, b = scheduleFor(t, y)?.at;
        if (a == null && b == null) return 0;
        if (a == null) return 1;
        if (b == null) return -1;
        return a.compareTo(b);
      });
    final fin = bk.real.where((m) => m.done).toList().reversed.toList();
    Widget col(String title, List<BMatch> arr, String empty) => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
                padding: const EdgeInsets.only(top: 8, bottom: 4),
                child: Text(title.toUpperCase(),
                    style: Theme.of(context).textTheme.labelLarge?.copyWith(letterSpacing: 1))),
            if (arr.isEmpty) Text(empty, style: Theme.of(context).textTheme.bodySmall),
            for (final m in arr)
              Card(
                margin: const EdgeInsets.only(bottom: 6),
                child: ListTile(
                  dense: true,
                  onTap: edit ? () => _openMatch(t, m.id) : null,
                  title: Text('${t.pname(m.a)}  v  ${t.pname(m.bb)}',
                      maxLines: 1, overflow: TextOverflow.ellipsis),
                  subtitle: Text(bk.matchName(m) + (m.done || scheduleLabel(t, m) == null ? '' : ' · ${scheduleLabel(t, m)}')),
                  trailing: Text(m.state != null ? '${scoreOf(t, m, true)} – ${scoreOf(t, m, false)}' : 'vs',
                      style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                ),
              ),
          ],
        );
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      col('Live now', live, 'No match is live.'),
      col('Up next', up, 'No matches waiting.'),
      col('Results', fin, 'No finished matches yet.'),
    ]);
  }
}

/* ----------------------------- Bracket view ----------------------------- */

class BracketView extends StatelessWidget {
  final Tournament t;
  final Bracket bk;
  final List<List<BMatch>> rows;
  final String b;
  final bool edit;
  final void Function(String) onTap;
  const BracketView(
      {super.key,
      required this.t,
      required this.bk,
      required this.rows,
      required this.b,
      required this.edit,
      required this.onTap});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final cols = <Widget>[];
    for (var ri = 0; ri < rows.length; ri++) {
      final vis = rows[ri].where((m) => !(m.a == -1 && m.bb == -1)).toList();
      if (vis.isEmpty) continue;
      cols.add(SizedBox(
        width: 200,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(bk.roundName(b, ri + 1).toUpperCase(),
              style: Theme.of(context)
                  .textTheme
                  .labelSmall
                  ?.copyWith(letterSpacing: 1, color: cs.onSurfaceVariant)),
          const SizedBox(height: 8),
          for (final m in vis)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: FadeSlideIn(
                  key: ValueKey(m.id),
                  delay: Duration(milliseconds: 90 * ri),
                  child: _MatchCard(t: t, m: m, edit: edit, onTap: () => onTap(m.id))),
            ),
        ]),
      ));
      cols.add(const SizedBox(width: 20));
    }
    return Container(
      decoration: BoxDecoration(
          color: cs.surfaceContainerLow,
          border: Border.all(color: cs.outlineVariant),
          borderRadius: BorderRadius.circular(12)),
      padding: const EdgeInsets.all(12),
      child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: cols)),
    );
  }
}

class _MatchCard extends StatelessWidget {
  final Tournament t;
  final BMatch m;
  final bool edit;
  final VoidCallback onTap;
  const _MatchCard({required this.t, required this.m, required this.edit, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final live = m.isLive;
    final show = m.ready && m.state != null;
    Widget row(int? v, String score, bool win, bool lose) => Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          child: Row(children: [
            SizedBox(
                width: 20,
                child: Text(v != null && v >= 0 ? '${v + 1}' : '',
                    style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12))),
            Expanded(
                child: Text(t.pname(v),
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                        fontWeight: win ? FontWeight.w700 : FontWeight.w400,
                        fontStyle: v == null ? FontStyle.italic : FontStyle.normal,
                        color: (lose || v == null) ? cs.onSurfaceVariant : null))),
            if (show)
              AnimatedSwitcher(
                duration: const Duration(milliseconds: 280),
                transitionBuilder: (w, a) => ScaleTransition(scale: a, child: FadeTransition(opacity: a, child: w)),
                child: Text(score,
                    key: ValueKey(score),
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: win ? accent : null)),
              ),
          ]),
        );
    final wa = m.done && m.w == m.a && !m.bye, wb = m.done && m.w == m.bb && !m.bye;
    final label = m.b == 'G' ? 'GF' : '${m.b}${m.r} · ${m.i + 1}';
    final when = m.done ? null : scheduleLabel(t, m);
    return Opacity(
      opacity: m.bye ? .45 : 1,
      child: Material(
        color: cs.surface,
        shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(8),
            side: BorderSide(color: live ? liveRed : cs.outlineVariant, width: live ? 1.6 : 1)),
        child: InkWell(
          borderRadius: BorderRadius.circular(8),
          onTap: (edit && m.ready) ? onTap : null,
          child: Column(children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(10, 4, 10, 0),
              child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                Text(label, style: TextStyle(fontSize: 10, color: cs.onSurfaceVariant, letterSpacing: .8)),
                if (live)
                  const Text('● LIVE', style: TextStyle(fontSize: 10, color: liveRed, fontWeight: FontWeight.w700))
                else if (m.done && !m.bye)
                  Text('FINAL', style: TextStyle(fontSize: 10, color: cs.onSurfaceVariant)),
              ]),
            ),
            row(m.a, scoreOf(t, m, true), wa, wb),
            Divider(height: 1, color: cs.outlineVariant),
            row(m.bb, scoreOf(t, m, false), wb, wa),
            if (when != null)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: cs.primaryContainer.withValues(alpha: .5),
                  borderRadius: const BorderRadius.vertical(bottom: Radius.circular(8)),
                ),
                child: Row(children: [
                  Icon(Icons.schedule, size: 12, color: cs.onPrimaryContainer),
                  const SizedBox(width: 5),
                  Expanded(
                      child: Text(when,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 10.5, color: cs.onPrimaryContainer, fontWeight: FontWeight.w600))),
                ]),
              ),
          ]),
        ),
      ),
    );
  }
}

/* ------------------------------ Score sheet ------------------------------ */

class ScoreSheet extends StatelessWidget {
  final Store store;
  final String tid, mid;
  const ScoreSheet({super.key, required this.store, required this.tid, required this.mid});

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: store,
        builder: (context, _) {
          final t = store.cache[tid];
          if (t == null) return const SizedBox(height: 120);
          final bk = buildBracket(t);
          final m = bk.by[mid];
          if (m == null || !m.ready) {
            return const SizedBox(height: 120, child: Center(child: Text('Match not available')));
          }
          final sa = m.state != null ? m.sa : 0, sb = m.state != null ? m.sb : 0;
          final st = m.state ?? 'none';
          final cur = t.results[m.id];

          Result fresh() => (cur != null && cur.a == m.a && cur.b == m.bb)
              ? cur.copy()
              : Result(a: m.a!, b: m.bb!, state: 'live');

          void apply(void Function(Result r) f) {
            final r = fresh();
            f(r);
            t.results[m.id] = r;
            store.commit(t);
            HapticFeedback.selectionClick();
          }

          Widget side(String who, int score, bool isA) => Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(children: [
                  Expanded(
                      child: Text(who,
                          style: Theme.of(context).textTheme.titleMedium,
                          overflow: TextOverflow.ellipsis)),
                  IconButton.outlined(
                      onPressed: () => apply((r) {
                            if (m.state == null) r.state = 'live';
                            if (isA) {
                              r.sa = max(0, r.sa - 1);
                            } else {
                              r.sb = max(0, r.sb - 1);
                            }
                          }),
                      icon: const Icon(Icons.remove)),
                  SizedBox(
                      width: 52,
                      child: AnimatedSwitcher(
                          duration: const Duration(milliseconds: 260),
                          transitionBuilder: (w, a) => ScaleTransition(scale: a, child: FadeTransition(opacity: a, child: w)),
                          child: Text('$score',
                              key: ValueKey(score),
                              textAlign: TextAlign.center,
                              style: Theme.of(context).textTheme.headlineMedium))),
                  IconButton.outlined(
                      onPressed: () => apply((r) {
                            if (m.state == null) r.state = 'live';
                            if (isA) {
                              r.sa += 1;
                            } else {
                              r.sb += 1;
                            }
                          }),
                      icon: const Icon(Icons.add)),
                ]),
              );

          final tie = st == 'final' && sa == sb && !bk.league;
          return SafeArea(
            child: SingleChildScrollView(
             child: Padding(
              padding: EdgeInsets.fromLTRB(20, 0, 20, 16 + MediaQuery.of(context).viewInsets.bottom),
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                  Text(bk.matchName(m), style: Theme.of(context).textTheme.titleLarge),
                  StatusChip(st == 'final' ? 'done' : st == 'live' ? 'live' : 'new'),
                ]),
                const SizedBox(height: 8),
                if (t.isCricket)
                  _CricketScores(key: ValueKey(m.id), store: store, t: t, m: m)
                else ...[
                  side(t.pname(m.a), sa, true),
                  side(t.pname(m.bb), sb, false),
                ],
                if (tie)
                  const Text('Final scores cannot be tied. Adjust the score to pick a winner.',
                      style: TextStyle(color: Color(0xFFA8730A))),
                if (m.done && bk.downstreamPlayed(m))
                  const Text('Changing this result resets later matches that depend on it.',
                      style: TextStyle(color: Color(0xFFA8730A))),
                if (!m.done) _ScheduleEditor(key: ValueKey(m.id), store: store, t: t, m: m),
                const SizedBox(height: 12),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  if (st == 'final')
                    OutlinedButton(
                        onPressed: () => apply((r) => r.state = 'live'),
                        child: const Text('Reopen as live'))
                  else
                    FilledButton(
                        onPressed: (sa == sb && !bk.league) ? null : () => apply((r) => r.state = 'final'),
                        child: const Text('Finalize result')),
                  if (st == 'none')
                    OutlinedButton(
                        onPressed: () => apply((r) => r.state = 'live'),
                        child: const Text('Mark live')),
                  if (st != 'none')
                    TextButton(
                        onPressed: () {
                          t.results.remove(m.id);
                          store.commit(t);
                        },
                        child: const Text('Clear score')),
                  TextButton(onPressed: () => Navigator.pop(context), child: const Text('Done')),
                ]),
              ]),
            ),
            ),
          );
        },
      );
}


/* ------------------------------ Login / Register ------------------------------ */

class AuthDialog extends StatefulWidget {
  final Store store;
  const AuthDialog({super.key, required this.store});
  @override
  State<AuthDialog> createState() => _AuthDialogState();
}

class _AuthDialogState extends State<AuthDialog> {
  final user = TextEditingController();
  final pass = TextEditingController();
  bool register = false, busy = false, hide = true;
  String? error;

  Future<void> _go() async {
    setState(() {
      busy = true;
      error = null;
    });
    final err = await widget.store.authenticate(user.text.trim(), pass.text, register: register);
    if (!mounted) return;
    if (err == null) {
      Navigator.pop(context, true);
    } else {
      setState(() {
        busy = false;
        error = err;
      });
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: Text(register ? 'Create account' : 'Log in'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(
              controller: user,
              autofocus: true,
              autocorrect: false,
              decoration: const InputDecoration(labelText: 'Username', prefixIcon: Icon(Icons.person_outline)),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: pass,
              obscureText: hide,
              onSubmitted: (_) => busy ? null : _go(),
              decoration: InputDecoration(
                labelText: 'Password',
                helperText: register ? 'At least 6 characters' : null,
                prefixIcon: const Icon(Icons.lock_outline),
                suffixIcon: IconButton(
                    icon: Icon(hide ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                    onPressed: () => setState(() => hide = !hide)),
              ),
            ),
            if (error != null)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Text(error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
              ),
            const SizedBox(height: 6),
            TextButton(
                onPressed: busy ? null : () => setState(() {
                      register = !register;
                      error = null;
                    }),
                child: Text(register ? 'Already have an account? Log in' : 'New here? Create an account')),
          ]),
        ),
        actions: [
          TextButton(onPressed: busy ? null : () => Navigator.pop(context, false), child: const Text('Cancel')),
          FilledButton(
              onPressed: busy ? null : _go,
              child: busy
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                  : Text(register ? 'Register' : 'Log in')),
        ],
      );
}

/* ------------------------------ Notifications ------------------------------ */

class NotificationsScreen extends StatefulWidget {
  final Store store;
  const NotificationsScreen({super.key, required this.store});
  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  Store get store => widget.store;
  late final Set<int> _wasUnread;

  @override
  void initState() {
    super.initState();
    _wasUnread = {for (final n in store.notices.where((n) => !n.read)) n.id};
    WidgetsBinding.instance.addPostFrameCallback((_) => store.markAllRead());
  }

  String _ago(int ts) {
    final d = DateTime.now().difference(DateTime.fromMillisecondsSinceEpoch(ts));
    if (d.inMinutes < 1) return 'just now';
    if (d.inHours < 1) return '${d.inMinutes} min ago';
    if (d.inDays < 1) return '${d.inHours} h ago';
    return '${d.inDays} d ago';
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: store,
        builder: (context, _) {
          final followed = store.follows.map((id) => store.cache[id]).whereType<Tournament>().toList();
          return Scaffold(
            appBar: AppBar(title: const Text('Notifications'), actions: [
              if (store.notices.isNotEmpty)
                IconButton(tooltip: 'Clear all', icon: const Icon(Icons.delete_sweep_outlined), onPressed: store.clearNotices),
            ]),
            body: ListView(padding: const EdgeInsets.all(16), children: [
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('Following', style: Theme.of(context).textTheme.titleMedium),
                    const SizedBox(height: 4),
                    if (followed.isEmpty)
                      const Text('Open a tournament and tap the bell to get alerts when its matches go live or finish.')
                    else
                      Wrap(spacing: 8, children: [
                        for (final t in followed)
                          InputChip(label: Text(t.name), onDeleted: () => store.toggleFollow(t.id)),
                      ]),
                    const SizedBox(height: 8),
                    Text('Alerts appear while the app is open. Closed-app push needs a Firebase setup.',
                        style: Theme.of(context).textTheme.bodySmall),
                  ]),
                ),
              ),
              const SizedBox(height: 8),
              if (store.notices.isEmpty)
                const Padding(padding: EdgeInsets.all(30), child: Center(child: Text('No alerts yet.'))),
              for (final n in store.notices)
                Card(
                  margin: const EdgeInsets.only(bottom: 6),
                  child: ListTile(
                    leading: Icon(n.text.contains('scheduled') ? Icons.event : n.text.startsWith('Final') ? Icons.flag_outlined : Icons.sports_score,
                        color: _wasUnread.contains(n.id) ? accent : null),
                    title: Text(n.text, style: TextStyle(fontWeight: _wasUnread.contains(n.id) ? FontWeight.w700 : FontWeight.w400)),
                    subtitle: Text('${n.tname} · ${_ago(n.ts)}'),
                    onTap: store.cache[n.tid] == null
                        ? null
                        : () => Navigator.push(context,
                            appRoute((_) => DetailScreen(store: store, id: n.tid))),
                  ),
                ),
            ]),
          );
        },
      );
}


/* ------------------------------ Champion banner ------------------------------ */

class _ChampionBanner extends StatelessWidget {
  final String champion;
  final String? runnerUp;
  const _ChampionBanner({required this.champion, this.runnerUp});

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: 1),
        duration: const Duration(milliseconds: 900),
        curve: Curves.elasticOut,
        builder: (_, v, child) => Transform.scale(scale: .6 + .4 * v, child: Opacity(opacity: v.clamp(0.0, 1.0), child: child)),
        child: Container(
          margin: const EdgeInsets.only(top: 14),
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [kGreen1, kGreen2]),
            boxShadow: [BoxShadow(color: kGreen1.withValues(alpha: .3), blurRadius: 18, offset: const Offset(0, 8))],
          ),
          child: Stack(children: [
            const Positioned.fill(child: Confetti()),
            Padding(
              padding: const EdgeInsets.all(20),
              child: Row(children: [
                const FloatingWidget(child: Icon(Icons.emoji_events, color: Color(0xFFFFD24D), size: 56)),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Text('CHAMPION', style: TextStyle(color: Colors.white70, letterSpacing: 2, fontSize: 12)),
                    Text(champion,
                        style: const TextStyle(color: Colors.white, fontSize: 32, fontWeight: FontWeight.w800)),
                    if (runnerUp != null) Text('Runner-up: $runnerUp', style: const TextStyle(color: Colors.white70)),
                  ]),
                ),
              ]),
            ),
          ]),
        ),
      );
}


/* ------------------------------ Match schedule editor ------------------------------ */

class _ScheduleEditor extends StatefulWidget {
  final Store store;
  final Tournament t;
  final BMatch m;
  const _ScheduleEditor({super.key, required this.store, required this.t, required this.m});
  @override
  State<_ScheduleEditor> createState() => _ScheduleEditorState();
}

class _ScheduleEditorState extends State<_ScheduleEditor> {
  late final TextEditingController venue;
  DateTime? when;

  @override
  void initState() {
    super.initState();
    final s = scheduleFor(widget.t, widget.m);
    venue = TextEditingController(text: s?.venue ?? '');
    when = s == null ? null : DateTime.tryParse(s.at);
  }

  @override
  void dispose() {
    venue.dispose();
    super.dispose();
  }

  Future<void> _pick() async {
    final now = DateTime.now();
    final d = await showDatePicker(
        context: context,
        initialDate: when ?? now,
        firstDate: now.subtract(const Duration(days: 1)),
        lastDate: now.add(const Duration(days: 730)));
    if (d == null || !mounted) return;
    final tm = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(when ?? now));
    if (tm == null || !mounted) return;
    setState(() => when = DateTime(d.year, d.month, d.day, tm.hour, tm.minute));
  }

  void _save() {
    final m = widget.m;
    widget.t.schedule[m.id] = Sched(a: m.a!, b: m.bb!, at: isoLocal(when!), venue: venue.text.trim());
    widget.store.commit(widget.t);
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Schedule saved')));
  }

  void _remove() {
    widget.t.schedule.remove(widget.m.id);
    widget.store.commit(widget.t);
    setState(() {
      when = null;
      venue.clear();
    });
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final saved = scheduleFor(widget.t, widget.m);
    final dirty = when != null && (saved == null || saved.at != isoLocal(when!) || saved.venue != venue.text.trim());
    return Container(
      margin: const EdgeInsets.only(top: 14),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: cs.surfaceContainerHighest.withValues(alpha: .4),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(Icons.event, size: 18, color: cs.primary),
          const SizedBox(width: 8),
          const Text('Schedule', style: TextStyle(fontWeight: FontWeight.w700)),
          const Spacer(),
          if (saved != null && !dirty) Icon(Icons.check_circle, size: 18, color: cs.primary),
        ]),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          onPressed: _pick,
          icon: const Icon(Icons.calendar_month_outlined),
          label: Text(when == null ? 'Set date & time' : formatWhen(isoLocal(when!))),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: venue,
          maxLength: 60,
          onChanged: (_) => setState(() {}),
          decoration: const InputDecoration(
              isDense: true,
              counterText: '',
              prefixIcon: Icon(Icons.place_outlined),
              hintText: 'Venue (optional), e.g. Court 1',
              border: OutlineInputBorder()),
        ),
        const SizedBox(height: 8),
        Row(children: [
          FilledButton.tonal(
              style: FilledButton.styleFrom(minimumSize: const Size(0, 40)),
              onPressed: dirty ? _save : null,
              child: const Text('Save schedule')),
          if (saved != null) TextButton(onPressed: _remove, child: const Text('Remove')),
        ]),
      ]),
    );
  }
}


/* ------------------------------ Cricket scoring ------------------------------ */

/// Runs (typed or +1/+2/+4/+6), wickets and overs for both sides. Every change is saved straight away.
class _CricketScores extends StatefulWidget {
  final Store store;
  final Tournament t;
  final BMatch m;
  const _CricketScores({super.key, required this.store, required this.t, required this.m});
  @override
  State<_CricketScores> createState() => _CricketScoresState();
}

class _CricketScoresState extends State<_CricketScores> {
  late final TextEditingController runsA, runsB, oversA, oversB;

  @override
  void initState() {
    super.initState();
    final res = widget.t.results[widget.m.id];
    final ok = res != null && res.a == widget.m.a && res.b == widget.m.bb;
    runsA = TextEditingController(text: ok ? '${res.sa}' : '0');
    runsB = TextEditingController(text: ok ? '${res.sb}' : '0');
    oversA = TextEditingController(text: ok ? (res.oa ?? '') : '');
    oversB = TextEditingController(text: ok ? (res.ob ?? '') : '');
  }

  @override
  void dispose() {
    runsA.dispose();
    runsB.dispose();
    oversA.dispose();
    oversB.dispose();
    super.dispose();
  }

  int _n(String s) => int.tryParse(s) ?? 0;

  void _write(void Function(Result r) change) {
    final m = widget.m, t = widget.t;
    final cur = t.results[m.id];
    final r = (cur != null && cur.a == m.a && cur.b == m.bb) ? cur.copy() : Result(a: m.a!, b: m.bb!, state: 'live');
    r.wa ??= 0;
    r.wb ??= 0;
    change(r);
    t.results[m.id] = r;
    widget.store.commit(t);
    HapticFeedback.selectionClick();
  }

  Widget _team(BuildContext context, String name, bool isA) {
    final cs = Theme.of(context).colorScheme;
    final runs = isA ? runsA : runsB, overs = isA ? oversA : oversB;
    final w = (isA ? widget.m.wa : widget.m.wb) ?? 0;
    final badOvers = overs.text.isNotEmpty && ballsOf(overs.text) == null;
    void setRuns(int v) => _write((r) => isA ? r.sa = v : r.sb = v);
    return Container(
      margin: const EdgeInsets.only(top: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: cs.surfaceContainerHighest.withValues(alpha: .4), borderRadius: BorderRadius.circular(14)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
        const SizedBox(height: 8),
        Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
          SizedBox(
            width: 104,
            child: TextField(
              controller: runs,
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              maxLength: 3,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800),
              decoration: const InputDecoration(labelText: 'Runs', counterText: '', isDense: true, border: OutlineInputBorder()),
              onChanged: (v) => setRuns(_n(v)),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Wrap(spacing: 6, runSpacing: 6, children: [
              for (final n in const [1, 2, 4, 6])
                ActionChip(
                  label: Text('+$n'),
                  visualDensity: VisualDensity.compact,
                  onPressed: () {
                    final v = _n(runs.text) + n;
                    runs.text = '${v > 999 ? 999 : v}';
                    setRuns(v > 999 ? 999 : v);
                  },
                ),
            ]),
          ),
        ]),
        const SizedBox(height: 10),
        Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, runSpacing: 8, children: [
          const Text('Wickets', style: TextStyle(fontWeight: FontWeight.w600)),
          IconButton.outlined(
              visualDensity: VisualDensity.compact,
              onPressed: w > 0 ? () => _write((r) => isA ? r.wa = w - 1 : r.wb = w - 1) : null,
              icon: const Icon(Icons.remove, size: 18)),
          SizedBox(width: 26, child: Text('$w', textAlign: TextAlign.center, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800))),
          IconButton.outlined(
              visualDensity: VisualDensity.compact,
              onPressed: w < 10 ? () => _write((r) => isA ? r.wa = w + 1 : r.wb = w + 1) : null,
              icon: const Icon(Icons.add, size: 18)),
          const SizedBox(width: 8),
          SizedBox(
            width: 112,
            child: TextField(
              controller: overs,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              maxLength: 5,
              decoration: InputDecoration(
                  labelText: 'Overs',
                  hintText: '14.2',
                  counterText: '',
                  isDense: true,
                  errorText: badOvers ? 'e.g. 14.2' : null,
                  border: const OutlineInputBorder()),
              onChanged: (v) {
                setState(() {});
                if (v.isEmpty) {
                  _write((r) => isA ? r.oa = null : r.ob = null);
                } else if (ballsOf(v) != null) {
                  _write((r) => isA ? r.oa = v.trim() : r.ob = v.trim());
                }
              },
            ),
          ),
        ]),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        _team(context, widget.t.pname(widget.m.a), true),
        _team(context, widget.t.pname(widget.m.bb), false),
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text('Overs: 14.2 means 14 overs and 2 balls. A side that is all out is counted as having faced the full ${widget.t.oversPerSide} overs for NRR.',
              style: TextStyle(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
        ),
      ]);
}
