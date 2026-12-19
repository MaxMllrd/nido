import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'data/pricing.dart';

import 'ai/providers.dart';
import 'core/cable_type.dart';
import 'core/elm327.dart';
import 'core/kkl_transport.dart';
import 'core/obd_parser.dart';
import 'core/serial_transport.dart';
import 'core/simulator_transport.dart';
import 'core/transport.dart';
import 'data/history.dart';
import 'data/garage.dart';
import 'data/maintenance.dart';
import 'data/vehicle.dart';
import 'live_controller.dart';

enum ConnState { disconnected, connecting, connected }

/// État global du logiciel : connexion, véhicule, résultats de lecture.
class AppState extends ChangeNotifier {
  CableType cable = CableType.elm327Bluetooth;
  List<PortInfo> ports = [];
  String? portName;

  /// 0 = détection automatique.
  int baud = 0;

  ConnState conn = ConnState.disconnected;
  Elm327? elm;
  String? error;
  String battery = '';
  final List<String> log = [];

  /// Véhicules de l'utilisateur.
  final Garage garage = Garage();

  /// Entretien et interventions.
  final MaintenanceStore maintenance = MaintenanceStore();

  final Vehicle _empty = Vehicle(id: 'aucun');

  /// Question préparée pour l'assistant IA depuis un autre écran.
  String? assistantDraft;

  /// Boutique : codes choisis -> pièces cochées (gardé pendant la session).
  final Map<String, Set<String>> shop = {};

  /// Réglages de l'IA et conversation en cours.
  AiSettings ai = AiSettings();
  final List<ChatMessage> chat = [];

  Future<void> saveAi(AiSettings s) async {
    ai = s;
    await s.save();
    notifyListeners();
  }

  /// Véhicule sélectionné (fiche vide si le garage est vide).
  Vehicle get vehicle => garage.selected ?? _empty;

  /// Données en direct.
  final LiveController live = LiveController();

  /// Historique des diagnostics.
  final HistoryStore history = HistoryStore();

