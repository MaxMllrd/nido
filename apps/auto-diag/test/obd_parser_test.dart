import 'package:auto_diag/core/elm327.dart';
import 'package:auto_diag/core/obd_parser.dart';
import 'package:auto_diag/core/simulator_transport.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('decodeDtc', () {
    test('lettres et chiffres', () {
      expect(decodeDtc(0x01, 0x33), 'P0133');
      expect(decodeDtc(0x03, 0x01), 'P0301');
      expect(decodeDtc(0x41, 0x23), 'C0123');
      expect(decodeDtc(0x92, 0x34), 'B1234');
      expect(decodeDtc(0xC1, 0x00), 'U0100');
      expect(decodeDtc(0x24, 0x2F), 'P242F');
    });
  });

  group('CAN 11 bits', () {
    test('trame unique, deux codes', () {
      const raw = '7E8 06 43 02 01 33 03 01 \r\r';
      final msgs = parseResponse(raw, ProtocolFamily.can11);
      final dtcs = extractDtcs(msgs, 0x43, ProtocolFamily.can11);
      expect(dtcs['7E8'], ['P0133', 'P0301']);
    });

    test('plusieurs calculateurs', () {
      const raw = 'SEARCHING...\r7E8 04 43 01 04 20 00 00 00\r7E9 02 43 00 00 00 00 00 00\r\r';
      final dtcs = extractDtcs(parseResponse(raw, ProtocolFamily.can11), 0x43, ProtocolFamily.can11);
      expect(dtcs['7E8'], ['P0420']);
      expect(dtcs['7E9'], isEmpty);
    });

    test('message multi-trames (4 codes)', () {
      const raw = '7E8 10 0A 43 04 01 71 03 01\r7E8 21 04 20 01 33 00 00 00\r';
      final dtcs = extractDtcs(parseResponse(raw, ProtocolFamily.can11), 0x43, ProtocolFamily.can11);
      expect(dtcs['7E8'], ['P0171', 'P0301', 'P0420', 'P0133']);
    });

    test('VIN multi-trames', () {
      const raw = '7E8 10 14 49 02 01 56 46 31\r'
          '7E8 21 52 46 42 30 30 58 35\r'
          '7E8 22 36 31 32 33 34 35 36\r';
      expect(extractVin(parseResponse(raw, ProtocolFamily.can11), ProtocolFamily.can11),
          'VF1RFB00X56123456');
    });

    test('voyant moteur', () {
      const raw = '7E8 06 41 01 83 07 E5 00\r';
      final mil = extractMilStatus(parseResponse(raw, ProtocolFamily.can11))!;
      expect(mil.milOn, isTrue);
      expect(mil.dtcCount, 3);
    });
  });

  group('CAN 29 bits', () {
    test('trame unique', () {
      const raw = '18 DA F1 10 04 43 01 03 02 00 00 00\r';
      final dtcs = extractDtcs(parseResponse(raw, ProtocolFamily.can29), 0x43, ProtocolFamily.can29);
      expect(dtcs['18DAF110'], ['P0302']);
      expect(ecuName('18DAF110'), startsWith('Moteur'));
    });
  });

  group('Anciens protocoles (ISO 9141 / KWP)', () {
    test('codes répartis sur deux trames', () {
      const raw = '48 6B 10 43 01 33 03 01 04 20 AB\r48 6B 10 43 01 71 00 00 00 00 CD\r';
      final dtcs = extractDtcs(parseResponse(raw, ProtocolFamily.legacy), 0x43, ProtocolFamily.legacy);
      expect(dtcs['10'], ['P0133', 'P0301', 'P0420', 'P0171']);
    });

    test('VIN en trames numérotées', () {
      final frames = <String>[];
      const vin = 'WVWZZZ1KZ6W123456';
      // 1re trame : 3 octets de bourrage + 1 caractère, puis 4 caractères par trame.
      final payload = [0, 0, 0, ...vin.codeUnits];
      for (var i = 0; i < 5; i++) {
        final chunk = payload.sublist(i * 4, i * 4 + 4);
        final hex = [0x49, 0x02, i + 1, ...chunk]
            .map((b) => b.toRadixString(16).padLeft(2, '0').toUpperCase())
            .join(' ');
        frames.add('48 6B 10 $hex 00');
      }
      expect(extractVin(parseResponse(frames.join('\r'), ProtocolFamily.legacy), ProtocolFamily.legacy), vin);
    });
  });

  group('Erreurs ELM327', () {
    test('NO DATA', () {
      expect(() => parseResponse('NO DATA\r', ProtocolFamily.can11),
          throwsA(isA<ObdException>().having((e) => e.noData, 'noData', true)));
    });
    test('UNABLE TO CONNECT', () {
      expect(() => parseResponse('SEARCHING...\rUNABLE TO CONNECT\r', ProtocolFamily.can11),
          throwsA(isA<ObdException>().having((e) => e.noData, 'noData', false)));
    });
  });

  test('famille de protocole', () {
    expect(protocolFamilyFromDpn('A6'), ProtocolFamily.can11);
    expect(protocolFamilyFromDpn('7'), ProtocolFamily.can29);
    expect(protocolFamilyFromDpn('A3'), ProtocolFamily.legacy);
  });

  group('Simulateur de bout en bout', () {
    test('lecture, VIN puis effacement', () async {
      final t = SimulatorTransport();
      final elm = Elm327(t);
      await t.open();
      await elm.initialize();
      expect(elm.family, ProtocolFamily.can11);
      final scan = await elm.scan();
      expect(scan.mil!.milOn, isTrue);
      expect(scan.dtcs.where((d) => d.status == DtcStatus.stored).map((d) => d.code),
          ['P0301', 'P0420', 'P0171']);
      expect(scan.dtcs.where((d) => d.status == DtcStatus.pending).map((d) => d.code), ['P0133']);
      expect(await elm.readVin(), SimulatorTransport.vin);
      await elm.clearDtcs();
      final after = await elm.scan();
      expect(after.dtcs, isEmpty);
      expect(after.mil!.milOn, isFalse);
    });
  });
}
