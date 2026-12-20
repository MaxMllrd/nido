import 'dart:io';

import 'package:auto_diag/data/vag_options.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:auto_diag/app_state.dart';
import 'package:auto_diag/core/cable_type.dart';
import 'package:auto_diag/core/elm327.dart';
import 'package:auto_diag/core/simulator_transport.dart';
import 'package:auto_diag/core/uds.dart';
import 'package:auto_diag/data/storage.dart';

import 'package:auto_diag/ai/assistant_context.dart';
import 'package:auto_diag/data/dtc_database.dart';
import 'package:auto_diag/data/maintenance.dart';
import 'package:auto_diag/data/vehicle.dart';
import 'package:auto_diag/data/pricing.dart';
import 'package:auto_diag/data/troubleshoot.dart';

void main() {
  test('base de codes élargie, avec des pièces pour chaque code', () {
    final db = DtcDatabase.instance;
    expect(db.size, greaterThan(1000));
    expect(db.all.where((i) => i.parts.isEmpty).length, lessThan(10));
    expect(db.lookup('P0671').parts.first, contains('préchauffage'));
    // Code inconnu : pièces proposées d'après la famille.
    final unknown = db.lookup('P0399');
    expect(unknown.exact, isFalse);
    expect(unknown.parts, contains('Bobines d\'allumage'));
    expect(db.lookup('U3999').parts, isNotEmpty);
  });

  test('la règle de prix la plus précise gagne', () {
    expect(estimatePart('Durite de turbo / échangeur (fuite)')!.max, lessThan(200));
    expect(penibilityFor('Électrovanne de régulation de turbo').$1, 1);
    expect(estimatePart('Turbo')!.min, greaterThanOrEqualTo(350));
  });

  test('la question envoyée à l\'IA contient la fiche du code', () {
    expect(codesIn('mon p0299 et P0401, encore P0299'), ['P0299', 'P0401']);
    final q = groundedQuestion('que veut dire p0299 ?', null);
    expect(q, contains('FICHE DE RÉFÉRENCE DU CODE P0299'));
    expect(q, contains('1. Durite de turbo'));
    expect(groundedQuestion('bonjour', null), 'bonjour');
    expect(modelAdvice('llama3.2:3b'), isNotNull);
    expect(modelAdvice('qwen2.5:7b'), isNull);
  });

  test('vidange faite il y a 5 000 km, intervalle réglable', () {
    final v = Vehicle(id: 'v1')..mileage = 155000..fuel = 'Diesel';
    final plan = defaultPlan();
    plan.firstWhere((p) => p.id == 'vidange')
      ..intervalKm = 20000
      ..intervalMonths = 24;
    final jobs = [Job(vehicleId: 'v1', title: 'Vidange', km: 150000, done: true, date: DateTime(2026, 6, 1), planItemIds: ['vidange'])];
    final d = computeDue(v, plan, jobs, now: DateTime(2026, 12, 20)).firstWhere((d) => d.item.id == 'vidange');
    expect(d.kmSince, 5000);
    expect(d.kmLeft, 15000);
    expect(d.state, DueState.ok);
    final text = dueSummary(d).replaceAll('\u202f', ' ');
    expect(text, contains('Faite il y a 5 000 km, il y a 6 mois (à 150 000 km, le 01/06/2026)'));
    expect(text, contains('prochaine dans 15 000 km (à 170 000 km)'));
    expect(d.progress, closeTo(0.25, 0.01));
  });

  test('codage : fiche, détails des codes', () async {
    final elm = Elm327(SimulatorTransport());
    await elm.transport.open();
    await elm.initialize();
    final cluster = vagModules.firstWhere((m) => m.address == '17');
    final id = (await elm.readIdentity(cluster))!;
    expect(id.partNumber, '5G0920740A');
    expect(id.codingHex, '001C040F001000000000000020000000');
    final abs = vagModules.firstWhere((m) => m.address == '03');
    final scan = await elm.scanModule(abs);
    final det = await elm.readDtcDetails(abs, scan.dtcs.first);
    expect(det.occurrences, 5);
    expect(det.mileageKm, 123456);
  });

  test('options : sauvegarde d\'origine, annulation, retour à l\'origine', () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    SharedPreferences.setMockInitialValues({});
    AppStorage.override = await Directory.systemTemp.createTemp('autodiag_coding');
    final s = AppState();
    await s.load();
    s.setCable(CableType.simulator);
    final v = await s.addVehicle();
    v.make = 'Seat';
    await s.saveVehicle(v);
    await s.connect();
    await s.scanModules();
    expect(s.hasCodableModules, isTrue);
    ModuleIdentity cluster() => s.identities.firstWhere((i) => i.module.address == '17');
    expect(s.codingRecord.hasBackup, isFalse);
    expect(await s.setCodingBit(cluster(), 0, 0, true, 'Test'), isNull);
    expect(s.codingRecord.hasBackup, isTrue);
    expect(s.codingRecord.originalCoding('17'), '001C040F001000000000000020000000');
    expect(cluster().codingHex, '011C040F001000000000000020000000');
    expect(await s.setCodingBit(cluster(), 1, 7, true, 'Test 2'), isNull);
    expect(cluster().codingHex, '019C040F001000000000000020000000');
    expect(await s.undoLastCoding(), isNull);
    expect(cluster().codingHex, '011C040F001000000000000020000000');
    expect(s.codingRecord.changes.length, 1);
    expect(await s.restoreOriginalCoding(), isNull);
    expect(cluster().codingHex, '001C040F001000000000000020000000');
    expect(s.codingRecord.changes, isEmpty);
    // La sauvegarde d'origine n'est jamais écrasée.
    expect(s.codingRecord.originalCoding('17'), '001C040F001000000000000020000000');
    // Mode simple : options proposées pour le tableau de bord et la clim.
    final shown = [
      for (final o in codingOptions)
        for (final id in s.identities)
          if (o.appliesTo(id.module.address, id.partNumber) && id.coding != null && o.byte < id.coding!.length) o.name,
    ];
    expect(shown, containsAll(['Balayage des aiguilles au démarrage', 'Vitesse de ventilation affichée en mode Auto']));
    final backups = AppStorage.override!.listSync().where((f) => f.path.contains('sauvegarde_codage_'));
    expect(backups, isNotEmpty);
  });
}
