// Photo du modèle téléchargée gratuitement sur Wikipédia (images libres de
// Wikimedia Commons), puis gardée sur le PC.

import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart' show kIsWeb;

import 'storage.dart';
import 'vehicle.dart';

class CarPhotos {
  CarPhotos({HttpClient? http}) : _custom = http;
  final HttpClient? _custom;
  HttpClient? _default;

  /// Créé seulement au besoin : HttpClient n'existe pas dans le navigateur.
  HttpClient get _http => _custom ?? (_default ??= HttpClient());

  static const _ua = 'AutoDiag/1.0 (logiciel de diagnostic automobile personnel)';

  /// Nom du fichier en cache pour un véhicule (marque + modèle).
  static String cacheName(Vehicle v) {
    final key = '${v.make} ${v.model}'.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '_').replaceAll(RegExp(r'^_|_$'), '');
    return 'photos/$key.jpg';
  }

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

  /// Photo déjà téléchargée, ou null.
  Future<File?> cached(Vehicle v) async {
    if (kIsWeb) return null; // version en ligne : pas de fichiers
    if (v.make.isEmpty || v.model.isEmpty) return null;
    final f = await AppStorage.file(cacheName(v));
    return await f.exists() && await f.length() > 1000 ? f : null;
  }

  Future<dynamic> _json(Uri u) async {
    final req = await _http.getUrl(u);
    req.headers.set(HttpHeaders.userAgentHeader, _ua);
    final res = await req.close().timeout(const Duration(seconds: 10));
    final body = await res.transform(utf8.decoder).join();
    if (res.statusCode != 200) return null;
    return jsonDecode(body);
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
          if (thumb != null) return thumb.replaceFirst(RegExp(r'/\d+px-'), '/800px-');
        }
      }
    }
    return null;
  }

  /// Télécharge la photo du modèle (si pas déjà en cache). Renvoie le
  /// fichier, ou null si aucune photo n'a été trouvée ou sans internet.
  Future<File?> fetch(Vehicle v) async {
    if (kIsWeb) return null;
    final have = await cached(v);
    if (have != null) return have;
    try {
      final url = await findImageUrl(v);
      if (url == null) return null;
      final req = await _http.getUrl(Uri.parse(url));
      req.headers.set(HttpHeaders.userAgentHeader, _ua);
      final res = await req.close().timeout(const Duration(seconds: 20));
      if (res.statusCode != 200) return null;
      final bytes = <int>[];
      await for (final chunk in res) {
        bytes.addAll(chunk);
        if (bytes.length > 5 * 1024 * 1024) return null; // 5 Mo maximum
      }
      final f = await AppStorage.file(cacheName(v));
      await f.parent.create(recursive: true);
      await f.writeAsBytes(bytes);
      return f;
    } catch (_) {
      return null;
    }
  }
}
