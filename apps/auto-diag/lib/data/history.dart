import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/elm327.dart';
import '../core/pids.dart';
import 'dtc_database.dart';
import 'storage.dart';
import 'vehicle.dart';

/// Un diagnostic enregistré (lecture des codes ou effacement).
class HistoryEntry {
  HistoryEntry({
    required this.date,
    required this.vehicleKey,
    required this.vehicleLabel,
    required this.vin,
    required this.codes,
    required this.milOn,
    this.plate = '',
    this.cleared = false,
    this.freezeFrame = const {},
    this.freezeDtc,
    this.incompleteMonitors = const [],
    this.kmWithMil,
    this.kmSinceClear,
    this.battery,
  });

  final DateTime date;
  final String vehicleKey;
  final String vehicleLabel;
  final String vin;
  final String plate;

  /// Liste de [code, statut, calculateur].
  final List<List<String>> codes;
  final bool milOn;

  /// `true` si l'entrée correspond à un effacement : [codes] contient alors
  /// les codes présents juste avant l'effacement.
  final bool cleared;
  final Map<String, String> freezeFrame;
  final String? freezeDtc;
  final List<String> incompleteMonitors;
  final int? kmWithMil;
  final int? kmSinceClear;
  final String? battery;

  Map<String, dynamic> toJson() => {
        'date': date.toIso8601String(),
        'vehicleKey': vehicleKey,
        'vehicleLabel': vehicleLabel,
        'vin': vin,
        'plate': plate,
        'codes': codes,
        'milOn': milOn,
        'cleared': cleared,
        'freezeFrame': freezeFrame,
        'freezeDtc': freezeDtc,
        'incomplete': incompleteMonitors,
        'kmWithMil': kmWithMil,
        'kmSinceClear': kmSinceClear,
        'battery': battery,
      };

  factory HistoryEntry.fromJson(Map<String, dynamic> j) => HistoryEntry(
        date: DateTime.parse(j['date'] as String),
        vehicleKey: j['vehicleKey'] as String? ?? '',
        vehicleLabel: j['vehicleLabel'] as String? ?? '',
        vin: j['vin'] as String? ?? '',
        plate: j['plate'] as String? ?? '',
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
        kmWithMil: (j['kmWithMil'] as num?)?.toInt(),
        kmSinceClear: (j['kmSinceClear'] as num?)?.toInt(),
        battery: j['battery'] as String?,
      );

  static String keyFor(Vehicle v) {
    if (v.vin.isNotEmpty) return 'VIN:${v.vin}';
    if (v.plate.isNotEmpty) return 'PLAQUE:${v.plate}';
    return 'LIBELLE:${v.label}';
  }

  factory HistoryEntry.fromScan(Vehicle v, ScanResult scan, {bool cleared = false, DateTime? date}) {
    final ff = scan.freezeFrame;
    return HistoryEntry(
      date: date ?? DateTime.now(),
      vehicleKey: keyFor(v),
      vehicleLabel: v.label,
      vin: v.vin,
      plate: v.plate,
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
      kmWithMil: scan.kmWithMil,
      kmSinceClear: scan.kmSinceClear,
      battery: scan.battery,
    );
  }
}

/// Situation actuelle d'un code pour un véhicule.
enum TrackState {
  active('Toujours présent'),
  cleared('Effacé'),
  returned('Revenu après effacement'),
  gone('Disparu tout seul');

  const TrackState(this.label);
  final String label;
}

/// Suivi d'un code défaut sur toute la vie d'un véhicule.
class CodeTrack {
  CodeTrack(this.vehicleKey, this.vehicleLabel, this.code);

  final String vehicleKey;
  final String vehicleLabel;
  final String code;
  DateTime? firstSeen;
  DateTime? lastSeen;
  int timesSeen = 0;
  final Set<String> statuses = {};
  String lastStatus = '';
  String ecu = '';
  final List<DateTime> clearedOn = [];
  int timesReturned = 0;
  TrackState state = TrackState.active;
}

