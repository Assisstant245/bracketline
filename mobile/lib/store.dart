import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart' show ThemeMode;
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'engine.dart';

/// Default server address. Android emulator reaches the host PC at 10.0.2.2;
/// on web the page's own host is used. Real phones: enter the PC's LAN IP in server settings.
String defaultServerUrl() {
  if (kIsWeb) {
    // Served by the Node server itself, or by a dev server: the API is on port 3000.
    return Uri.base.port == 3000 ? Uri.base.origin : '${Uri.base.scheme}://${Uri.base.host}:3000';
  }
  if (defaultTargetPlatform == TargetPlatform.android) return 'http://10.0.2.2:3000';
  return 'http://localhost:3000';
}

String newTournamentId() {
  final r = DateTime.now().microsecondsSinceEpoch.toRadixString(36);
  return 't${r.substring(r.length - 9)}';
}

class User {
  final int id;
  final String username;
  User(this.id, this.username);
}

class Notice {
  final int id;
  final String tid, tname, text;
  final int ts;
  bool read;
  Notice(this.id, this.tid, this.tname, this.text, this.ts, {this.read = false});

  factory Notice.fromJson(Map<String, dynamic> j) =>
      Notice(j['id'] as int, j['tid'] as String, j['tname'] as String, j['text'] as String, j['ts'] as int,
          read: j['read'] == true);
  Map<String, dynamic> toJson() => {'id': id, 'tid': tid, 'tname': tname, 'text': text, 'ts': ts, 'read': read};
}

class Store extends ChangeNotifier {
  String serverUrl = defaultServerUrl();
  String? token;
  User? user;
  bool loaded = false;
  String? error;
  Map<String, Tournament> cache = {};
  final Set<String> _dirty = {};
  bool _saving = false;
  Timer? _timer;
  ThemeMode themeMode = ThemeMode.system;
  SharedPreferences? _prefs;

  // Notifications
  Set<String> follows = {};
  List<Notice> notices = [];
  int? _lastEvent;
  void Function(String)? onNotify; // in-app banner
  void Function(String)? onError; // save errors

  bool get loggedIn => user != null;
  // Kept for readability in the UI: "can create tournaments".
  bool get isAdmin => user != null;
  int get unread => notices.where((n) => !n.read).length;

  /// Imported (owner-less) tournaments are open to any logged-in user, like the server.
  bool canEdit(Tournament t) => user != null && (t.owner == null || t.owner == user!.id);

