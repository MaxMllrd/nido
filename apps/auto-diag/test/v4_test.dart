import 'dart:io';

import 'package:auto_diag/data/garage.dart';
import 'package:auto_diag/data/job_catalog.dart';
import 'package:auto_diag/data/job_report.dart';
import 'package:auto_diag/data/maintenance.dart';
import 'package:auto_diag/data/pricing.dart';
import 'package:auto_diag/data/shopping.dart';
import 'package:auto_diag/data/troubleshoot.dart';
import 'package:auto_diag/data/storage.dart';
import 'package:auto_diag/data/vehicle.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

Vehicle _clio() => Vehicle(id: 'v1')
  ..make = 'Renault'
  ..model = 'Clio III'
  ..engine = '1.5 dCi 86'
  ..fuel = 'Diesel'
  ..vin = 'VF1RFB00X56123456'
  ..plate = 'AB-123-CD'
  ..mileage = 150000;

void main() {
  test('assistant guidé : freins les deux essieux', () {
    final freins = jobCatalog.firstWhere((c) => c.id == 'freins');
    final r = buildWizardResult(
      freins,
      {'essieu': {'Les deux'}, 'quoi': {'Plaquettes', 'Disques'}},
      {'Purge du liquide de frein'},
    );
    expect(r.title, 'Freins avant et arrière : plaquettes, disques');
    expect(r.parts, containsAll(['Plaquettes de frein avant', 'Plaquettes de frein arrière', 'Disques de frein arrière', 'Liquide de frein DOT 4']));
    expect(r.planIds, containsAll(['plaquettes', 'liquide_frein']));
  });

  test('assistant guidé : essieu inconnu noté dans les remarques', () {
    final freins = jobCatalog.firstWhere((c) => c.id == 'freins');
    final r = buildWizardResult(freins, {'essieu': {'Je ne sais pas'}, 'quoi': {'Plaquettes'}}, {});
    expect(r.title, contains('à déterminer'));
    expect(r.parts, ['Plaquettes de frein']);
    expect(r.notes, contains('Essieu'));
  });

  test('chaque soin propose des réponses chiffrées ou utiles', () {
    for (final c in jobCatalog) {
      expect(c.questions, isNotEmpty, reason: c.id);
      for (final q in c.questions) {
        expect(q.options, isNotEmpty, reason: '${c.id}/${q.id}');
      }
    }
  });

  test('budget : turbo plus cher en diesel, total cohérent', () {
    final b = budgetFor(['Turbo', 'Plaquettes de frein avant'], vehicle: _clio());
    expect(b.items.every((i) => i.$2 != null), isTrue);
    expect(b.items.first.$2!.min, greaterThan(200));
  });

  test('mail de fin d\'intervention : code, pièces et véhicule', () {
    final job = Job(vehicleId: 'v1', title: 'Remplacement du turbo', km: 150200, done: true,
        dtcCodes: ['P0299'], partsReplaced: ['Turbo Garrett'], cost: 650, notes: 'Turbo grippé');
    final mail = buildJobEmail(job, _clio());
    expect(mail.subject, contains('Remplacement du turbo'));
    for (final s in ['P0299', 'Turbo Garrett', 'VF1RFB00X56123456', 'AB-123-CD', 'Turbo grippé']) {
      expect(mail.body, contains(s));
    }
    expect(mail.mailto('moi@exemple.fr').scheme, 'mailto');
  });

  test('entretien : vidange en retard selon le kilométrage', () {
    final v = _clio();
    final jobs = [Job(vehicleId: 'v1', title: 'Vidange', km: 130000, done: true, planItemIds: ['vidange'], date: DateTime(2026, 1, 1))];
    final due = computeDue(v, defaultPlan(), jobs, now: DateTime(2026, 12, 19));
    expect(due.firstWhere((d) => d.item.id == 'vidange').state, DueState.overdue);
  });

  test('garage : plusieurs véhicules enregistrés et relus', () async {
    SharedPreferences.setMockInitialValues({});
    AppStorage.override = await Directory.systemTemp.createTemp('autodiag_garage');
    final g = Garage();
    await g.load();
    final a = await g.add(_clio());
    final b = await g.add(Vehicle()..make = 'Ford'..model = 'Focus');
    await g.select(b.id);
    final g2 = Garage();
    await g2.load();
    expect(g2.vehicles.map((v) => v.make), ['Renault', 'Ford']);
    expect(g2.selected?.id, b.id);
    expect(a.id, isNot(b.id));
  });

  test('pénibilité : bougies de préchauffage très pénibles, vérifiées après le relais', () {
    final parts = ['Bougies de préchauffage', 'Boîtier / relais de préchauffage', 'Faisceau de préchauffage'];
    expect(penibilityFor(parts.first).$1, 5);
    final prob = byProbability(parts, vehicle: _clio());
    expect(prob.first.part, 'Bougies de préchauffage');
    final smart = smartOrder(parts, vehicle: _clio());
    expect(smart.first.part, isNot('Bougies de préchauffage'));
    expect(smart.last.part, 'Bougies de préchauffage');
  });

  test('pénibilité : la cause probable et simple reste en tête', () {
    final smart = smartOrder(['Bobine d\'allumage du cylindre 1', 'Injecteur du cylindre 1'], vehicle: _clio());
    expect(smart.first.rank, 1);
  });

  test('boutique : pièce commune regroupée et total', () {
    final items = buildShoppingList({
      'P0101': {'Débitmètre d\'air'},
      'P0171': {'Débitmètre d\'air', 'Prise d\'air à l\'admission (durites, joint)'},
    });
    expect(items.length, 2);
    expect(items.firstWhere((i) => i.part.startsWith('Débitmètre')).codes, ['P0101', 'P0171']);
    final (min, max) = shoppingTotal(items);
    expect(max, greaterThan(min));
    expect(shoppingText(items, _clio()), contains('P0171'));
    expect(defaultPartsFor('P0380', vehicle: _clio()), isNot(contains('Bougies de préchauffage')));
  });
}
