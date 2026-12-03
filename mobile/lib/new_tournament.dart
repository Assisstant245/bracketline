import 'dart:math';
import 'package:flutter/material.dart';
import 'engine.dart';
import 'main.dart';
import 'store.dart';
import 'ui_kit.dart';

class NewTournamentScreen extends StatefulWidget {
  final Store store;
  const NewTournamentScreen({super.key, required this.store});
  @override
  State<NewTournamentScreen> createState() => _NewTournamentScreenState();
}

class _NewTournamentScreenState extends State<NewTournamentScreen> {
  static const sports = [
    ('Football', Icons.sports_soccer),
    ('Cricket', Icons.sports_cricket),
    ('Basketball', Icons.sports_basketball),
    ('Volleyball', Icons.sports_volleyball),
    ('Table tennis', Icons.sports_tennis),
    ('Chess', Icons.extension_outlined),
    ('Valorant', Icons.sports_esports),
    ('CS2', Icons.sports_esports),
  ];
  static const formats = [
    ('single', 'Single elimination', 'One loss and you are out. Quick and simple.', Icons.account_tree_outlined),
    ('double', 'Double elimination', 'A second chance for everyone. Needs 3+ teams.', Icons.alt_route),
    ('league', 'Round robin league', 'Everyone plays everyone. Points table, draws allowed. Up to 24 teams.', Icons.leaderboard_outlined),
  ];
  static const sample = ['Night Owls', 'Ironclad', 'Redline', 'Volt Five', 'Kestrel', 'Harbor FC', 'Slingshot', 'Moonrise'];

  final name = TextEditingController();
  final game = TextEditingController();
  final add = TextEditingController();
  final addFocus = FocusNode();
  final gameFocus = FocusNode();
  final teams = <String>[];
  String format = 'single';
  String? sport;
  bool shuffle = false;
  int overs = 20;

  @override
  void dispose() {
    name.dispose();
    game.dispose();
    add.dispose();
    addFocus.dispose();
    gameFocus.dispose();
    super.dispose();
  }