  Future<void> init() async {
    _prefs = await SharedPreferences.getInstance();
    serverUrl = _prefs!.getString('server') ?? serverUrl;
    token = _prefs!.getString('token');
    themeMode = ThemeMode.values.firstWhere((m) => m.name == _prefs!.getString('theme'),
        orElse: () => ThemeMode.system);
    follows = (_prefs!.getStringList('follows') ?? []).toSet();
    _lastEvent = _prefs!.getInt('lastEvent');
    try {
      notices = (jsonDecode(_prefs!.getString('notices') ?? '[]') as List)
          .map((e) => Notice.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();
    } catch (_) {}
    await _checkMe();
    await refresh();
    _timer = Timer.periodic(const Duration(milliseconds: 2500), (_) => refresh());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Uri _u(String path) => Uri.parse('${serverUrl.replaceAll(RegExp(r'/+$'), '')}$path');
  Map<String, String> get _h => {
        'content-type': 'application/json',
        if (token != null) 'authorization': 'Bearer $token',
      };

  String _err(http.Response r, String fallback) {
    try {
      return (jsonDecode(r.body) as Map)['error'] as String? ?? fallback;
    } catch (_) {
      return fallback;
    }
  }

  Future<void> _checkMe() async {
    try {
      final r = await http.get(_u('/api/me'), headers: _h).timeout(const Duration(seconds: 8));
      final u = (jsonDecode(r.body) as Map)['user'];
      user = u == null ? null : User(u['id'] as int, u['username'] as String);
      if (user == null && token != null) {
        token = null;
        await _prefs?.remove('token');
      }
    } catch (_) {
      // Server unreachable: keep the saved token and try again later.
    }
  }

  /// Returns an error message, or null on success.
  Future<String?> authenticate(String username, String password, {required bool register}) async {
    try {
      final r = await http
          .post(_u(register ? '/api/register' : '/api/login'),
              headers: {'content-type': 'application/json'},
              body: jsonEncode({'username': username, 'password': password}))
          .timeout(const Duration(seconds: 10));
      if (r.statusCode != 200) return _err(r, 'Could not sign in (${r.statusCode})');
      final j = jsonDecode(r.body) as Map;
      token = j['token'] as String;
      user = User(j['user']['id'] as int, j['user']['username'] as String);
      await _prefs?.setString('token', token!);
      notifyListeners();
      return null;
    } catch (_) {
      return 'Cannot reach the server at $serverUrl';
    }
  }

  Future<void> logout() async {
    final t = token;
    token = null;
    user = null;
    await _prefs?.remove('token');
    notifyListeners();
    if (t != null) {
      try {
        await http.post(_u('/api/logout'), headers: {'authorization': 'Bearer $t'});
      } catch (_) {}
    }
  }

  Future<void> setThemeMode(ThemeMode m) async {
    themeMode = m;
    await _prefs?.setString('theme', m.name);
    notifyListeners();
  }

  Future<void> saveServerUrl(String url) async {
    serverUrl = url.trim().isEmpty ? defaultServerUrl() : url.trim();
    await _prefs?.setString('server', serverUrl);
    _lastEvent = null;
    loaded = false;
    notifyListeners();
    await _checkMe();
    await refresh();
  }

  /* ---------------- following + notifications ---------------- */

  bool isFollowing(String id) => follows.contains(id);

  void toggleFollow(String id) {
    if (!follows.add(id)) follows.remove(id);
    _prefs?.setStringList('follows', follows.toList());
    notifyListeners();
  }

  void markAllRead() {
    for (final n in notices) {
      n.read = true;
    }
    _saveNotices();
    notifyListeners();
  }

  void clearNotices() {
    notices.clear();
    _saveNotices();
    notifyListeners();
  }

  void _saveNotices() {
    _prefs?.setString('notices', jsonEncode(notices.take(50).map((n) => n.toJson()).toList()));
  }

  Future<void> _pollEvents() async {
    try {
      final path = _lastEvent == null ? '/api/events' : '/api/events?since=$_lastEvent';
      final r = await http.get(_u(path)).timeout(const Duration(seconds: 8));
      if (r.statusCode != 200) return;
      final j = jsonDecode(r.body) as Map;
      final latest = j['latest'] as int;
      final fresh = <Notice>[];
      for (final e in (j['events'] as List)) {
        final tid = e['tid'] as String;
        if (!follows.contains(tid)) continue;
        final t = cache[tid];
        if (t != null && canEdit(t)) continue; // organizers don't need alerts for their own scoring
        fresh.add(Notice(e['id'] as int, tid, e['tname'] as String, e['text'] as String, e['ts'] as int));
      }
      _lastEvent = latest;
      await _prefs?.setInt('lastEvent', latest);
      if (fresh.isNotEmpty) {
        notices.insertAll(0, fresh.reversed);
        if (notices.length > 50) notices = notices.take(50).toList();
        _saveNotices();
        final last = fresh.last;
        onNotify?.call('${last.tname}: ${last.text}');
        notifyListeners();
      }
    } catch (_) {}
  }

  /* ---------------- tournaments ---------------- */

  Future<void> refresh() async {
    try {
      final r = await http.get(_u('/api/tournaments')).timeout(const Duration(seconds: 8));
      if (r.statusCode != 200) throw Exception('Server error ${r.statusCode}');
      final list = (jsonDecode(r.body) as List)
          .map((e) => Tournament.fromJson(Map<String, dynamic>.from(e as Map)));
      final next = <String, Tournament>{};
      for (final t in list) {
        // Keep local copy while an unsaved edit is pending.
        next[t.id] = _dirty.contains(t.id) && cache[t.id] != null ? cache[t.id]! : t;
      }
      for (final id in _dirty) {
        if (cache[id] != null) next.putIfAbsent(id, () => cache[id]!);
      }
      cache = next;
      loaded = true;
      error = null;
      if (user == null && token != null) await _checkMe();
    } catch (e) {
      error = 'Cannot reach server at $serverUrl';
      loaded = true;
    }
    notifyListeners();
    if (error == null) await _pollEvents();
  }

  List<Tournament> get list =>
      cache.values.toList()..sort((a, b) => b.updated.compareTo(a.updated));

  void commit(Tournament t) {
    t.updated = DateTime.now().millisecondsSinceEpoch;
    if (!cache.containsKey(t.id) && user != null) {
      t.owner = user!.id;
      t.ownerName = user!.username;
    }
    cache[t.id] = t;
    _dirty.add(t.id);
    notifyListeners();
    _pump();
  }

  void remove(String id) {
    cache.remove(id);
    _dirty.add(id);
    notifyListeners();
    _pump();
  }

  Future<void> _pump() async {
    if (_saving) return;
    _saving = true;
    try {
      while (_dirty.isNotEmpty) {
        final id = _dirty.first;
        _dirty.remove(id);
        final t = cache[id];
        try {
          final r = t != null
              ? await http.put(_u('/api/tournaments/$id'), headers: _h, body: jsonEncode(t.toJson()))
              : await http.delete(_u('/api/tournaments/$id'), headers: _h);
          if (r.statusCode >= 400) {
            onError?.call('Could not save: ${_err(r, 'Server error ${r.statusCode}')}');
            if (r.statusCode == 401) await _checkMe();
            await refresh(); // roll the local copy back to what the server has
          }
        } catch (e) {
          onError?.call('Could not save: cannot reach the server');
        }
      }
    } finally {
      _saving = false;
    }
  }
}
