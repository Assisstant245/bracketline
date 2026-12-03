import 'dart:math';
import 'package:flutter/material.dart';
import 'engine.dart';
import 'main.dart';
import 'new_tournament.dart';
import 'store.dart';
import 'ui_kit.dart';

IconData sportIcon(String game) {
  final g = game.toLowerCase();
  bool has(List<String> w) => w.any(g.contains);
  if (has(['football', 'soccer', 'futsal'])) return Icons.sports_soccer;
  if (has(['cricket'])) return Icons.sports_cricket;
  if (has(['basket'])) return Icons.sports_basketball;
  if (has(['volley'])) return Icons.sports_volleyball;
  if (has(['tennis', 'badminton', 'ping', 'squash'])) return Icons.sports_tennis;
  if (has(['hockey'])) return Icons.sports_hockey;
  if (has(['chess', 'ludo', 'carrom'])) return Icons.extension_outlined;
  if (has(['valorant', 'cs', 'league', 'rocket', 'pubg', 'fifa', 'dota', 'game', 'esport', 'fortnite'])) {
    return Icons.sports_esports;
  }
  return Icons.emoji_events_outlined;
}

class _Info {
  final Tournament t;
  final Bracket bk;
  final String status;
  _Info(this.t, this.bk, this.status);
}

class HomeScreen extends StatefulWidget {
  final Store store;
  const HomeScreen({super.key, required this.store});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  Store get store => widget.store;
  String filter = 'all'; // all | live | new | done
  String query = '';

