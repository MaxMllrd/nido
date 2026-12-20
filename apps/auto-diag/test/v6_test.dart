import 'package:flutter_test/flutter_test.dart';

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
}
