// Sauvegardes de codage des calculateurs : sauvegarde complète d'origine
// (faite avant la toute première modification) et journal des modifications
// pour pouvoir annuler la dernière.

import 'storage.dart';

class CodingChange {
  CodingChange(this.address, this.before, this.after, this.label, this.at);
  final String address;
  final String before;
  final String after;
  final String label;
  final DateTime at;

  Map<String, dynamic> toJson() => {'a': address, 'b': before, 'n': after, 'l': label, 't': at.toIso8601String()};
  factory CodingChange.fromJson(Map<String, dynamic> j) => CodingChange(
      j['a'] as String, j['b'] as String, j['n'] as String, j['l'] as String? ?? '', DateTime.tryParse(j['t'] as String? ?? '') ?? DateTime.now());
}

class CodingRecord {
  CodingRecord();
  DateTime? originalAt;

  /// Fiche complète de chaque calculateur avant toute modification.
  Map<String, Map<String, dynamic>> original = {};
  List<CodingChange> changes = [];

  bool get hasBackup => originalAt != null;

  /// Codage d'origine d'un calculateur (hexadécimal).
  String? originalCoding(String address) => original[address]?['coding'] as String?;

  Map<String, dynamic> toJson() => {
        'originalAt': originalAt?.toIso8601String(),
        'original': original,
        'changes': [for (final c in changes) c.toJson()],
      };

  factory CodingRecord.fromJson(Map<String, dynamic> j) => CodingRecord()
    ..originalAt = DateTime.tryParse(j['originalAt'] as String? ?? '')
    ..original = {for (final e in (j['original'] as Map? ?? {}).entries) e.key as String: Map<String, dynamic>.from(e.value as Map)}
    ..changes = [for (final c in (j['changes'] as List? ?? const [])) CodingChange.fromJson(c as Map<String, dynamic>)];
}

class CodingStore {
  static const fileName = 'codage.json';

  /// Nombre maximal de modifications gardées par véhicule.
  static const maxChanges = 200;

  final Map<String, CodingRecord> _data = {};

  CodingRecord recordFor(String vehicleKey) => _data.putIfAbsent(vehicleKey, CodingRecord.new);

  Future<void> load() async {
    try {
      final j = await AppStorage.readJson(fileName);
      if (j is Map) {
        j.forEach((k, v) => _data[k as String] = CodingRecord.fromJson(v as Map<String, dynamic>));
      }
    } catch (_) {}
  }

  Future<void> save() => AppStorage.writeJson(fileName, {for (final e in _data.entries) e.key: e.value.toJson()});

  /// Sauvegarde complète d'origine : une seule fois par véhicule. Une copie
  /// datée est aussi écrite à part pour ne jamais la perdre.
  Future<void> saveOriginal(String vehicleKey, List<Map<String, dynamic>> modules) async {
    final r = recordFor(vehicleKey);
    if (r.hasBackup) return;
    r
      ..originalAt = DateTime.now()
      ..original = {for (final m in modules) m['address'] as String: m};
    final stamp = r.originalAt!.toIso8601String().replaceAll(':', '-').split('.').first;
    final safeKey = vehicleKey.replaceAll(RegExp(r'[^A-Za-z0-9_-]'), '_');
    await AppStorage.writeJson('sauvegarde_codage_${safeKey}_$stamp.json', r.toJson());
    await save();
  }

  Future<void> addChange(String vehicleKey, CodingChange c) async {
    final r = recordFor(vehicleKey);
    r.changes.add(c);
    while (r.changes.length > maxChanges) {
      r.changes.removeAt(0);
    }
    await save();
  }

  Future<CodingChange?> popChange(String vehicleKey) async {
    final r = recordFor(vehicleKey);
    if (r.changes.isEmpty) return null;
    final c = r.changes.removeLast();
    await save();
    return c;
  }
}