/// Construit le suivi de chaque code à partir de l'historique.
List<CodeTrack> buildCodeTracks(List<HistoryEntry> entries) {
  final chrono = List.of(entries)..sort((a, b) => a.date.compareTo(b.date));
  final tracks = <String, CodeTrack>{};
  final lastReadPerVehicle = <String, HistoryEntry>{};
  final lastEventPerVehicle = <String, HistoryEntry>{};

  for (final e in chrono) {
    lastEventPerVehicle[e.vehicleKey] = e;
    if (!e.cleared) lastReadPerVehicle[e.vehicleKey] = e;
    for (final c in e.codes) {
      final key = '${e.vehicleKey}|${c[0]}';
      final t = tracks.putIfAbsent(key, () => CodeTrack(e.vehicleKey, e.vehicleLabel, c[0]));
      if (e.cleared) {
        if (t.clearedOn.isEmpty || t.clearedOn.last != e.date) t.clearedOn.add(e.date);
        t.state = TrackState.cleared;
        continue;
      }
      // Lecture : compte une réapparition si le code avait été effacé avant.
      if (t.state == TrackState.cleared) {
        t.timesReturned++;
      }
      t.firstSeen ??= e.date;
      t.lastSeen = e.date;
      t.timesSeen++;
      if (c.length > 1) {
        t.statuses.add(c[1]);
        t.lastStatus = c[1];
      }
      if (c.length > 2) t.ecu = c[2];
      t.state = t.timesReturned > 0 ? TrackState.returned : TrackState.active;
    }
  }

  // Code absent de la dernière lecture sans effacement entre-temps : disparu tout seul.
  for (final t in tracks.values) {
    final lastRead = lastReadPerVehicle[t.vehicleKey];
    final lastEvent = lastEventPerVehicle[t.vehicleKey];
    if (lastRead == null) continue;
    final inLast = lastRead.codes.any((c) => c[0] == t.code);
    if (!inLast && (t.state == TrackState.active || t.state == TrackState.returned)) {
      final clearedAfter = t.clearedOn.isNotEmpty && t.lastSeen != null && t.clearedOn.last.isAfter(t.lastSeen!);
      t.state = clearedAfter ? TrackState.cleared : TrackState.gone;
    }
    if (lastEvent != null && lastEvent.cleared && lastEvent.codes.any((c) => c[0] == t.code)) {
      t.state = TrackState.cleared;
    }
  }
  final list = tracks.values.toList()
    ..sort((a, b) => (b.lastSeen ?? DateTime(0)).compareTo(a.lastSeen ?? DateTime(0)));
  return list;
}

String _d(DateTime? d) {
  if (d == null) return '';
  String two(int n) => n.toString().padLeft(2, '0');
  return '${two(d.day)}/${two(d.month)}/${d.year} ${two(d.hour)}:${two(d.minute)}';
}

String _csvCell(String s) {
  final v = s.replaceAll('"', '""');
  return v.contains(';') || v.contains('"') || v.contains('\n') ? '"$v"' : v;
}

String _csv(List<List<String>> rows) =>
    '\uFEFF${rows.map((r) => r.map(_csvCell).join(';')).join('\r\n')}\r\n';

/// Journal complet : une ligne par code et par événement (lecture ou effacement).
String historyCsv(List<HistoryEntry> entries) {
  final db = DtcDatabase.instance;
  final rows = <List<String>>[
    ['Date', 'Véhicule', 'Plaque', 'VIN', 'Événement', 'Voyant moteur', 'Km voyant allumé',
      'Km depuis effacement', 'Batterie', 'Code', 'État', 'Calculateur', 'Description', 'Intitulé officiel',
      'Tests antipollution non terminés'],
  ];
  final chrono = List.of(entries)..sort((a, b) => a.date.compareTo(b.date));
  for (final e in chrono) {
    final base = [
      _d(e.date), e.vehicleLabel, e.plate, e.vin,
      e.cleared ? 'Effacement (codes présents avant)' : 'Lecture',
      e.milOn ? 'Allumé' : 'Éteint',
      e.kmWithMil?.toString() ?? '', e.kmSinceClear?.toString() ?? '', e.battery ?? '',
    ];
    final monitors = e.incompleteMonitors.join(', ');
    if (e.codes.isEmpty) {
      rows.add([...base, '', 'Aucun code', '', '', '', monitors]);
    }
    for (final c in e.codes) {
      final info = db.lookup(c[0]);
      rows.add([...base, c[0], c.length > 1 ? c[1] : '', c.length > 2 ? c[2] : '', info.phrase, info.title, monitors]);
    }
  }
  return _csv(rows);
}

