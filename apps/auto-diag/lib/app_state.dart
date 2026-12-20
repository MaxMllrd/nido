import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'data/pricing.dart';
import 'data/autotest_store.dart';
import 'core/mode06.dart';
import 'core/uds.dart';
import 'data/identify.dart';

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

  /// Autotests embarqués (service 06) et leur historique limité.
  final AutotestStore autotests = AutotestStore();
  List<MonitorTest> monitorTests = [];
  DateTime? monitorTestsAt;

  /// Diagnostic constructeur : résultat du scan des calculateurs.
  List<ModuleScan> moduleScans = [];
  DateTime? moduleScanAt;
  String? moduleProgress;

  /// Dernier bilan santé : valeurs et petites séries (pour les sondes lambda).
  Map<int, double> healthValues = {};
  Map<int, List<double>> healthHistory = {};
  DateTime? healthAt;

  static const healthPids = [
    0x0C, 0x0D, 0x05, 0x04, 0x06, 0x07, 0x08, 0x09, 0x10, 0x0B,
    0x0F, 0x46, 0x14, 0x15, 0x42, 0x5C, 0x23, 0x2F, 0x1F,
  ];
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
    await autotests.load();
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
        // Les lectures se suivent : d'abord les PIDs disponibles, puis la fiche véhicule.
        unawaited(() async {
          await live.attach(candidate);
          await identifyVehicle();
        }());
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

  /// Mesure les valeurs du bilan santé pendant [duration].
  Future<void> sampleHealth({Duration duration = const Duration(seconds: 12)}) async {
    final e = elm;
    if (e == null) return;
    await live.stop();
    busy = true;
    error = null;
    notifyListeners();
    try {
      final pids = live.supported.isEmpty ? healthPids : healthPids.where(live.supported.contains).toList();
      final values = <int, double>{};
      final hist = <int, List<double>>{};
      final end = DateTime.now().add(duration);
      while (DateTime.now().isBefore(end)) {
        final v = await e.readPids(pids);
        values.addAll(v);
        v.forEach((k, x) => hist.putIfAbsent(k, () => []).add(x));
        healthValues = Map.of(values);
        healthHistory = hist;
        healthAt = DateTime.now();
        notifyListeners();
      }
    } catch (err) {
      error = 'Bilan interrompu : $err';
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  /// Valeurs du moment pour l'assistant IA : le direct s'il tourne, sinon une
  /// lecture rapide des valeurs utiles.
  Future<Map<int, double>> snapshotForAi() async {
    if (live.running && live.values.isNotEmpty) return Map.of(live.values);
    final e = elm;
    if (e == null || conn != ConnState.connected || busy) return healthValues;
    try {
      final pids = live.supported.isEmpty ? healthPids : healthPids.where(live.supported.contains).toList();
      final v = await e.readPids(pids);
      healthValues = {...healthValues, ...v};
      healthAt = DateTime.now();
      return v;
    } catch (_) {
      return healthValues;
    }
  }

  /// Ce que la dernière connexion a rempli dans la fiche (affiché dans Mon garage).
  String? identifyInfo;

  void dismissIdentifyInfo() {
    identifyInfo = null;
    notifyListeners();
  }

  /// Change à chaque remplissage automatique, pour rafraîchir le formulaire.
  int garageRevision = 0;

  /// Lit VIN, compteur, carburant, moteur et boîte, choisit le bon véhicule
  /// du garage et complète sa fiche.
  Future<void> identifyVehicle() async {
    final e = elm;
    if (e == null || busy) return;
    busy = true;
    notifyListeners();
    try {
      String? vin;
      int? odo;
      int? fuel;
      String? engineName, gearboxName;
      try {
        vin = await e.readVin();
      } catch (_) {}
      try {
        odo = (await e.readPids(const [0xA6]))[0xA6]?.round();
      } catch (_) {}
      fuel = await e.readFuelType();

      // Quel véhicule ? Celui du garage qui a ce VIN, sinon un nouveau si le
      // véhicule choisi a déjà un autre VIN.
      final v17 = vin?.trim().toUpperCase();
      String? switched;
      if (v17 != null && v17.length == 17) {
        final match = garage.vehicles.where((x) => x.vin.toUpperCase() == v17).toList();
        if (match.isNotEmpty) {
          if (garage.selected?.id != match.first.id) {
            await garage.select(match.first.id);
            shop.clear();
            switched = 'Véhicule reconnu par son VIN : ${match.first.label}.';
          }
        } else if (garage.selected == null || garage.selected!.vin.isNotEmpty) {
          await garage.add(Vehicle());
          switched = 'Nouveau véhicule détecté : ajouté à Mon garage.';
        }
      }
      final v = garage.selected;
      if (v == null) return;

      final make = v.make.isNotEmpty ? v.make : (decodeVin(v17 ?? '').make ?? '');
      final modules = modulesForMake(make);
      if (modules != null && e.canUds) {
        engineName = await e.readUdsText(modules.firstWhere((m) => m.address == '01'), 'F197');
        gearboxName = await e.readUdsText(modules.firstWhere((m) => m.address == '02'), 'F197');
        try {
          await e.restoreObd();
        } catch (_) {}
      }
      final changes = applyIdentity(
        v,
        CarIdentity(vin: v17, odometerKm: odo, fuelCode: fuel, engineName: engineName, gearboxName: gearboxName),
      );
      if (changes.isNotEmpty) {
        await garage.update(v);
        garageRevision++;
      }
      final parts = [
        ?switched,
        if (changes.isNotEmpty) 'Mis à jour depuis la voiture : ${changes.join(', ')}.',
        if (odo == null) 'Cette voiture ne transmet pas son kilométrage par la prise OBD : saisis-le à la main.',
      ];
      identifyInfo = parts.isEmpty ? null : parts.join(' ');
      _log('— Fiche véhicule : ${identifyInfo ?? 'rien à mettre à jour'}');
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  /// Scanne tous les calculateurs connus pour la marque du véhicule.
  Future<void> scanModules() async {
    final e = elm;
    final modules = modulesForMake(vehicle.make);
    if (e == null || modules == null) return;
    if (!e.canUds) {
      error = 'Ce véhicule ne dialogue pas en CAN 11 bits : diagnostic constructeur impossible avec cet adaptateur.';
      notifyListeners();
      return;
    }
    await live.stop();
    busy = true;
    error = null;
    moduleScans = [];
    notifyListeners();
    try {
      for (final m in modules) {
        moduleProgress = 'Interrogation : ${m.name}…';
        notifyListeners();
        moduleScans = [...moduleScans, await e.scanModule(m)];
      }
      moduleScanAt = DateTime.now();
    } catch (err) {
      error = '$err';
    } finally {
      moduleProgress = null;
      try {
        await e.restoreObd();
      } catch (_) {}
      busy = false;
      notifyListeners();
    }
  }

  /// Efface les codes d'un calculateur puis le relit.
  Future<String?> clearModuleCodes(UdsModule m) async {
    final e = elm;
    if (e == null) return 'Non connecté.';
    await live.stop();
    busy = true;
    notifyListeners();
    String? result;
    try {
      result = await e.clearModule(m);
      final again = await e.scanModule(m);
      moduleScans = [for (final x in moduleScans) x.module.address == m.address ? again : x];
      if (result == null && again.dtcs.isNotEmpty) {
        result = 'Codes effacés, mais ${again.dtcs.length} code(s) revenu(s) aussitôt : le défaut est toujours présent.';
      }
    } catch (err) {
      result = '$err';
    } finally {
      try {
        await e.restoreObd();
      } catch (_) {}
      busy = false;
      notifyListeners();
    }
    return result;
  }

  /// Lit les autotests embarqués et les ajoute à l'historique.
  Future<void> readMonitorTests() async {
    final e = elm;
    if (e == null) return;
    await live.stop();
    busy = true;
    error = null;
    notifyListeners();
    try {
      monitorTests = await e.readMonitorTests();
      monitorTestsAt = DateTime.now();
      if (monitorTests.isEmpty) {
        error = e.family == ProtocolFamily.legacy
            ? 'Autotests non disponibles : ce véhicule n\'utilise pas le réseau CAN.'
            : 'Le véhicule n\'a renvoyé aucun autotest.';
      } else {
        await autotests.add(HistoryEntry.keyFor(vehicle), monitorTests);
      }
    } catch (err) {
      error = 'Autotests : $err';
    } finally {
      busy = false;
      notifyListeners();
    }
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