  void _snack(String m) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));

  Future<void> _login() async {
    final ok = await showDialog<bool>(context: context, builder: (_) => AuthDialog(store: store));
    if (ok == true && mounted) _snack('Welcome, ${store.user?.username}!');
  }

  Future<void> _logout() async {
    await store.logout();
    if (mounted) _snack('Logged out');
  }

  Future<void> _settings() async {
    final url = TextEditingController(text: store.serverUrl);
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Server'),
        content: TextField(
          controller: url,
          keyboardType: TextInputType.url,
          decoration: const InputDecoration(
              labelText: 'Server URL',
              helperText: 'Android emulator: http://10.0.2.2:3000\nPhone: http://<PC-IP>:3000'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Save')),
        ],
      ),
    );
    if (ok == true) {
      await store.saveServerUrl(url.text);
      if (mounted) _snack(store.error == null ? 'Connected' : store.error!);
    }
  }

  void _openNew() => Navigator.push(context, appRoute((_) => NewTournamentScreen(store: store)));

  void _createDemo() {
    final rnd = Random();
    final names = ['Night Owls', 'Ironclad', 'Redline', 'Volt Five', 'Kestrel', 'Harbor FC', 'Slingshot', 'Moonrise'];
    final t = Tournament(id: newTournamentId(), name: 'Demo Cup', game: 'Football', players: names);
    final bk = buildBracket(t);
    var n = 0;
    for (final m in bk.W[0]) {
      final w = rnd.nextInt(3) + 1, l = rnd.nextInt(w);
      final aWins = rnd.nextBool();
      t.results[m.id] = Result(a: m.a!, b: m.bb!, sa: aWins ? w : l, sb: aWins ? l : w, state: n++ == 3 ? 'live' : 'final');
    }
    store.commit(t);
    _snack('Demo tournament created');
  }

  /* ------------------------------ header ------------------------------ */

  Widget _header(BuildContext context, int total, int live, int done) {
    final name = store.user?.username;
    Widget tile(IconData icon, int n, String label) => Expanded(
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 12),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: .14),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: Colors.white.withValues(alpha: .18)),
            ),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(icon, color: Colors.white70, size: 18),
              const SizedBox(height: 8),
              CountUp(n, style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.w800, height: 1)),
              const SizedBox(height: 2),
              Text(label, style: const TextStyle(color: Colors.white70, fontSize: 12)),
            ]),
          ),
        );
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: const BoxDecoration(
        gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [kGreen1, kGreen2]),
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(30)),
      ),
      child: Stack(children: [
        Positioned(right: -40, top: -50, child: _circle(180, .08)),
        Positioned(left: -50, bottom: -70, child: _circle(170, .07)),
        Padding(
          padding: EdgeInsets.fromLTRB(16, MediaQuery.of(context).padding.top + 10, 16, 20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              const BracketLogo(size: 28),
              const SizedBox(width: 10),
              const Expanded(
                child: Text('Bracketline',
                    style: TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w800, letterSpacing: .5)),
              ),
              IconButton(
                tooltip: 'Notifications',
                color: Colors.white,
                onPressed: () => Navigator.push(context, appRoute((_) => NotificationsScreen(store: store))),
                icon: Badge(
                    isLabelVisible: store.unread > 0,
                    label: Text('${store.unread}'),
                    child: const Icon(Icons.notifications_outlined, color: Colors.white)),
              ),
              PopupMenuButton<String>(
                tooltip: 'Menu',
                icon: store.loggedIn
                    ? CircleAvatar(
                        radius: 15,
                        backgroundColor: Colors.white,
                        child: Text(name![0].toUpperCase(),
                            style: const TextStyle(color: kGreen1, fontWeight: FontWeight.w800)))
                    : const Icon(Icons.more_vert, color: Colors.white),
                onSelected: (v) {
                  if (v == 'theme') {
                    store.setThemeMode(
                        Theme.of(context).brightness == Brightness.dark ? ThemeMode.light : ThemeMode.dark);
                  } else if (v == 'server') {
                    _settings();
                  } else if (v == 'login') {
                    _login();
                  } else if (v == 'logout') {
                    _logout();
                  }
                },
                itemBuilder: (_) => [
                  if (store.loggedIn)
                    PopupMenuItem(enabled: false, child: Text('Signed in as $name')),
                  PopupMenuItem(
                      value: 'theme',
                      child: Text(Theme.of(context).brightness == Brightness.dark ? 'Light mode' : 'Dark mode')),
                  const PopupMenuItem(value: 'server', child: Text('Server settings')),
                  store.loggedIn
                      ? const PopupMenuItem(value: 'logout', child: Text('Log out'))
                      : const PopupMenuItem(value: 'login', child: Text('Log in / Register')),
                ],
              ),
            ]),
            const SizedBox(height: 14),
            Text(store.loggedIn ? 'Hello, $name 👋' : 'Welcome 👋',
                style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.w800)),
            const SizedBox(height: 2),
            Text(store.loggedIn ? 'Ready to run a tournament?' : 'Follow brackets and live scores.',
                style: const TextStyle(color: Colors.white70, fontSize: 15)),
            const SizedBox(height: 18),
            Row(children: [
              tile(Icons.emoji_events_outlined, total, 'Tournaments'),
              const SizedBox(width: 10),
              tile(Icons.sensors, live, 'Live now'),
              const SizedBox(width: 10),
              tile(Icons.verified_outlined, done, 'Completed'),
            ]),
          ]),
        ),
      ]),
    );
  }

  Widget _circle(double d, double a) => Container(
      width: d, height: d, decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: a)));

  /* ------------------------------ sections ------------------------------ */

  Widget _title(BuildContext context, String text, {Widget? lead, Widget? trail}) => Padding(
        padding: const EdgeInsets.only(top: 22, bottom: 10),
        child: Row(children: [
          if (lead != null) ...[lead, const SizedBox(width: 8)],
          Expanded(child: Text(text, style: Theme.of(context).textTheme.titleLarge)),
          ?trail,
        ]),
      );

  Widget _liveStrip(BuildContext context, List<(_Info, BMatch)> live) {
    final cs = Theme.of(context).colorScheme;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      _title(context, 'Live now', lead: const PulsingDot(color: liveRed, size: 10)),
      SizedBox(
        height: 120,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          clipBehavior: Clip.none,
          itemCount: live.length,
          separatorBuilder: (_, _) => const SizedBox(width: 12),
          itemBuilder: (context, i) {
            final (info, m) = live[i];
            final t = info.t;
            Widget row(int? p, String score) => Row(children: [
                  Expanded(child: Text(t.pname(p), maxLines: 1, overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15))),
                  AnimatedSwitcher(
                    duration: const Duration(milliseconds: 280),
                    transitionBuilder: (w, a) => ScaleTransition(scale: a, child: w),
                    child: Text(score, key: ValueKey(score),
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 20)),
                  ),
                ]);
            return SizedBox(
              width: 250,
              child: Card(
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16), side: const BorderSide(color: liveRed, width: 1.4)),
                child: InkWell(
                  borderRadius: BorderRadius.circular(16),
                  onTap: () => Navigator.push(context, appRoute((_) => DetailScreen(store: store, id: t.id))),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        const Text('LIVE',
                            style: TextStyle(color: liveRed, fontSize: 11, fontWeight: FontWeight.w800, letterSpacing: 1.2)),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(t.name, maxLines: 1, overflow: TextOverflow.ellipsis,
                              style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant)),
                        ),
                      ]),
                      const SizedBox(height: 8),
                      row(m.a, scoreOf(t, m, true)),
                      const SizedBox(height: 4),
                      row(m.bb, scoreOf(t, m, false)),
                    ]),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    ]);
  }

  List<(_Info, BMatch, Sched)> _upcoming(List<_Info> infos) {
    final cutoff = DateTime.now().subtract(const Duration(hours: 3));
    final out = <(_Info, BMatch, Sched)>[];
    for (final i in infos) {
      for (final m in i.bk.real) {
        if (m.done || !m.ready) continue;
        final s = scheduleFor(i.t, m);
        final d = s == null ? null : DateTime.tryParse(s.at);
        if (s != null && d != null && d.isAfter(cutoff)) out.add((i, m, s));
      }
    }
    out.sort((x, y) => x.$3.at.compareTo(y.$3.at));
    return out.take(8).toList();
  }

  Widget _upcomingStrip(BuildContext context, List<(_Info, BMatch, Sched)> items) {
    final cs = Theme.of(context).colorScheme;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      _title(context, 'Upcoming matches', lead: Icon(Icons.event, color: cs.primary)),
      SizedBox(
        height: 112,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          clipBehavior: Clip.none,
          itemCount: items.length,
          separatorBuilder: (_, _) => const SizedBox(width: 12),
          itemBuilder: (context, i) {
            final (info, m, s) = items[i];
            final t = info.t;
            return SizedBox(
              width: 250,
              child: Card(
                child: InkWell(
                  borderRadius: BorderRadius.circular(14),
                  onTap: () => Navigator.push(context, appRoute((_) => DetailScreen(store: store, id: t.id))),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Icon(Icons.schedule, size: 15, color: cs.primary),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(formatWhen(s.at),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(color: cs.primary, fontWeight: FontWeight.w800, fontSize: 13)),
                        ),
                      ]),
                      const SizedBox(height: 8),
                      Text('${t.pname(m.a)}  v  ${t.pname(m.bb)}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                      const SizedBox(height: 4),
                      Text('${t.name}${s.venue.isEmpty ? '' : ' · ${s.venue}'}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant)),
                    ]),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    ]);
  }

  Widget _actions(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    if (!store.loggedIn) {
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(children: [
            Container(
              width: 46,
              height: 46,
              decoration: BoxDecoration(color: cs.primaryContainer, borderRadius: BorderRadius.circular(14)),
              child: Icon(Icons.add_chart, color: cs.onPrimaryContainer),
            ),
            const SizedBox(width: 14),
            const Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Run your own tournament', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                SizedBox(height: 2),
                Text('Log in or register to create brackets and score matches.'),
              ]),
            ),
            const SizedBox(width: 10),
            FilledButton(onPressed: _login, child: const Text('Log in')),
          ]),
        ),
      );
    }
    return Row(children: [
      Expanded(
        child: FilledButton.icon(onPressed: _openNew, icon: const Icon(Icons.add), label: const Text('New tournament')),
      ),
      const SizedBox(width: 10),
      Expanded(
        child: FilledButton.tonalIcon(
            style: FilledButton.styleFrom(minimumSize: const Size(0, 46)),
            onPressed: _createDemo,
            icon: const Icon(Icons.auto_awesome),
            label: const Text('Demo')),
      ),
    ]);
  }

  Widget _empty(BuildContext context) => FadeSlideIn(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 36),
          child: Column(children: [
            const FloatingWidget(child: Icon(Icons.emoji_events_outlined, size: 72, color: accent)),
            const SizedBox(height: 12),
            Text('No tournaments yet', style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 6),
            Text(
                store.loggedIn
                    ? 'Create your first tournament or try the demo.'
                    : 'Log in to create one. Tournaments from others appear here.',
                textAlign: TextAlign.center),
          ]),
        ),
      );

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: store,
        builder: (context, _) {
          final infos = <_Info>[
            for (final t in store.list)
              () {
                final bk = buildBracket(t);
                return _Info(t, bk, statusOf(t, bk));
              }()
          ];
          int count(String s) => infos.where((i) => i.status == s).length;
          final live = [
            for (final i in infos.where((i) => i.status == 'live'))
              for (final m in i.bk.real.where((m) => m.isLive)) (i, m),
          ];
          final upcoming = _upcoming(infos);
          final shown = infos.where((i) {
            if (query.isNotEmpty && !('${i.t.name} ${i.t.game}'.toLowerCase().contains(query.toLowerCase()))) {
              return false;
            }
            return filter == 'all' || i.status == filter;
          }).toList();

          return Scaffold(
            floatingActionButton: store.loggedIn && infos.isNotEmpty
                ? FloatingActionButton.extended(
                    onPressed: _openNew, icon: const Icon(Icons.add), label: const Text('New'))
                : null,
            body: RefreshIndicator(
              edgeOffset: 120,
              onRefresh: store.refresh,
              child: !store.loaded
                  ? const Center(child: CircularProgressIndicator())
                  : ListView(
                      padding: EdgeInsets.zero,
                      physics: const AlwaysScrollableScrollPhysics(),
                      children: [
                        _header(context, infos.length, count('live'), count('done')),
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16, 18, 16, 90),
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            if (store.error != null)
                              Card(
                                color: Theme.of(context).colorScheme.errorContainer,
                                child: ListTile(
                                  leading: const Icon(Icons.cloud_off),
                                  title: Text(store.error!),
                                  subtitle: const Text('Check the server is running, then the URL in server settings.'),
                                  trailing: TextButton(onPressed: _settings, child: const Text('Fix')),
                                ),
                              ),
                            if (live.isNotEmpty) _liveStrip(context, live),
                            if (upcoming.isNotEmpty) _upcomingStrip(context, upcoming),
                            const SizedBox(height: 8),
                            _actions(context),
                            if (infos.isEmpty && store.error == null) _empty(context),
                            if (infos.isNotEmpty) ...[
                              _title(context, 'Tournaments'),
                              TextField(
                                onChanged: (v) => setState(() => query = v),
                                decoration: InputDecoration(
                                  prefixIcon: const Icon(Icons.search),
                                  hintText: 'Search by name or sport',
                                  filled: true,
                                  fillColor: Theme.of(context).colorScheme.surfaceContainerHighest.withValues(alpha: .5),
                                  contentPadding: const EdgeInsets.symmetric(vertical: 12),
                                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
                                ),
                              ),
                              const SizedBox(height: 10),
                              SingleChildScrollView(
                                scrollDirection: Axis.horizontal,
                                child: Row(children: [
                                  for (final f in [
                                    ('all', 'All', infos.length),
                                    ('live', 'Live', count('live')),
                                    ('new', 'Not started', count('new')),
                                    ('done', 'Completed', count('done')),
                                  ])
                                    Padding(
                                      padding: const EdgeInsets.only(right: 8),
                                      child: ChoiceChip(
                                          label: Text('${f.$2} (${f.$3})'),
                                          selected: filter == f.$1,
                                          onSelected: (_) => setState(() => filter = f.$1)),
                                    ),
                                ]),
                              ),
                              const SizedBox(height: 12),
                              if (shown.isEmpty)
                                const Padding(
                                    padding: EdgeInsets.all(30), child: Center(child: Text('No tournaments match.'))),
                              for (var i = 0; i < shown.length; i++)
                                FadeSlideIn(
                                    key: ValueKey(shown[i].t.id),
                                    delay: Duration(milliseconds: 70 * min(i, 8)),
                                    child: _TournamentTile(store: store, info: shown[i])),
                            ],
                          ]),
                        ),
                      ],
                    ),
            ),
          );
        },
      );
}