  ScanResult? scan;
  bool busy = false;
  DateTime? lastScan;

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    final c = prefs.getString('cable');
    cable = CableType.values.firstWhere((e) => e.name == c, orElse: () => CableType.elm327Bluetooth);
    portName = prefs.getString('port');
    baud = prefs.getInt('baud') ?? 0;
    garageHourlyRate = prefs.getDouble('hourlyRate') ?? garageHourlyRate;
    await garage.load();
    ai = await AiSettings.load();
    await maintenance.load();
    await live.loadPrefs();
    await history.load();
    refreshPorts();
  }

  Future<void> setHourlyRate(double r) async {
    garageHourlyRate = r;
    (await SharedPreferences.getInstance()).setDouble('hourlyRate', r);
    notifyListeners();
  }

  Future<void> _save() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('cable', cable.name);
    if (portName != null) await prefs.setString('port', portName!);
    await prefs.setInt('baud', baud);
  }

  void refreshPorts() {
    try {
      ports = listSerialPorts();
    } catch (e) {
      ports = [];
      error = 'Impossible de lister les ports : $e';
    }
    if (portName != null && !ports.any((p) => p.name == portName)) {
      portName = null;
    }
    portName ??= _preferredPort();
    notifyListeners();
  }

  String? _preferredPort() {
    if (ports.isEmpty) return null;
    if (cable == CableType.elm327Bluetooth) {
      return ports.firstWhere((p) => p.isBluetooth, orElse: () => ports.first).name;
    }
    return ports.firstWhere((p) => !p.isBluetooth, orElse: () => ports.first).name;
  }

  void setCable(CableType c) {
    cable = c;
    portName = _preferredPort();
    _save();
    notifyListeners();
  }

  void setPort(String? p) {
    portName = p;
    _save();
    notifyListeners();
  }

  void setBaud(int b) {
    baud = b;
    _save();
    notifyListeners();
  }

  void _log(String line) {
    log.add(line);
    if (log.length > 500) log.removeRange(0, log.length - 500);
    notifyListeners();
  }

  Future<void> connect() async {
    error = null;
    if (!cable.supported) {
      error = cable.help;
      notifyListeners();
      return;
    }
    if (cable.usesSerialPort && portName == null) {
      error = 'Choisis un port COM.';
      notifyListeners();
      return;
    }
    conn = ConnState.connecting;
    notifyListeners();

    final rates = cable == CableType.simulator || cable == CableType.kklVag
        ? [0]
        : (baud == 0 ? autoBaudRates : [baud]);
    Object? lastError;
    for (final rate in rates) {
      final Transport t = switch (cable) {
        CableType.simulator => SimulatorTransport(),
        CableType.kklVag => KklTransport(portName!),
        _ => SerialTransport(portName!, baudRate: rate),
      };
      final candidate = Elm327(t, log: _log);
      try {
        if (rate != 0) _log('— Essai à $rate bauds sur $portName');
        await t.open();
        await candidate.initialize();
        elm = candidate;
        try {
          battery = await candidate.batteryVoltage();
        } catch (_) {
          battery = '';
        }
        conn = ConnState.connected;
        if (rate != 0 && baud == 0) {
          _log('— Adaptateur trouvé à $rate bauds');
        }
        notifyListeners();
        unawaited(live.attach(candidate));
        return;
      } catch (e) {
        lastError = e;
        _log('— Échec : $e');
        await t.close();
        // Une erreur de véhicule (contact coupé…) ne dépend pas de la vitesse.
        if (e is ObdException) break;
      }
    }
    conn = ConnState.disconnected;
    error = 'Connexion impossible : $lastError';
    notifyListeners();
  }

  Future<void> disconnect() async {
    await live.detach();
    await elm?.close();
    elm = null;
    conn = ConnState.disconnected;
    notifyListeners();
  }

  Future<void> readCodes() async {
    final e = elm;
    if (e == null) return;
    await live.stop();
    busy = true;
    error = null;
    notifyListeners();
    try {
      scan = await e.scan();
      lastScan = DateTime.now();
      await history.add(HistoryEntry.fromScan(vehicle, scan!));
      final odo = scan!.odometer;
      if (odo != null && garage.selected != null && (vehicle.mileage == null || odo >= vehicle.mileage!)) {
        vehicle
          ..mileage = odo
          ..mileageDate = DateTime.now();
        await garage.save();
      }
    } catch (ex) {
      error = 'Lecture impossible : $ex';
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  /// Renvoie `true` si l'effacement a réussi.
  Future<bool> clearCodes() async {
    final e = elm;
    if (e == null) return false;
    await live.stop();
    busy = true;
    error = null;
    notifyListeners();
    try {
      final before = scan;
      await e.clearDtcs();
      if (before != null) {
        await history.add(HistoryEntry.fromScan(vehicle, before, cleared: true));
      }
      scan = await e.scan();
      lastScan = DateTime.now();
      return true;
    } catch (ex) {
      error = 'Effacement impossible : $ex';
      return false;
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  Future<String?> readVinFromCar() async {
    final e = elm;
    if (e == null) return null;
    await live.stop();
    try {
      return await e.readVin();
    } catch (ex) {
      error = 'Lecture du VIN impossible : $ex';
      notifyListeners();
      return null;
    }
  }

  Future<void> saveVehicle(Vehicle v) async {
    await garage.update(v);
    notifyListeners();
  }

  Future<void> selectVehicle(String id) async {
    await garage.select(id);
    shop.clear();
    notifyListeners();
  }

  Future<Vehicle> addVehicle() async {
    final v = await garage.add();
    notifyListeners();
    return v;
  }

  Future<void> removeVehicle(String id) async {
    await garage.remove(id);
    notifyListeners();
  }

  Future<void> saveJob(Job j) async {
    await maintenance.upsertJob(j);
    notifyListeners();
  }

  Future<void> removeJob(String id) async {
    await maintenance.removeJob(id);
    notifyListeners();
  }

  Future<void> savePlan(List<PlanItem> plan) async {
    await maintenance.savePlan(vehicle.id, plan);
    notifyListeners();
    notifyListeners();
  }
}
