import 'dart:convert';
import 'dart:io';

import 'package:path_provider/path_provider.dart';

/// Dossier des données du logiciel : Documents\AutoDiag.
class AppStorage {
  /// Dossier imposé (tests).
  static Directory? override;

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
  static Future<void> writeJson(String name, Object data) async {
    final f = await file(name);
    final tmp = File('${f.path}.tmp');
    await tmp.writeAsString(const JsonEncoder.withIndent('  ').convert(data), flush: true);
    if (await f.exists()) await f.copy('${f.path}.bak');
    await tmp.rename(f.path);
  }
}
