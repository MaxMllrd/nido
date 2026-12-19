import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../core/elm327.dart';
import '../core/pids.dart';
import 'vehicle.dart';

/// Un diagnostic enregistré.
class HistoryEntry {
  HistoryEntry({
    required this.date,
    required this.vehicleKey,
    required this.vehicleLabel,
    required this.vin,
    required this.codes,
    required this.milOn,
    this.cleared = false,
    this.freezeFrame = const {},
    this.freezeDtc,
    this.incompleteMonitors = const [],
  });

  final DateTime date;
  final String vehicleKey;
  final String vehicleLabel;
  final String vin;

  /// Liste de [code, statut, calculateur].
  final List<List<String>> codes;
  final bool milOn;

  /// `true` si l'entrée correspond à un effacement.
  final bool cleared;
  final Map<String, String> freezeFrame;
  final String? freezeDtc;
  final List<String> incompleteMonitors;

  Map<String, dynamic> toJson() => {
        'date': date.toIso8601String(),
        'vehicleKey': vehicleKey,
        'vehicleLabel': vehicleLabel,
        'vin': vin,
        'codes': codes,
        'milOn': milOn,
        'cleared': cleared,
        'freezeFrame': freezeFrame,
        'freezeDtc': freezeDtc,
        'incomplete': incompleteMonitors,
      };

  factory HistoryEntry.fromJson(Map<String, dynamic> j) => HistoryEntry(
        date: DateTime.parse(j['date'] as String),
        vehicleKey: j['vehicleKey'] as String? ?? '',
        vehicleLabel: j['vehicleLabel'] as String? ?? '',
        vin: j['vin'] as String? ?? '',
        codes: [
          for (final c in (j['codes'] as List? ?? const []))
            [for (final x in (c as List)) '$x'],
        ],
        milOn: j['milOn'] as bool? ?? false,
        cleared: j['cleared'] as bool? ?? false,
        freezeFrame: {
          for (final e in ((j['freezeFrame'] as Map?) ?? const {}).entries) '${e.key}': '${e.value}',
        },
        freezeDtc: j['freezeDtc'] as String?,
        incompleteMonitors: [for (final x in (j['incomplete'] as List? ?? const [])) '$x'],
      );

  static String keyFor(Vehicle v) {
    if (v.vin.isNotEmpty) return 'VIN:${v.vin}';
    if (v.plate.isNotEmpty) return 'PLAQUE:${v.plate}';
    return 'LIBELLE:${v.label}';
  }

  factory HistoryEntry.fromScan(Vehicle v, ScanResult scan, {bool cleared = false}) {
    final ff = scan.freezeFrame;
    return HistoryEntry(
      date: DateTime.now(),
      vehicleKey: keyFor(v),
      vehicleLabel: v.label,
      vin: v.vin,
      codes: [for (final d in scan.dtcs) [d.code, d.status.label, d.ecu]],
      milOn: scan.mil?.milOn ?? false,
      cleared: cleared,
      freezeDtc: ff?.dtc,
      freezeFrame: {
        if (ff != null)
          for (final e in ff.values.entries)
            if (pidById[e.key] != null) pidById[e.key]!.name: pidById[e.key]!.format(e.value),
      },
      incompleteMonitors: [for (final m in scan.mil?.incomplete ?? const []) m.name],
    );
  }
}

/// Historique stocké localement sur le PC.
class HistoryStore {
  static const _key = 'history';
  static const maxEntries = 500;

  List<HistoryEntry> entries = [];

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key);
    if (raw == null) return;
    try {
      entries = [
        for (final e in jsonDecode(raw) as List) HistoryEntry.fromJson(e as Map<String, dynamic>),
      ];
    } catch (_) {
      entries = [];
    }
  }

  Future<void> add(HistoryEntry e) async {
    entries.insert(0, e);
    if (entries.length > maxEntries) entries = entries.sublist(0, maxEntries);
    await _save();
  }

  Future<void> remove(HistoryEntry e) async {
    entries.remove(e);
    await _save();
  }

  Future<void> _save() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key, jsonEncode([for (final e in entries) e.toJson()]));
  }

  /// Véhicules présents dans l'historique : clé → libellé.
  Map<String, String> get vehicles => {for (final e in entries.reversed) e.vehicleKey: e.vehicleLabel};
}