/* ------------------------------ tournament card ------------------------------ */

class _TournamentTile extends StatelessWidget {
  final Store store;
  final _Info info;
  const _TournamentTile({required this.store, required this.info});

  @override
  Widget build(BuildContext context) {
    final t = info.t, bk = info.bk;
    final cs = Theme.of(context).colorScheme;
    final pct = bk.total == 0 ? 0.0 : bk.played / bk.total;
    final tone = switch (info.status) { 'live' => liveRed, 'done' => accent, _ => cs.outline };
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: () => Navigator.push(context, appRoute((_) => DetailScreen(store: store, id: t.id))),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Container(
                width: 54,
                height: 54,
                decoration: BoxDecoration(
                  color: tone.withValues(alpha: .12),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Icon(sportIcon(t.game), color: tone, size: 28),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(t.name, maxLines: 1, overflow: TextOverflow.ellipsis,
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(height: 1.1)),
                  const SizedBox(height: 3),
                  Text('${t.game.isEmpty ? 'Tournament' : t.game} · ${formatName(t)}',
                      maxLines: 1, overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: cs.onSurfaceVariant, fontSize: 13)),
                ]),
              ),
              const SizedBox(width: 10),
              _Ring(value: pct, color: tone),
            ]),
            const SizedBox(height: 12),
            Row(children: [
              StatusChip(info.status),
              const SizedBox(width: 10),
              Icon(Icons.groups_outlined, size: 16, color: cs.onSurfaceVariant),
              const SizedBox(width: 4),
              Text('${t.players.length}', style: TextStyle(color: cs.onSurfaceVariant)),
              if (t.ownerName.isNotEmpty) ...[
                const SizedBox(width: 12),
                Icon(Icons.person_outline, size: 16, color: cs.onSurfaceVariant),
                const SizedBox(width: 4),
                Flexible(child: Text(t.ownerName, overflow: TextOverflow.ellipsis, style: TextStyle(color: cs.onSurfaceVariant))),
              ],
              const Spacer(),
              if (bk.champ != null)
                Flexible(
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    const Icon(Icons.emoji_events, size: 16, color: Color(0xFFE8A200)),
                    const SizedBox(width: 4),
                    Flexible(
                      child: Text(t.pname(bk.champ), overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w700)),
                    ),
                  ]),
                )
              else
                Text('${bk.played}/${bk.total} played', style: TextStyle(color: cs.onSurfaceVariant, fontSize: 13)),
            ]),
          ]),
        ),
      ),
    );
  }
}

class _Ring extends StatelessWidget {
  final double value;
  final Color color;
  const _Ring({required this.value, required this.color});
  @override
  Widget build(BuildContext context) => SizedBox(
        width: 50,
        height: 50,
        child: TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: value),
          duration: const Duration(milliseconds: 900),
          curve: Curves.easeOutCubic,
          builder: (_, v, _) => Stack(alignment: Alignment.center, children: [
            SizedBox(
              width: 50,
              height: 50,
              child: CircularProgressIndicator(
                  value: v, strokeWidth: 5, strokeCap: StrokeCap.round, color: color, backgroundColor: color.withValues(alpha: .15)),
            ),
            Text('${(v * 100).round()}%', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800)),
          ]),
        ),
      );
}
