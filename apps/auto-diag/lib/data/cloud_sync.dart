import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart' show AppLifecycleListener;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase/supabase.dart';

import 'shared_session_io.dart' if (dart.library.js_interop) 'shared_session_web.dart';
import 'storage.dart';

/// Projet Supabase de Max (le même que dIAy : un seul compte pour les deux
/// ateliers). La clé « publishable » est faite pour être embarquée dans une
/// appli : les données sont protégées par les règles de supabase/migrations/20261220101740_autodiag_docs.sql.
const supabaseUrl = 'https://xekskwmyyafnjuumunqc.supabase.co';
const supabaseKey = 'sb_publishable_lQ8LRXqUnlJ9HbBnIBHbtw_36nQ3XPq';

/// Site commun des ateliers (connexion, choix de l'appli, téléchargements).
const hubUrl = 'https://diay-ten.vercel.app';

/// Adresse de la version en ligne d'Auto dIAg (téléphone, navigateur).
const siteUrl = '$hubUrl/mecanique/';

enum SyncStatus { off, syncing, ok, offline, error }

/// Synchronisation du garage, de l'entretien et de l'historique entre le
/// logiciel du PC et la version en ligne. Chaque fichier JSON est un
/// document ; le plus récent l'emporte. À la première connexion d'un
/// appareil, ce qu'il a déjà est fusionné avec ce qui est en ligne.
class CloudSync extends ChangeNotifier {
  CloudSync({required this.onRemoteChange});

  /// Appelé quand des données arrivent d'un autre appareil.
  final Future<void> Function() onRemoteChange;

  /// Fichiers synchronisés.
  static const names = ['garage.json', 'maintenance.json', 'historique.json'];
  static const _table = 'autodiag_docs';

  SupabaseClient? _client;

  /// Le client n'est créé qu'au besoin (pas de réseau tant qu'on n'est pas connecté).
  SupabaseClient get _db {
    if (_client != null) return _client!;
    final c = _client = SupabaseClient(supabaseUrl, supabaseKey);
    _authSub = c.auth.onAuthStateChange.listen((e) async {
      final s = e.session;
      final prefs = await _prefs;
      if (s != null) {
        final json = jsonEncode(s.toJson());
        await prefs.setString('sync.session', json);
        writeSharedSession(json);
      } else if (e.event == AuthChangeEvent.signedOut) {
        await prefs.remove('sync.session');
        writeSharedSession(null);
      }
    });
    return c;
  }

  SyncStatus status = SyncStatus.off;
  String? message;
  DateTime? lastSync;
  final Set<String> _dirty = {};
  Timer? _debounce;
  Timer? _timer;
  bool _running = false;
  bool _again = false;
  StreamSubscription<AuthState>? _authSub;
  AppLifecycleListener? _cycle;
  bool _premierPlan = true;

  String? get email => _client?.auth.currentUser?.email;

  /// Les 4 derniers caractères de la clé API enregistrée dans « Nido › Réglages ›
  /// Clés API » pour ce fournisseur, ou null. La clé elle-même ne quitte pas le
  /// serveur : l'IA passe par le relais ia-relais (voir [relayUrl]).
  Future<String?> portalKeyPreview(String fournisseur) async {
    if (!signedIn) return null;
    final r = await _db
        .from('portail_api_keys')
        .select('apercu')
        .eq('fournisseur', fournisseur)
        .maybeSingle();
    final apercu = r?['apercu'];
    return apercu is String ? apercu : null;
  }

  /// Jeton de session à jour (rafraîchi s'il expire dans moins d'une minute).
  Future<String?> accessToken() async {
    var s = _client?.auth.currentSession;
    if (s == null) return null;
    final exp = s.expiresAt;
    if (exp != null && DateTime.fromMillisecondsSinceEpoch(exp * 1000).difference(DateTime.now()).inSeconds < 60) {
      s = (await _db.auth.refreshSession()).session ?? s;
    }
    return s.accessToken;
  }

  static const relayUrl = '$supabaseUrl/functions/v1/ia-relais';
  static const relayHeaders = {'apikey': supabaseKey};
  bool get signedIn => _client?.auth.currentSession != null;

  /// Client connecté, pour les autres services de Nido (Documents), ou null.
  SupabaseClient? get connectedClient => signedIn ? _client : null;

  /// Identifiant du compte connecté, ou null.
  String? get userId => _client?.auth.currentUser?.id;

  Future<SharedPreferences> get _prefs => SharedPreferences.getInstance();

