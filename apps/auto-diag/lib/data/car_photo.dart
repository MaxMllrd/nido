// Photo du véhicule : la photo de l'utilisateur s'il en a choisi une, sinon
// la photo du modèle trouvée gratuitement sur Wikipédia (images libres de
// Wikimedia Commons). Les deux sont gardées sur l'appareil : fichiers dans
// Documents\AutoDiag\photos sur le PC, stockage du navigateur en ligne.
// Connecté à Nido, la photo de l'utilisateur est aussi rangée dans les
// Documents de Nido et suit le compte sur tous ses appareils : le serveur a
// raison (voir [CarPhotos.syncOwn]).

import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'storage.dart';
import 'vehicle.dart';
import 'vehicle_docs.dart';

/// D'où vient la photo affichée.
enum PhotoSource { mine, model }

class VehiclePhotoData {
  const VehiclePhotoData(this.bytes, this.source);
  final Uint8List bytes;
  final PhotoSource source;
}

class CarPhotos {
  CarPhotos({http.Client? client}) : _client = client ?? http.Client();
  final http.Client _client;

  static const _ua = 'AutoDiag/1.0 (logiciel de diagnostic automobile personnel)';

  /// Taille maximale d'une photo gardée (le navigateur a peu de place).
  static const maxBytes = kIsWeb ? 2 * 1024 * 1024 : 8 * 1024 * 1024;

  /// Prévient les écrans quand une photo change (numéro qui augmente).
  static final ValueNotifier<int> revision = ValueNotifier(0);

