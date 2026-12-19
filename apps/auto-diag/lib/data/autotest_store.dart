/// Historique des autotests (service 06), limité en taille : au plus
/// [maxPerVehicle] relevés par véhicule et [maxBytes] pour tout le fichier.
library;

import 'dart:convert';

import '../core/mode06.dart';
import 'storage.dart';

class AutotestSession {
  AutotestSession(this.date, this.tests);
  final DateTime date;
  final List<MonitorTest> tests;

  Map<String, dynamic> toJson() => {'d': date.toIso8601String(), 't': [for (final t in tests) t.toJson()]};
  factory AutotestSession.fromJson(Map<String, dynamic> j) => AutotestSession(
      DateTime.parse(j['d'] as String), [for (final t in j['t'] as List) MonitorTest.fromJson(t as Map<String, dynamic>)]);
}

class AutotestStore {
  static const fileName = 'autotests.json';
  static const maxPerVehicle = 20;
  static const maxBytes = 512 * 1024;

  final Map<String, List<AutotestSession>> _data = {};

  List<AutotestSession> sessionsFor(String vehicleKey) => _data[vehicleKey] ?? const [];

  Future<void> load() async {
    try {
      final j = await AppStorage.readJson(fileName);
      if (j is Map) {
        j.forEach((k, v) {
          _data[k as String] = [for (final s in v as List) AutotestSession.fromJson(s as Map<String, dynamic>)];
        });
      }
    } catch (_) {}
  }

  /// Ajoute un relevé, sauf s'il est identique au précédent, puis applique
  /// les limites (les plus anciens relevés sont supprimés en premier).
  Future<void> add(String vehicleKey, List<MonitorTest> tests) async {
    if (tests.isEmpty) return;
    final list = _data.putIfAbsent(vehicleKey, () => []);
    if (list.isNotEmpty && jsonEncode(list.last.toJson()['t']) == jsonEncode(AutotestSession(DateTime.now(), tests).toJson()['t'])) {
      return;
    }
    list.add(AutotestSession(DateTime.now(), tests));
    while (list.length > maxPerVehicle) {
      list.removeAt(0);
    }
    _enforceSize();
    await AppStorage.writeJson(fileName, _toJson());
  }

  Map<String, dynamic> _toJson() => {for (final e in _data.entries) e.key: [for (final s in e.value) s.toJson()]};

  int get sizeBytes => utf8.encode(jsonEncode(_toJson())).length;

  void _enforceSize() {
    while (sizeBytes > maxBytes) {
      // Supprime le relevé le plus ancien, tous véhicules confondus.
      MapEntry<String, List<AutotestSession>>? oldest;
      for (final e in _data.entries) {
        if (e.value.isEmpty) continue;
        if (oldest == null || e.value.first.date.isBefore(oldest.value.first.date)) oldest = e;
      }
      if (oldest == null) break;
      oldest.value.removeAt(0);
    }
  }

  /// Évolution d'un test : valeurs des relevés précédents, du plus ancien au plus récent.
  List<double> trend(String vehicleKey, int mid, int tid) => [
        for (final s in sessionsFor(vehicleKey))
          for (final t in s.tests)
            if (t.mid == mid && t.tid == tid) t.value,
      ];
}
