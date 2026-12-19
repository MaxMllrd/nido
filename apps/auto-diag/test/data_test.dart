import 'package:auto_diag/data/dtc_database.dart';
import 'package:auto_diag/data/vehicle.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final db = DtcDatabase.instance;

  test('la base contient plusieurs centaines de codes', () {
    expect(db.size, greaterThan(350));
  });

  test('chaque code a une phrase, un intitulé et un format valide', () {
    final format = RegExp(r'^[PCBU][0-3][0-9A-F]{3}$');
    for (final d in db.all) {
      expect(format.hasMatch(d.code), isTrue, reason: d.code);
      expect(d.phrase.trim(), isNotEmpty, reason: d.code);
      expect(d.title.trim(), isNotEmpty, reason: d.code);
      expect(d.phrase[0], d.phrase[0].toUpperCase(), reason: '${d.code} : majuscule');
    }
  });

  test('codes courants', () {
    expect(db.lookup('P0420').title, contains('catalytique'));
    expect(db.lookup('p0301').phrase, contains('cylindre 1'));
    expect(db.lookup('P0304').parts.first, 'Bougie du cylindre 4');
    expect(db.lookup('P0171').title, 'Système trop pauvre – banc 1');
    expect(db.lookup('P0136').title, contains('banc 1, sonde 2'));
    expect(db.lookup('P0263').title, contains('Cylindre 1'));
    expect(db.lookup('P0296').title, contains('Cylindre 12'));
  });

  test('codes inconnus : description de famille', () {
    final manuf = db.lookup('P1234');
    expect(manuf.exact, isFalse);
    expect(manuf.title, contains('constructeur'));
    final generic = db.lookup('P0999');
    expect(generic.exact, isFalse);
    expect(generic.title, contains('boîte de vitesses'));
    expect(db.lookup('B1A00').title, contains('constructeur'));
  });

  group('VIN', () {
    test('Renault valide', () {
      final i = decodeVin('VF1RFB00X56123456');
      expect(i.valid, isTrue);
      expect(i.make, 'Renault');
      expect(i.country, 'Europe');
    });
    test('chiffre de contrôle (exemple nord-américain)', () {
      expect(decodeVin('1M8GDM9AXKP042788').checkDigitOk, isTrue);
    });
    test('erreurs', () {
      expect(decodeVin('VF1').valid, isFalse);
      expect(decodeVin('VF1RFB00O56123456').valid, isFalse);
    });
  });

  test('plaques', () {
    expect(normalizePlate('ab123cd'), 'AB-123-CD');
    expect(normalizePlate('AB 123 CD'), 'AB-123-CD');
    expect(normalizePlate('1234 ab 75'), '1234 AB 75');
    expect(normalizePlate('xyz'), isNull);
  });
}