  void _snack(String m) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));

  /// Adds one or many teams (separated by new lines or commas), skipping blanks and duplicates.
  void _addTeams(String text) {
    var skipped = 0;
    setState(() {
      for (final raw in text.split(RegExp(r'[\n,]'))) {
        final n = raw.trim();
        if (n.isEmpty) continue;
        if (teams.length >= 64) {
          skipped++;
          continue;
        }
        if (teams.any((x) => x.toLowerCase() == n.toLowerCase())) {
          skipped++;
          continue;
        }
        teams.add(n.length > 60 ? n.substring(0, 60) : n);
      }
    });
    add.clear();
    addFocus.requestFocus();
    if (skipped > 0) _snack('$skipped skipped (duplicate or over the 64 limit)');
  }

  Future<void> _paste() async {
    final c = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: const Text('Paste team names'),
        content: TextField(
          controller: c,
          autofocus: true,
          minLines: 6,
          maxLines: 10,
          decoration: const InputDecoration(hintText: 'One team per line (or separated by commas)', border: OutlineInputBorder()),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(d, true), child: const Text('Add teams')),
        ],
      ),
    );
    if (ok == true) _addTeams(c.text);
  }

  String? get _problem {
    if (name.text.trim().isEmpty) return 'Give your tournament a name.';
    if (teams.length < 2) return 'Add at least 2 teams.';
    if (format == 'double' && teams.length < 3) return 'Double elimination needs at least 3 teams.';
    if (format == 'league' && teams.length > 24) return 'A league supports up to 24 teams.';
    return null;
  }

  void _create() {
    final p = _problem;
    if (p != null) {
      _snack(p);
      return;
    }
    final pl = [...teams];
    if (shuffle) pl.shuffle(Random());
    final id = newTournamentId();
    final cricket = game.text.toLowerCase().contains('cricket');
    widget.store.commit(Tournament(
        id: id, name: name.text.trim(), game: game.text.trim(), format: format, players: pl, overs: cricket ? overs : null));
    Navigator.pushReplacement(context, appRoute((_) => DetailScreen(store: widget.store, id: id)));
  }

  /* ------------------------------ pieces ------------------------------ */

  Widget _step(BuildContext context, int n, String title, String sub) {
    final cs = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(top: 26, bottom: 12),
      child: Row(children: [
        CircleAvatar(
            radius: 15,
            backgroundColor: cs.primary,
            child: Text('$n', style: TextStyle(color: cs.onPrimary, fontWeight: FontWeight.w800))),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: Theme.of(context).textTheme.titleLarge),
            Text(sub, style: TextStyle(color: cs.onSurfaceVariant, fontSize: 13)),
          ]),
        ),
      ]),
    );
  }

  InputDecoration _field(String label, IconData icon, {String? hint}) => InputDecoration(
        labelText: label,
        hintText: hint,
        prefixIcon: Icon(icon),
        counterText: '',
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
      );

  Widget _formatCard(BuildContext context, (String, String, String, IconData) f) {
    final cs = Theme.of(context).colorScheme;
    final sel = format == f.$1;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: GestureDetector(
        onTap: () => setState(() => format = f.$1),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOut,
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: sel ? cs.primaryContainer.withValues(alpha: .55) : Theme.of(context).cardTheme.color,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: sel ? cs.primary : cs.outlineVariant, width: sel ? 2 : 1),
          ),
          child: Row(children: [
            AnimatedContainer(
              duration: const Duration(milliseconds: 220),
              width: 46,
              height: 46,
              decoration: BoxDecoration(
                color: sel ? cs.primary : cs.surfaceContainerHighest,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Icon(f.$4, color: sel ? cs.onPrimary : cs.onSurfaceVariant),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(f.$2, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                const SizedBox(height: 2),
                Text(f.$3, style: TextStyle(color: cs.onSurfaceVariant, fontSize: 13)),
              ]),
            ),
            AnimatedScale(
              scale: sel ? 1 : 0,
              duration: const Duration(milliseconds: 220),
              curve: Curves.easeOutBack,
              child: Icon(Icons.check_circle, color: cs.primary),
            ),
          ]),
        ),
      ),
    );
  }

  Widget _teamList(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    if (teams.isEmpty) {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(vertical: 26, horizontal: 16),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: cs.outlineVariant),
          color: cs.surfaceContainerHighest.withValues(alpha: .35),
        ),
        child: Column(children: [
          Icon(Icons.groups_outlined, size: 40, color: cs.onSurfaceVariant),
          const SizedBox(height: 8),
          const Text('No teams yet', style: TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 2),
          Text('Type a name above and press add, or use the shortcuts.',
              textAlign: TextAlign.center, style: TextStyle(color: cs.onSurfaceVariant, fontSize: 13)),
        ]),
      );
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Text('Drag ≡ to set the seeding. #1 is the strongest and meets the weakest first.',
            style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12)),
      ),
      ReorderableListView(
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        buildDefaultDragHandles: false,
        onReorderItem: (o, n) => setState(() => teams.insert(n, teams.removeAt(o))),
        children: [
          for (var i = 0; i < teams.length; i++)
            Container(
              key: ValueKey(teams[i]),
              margin: const EdgeInsets.only(bottom: 6),
              decoration: BoxDecoration(
                color: Theme.of(context).cardTheme.color,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: cs.outlineVariant),
              ),
              child: ListTile(
                dense: true,
                contentPadding: const EdgeInsets.only(left: 10, right: 4),
                leading: CircleAvatar(
                  radius: 14,
                  backgroundColor: cs.primaryContainer,
                  child: Text('${i + 1}', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: cs.onPrimaryContainer)),
                ),
                title: Text(teams[i], maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  IconButton(
                      tooltip: 'Remove',
                      visualDensity: VisualDensity.compact,
                      icon: const Icon(Icons.close, size: 20),
                      onPressed: () => setState(() => teams.removeAt(i))),
                  ReorderableDragStartListener(
                      index: i,
                      child: Padding(
                          padding: const EdgeInsets.all(8), child: Icon(Icons.drag_handle, color: cs.onSurfaceVariant))),
                ]),
              ),
            ),
        ],
      ),
    ]);
  }

  /// "7 matches · 3 rounds" for the current choice (null when it cannot be built yet).
  String? get _preview {
    if (teams.length < 2) return null;
    if (format == 'double' && teams.length < 3) return null;
    if (format == 'league' && teams.length > 24) return null;
    try {
      final bk = buildBracket(Tournament(id: 'preview', name: 'p', format: format, players: teams));
      return format == 'league' ? '${bk.total} matches' : '${bk.total} matches · ${bk.k} rounds';
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final preview = _preview;
    final problem = _problem;
    return Scaffold(
      appBar: AppBar(title: const Text('New tournament')),
      bottomNavigationBar: Material(
        elevation: 12,
        color: Theme.of(context).scaffoldBackgroundColor,
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
            child: Row(children: [
              Expanded(
                child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${teams.length} ${teams.length == 1 ? 'team' : 'teams'}',
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                  AnimatedSwitcher(
                    duration: const Duration(milliseconds: 200),
                    child: Text(preview ?? (problem ?? ''),
                        key: ValueKey(preview ?? problem),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: preview != null ? cs.primary : cs.onSurfaceVariant, fontSize: 13)),
                  ),
                ]),
              ),
              const SizedBox(width: 12),
              FilledButton.icon(
                onPressed: problem == null ? _create : () => _snack(problem),
                style: FilledButton.styleFrom(
                    backgroundColor: problem == null ? null : cs.surfaceContainerHighest,
                    foregroundColor: problem == null ? null : cs.onSurfaceVariant),
                icon: const Icon(Icons.rocket_launch_outlined),
                label: const Text('Generate bracket'),
              ),
            ]),
          ),
        ),
      ),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
        // intro banner
        FadeSlideIn(
          child: Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(20),
              gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [kGreen1, kGreen2]),
            ),
            child: const Row(children: [
              BracketLogo(size: 44),
              SizedBox(width: 16),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Set up your tournament',
                      style: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w800)),
                  SizedBox(height: 2),
                  Text('Details, format and teams. The bracket builds itself.', style: TextStyle(color: Colors.white70)),
                ]),
              ),
            ]),
          ),
        ),

        _step(context, 1, 'Details', 'Name it and pick the sport or game'),
        TextField(
          controller: name,
          maxLength: 80,
          textCapitalization: TextCapitalization.words,
          onChanged: (_) => setState(() {}),
          decoration: _field('Tournament name', Icons.emoji_events_outlined, hint: 'Autumn Cup 2026'),
        ),
        const SizedBox(height: 12),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final s in sports)
            ChoiceChip(
              avatar: Icon(s.$2, size: 18),
              label: Text(s.$1),
              selected: sport == s.$1,
              onSelected: (_) => setState(() {
                sport = s.$1;
                game.text = s.$1;
              }),
            ),
          ChoiceChip(
            avatar: const Icon(Icons.edit_outlined, size: 18),
            label: const Text('Other'),
            selected: sport == 'Other',
            onSelected: (_) {
              setState(() {
                sport = 'Other';
                game.clear();
              });
              gameFocus.requestFocus();
            },
          ),
        ]),
        if (game.text.toLowerCase().contains('cricket')) ...[
          const SizedBox(height: 12),
          const Text('Overs per side', style: TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          Wrap(spacing: 8, children: [
            for (final o in const [(10, 'T10 · 10'), (20, 'T20 · 20'), (50, 'ODI · 50')])
              ChoiceChip(label: Text(o.$2), selected: overs == o.$1, onSelected: (_) => setState(() => overs = o.$1)),
          ]),
        ],
        const SizedBox(height: 12),
        TextField(
          controller: game,
          focusNode: gameFocus,
          maxLength: 40,
          onChanged: (v) => setState(() => sport = sports.any((s) => s.$1 == v) ? v : 'Other'),
          decoration: _field('Sport or game', Icons.sports_outlined, hint: 'Football, Chess, Valorant…'),
        ),

        _step(context, 2, 'Format', 'How teams move through the tournament'),
        for (final f in formats) _formatCard(context, f),

        _step(context, 3, 'Teams', 'Add the teams or players, best seed first'),
        Row(children: [
          Expanded(
            child: TextField(
              controller: add,
              focusNode: addFocus,
              maxLength: 60,
              textInputAction: TextInputAction.done,
              onSubmitted: _addTeams,
              decoration: _field('Team or player name', Icons.group_add_outlined),
            ),
          ),
          const SizedBox(width: 10),
          IconButton.filled(
            tooltip: 'Add',
            style: IconButton.styleFrom(minimumSize: const Size(56, 56)),
            onPressed: () => _addTeams(add.text),
            icon: const Icon(Icons.add),
          ),
        ]),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 4, children: [
          ActionChip(avatar: const Icon(Icons.content_paste, size: 18), label: const Text('Paste a list'), onPressed: _paste),
          ActionChip(
              avatar: const Icon(Icons.auto_awesome, size: 18),
              label: const Text('Sample teams'),
              onPressed: () => _addTeams(sample.join('\n'))),
          if (teams.isNotEmpty)
            ActionChip(
                avatar: const Icon(Icons.delete_outline, size: 18),
                label: const Text('Clear all'),
                onPressed: () => setState(teams.clear)),
        ]),
        const SizedBox(height: 12),
        _teamList(context),

        _step(context, 4, 'Options', 'Fine tuning'),
        Card(
          child: SwitchListTile(
            value: shuffle,
            onChanged: (v) => setState(() => shuffle = v),
            title: const Text('Shuffle the seeding', style: TextStyle(fontWeight: FontWeight.w600)),
            subtitle: const Text('Randomise the draw instead of using the order above.'),
            secondary: const Icon(Icons.shuffle),
          ),
        ),
        const SizedBox(height: 16),
      ]),
    );
  }
}