  /// Reprend la session enregistrée et lance la synchronisation.
  Future<void> init() async {
    final p = await _prefs;
    _dirty.addAll(p.getStringList('sync.dirty') ?? const []);
    // En ligne : la session ouverte sur la page d'accueil est la bonne.
    final saved = readSharedSession() ?? p.getString('sync.session');
    if (saved == null) return;
    {
      try {
        await _db.auth.recoverSession(saved);
      } catch (e) {
        // Hors ligne : on réessaiera plus tard avec la même session.
        if (!_isOffline(e)) await p.remove('sync.session');
      }
    }
    _start();
    notifyListeners();
  }

  /// Le serveur a raison : on relit au retour sur l'appli et chaque minute
  /// tant qu'elle est au premier plan (en arrière-plan, seulement s'il reste
  /// des changements à envoyer : limites gratuites de Supabase).
  void _start() {
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(minutes: 1), (_) {
      if (_premierPlan || _dirty.isNotEmpty) syncNow();
    });
    _cycle ??= AppLifecycleListener(
      onResume: () {
        _premierPlan = true;
        final depuis = lastSync == null ? null : DateTime.now().difference(lastSync!);
        if (depuis == null || depuis > const Duration(seconds: 15)) syncNow();
      },
      onHide: () => _premierPlan = false,
    );
    syncNow();
  }

  /// Un fichier vient d'être enregistré sur cet appareil.
  Future<void> markDirty(String name) async {
    if (!names.contains(name)) return;
    final p = await _prefs;
    await p.setString('sync.local.$name', DateTime.now().toUtc().toIso8601String());
    _dirty.add(name);
    await p.setStringList('sync.dirty', _dirty.toList());
    if (!signedIn) return;
    _debounce?.cancel();
    _debounce = Timer(const Duration(seconds: 2), syncNow);
  }

  Future<String?> signIn(String email, String password) => _auth(() =>
      _db.auth.signInWithPassword(email: email.trim(), password: password));

  Future<String?> signUp(String email, String password) => _auth(() async {
        final r = await _db.auth.signUp(email: email.trim(), password: password, emailRedirectTo: hubUrl);
        if (r.session == null) {
          throw const AuthException('Compte créé : clique sur le lien reçu par e-mail, puis connecte-toi.');
        }
        return r;
      });

  Future<String?> _auth(Future<AuthResponse> Function() f) async {
    try {
      await f();
      (await _prefs).remove('sync.linked');
      _start();
      notifyListeners();
      return null;
    } on AuthException catch (e) {
      return _authText(e.message);
    } catch (e) {
      return _isOffline(e) ? 'Pas de connexion internet.' : '$e';
    }
  }

  Future<void> signOut() async {
    _timer?.cancel();
    try {
      await _client?.auth.signOut();
    } catch (_) {}
    final p = await _prefs;
    await p.remove('sync.session');
    await p.remove('sync.linked');
    writeSharedSession(null);
    status = SyncStatus.off;
    notifyListeners();
  }

  /// Envoie ce qui a changé ici puis récupère ce qui a changé ailleurs.
  Future<void> syncNow() async {
    if (!signedIn) {
      // Session gardée mais pas encore reprise (démarrage sans réseau).
      final saved = readSharedSession() ?? (await _prefs).getString('sync.session');
      if (saved == null || _client == null) return;
      try {
        await _db.auth.recoverSession(saved);
      } catch (_) {
        status = SyncStatus.offline;
        notifyListeners();
        return;
      }
    }
    if (_running) {
      _again = true;
      return;
    }
    _running = true;
    status = SyncStatus.syncing;
    notifyListeners();
    try {
      final p = await _prefs;
      final rows = await _db.from(_table).select('name, updated_at');
      final remote = {for (final r in rows) r['name'] as String: DateTime.parse(r['updated_at'] as String)};
      var changed = false;
      if (p.getBool('sync.linked') != true) {
        changed = await _firstLink(remote);
        await p.setBool('sync.linked', true);
      } else {
        for (final name in names) {
          final local = DateTime.tryParse(p.getString('sync.local.$name') ?? '');
          final r = remote[name];
          if (_dirty.contains(name) && (r == null || local == null || !r.isAfter(local))) {
            await _push(name);
          } else if (r != null && (local == null || r.isAfter(local))) {
            changed |= await _pull(name, r);
          } else {
            _dirty.remove(name);
          }
        }
      }
      await p.setStringList('sync.dirty', _dirty.toList());
      if (changed) await onRemoteChange();
      status = SyncStatus.ok;
      message = null;
      lastSync = DateTime.now();
    } catch (e) {
      status = _isOffline(e) ? SyncStatus.offline : SyncStatus.error;
      message = status == SyncStatus.offline ? null : '$e';
    } finally {
      _running = false;
      notifyListeners();
    }
    if (_again) {
      _again = false;
      unawaited(syncNow());
    }
  }

  Future<void> _push(String name) async {
    final data = await AppStorage.readJson(name);
    if (data == null) {
      _dirty.remove(name);
      return;
    }
    final p = await _prefs;
    final ts = p.getString('sync.local.$name') ?? DateTime.now().toUtc().toIso8601String();
    await _db.from(_table).upsert({'name': name, 'data': data, 'updated_at': ts});
    _dirty.remove(name);
  }

  Future<bool> _pull(String name, DateTime remoteTs) async {
    final row = await _db.from(_table).select('data').eq('name', name).maybeSingle();
    if (row == null) return false;
    await AppStorage.writeJson(name, row['data'] as Object, notify: false);
    (await _prefs).setString('sync.local.$name', remoteTs.toUtc().toIso8601String());
    _dirty.remove(name);
    return true;
  }

  /// Première connexion de cet appareil : on fusionne au lieu d'écraser.
  Future<bool> _firstLink(Map<String, DateTime> remote) async {
    var changed = false;
    final p = await _prefs;
    for (final name in names) {
      final local = await AppStorage.readJson(name);
      if (!remote.containsKey(name)) {
        if (local != null) {
          await p.setString('sync.local.$name', DateTime.now().toUtc().toIso8601String());
          await _push(name);
        }
        continue;
      }
      final row = await _db.from(_table).select('data').eq('name', name).maybeSingle();
      final online = row?['data'];
      final merged = local == null ? online : mergeDocs(name, online, local);
      final now = DateTime.now().toUtc().toIso8601String();
      await AppStorage.writeJson(name, merged as Object, notify: false);
      await p.setString('sync.local.$name', now);
      if (jsonEncode(merged) != jsonEncode(online)) await _push(name);
      changed = true;
    }
    return changed;
  }

  /// Fusion de deux versions d'un même fichier (en ligne en premier).
  static Object? mergeDocs(String name, Object? online, Object? local) {
    if (online == null) return local;
    if (local == null) return online;
    switch (name) {
      case 'historique.json':
        if (online is! List || local is! List) return online;
        final seen = <String>{};
        final out = [
          for (final e in [...online, ...local])
            if (seen.add('${(e as Map)['date']}|${e['vehicleKey']}')) e,
        ];
        out.sort((a, b) => '${b['date']}'.compareTo('${a['date']}'));
        return out;
      case 'garage.json':
        if (online is! Map || local is! Map) return online;
        return {
          'selected': online['selected'] ?? local['selected'],
          'vehicles': _unionById(online['vehicles'], local['vehicles']),
        };
      case 'maintenance.json':
        if (online is! Map || local is! Map) return online;
        return {
          'plans': {...?(local['plans'] as Map?), ...?(online['plans'] as Map?)},
          'jobs': _unionById(online['jobs'], local['jobs']),
        };
    }
    return online;
  }

  static List _unionById(Object? a, Object? b) {
    final out = <dynamic>[];
    final ids = <String>{};
    for (final list in [a, b]) {
      for (final e in (list as List? ?? const [])) {
        final id = e is Map ? '${e['id']}' : jsonEncode(e);
        if (ids.add(id)) out.add(e);
      }
    }
    return out;
  }

  static bool _isOffline(Object e) {
    final s = '$e'.toLowerCase();
    return s.contains('socket') || s.contains('failed host lookup') || s.contains('clientexception') ||
        s.contains('network') || s.contains('failed to fetch') || s.contains('xmlhttprequest');
  }

  static String _authText(String m) {
    final l = m.toLowerCase();
    if (l.contains('invalid login')) return 'E-mail ou mot de passe incorrect.';
    if (l.contains('email not confirmed')) return 'Confirme d\'abord ton e-mail avec le lien reçu.';
    if (l.contains('already registered')) return 'Ce compte existe déjà : clique sur « Se connecter ».';
    if (l.contains('password')) return 'Mot de passe trop court (6 caractères minimum).';
    return m;
  }

  @override
  void dispose() {
    _timer?.cancel();
    _debounce?.cancel();
    _authSub?.cancel();
    _cycle?.dispose();
    super.dispose();
  }
}
