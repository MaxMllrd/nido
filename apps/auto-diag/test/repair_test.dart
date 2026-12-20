import 'package:auto_diag/data/dtc_database.dart';
import 'package:auto_diag/data/guided_test.dart';
import 'package:auto_diag/data/repair.dart';
import 'package:auto_diag/data/vehicle.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final diesel = Vehicle(id: 'a', make: 'Seat', model: 'Ibiza', fuel: 'Diesel');
  final petrol = Vehicle(id: 'b', make: 'Peugeot', model: '208', fuel: 'Essence');

  test('P0299 : circuit d\'air, pièces de turbo en surbrillance, test turbo', () {
    final f = focusFor('P0299', diesel);
    expect(f.system.id, 'air');
    final ids = f.highlighted.map((c) => c.id).toList();
    expect(ids, contains('intercooler'));
    expect(ids.any((i) => i == 'vnt' || i == 'boost_valve'), isTrue);
    final t = guidedTestFor('P0299', f, diesel);
    expect(t.steps.map((s) => s.id), containsAll(['t_hoses', 't_pull']));
  });

  test('tous les codes de la base ont un circuit et au moins une étape', () {
    for (final code in DtcDatabase.instance.all.map((i) => i.code)) {
      for (final v in [diesel, petrol]) {
        final f = focusFor(code, v);
        final t = guidedTestFor(code, f, v);
        expect(t.steps, isNotEmpty, reason: code);
        for (final c in f.highlighted) {
          expect(c.fitsFuel(v.fuel), isTrue, reason: '$code ${c.id}');
        }
      }
    }
  });

  test('codes inconnus et constructeur : repli par famille', () {
    expect(guidedTestFor('P1ABC', focusFor('P1ABC', petrol), petrol).steps, isNotEmpty);
    expect(focusFor('U0100', diesel).system.id, isNotEmpty);
    expect(guidedTestFor('B1234', focusFor('B1234', diesel), diesel).steps, isNotEmpty);
  });

  test('verdict : les pièces suspectes passent devant', () {
    final r = rankSuspects(const [
      Finding('x', componentId: 'vnt', suspect: true),
      Finding('y', componentId: 'intercooler'),
      Finding('z', componentId: 'map', suspect: true),
      Finding('w', componentId: 'vnt', suspect: true),
    ]);
    expect(r.first.$1.id, 'vnt');
    expect(r.map((e) => e.$1.id), isNot(contains('intercooler')));
  });
}

