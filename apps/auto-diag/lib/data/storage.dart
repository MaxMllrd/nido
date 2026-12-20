import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Dossier des données du logiciel : Documents\AutoDiag.
/// Dans la version en ligne (navigateur), les mêmes fichiers JSON sont
/// gardés dans le stockage du navigateur.
class AppStorage {
  /// Dossier imposé (tests).
  static Directory? override;

  /// Appelé après chaque écriture (synchronisation en ligne).
  static void Function(String name)? onWrite;

  static const _webPrefix = 'fichier:';

  static Future<Directory> folder() async {
    if (override != null) return override!;
    final docs = await getApplicationDocumentsDirectory();
    final dir = Directory('${docs.path}${Platform.pathSeparator}AutoDiag');
    await dir.create(recursive: true);
    return dir;
  }

  static Future<File> file(String name) async =>
      File('${(await folder()).path}${Platform.pathSeparator}$name');

  /// Lit un fichier JSON, ou `null` s'il n'existe pas ou est illisible.
  static Future<dynamic> readJson(String name) async {
    if (kIsWeb) {
      try {
        final raw = (await SharedPreferences.getInstance()).getString('$_webPrefix$name');
        return raw == null ? null : jsonDecode(raw);
      } catch (_) {
        return null;
      }
    }
    try {
      final f = await file(name);
      if (await f.exists()) return jsonDecode(await f.readAsString());
      final bak = File('${f.path}.bak');
      if (await bak.exists()) return jsonDecode(await bak.readAsString());
    } catch (_) {}
    return null;
  }

  /// Écrit un fichier JSON sans risque de le laisser à moitié écrit,
  /// en gardant une copie .bak de la version précédente.
  static Future<void> writeJson(String name, Object data, {bool notify = true}) async {
    await _write(name, data);
    if (notify) onWrite?.call(name);
  }

  static Future<void> _write(String name, Object data) async {
    if (kIsWeb) {
      await (await SharedPreferences.getInstance()).setString('$_webPrefix$name', jsonEncode(data));
      return;
    }
    final f = await file(name);
    final tmp = File('${f.path}.tmp');
    await tmp.writeAsString(const JsonEncoder.withIndent('  ').convert(data), flush: true);
    if (await f.exists()) await f.copy('${f.path}.bak');
    await tmp.rename(f.path);
  }
}