/// Suivi : une ligne par code et par véhicule.
String tracksCsv(List<CodeTrack> tracks) {
  final db = DtcDatabase.instance;
  final rows = <List<String>>[
    ['Véhicule', 'Code', 'Situation', 'Dernier état lu', 'États déjà vus', 'Première fois vu', 'Dernière fois vu',
      'Nombre de lectures', 'Effacé', 'Dates d\'effacement', 'Revenu après effacement (fois)', 'Calculateur',
      'Description', 'Intitulé officiel'],
  ];
  for (final t in tracks) {
    final info = db.lookup(t.code);
    rows.add([
      t.vehicleLabel, t.code, t.state.label, t.lastStatus, t.statuses.join(', '),
      _d(t.firstSeen), _d(t.lastSeen), '${t.timesSeen}',
      t.clearedOn.isEmpty ? 'Non' : 'Oui', t.clearedOn.map(_d).join(', '),
      '${t.timesReturned}', t.ecu, info.phrase, info.title,
    ]);
  }
  return _csv(rows);
}

/// Historique stocké dans un fichier de Documents\AutoDiag, avec deux
/// fichiers Excel (CSV) mis à jour automatiquement.
class HistoryStore {
  HistoryStore({this.directoryOverride});

  /// Dossier imposé (tests). Par défaut : Documents\AutoDiag.
  final Directory? directoryOverride;

  static const _prefsKey = 'history';
  static const jsonName = 'historique.json';
  static const csvName = 'historique_codes.csv';
  static const tracksName = 'suivi_codes.csv';

  List<HistoryEntry> entries = [];
  String? lastSaveError;

  Future<Directory> folder() async {
    if (directoryOverride != null) return directoryOverride!;
    final docs = await getApplicationDocumentsDirectory();
    final dir = Directory('${docs.path}${Platform.pathSeparator}AutoDiag');
    await dir.create(recursive: true);
    return dir;
  }

  Future<File> _file(String name) async => File('${(await folder()).path}${Platform.pathSeparator}$name');

  Future<void> load() async {
    if (kIsWeb) {
      final data = await AppStorage.readJson(jsonName);
      entries = data is List ? [for (final e in data) HistoryEntry.fromJson(e as Map<String, dynamic>)] : [];
      return;
    }
    try {
      final f = await _file(jsonName);
      if (await f.exists()) {
        entries = _decode(await f.readAsString());
        return;
      }
    } catch (_) {}
    // Ancienne version : historique dans les réglages, on le récupère.
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_prefsKey);
      if (raw != null) {
        entries = _decode(raw);
        await _save();
      }
    } catch (_) {
      entries = [];
    }
  }

  List<HistoryEntry> _decode(String raw) => [
        for (final e in jsonDecode(raw) as List) HistoryEntry.fromJson(e as Map<String, dynamic>),
      ];

  Future<void> add(HistoryEntry e) async {
    entries.insert(0, e);
    await _save();
  }

  Future<void> remove(HistoryEntry e) async {
    entries.remove(e);
    await _save();
  }

  Future<void> _save() async {
    lastSaveError = null;
    if (kIsWeb) {
      await AppStorage.writeJson(jsonName, [for (final e in entries) e.toJson()]);
      return;
    }
    final json = const JsonEncoder.withIndent('  ').convert([for (final e in entries) e.toJson()]);
    try {
      // Écriture dans un fichier temporaire puis renommage : pas de fichier
      // à moitié écrit si le PC s'éteint pendant la sauvegarde.
      final f = await _file(jsonName);
      final tmp = File('${f.path}.tmp');
      await tmp.writeAsString(json, flush: true);
      if (await f.exists()) {
        await f.copy('${f.path}.bak');
      }
      await tmp.rename(f.path);
      await (await _file(csvName)).writeAsString(historyCsv(entries), flush: true);
      await (await _file(tracksName)).writeAsString(tracksCsv(buildCodeTracks(entries)), flush: true);
    } catch (e) {
      // Fichier ouvert dans Excel par exemple : on réessaiera à la prochaine lecture.
      lastSaveError = 'Sauvegarde du fichier impossible (fichier ouvert dans Excel ?) : $e';
    }
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_prefsKey, jsonEncode([for (final e in entries) e.toJson()]));
    } catch (_) {}
    AppStorage.onWrite?.call(jsonName);
  }

  List<CodeTrack> get tracks => buildCodeTracks(entries);

  /// Véhicules présents dans l'historique : clé → libellé.
  Map<String, String> get vehicles => {for (final e in entries.reversed) e.vehicleKey: e.vehicleLabel};
}
