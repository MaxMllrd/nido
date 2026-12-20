import 'package:auto_diag/core/elm327.dart';
import 'package:auto_diag/core/obd_parser.dart';
import 'package:auto_diag/core/performance.dart';
import 'package:auto_diag/core/pids.dart';
import 'package:auto_diag/core/simulator_transport.dart';
import 'package:auto_diag/data/history.dart';
import 'package:auto_diag/data/pdf_report.dart';
import 'package:auto_diag/data/vehicle.dart';
import 'package:flutter_test/flutter_test.dart';

Future<Elm327> _connectedSim() async {
  final t = SimulatorTransport();
  final elm = Elm327(t);
  await t.open();
  await elm.initialize();
  return elm;
}

void main() {
  group('Données en direct', () {
    test('formules', () {
      expect(pidById[0x0C]!.formula([0x1A, 0xF8]), 1726);
      expect(pidById[0x05]!.formula([0x7B]), 83);
      expect(pidById[0x10]!.formula([0x01, 0xF4]), 5.0);
      expect(pidById[0x06]!.formula([0x80]), 0);
      expect(pidById[0x42]!.formula([0x36, 0xB0]), closeTo(14.0, 0.001));
    });

    test('réponse groupée à plusieurs PIDs', () {
      final v = decodeMode01([0x41, 0x0C, 0x1A, 0xF8, 0x0D, 0x32, 0x05, 0x7B]);
      expect(v, {0x0C: 1726, 0x0D: 50, 0x05: 83});
    });

    test('PIDs supportés', () {
      final s = decodeSupportedPids({
        0x00: [0x80, 0x00, 0x00, 0x01],
      });
      expect(s, {0x01, 0x20});
    });

    test('simulateur : PIDs supportés et lecture groupée', () async {
      final elm = await _connectedSim();
      final supported = await elm.supportedPids();
      expect(supported, containsAll([0x0C, 0x0D, 0x05, 0x5C, 0x46]));
      final values = await elm.readPids([0x0C, 0x0D, 0x05, 0x04, 0x0B, 0x10, 0x11, 0x0F]);
      expect(values.keys, containsAll([0x0C, 0x0D, 0x05, 0x04, 0x0B, 0x10, 0x11, 0x0F]));
    });
  });

  test('copie d\'ELM327 sans requêtes groupées : repli automatique', () async {
    final t = SimulatorTransport(multiPid: false);
    final elm = Elm327(t);
    await t.open();
    await elm.initialize();
    final v = await elm.readPids([0x0C, 0x0D, 0x05]);
    expect(v.keys, containsAll([0x0C, 0x0D, 0x05]));
    expect(elm.multiPidOk, isFalse);
    expect(elm.maxPidsPerRequest, 1);
  });

  group('Contrôle technique', () {
    test('essence, tests terminés', () {
      final st = decodeMilBytes(0x00, 0x07, 0x65, 0x00);
      expect(st.diesel, isFalse);
      expect(st.readyForInspection, isTrue);
      expect(st.monitors.map((m) => m.name), contains('Catalyseur'));
    });
    test('diesel, FAP non terminé', () {
      final st = decodeMilBytes(0x00, 0x0F, 0x40 | 0x08, 0x40);
      expect(st.diesel, isTrue);
      expect(st.incomplete.map((m) => m.name), ['Filtre à particules']);
      expect(st.readyForInspection, isFalse);
    });
  });

  test('simulateur : données figées puis tests à refaire après effacement', () async {
    final elm = await _connectedSim();
    final scan = await elm.scan();
    expect(scan.freezeFrame!.dtc, 'P0301');
    expect(scan.freezeFrame!.values[0x0C], 2900);
    expect(scan.freezeFrame!.values[0x0D], 87);
    expect(scan.mil!.readyForInspection, isFalse); // voyant allumé
    await elm.clearDtcs();
    final after = await elm.scan();
    expect(after.freezeFrame, isNull);
    expect(after.mil!.milOn, isFalse);
    expect(after.mil!.incomplete, isNotEmpty);
  });

  group('Performances', () {
    test('0 à 100 km/h avec interpolation', () {
      final a = PerfAnalyzer(PerfMode.zeroTo100, massKg: 1400);
      a.add(PerfSample(0, 0));
      a.add(PerfSample(0.5, 0));
      expect(a.phase, PerfPhase.armed);
      // Accélération constante de 10 km/h par seconde à partir de t = 0,5.
      for (var t = 0.6; t < 12; t += 0.1) {
        a.add(PerfSample(t, ((t - 0.5) * 10).floorToDouble()));
      }
      expect(a.phase, PerfPhase.done);
      expect(a.result!, closeTo(10.0, 0.15));
      expect(a.maxPowerHp, greaterThan(30));
    });

    test('reprise 80-120', () {
      final a = PerfAnalyzer(PerfMode.eightyTo120, massKg: 1400);
      for (var t = 0.0; t < 10; t += 0.1) {
        a.add(PerfSample(t, (70 + t * 8).floorToDouble()));
      }
      expect(a.phase, PerfPhase.done);
      expect(a.result!, closeTo(5.0, 0.2));
    });

    test('essai annulé au freinage', () {
      final a = PerfAnalyzer(PerfMode.zeroTo100, massKg: 1400);
      a.add(PerfSample(0, 0));
      a.add(PerfSample(0.1, 0));
      a.add(PerfSample(0.2, 5));
      a.add(PerfSample(0.3, 20));
      a.add(PerfSample(0.4, 10));
      expect(a.phase, PerfPhase.waiting);
    });
  });

  test('historique : aller-retour JSON et rapport PDF', () async {
    final elm = await _connectedSim();
    final scan = await elm.scan();
    final v = Vehicle(make: 'Renault', model: 'Clio', vin: SimulatorTransport.vin);
    final e = HistoryEntry.fromScan(v, scan);
    final back = HistoryEntry.fromJson(e.toJson());
    expect(back.vehicleKey, 'VIN:${SimulatorTransport.vin}');
    expect(back.codes.map((c) => c[0]), ['P0301', 'P0420', 'P0171', 'P0133']);
    expect(back.freezeDtc, 'P0301');
    expect(back.freezeFrame, isNotEmpty);
    final pdf = await buildPdf([back]);
    expect(pdf.length, greaterThan(1000));
    expect(String.fromCharCodes(pdf.take(5)), '%PDF-');
  });
}