  /// Nom de la photo du modèle (marque + modèle), partagée entre véhicules.
  static String cacheName(Vehicle v) {
    final key = '${v.make} ${v.model}'.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '_').replaceAll(RegExp(r'^_|_$'), '');
    return 'photos/$key.jpg';
  }

  /// Nom de la photo choisie par l'utilisateur pour ce véhicule.
  static String ownName(Vehicle v) => 'photos/perso_${v.id.replaceAll(RegExp(r'[^A-Za-z0-9_-]'), '_')}.img';

  /// Recherches à essayer, de la plus précise à la plus large
  /// (« Renault Clio III » puis « Renault Clio »).
  static List<String> queries(Vehicle v) {
    final make = v.make.split(' (').first.trim();
    final model = v.model.trim();
    if (make.isEmpty || model.isEmpty) return const [];
    final out = <String>['$make $model'];
    final short = model.replaceAll(RegExp(r'\s+(I{1,3}|IV|V|VI|VII|\d)$'), '').trim();
    if (short != model && short.isNotEmpty) out.add('$make $short');
    if (v.year.isNotEmpty) out.insert(0, '$make $model ${v.year}');
    return out;
  }

  // ---------------------------------------------------------------- stockage

  static Future<Uint8List?> _read(String name) async {
    try {
      if (kIsWeb) {
        final raw = (await SharedPreferences.getInstance()).getString('photo:$name');
        return raw == null ? null : base64Decode(raw);
      }
      final f = await AppStorage.file(name);
      if (!await f.exists()) return null;
      final b = await f.readAsBytes();
      return b.length > 1000 ? b : null;
    } catch (_) {
      return null;
    }
  }

  static Future<bool> _write(String name, Uint8List bytes) async {
    try {
      if (kIsWeb) {
        return await (await SharedPreferences.getInstance()).setString('photo:$name', base64Encode(bytes));
      }
      final f = await AppStorage.file(name);
      await f.parent.create(recursive: true);
      await f.writeAsBytes(bytes);
      return true;
    } catch (_) {
      return false;
    }
  }

  static Future<void> _delete(String name) async {
    try {
      if (kIsWeb) {
        await (await SharedPreferences.getInstance()).remove('photo:$name');
        return;
      }
      final f = await AppStorage.file(name);
      if (await f.exists()) await f.delete();
    } catch (_) {}
  }

  // ----------------------------------------------------------------- lecture

  /// Photo à afficher, déjà sur l'appareil : la sienne d'abord, sinon celle
  /// du modèle. Ne va pas sur internet.
  Future<VehiclePhotoData?> stored(Vehicle v) async {
    final mine = await _read(ownName(v));
    if (mine != null) return VehiclePhotoData(mine, PhotoSource.mine);
    if (v.make.isEmpty || v.model.isEmpty) return null;
    final model = await _read(cacheName(v));
    return model == null ? null : VehiclePhotoData(model, PhotoSource.model);
  }

  /// Photo à afficher ; télécharge celle du modèle si besoin (une seule fois).
  Future<VehiclePhotoData?> load(Vehicle v) async {
    final have = await stored(v);
    if (have != null) return have;
    final bytes = await fetchModel(v);
    return bytes == null ? null : VehiclePhotoData(bytes, PhotoSource.model);
  }

  // ------------------------------------------------------------- écriture

  /// Accès aux Documents de Nido quand on est connecté (branché par AppState).
  static PhotoCloud? Function()? cloud;

  static Future<SharedPreferences> get _prefs => SharedPreferences.getInstance();
  static String _markKey(Vehicle v) => 'photo-sync:${v.id}';
  static String _pendingKey(Vehicle v) => 'photo-a-envoyer:${v.id}';
  static String _removedKey(Vehicle v) => 'photo-a-retirer:${v.id}';
  static String _mark(VehicleDoc d) => '${d.id}:${d.version}';
  static final Map<String, DateTime> _lastCheck = {};

  /// Garde la photo choisie par l'utilisateur, puis l'envoie dans les
  /// Documents de Nido si on est connecté. Renvoie un message d'erreur en
  /// français, ou null si tout va bien.
  Future<String?> saveOwn(Vehicle v, Uint8List bytes, {String fileName = 'photo.jpg'}) async {
    if (bytes.length > maxBytes) {
      return 'Photo trop lourde (${(bytes.length / 1048576).toStringAsFixed(1)} Mo) : '
          '${maxBytes ~/ 1048576} Mo au plus. Réduis-la ou prends-en une autre.';
    }
    if (!await _write(ownName(v), bytes)) return 'Impossible d\'enregistrer la photo sur cet appareil.';
    final p = await _prefs;
    await p.setString(_pendingKey(v), mimeFor(fileName));
    await p.remove(_removedKey(v));
    revision.value++;
    final c = cloud?.call();
    if (c == null) return null;
    try {
      await _upload(c, v, bytes, mimeFor(fileName));
    } catch (e) {
      return 'Photo gardée sur cet appareil ; elle sera envoyée à tes autres appareils plus tard ($e).';
    }
    return null;
  }

  Future<void> _upload(PhotoCloud c, Vehicle v, Uint8List bytes, String mime) async {
    final d = await c.putPhoto(v, bytes, mime);
    final p = await _prefs;
    if (d != null) await p.setString(_markKey(v), _mark(d));
    await p.remove(_pendingKey(v));
  }

  /// Revient à la photo du modèle (et retire la sienne de tous ses appareils).
  Future<void> removeOwn(Vehicle v) async {
    await _delete(ownName(v));
    final p = await _prefs;
    await p.remove(_pendingKey(v));
    await p.setBool(_removedKey(v), true);
    revision.value++;
    final c = cloud?.call();
    if (c == null) return;
    try {
      final d = await c.photo(v);
      if (d != null) await c.trash(d);
      await p.remove(_removedKey(v));
      await p.remove(_markKey(v));
    } catch (_) {
      // Hors ligne : on réessaiera à la prochaine synchronisation.
    }
  }

  /// Met la photo de l'appareil d'accord avec celle du serveur (Documents de
  /// Nido). Le serveur a raison, sauf pour un changement fait ici et pas
  /// encore envoyé. Au plus une fois par minute et par véhicule, sauf [force].
  /// Renvoie vrai si la photo affichée a changé.
  Future<bool> syncOwn(Vehicle v, {bool force = false}) async {
    final c = cloud?.call();
    if (c == null) return false;
    final now = DateTime.now();
    final last = _lastCheck[v.id];
    if (!force && last != null && now.difference(last) < const Duration(minutes: 1)) return false;
    _lastCheck[v.id] = now;
    final p = await _prefs;
    try {
      final server = await c.photo(v);
      final local = await _read(ownName(v));
      final pending = p.getString(_pendingKey(v));
      // 1. Retrait fait ici hors ligne : on le termine.
      if (p.getBool(_removedKey(v)) ?? false) {
        if (server != null) await c.trash(server);
        await p.remove(_removedKey(v));
        await p.remove(_markKey(v));
        return false;
      }
      // 2. Photo choisie ici, pas encore envoyée : on l'envoie.
      if (local != null && pending != null) {
        await _upload(c, v, local, pending);
        return false;
      }
      final mark = p.getString(_markKey(v));
      if (server == null) {
        if (local != null && mark != null) {
          // Retirée depuis un autre appareil.
          await _delete(ownName(v));
          await p.remove(_markKey(v));
          revision.value++;
          return true;
        }
        if (local != null) await _upload(c, v, local, 'image/jpeg'); // photo d'avant la synchro
        return false;
      }
      if (mark == _mark(server) && local != null) return false;
      // Nouvelle photo (ou nouvelle version) venue d'un autre appareil.
      final bytes = await c.download(server);
      if (bytes.length > maxBytes || !await _write(ownName(v), bytes)) return false;
      await p.setString(_markKey(v), _mark(server));
      revision.value++;
      return true;
    } catch (_) {
      return false; // hors ligne ou serveur injoignable : on garde ce qu'on a
    }
  }

  /// Oublie les vérifications récentes (tests, reconnexion).
  @visibleForTesting
  static void resetChecks() => _lastCheck.clear();

  // --------------------------------------------------------------- internet

  Future<dynamic> _json(Uri u) async {
    final res = await _client.get(u, headers: kIsWeb ? null : {'User-Agent': _ua}).timeout(const Duration(seconds: 10));
    if (res.statusCode != 200) return null;
    return jsonDecode(utf8.decode(res.bodyBytes));
  }

  /// Cherche la page Wikipédia du modèle et renvoie l'adresse de sa photo.
  Future<String?> findImageUrl(Vehicle v) async {
    for (final q in queries(v)) {
      for (final lang in ['fr', 'en']) {
        final search = await _json(Uri.https('$lang.wikipedia.org', '/w/rest.php/v1/search/page', {'q': q, 'limit': '3'}));
        final pages = (search is Map ? search['pages'] as List? : null) ?? const [];
        for (final p in pages) {
          final key = (p as Map)['key'] as String?;
          final title = (p['title'] as String? ?? '').toLowerCase();
          if (key == null || !title.contains(v.model.toLowerCase().split(' ').first)) continue;
          final sum = await _json(Uri.https('$lang.wikipedia.org', '/api/rest_v1/page/summary/$key'));
          final thumb = sum is Map ? ((sum['thumbnail'] as Map?)?['source'] as String?) : null;
          if (thumb != null) return thumb.replaceFirst(RegExp(r'/\d+px-'), '/960px-');
        }
      }
    }
    return null;
  }

  /// Télécharge la photo du modèle (si pas déjà là). Renvoie ses octets, ou
  /// null si aucune photo n'a été trouvée ou sans internet.
  Future<Uint8List?> fetchModel(Vehicle v) async {
    if (v.make.isEmpty || v.model.isEmpty) return null;
    final have = await _read(cacheName(v));
    if (have != null) return have;
    try {
      final url = await findImageUrl(v);
      if (url == null) return null;
      final res = await _client
          .get(Uri.parse(url), headers: kIsWeb ? null : {'User-Agent': _ua})
          .timeout(const Duration(seconds: 20));
      if (res.statusCode != 200 || res.bodyBytes.length < 1000 || res.bodyBytes.length > maxBytes) return null;
      await _write(cacheName(v), res.bodyBytes);
      revision.value++;
      return res.bodyBytes;
    } catch (_) {
      return null;
    }
  }
}
