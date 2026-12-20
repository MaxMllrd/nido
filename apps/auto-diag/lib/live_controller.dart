import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'core/elm327.dart';
import 'core/pids.dart';

/// Lecture en continu des paramètres moteur, historique pour les courbes
/// et enregistrement CSV.
class LiveController extends ChangeNotifier {
  static const historyLength = 300;

  Set<int> supported = {};
  List<int> selected = List.of(defaultLivePids);
  bool running = false;
  bool loadingSupported = false;
  String? error;

  final Map<int, double> values = {};
  final Map<int, List<double>> history = {};

  /// Rafraîchissements par seconde (moyenne glissante).
  double rate = 0;

  IOSink? _csv;
  String? csvPath;
  List<int> _csvColumns = [];
  DateTime? _csvStart;

  Elm327? _elm;
  bool _stopRequested = false;

  bool get recording => _csv != null;

  Future<void> loadPrefs() async {
    final prefs = await SharedPreferences.getInstance();
    final s = prefs.getStringList('livePids');
    if (s != null) {
      selected = s.map(int.parse).where(pidById.containsKey).toList();
    }
  }

  Future<void> _savePrefs() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList('livePids', selected.map((e) => '$e').toList());
  }

  /// À appeler après une connexion : cherche les PIDs supportés.
  Future<void> attach(Elm327 elm) async {
    _elm = elm;
    loadingSupported = true;
    error = null;
    notifyListeners();
    try {
      supported = await elm.supportedPids();
    } catch (e) {
      error = 'Impossible de lire la liste des paramètres : $e';
      supported = {};
    }
    loadingSupported = false;
    notifyListeners();
  }

  Future<void> detach() async {
    await stop();
    _elm = null;
    supported = {};
    values.clear();
    history.clear();
    notifyListeners();
  }

  List<PidDef> get available => pidDefs.where((p) => supported.contains(p.pid)).toList();

  /// PIDs effectivement lus : sélectionnés et supportés.
  List<int> get active => selected.where(supported.contains).toList();

  void toggle(int pid) {
    if (selected.contains(pid)) {
      selected.remove(pid);
    } else {
      selected.add(pid);
    }
    _savePrefs();
    notifyListeners();
  }

  Future<void> start() async {
    final elm = _elm;
    if (elm == null || running) return;
    running = true;
    _stopRequested = false;
    error = null;
    notifyListeners();
    final stamps = <DateTime>[];
    while (!_stopRequested) {
      final pids = active;
      if (pids.isEmpty) {
        await Future<void>.delayed(const Duration(milliseconds: 300));
        continue;
      }
      try {
        final v = await elm.readPids(pids);
        final now = DateTime.now();
        values.addAll(v);
        v.forEach((pid, val) {
          final h = history.putIfAbsent(pid, () => []);
          h.add(val);
          if (h.length > historyLength) h.removeAt(0);
        });
        _writeCsv(now, v);
        stamps.add(now);
        stamps.removeWhere((t) => now.difference(t) > const Duration(seconds: 3));
        if (stamps.length > 1) {
          rate = (stamps.length - 1) / (now.difference(stamps.first).inMilliseconds / 1000);
        }
        notifyListeners();
      } catch (e) {
        error = 'Lecture interrompue : $e';
        break;
      }
    }
    running = false;
    rate = 0;
    notifyListeners();
  }

  Future<void> stop() async {
    _stopRequested = true;
    await stopRecording();
    // Laisse la requête en cours se terminer.
    while (running) {
      await Future<void>.delayed(const Duration(milliseconds: 50));
    }
  }

  Future<void> startRecording(String vehicleLabel) async {
    if (kIsWeb) {
      error = 'L\'enregistrement en fichier se fait sur le PC.';
      notifyListeners();
      return;
    }
    final dir = await getApplicationDocumentsDirectory();
    final folder = Directory('${dir.path}${Platform.pathSeparator}AutoDiag');
    await folder.create(recursive: true);
    final now = DateTime.now();
    String two(int n) => n.toString().padLeft(2, '0');
    final name = 'enregistrement_${now.year}-${two(now.month)}-${two(now.day)}_${two(now.hour)}h${two(now.minute)}m${two(now.second)}.csv';
    final file = File('${folder.path}${Platform.pathSeparator}$name');
    final sink = file.openWrite();
    // Point-virgule et BOM UTF-8 : s'ouvre directement dans Excel en français.
    sink.write('\uFEFF');
    _csvColumns = active;
    sink.writeln('# $vehicleLabel');
    sink.writeln(['Temps (s)', for (final p in _csvColumns) '${pidById[p]!.label} (${pidById[p]!.unit})'].join(';'));
    _csv = sink;
    _csvLines = 0;
    _csvStart = now;
    csvPath = file.path;
    notifyListeners();
  }

  /// Sécurité : un enregistrement s'arrête seul après ce nombre de lignes
  /// (plusieurs heures, une quinzaine de Mo au plus).
  static const maxCsvLines = 200000;
  int _csvLines = 0;

  void _writeCsv(DateTime now, Map<int, double> v) {
    final sink = _csv;
    if (sink == null) return;
    if (++_csvLines > maxCsvLines) {
      error = 'Enregistrement arrêté automatiquement : limite de $maxCsvLines lignes atteinte.';
      stopRecording();
      return;
    }
    final t = now.difference(_csvStart!).inMilliseconds / 1000;
    String fmt(double x) => x.toStringAsFixed(3).replaceAll('.', ',');
    sink.writeln([fmt(t), for (final p in _csvColumns) v.containsKey(p) ? fmt(v[p]!) : ''].join(';'));
  }

  Future<void> stopRecording() async {
    final sink = _csv;
    _csv = null;
    if (sink != null) {
      await sink.flush();
      await sink.close();
      notifyListeners();
    }
  }
}
