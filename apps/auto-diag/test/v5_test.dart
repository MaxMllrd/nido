import 'dart:io';

import 'package:auto_diag/core/elm327.dart';
import 'package:auto_diag/core/mode06.dart';
import 'package:auto_diag/core/simulator_transport.dart';
import 'package:auto_diag/core/uds.dart';
import 'package:auto_diag/data/autotest_store.dart';
import 'package:auto_diag/data/battery_test.dart';
import 'package:auto_diag/data/health.dart';
import 'package:auto_diag/data/identify.dart';
import 'package:auto_diag/data/storage.dart';
import 'package:auto_diag/data/vehicle.dart';
import 'package:flutter_test/flutter_test.dart';

Vehicle _v({String fuel = 'Essence', String engine = '1.2 TSI'}) => Vehicle(id: 'x')
  ..make = 'Seat'
  ..model = 'Ibiza'
  ..engine = engine
  ..fuel = fuel;

void main() {
  test('service 06 : décodage et limites', () {
    final t = parseMode06([0x46, 0x21, 0x80, 0x20, 0x00, 0x9E, 0x00, 0x00, 0x00, 0xB3]).single;
    expect(t.monitorName, 'Catalyseur banc 1');
    expect(t.passed, isTrue);
    expect(t.margin, lessThan(15));
    final m = parseMode06([0x46, 0xA2, 0x0B, 0x24, 0x00, 0x30, 0x00, 0x00, 0x00, 0x20]).single;
    expect(m.monitorName, 'Ratés d\'allumage cylindre 1');
    expect(m.passed, isFalse);
    expect(decodeSupportedMids({0x00: [0x80, 0, 0, 0x01]}), {0x01});
  });

  test('service 06 : lecture complète sur le simulateur', () async {
    final elm = Elm327(SimulatorTransport());
    await elm.transport.open();
    await elm.initialize();
    final tests = await elm.readMonitorTests();
    expect(tests.map((t) => t.mid).toSet(), containsAll([0x01, 0x21, 0xA2, 0xA3]));
    expect(tests.where((t) => !t.passed).length, 1);
  });

  test('bilan : moteur chaud au ralenti, mélange pauvre détecté', () {
    final checks = evaluateLive({0x05: 90, 0x0C: 780, 0x0D: 0, 0x07: 12, 0x06: 4, 0x42: 14.1, 0x10: 3.5}, _v());
    HealthLevel level(int pid) => checks.firstWhere((c) => c.pid == pid).level;
    expect(level(0x05), HealthLevel.ok);
    expect(level(0x0C), HealthLevel.ok);
    expect(level(0x07), HealthLevel.alert);
    expect(level(0x42), HealthLevel.ok);
    expect(level(0x10), HealthLevel.ok);
    final score = computeScore(checks: checks);
    expect(score.score, lessThan(90));
  });

  test('bilan : surchauffe et sonde aval qui oscille', () {
    final checks = evaluateLive({0x05: 114, 0x0C: 2000, 0x0D: 60, 0x14: 0.5, 0x15: 0.5}, _v(),
        history: {0x14: [0.1, 0.8, 0.2, 0.9, 0.1, 0.8, 0.2, 0.9, 0.1, 0.8], 0x15: [0.1, 0.8, 0.2, 0.9, 0.1, 0.8, 0.2, 0.9, 0.1, 0.8]});
    expect(checks.firstWhere((c) => c.pid == 0x05).level, HealthLevel.alert);
    expect(checks.firstWhere((c) => c.pid == 0x14).level, HealthLevel.ok);
    expect(checks.firstWhere((c) => c.pid == 0x15).level, HealthLevel.warn);
  });

  test('test batterie : verdicts', () {
    final r = evaluateBattery(rest: 12.6, crankMin: 9.4, running: 14.1, loaded: 12.7);
    expect(r.map((b) => b.level), [HealthLevel.ok, HealthLevel.alert, HealthLevel.ok, HealthLevel.alert]);
    expect(parseVolt('12.6V'), 12.6);
    expect(restChargePercent(12.2), 50);
  });

  test('historique des autotests limité en taille', () async {
    AppStorage.override = await Directory.systemTemp.createTemp('autodiag_06');
    final store = AutotestStore();
    for (var i = 0; i < 30; i++) {
      await store.add('v', [MonitorTest(0x21, 0x80, 0x20, 100 + i, 0, 179)]);
    }
    expect(store.sessionsFor('v').length, AutotestStore.maxPerVehicle);
    await store.add('v', [MonitorTest(0x21, 0x80, 0x20, 129, 0, 179)]); // identique au dernier
    expect(store.sessionsFor('v').length, AutotestStore.maxPerVehicle);
    expect(store.sizeBytes, lessThan(AutotestStore.maxBytes));
    final again = AutotestStore();
    await again.load();
    expect(again.trend('v', 0x21, 0x80).length, AutotestStore.maxPerVehicle);
  });

  test('UDS : décodage des codes constructeur', () {
    final d = parseUdsDtcs([0x59, 0x02, 0xFF, 0x40, 0x35, 0x31, 0x09, 0xC1, 0x21, 0x00, 0x08]);
    expect(d.map((x) => x.code), ['C003531', 'U012100']);
    expect(d.first.active, isTrue);
    expect(d.first.faultType, 'pas de signal');
    expect(d.last.statusLabel, startsWith('Mémorisé'));
    expect(modulesForMake('SEAT'), isNotNull);
    expect(modulesForMake('Renault'), isNull);
  });

  test('UDS : scan et effacement des calculateurs Seat (simulateur)', () async {
    final elm = Elm327(SimulatorTransport());
    await elm.transport.open();
    await elm.initialize();
    final scans = [for (final m in vagModules) await elm.scanModule(m)];
    final present = scans.where((x) => x.present).map((x) => x.module.address).toSet();
    expect(present, containsAll(['02', '03', '15', '17', '19', '09']));
    expect(present, contains('08'));
    expect(present, isNot(contains('44')));
    final abs = scans.firstWhere((x) => x.module.address == '03');
    expect(abs.dtcs.single.code, 'C003531');
    expect(abs.partNumber, '5Q0907379AF');
    final airbag = vagModules.firstWhere((m) => m.address == '15');
    expect(await elm.clearModule(airbag), isNull);
    expect((await elm.scanModule(airbag)).dtcs, isEmpty);
    final absModule = vagModules.firstWhere((m) => m.address == '03');
    await elm.clearModule(absModule);
    expect((await elm.scanModule(absModule)).dtcs, isNotEmpty); // défaut toujours actif
    await elm.restoreObd();
  });

  test('fiche remplie depuis la voiture, sans écraser la saisie', () {
    final v = Vehicle(id: 'n')..engine = '1.4 TSI 125 ch';
    final changes = applyIdentity(
      v,
      CarIdentity(vin: 'VSSZZZ5FZGR123456', odometerKm: 98000, fuelCode: 1, engineName: 'R4 1,4l TSI', gearboxName: 'DQ200-7F'),
      now: DateTime(2026, 12, 20),
    );
    expect(v.make, 'Seat');
    expect(v.model, 'Leon III');
    expect(v.year, '2016');
    expect(v.fuel, 'Essence');
    expect(v.engine, '1.4 TSI 125 ch'); // saisie gardée
    expect(v.gearbox, 'Robotisée');
    expect(v.mileage, 98000);
    expect(changes, containsAll(['VIN', 'kilométrage', 'modèle']));
    applyIdentity(v, CarIdentity(odometerKm: 90000));
    expect(v.mileage, 98000); // jamais à la baisse
    expect(engineFromName('R4 1,4l TSI'), '1.4 TSI');
    expect(cylindersFromName('R4 1,4l TSI'), 4);
  });
}
