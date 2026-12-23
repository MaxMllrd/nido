import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'data/pricing.dart';
import 'data/autotest_store.dart';
import 'data/coding_store.dart';
import 'core/mode06.dart';
import 'core/uds.dart';
import 'data/identify.dart';
import 'data/car_photo.dart';
import 'data/cloud_sync.dart';
import 'data/vehicle_docs.dart';
import 'data/storage.dart';

import 'ai/providers.dart';
import 'core/cable_type.dart';
import 'core/elm327.dart';
import 'core/obd_parser.dart';
import 'core/ports_native.dart' if (dart.library.js_interop) 'core/ports_web.dart';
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
  final CodingStore coding = CodingStore();

  /// Fiches des calculateurs (références et codage), lues à la demande.
  List<ModuleIdentity> identities = [];
  bool expertMode = false;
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

  /// Synchronisation avec la version en ligne (même compte que dIAy).
  late final CloudSync sync = CloudSync(onRemoteChange: reloadSyncedData);

  /// Documents de Nido du compte connecté (photo, carte grise, factures…), ou null.
  VehicleDocs? get docs {
    final c = sync.connectedClient;
    final u = sync.userId;
    return c == null || u == null ? null : VehicleDocs(c, u);
  }

  /// Version en ligne (navigateur, téléphone) : compagnon du logiciel du PC.
  static const online = kIsWeb;

  /// Une vraie interface peut être branchée : logiciel PC, ou version en ligne
  /// ouverte dans l'appli mère « Nido » sur ordinateur (pont natif).
  static final bool hasCable = !kIsWeb || bridgeAvailable;

  /// Données arrivées d'un autre appareil : on relit les fichiers.
  Future<void> reloadSyncedData() async {
    await garage.load();
    await maintenance.load();
    await history.load();
    notifyListeners();
  }

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    final c = prefs.getString('cable');
    cable = CableType.values.firstWhere((e) => e.name == c, orElse: () => CableType.elm327Bluetooth);
    if (!hasCable) cable = CableType.simulator;
    portName = prefs.getString('port');
    baud = prefs.getInt('baud') ?? 0;
    garageHourlyRate = prefs.getDouble('hourlyRate') ?? garageHourlyRate;
    await garage.load();
    AiSettings.portalKeyPreview = sync.portalKeyPreview;
    AiSettings.portalToken = sync.accessToken;
    AiSettings.relayUrl = CloudSync.relayUrl;
    AiSettings.relayHeaders = CloudSync.relayHeaders;
    ai = await AiSettings.load();
    await maintenance.load();
    await autotests.load();
    await coding.load();
    await live.loadPrefs();
    await history.load();
    refreshPorts();
    AppStorage.onWrite = sync.markDirty;
    // Photo et documents du véhicule : Documents de Nido, quand on est connecté.
    CarPhotos.cloud = () => docs;
    await sync.init();
    // Connecté : la clé API peut venir de « Nido ».
    if (sync.signedIn) {
      ai = await AiSettings.load();
      notifyListeners();
    }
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

  Future<void> refreshPorts() async {
    try {
      ports = await listSerialPortsAsync();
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
          // Démo en ligne : la fausse voiture ne doit pas modifier le vrai garage.
          if (hasCable) await identifyVehicle();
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

  /// Enregistre des valeurs en direct pendant [seconds] secondes (tests
  /// guidés). [progress] reçoit la part écoulée et les dernières valeurs.
  Future<Map<int, List<double>>> recordPids(List<int> pids, int seconds,
      {void Function(double done, Map<int, double> last)? progress}) async {
    final e = elm;
    final hist = <int, List<double>>{};
    if (e == null) return hist;
    await live.stop();
    busy = true;
    error = null;
    notifyListeners();
    try {
      final start = DateTime.now();
      final total = Duration(seconds: seconds);
      while (DateTime.now().difference(start) < total) {
        final v = await e.readPids(pids);
        v.forEach((k, x) => hist.putIfAbsent(k, () => []).add(x));
        progress?.call(DateTime.now().difference(start).inMilliseconds / total.inMilliseconds, v);
        if (v.isEmpty) await Future<void>.delayed(const Duration(milliseconds: 200));
      }
    } catch (err) {
      error = 'Mesure interrompue : $err';
    } finally {
      busy = false;
      notifyListeners();
    }
    return hist;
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
      // Photo du modèle, téléchargée une fois (Wikipédia) si internet est là.
      if (v.make.isNotEmpty && v.model.isNotEmpty) {
        unawaited(() async {
          await CarPhotos().fetchModel(v);
        }());
      }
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
      // Fiche de chaque calculateur présent (références et codage) : sert à
      // savoir si des options sont disponibles.
      final ids = <ModuleIdentity>[];
      for (final x in moduleScans.where((x) => x.present)) {
        moduleProgress = 'Lecture de la fiche : ${x.module.name}…';
        notifyListeners();
        final id = await e.readIdentity(x.module);
        if (id != null) ids.add(id);
      }
      identities = ids;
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

  String get codingKey => HistoryEntry.keyFor(vehicle);
  CodingRecord get codingRecord => coding.recordFor(codingKey);

  /// Exécute une opération sur les calculateurs (arrêt du direct, retour au
  /// dialogue OBD ensuite).
  Future<T?> _withModules<T>(Future<T> Function(Elm327 e) run) async {
    final e = elm;
    if (e == null) {
      error = 'Non connecté.';
      notifyListeners();
      return null;
    }
    await live.stop();
    busy = true;
    error = null;
    notifyListeners();
    try {
      return await run(e);
    } catch (err) {
      error = '$err';
      return null;
    } finally {
      moduleProgress = null;
      try {
        await e.restoreObd();
      } catch (_) {}
      busy = false;
      notifyListeners();
    }
  }

  /// Lit la fiche (références, codage) de chaque calculateur présent.
  Future<void> readIdentities() async {
    final modules = modulesForMake(vehicle.make);
    if (modules == null) return;
    final present = moduleScans.where((x) => x.present).map((x) => x.module).toList();
    await _withModules((e) async {
      final out = <ModuleIdentity>[];
      for (final m in present.isEmpty ? modules : present) {
        moduleProgress = 'Lecture de la fiche : ${m.name}…';
        notifyListeners();
        final id = await e.readIdentity(m);
        if (id != null) out.add(id);
      }
      identities = out;
    });
  }

  bool get hasCodableModules => identities.any((i) => i.coding != null && i.coding!.isNotEmpty);

  /// Écrit un nouveau codage. Avant la toute première modification, une
  /// sauvegarde complète de tous les calculateurs est faite.
  Future<String?> writeModuleCoding(ModuleIdentity id, List<int> newCoding, String label, {bool logChange = true}) async {
    final before = id.coding;
    if (before == null) return 'Ce calculateur ne donne pas de codage.';
    if (!codingRecord.hasBackup) {
      await coding.saveOriginal(codingKey, [for (final i in identities) i.toJson()]);
    }
    final res = await _withModules((e) => e.writeCoding(id.module, newCoding));
    if (res == null) return error ?? 'Échec.';
    if (!res.ok) return res.error;
    if (logChange) {
      await coding.addChange(codingKey, CodingChange(id.module.address, hexOf(before), hexOf(res.coding!), label, DateTime.now()));
    }
    identities = [
      for (final i in identities)
        i.module.address == id.module.address
            ? ModuleIdentity(i.module, partNumber: i.partNumber, software: i.software, hardware: i.hardware, name: i.name, coding: res.coding)
            : i,
    ];
    notifyListeners();
    return null;
  }

  /// Change un bit du codage (interrupteur d'une option).
  Future<String?> setCodingBit(ModuleIdentity id, int byte, int bit, bool on, String label) {
    final c = List<int>.of(id.coding!);
    c[byte] = on ? c[byte] | (1 << bit) : c[byte] & ~(1 << bit);
    return writeModuleCoding(id, c, '$label : ${on ? 'activé' : 'désactivé'}');
  }

  /// Annule la dernière modification de codage.
  Future<String?> undoLastCoding() async {
    final last = codingRecord.changes.isEmpty ? null : codingRecord.changes.last;
    if (last == null) return 'Aucune modification à annuler.';
    final id = identities.where((i) => i.module.address == last.address).firstOrNull;
    if (id == null) return 'Lis d\'abord les calculateurs (bouton « Lire les calculateurs »).';
    final err = await writeModuleCoding(id, bytesOf(last.before), 'Annulation', logChange: false);
    if (err == null) await coding.popChange(codingKey);
    notifyListeners();
    return err;
  }

  /// Remet tous les calculateurs modifiés dans leur codage d'origine.
  Future<String?> restoreOriginalCoding() async {
    final r = codingRecord;
    if (!r.hasBackup) return 'Aucune sauvegarde : rien n\'a encore été modifié.';
    final errors = <String>[];
    for (final id in identities) {
      final orig = r.originalCoding(id.module.address);
      if (orig == null || orig.isEmpty || orig == id.codingHex) continue;
      final err = await writeModuleCoding(id, bytesOf(orig), 'Retour à l\'origine', logChange: false);
      if (err != null) errors.add('${id.module.name} : $err');
    }
    if (errors.isEmpty) {
      r.changes.clear();
      await coding.save();
    }
    notifyListeners();
    return errors.isEmpty ? null : errors.join('\n');
  }

  Future<DtcDetails?> dtcDetails(UdsModule m, UdsDtc d) => _withModules((e) => e.readDtcDetails(m, d));

  Future<({List<int>? data, String? error})?> readModuleDid(UdsModule m, String did) => _withModules((e) => e.readDid(m, did));

  void setExpertMode(bool v) {
    expertMode = v;
    notifyListeners();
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
      if (hasCable) await history.add(HistoryEntry.fromScan(vehicle, scan!));
      final odo = scan!.odometer;
      if (hasCable && odo != null && garage.selected != null && (vehicle.mileage == null || odo >= vehicle.mileage!)) {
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
      if (before != null && hasCable) {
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
    identities = [];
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
