import 'package:auto_diag/data/catalog.dart';
import 'package:auto_diag/data/intro_guide.dart';
import 'package:auto_diag/data/maintenance.dart';
import 'package:auto_diag/data/vehicle.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('catalogue moto : beaucoup de marques, modèles trouvés', () {
    expect(motoCatalog.length, greaterThanOrEqualTo(30));
    expect(matchMakes('kaw', moto: true), contains('Kawasaki'));
    expect(matchMakes('kaw'), isEmpty);
    expect(modelsFor('Yamaha', moto: true), contains('MT-07'));
    expect(modelsFor('bmw', moto: true), contains('R 1250 GS'));
    // Les voitures ne changent pas.
    expect(modelsFor('Renault'), contains('Clio III'));
    expect(isMotoOnlyMake('Ducati'), isTrue);
    expect(isMotoOnlyMake('Honda'), isFalse); // aussi des voitures
    expect(isMotoOnlyMake('Renault'), isFalse);
  });

  test('fiche moto : enregistrée, relue, reprise dans les recherches', () {
    final v = Vehicle(make: 'Yamaha', model: 'MT-07', year: '2021', kind: 'moto');
    final back = Vehicle.decode(v.encode());
    expect(back.isMoto, isTrue);
    expect(back.searchText, startsWith('moto Yamaha'));
    expect(back.details.first, ('Type', 'Moto'));
    // Anciennes fiches sans type : voiture.
    expect(Vehicle.fromJson({'make': 'Renault'}).isMoto, isFalse);
    expect(decodeVin('JYARM321000000000').make, 'Yamaha (motos)');
  });

  test('plan d\'entretien moto avec la chaîne', () {
    final plan = defaultMotoPlan();
    expect(plan.map((p) => p.id), containsAll(['vidange', 'chaine', 'kit_chaine']));
    expect(MaintenanceStore().planFor('x', moto: true).any((p) => p.id == 'chaine'), isTrue);
    expect(MaintenanceStore().planFor('x').any((p) => p.id == 'chaine'), isFalse);
    // La chaîne graissée il y a 900 km sur 1 000 : bientôt, pas en retard.
    final v = Vehicle(id: 'm', kind: 'moto', mileage: 10900, year: '2022');
    final jobs = [Job(vehicleId: 'm', title: 'Chaîne', km: 10000, done: true, planItemIds: ['chaine'], date: DateTime(2026, 12, 15))];
    final due = computeDue(v, plan, jobs, now: DateTime(2026, 12, 18));
    expect(due.firstWhere((d) => d.item.id == 'chaine').state, DueState.soon);
  });

  test('introduction voiture : compatibilité selon l\'année et l\'énergie', () {
    expect(adviceFor(moto: false, make: 'Renault', model: 'Clio', year: '2008', fuel: 'Diesel').support, ObdSupport.yes);
    expect(adviceFor(moto: false, make: 'Renault', year: '2002', fuel: 'Diesel').support, ObdSupport.partial);
    expect(adviceFor(moto: false, make: 'Peugeot', year: '1992').support, ObdSupport.no);
    final golf = adviceFor(moto: false, make: 'Volkswagen', model: 'Golf', year: '1998');
    expect(golf.items.first.query, contains('KKL'));
    expect(adviceFor(moto: false, make: 'Fiat', year: '2020').details.join(), contains('passerelle'));
    expect(adviceFor(moto: false).support, ObdSupport.unknown);
    final a = adviceFor(moto: false, make: 'Audi', year: '2015');
    expect(a.byPriority(BuyPriority.essential), isNotEmpty);
    expect(a.items.any((i) => i.title.contains('OBDLink EX')), isTrue);
  });

  test('introduction moto : Euro 4, Euro 5, câble de la marque', () {
    final mt = adviceFor(moto: true, make: 'Yamaha', model: 'MT-07', year: '2022');
    expect(mt.support, ObdSupport.yes);
    final cable = mt.items.firstWhere((i) => i.title.contains('Câble adaptateur'));
    expect(cable.query, contains('Yamaha'));
    expect(cable.amazon.host, 'www.amazon.fr');
    expect(cable.amazon.queryParameters['k'], contains('moto'));
    expect(adviceFor(moto: true, make: 'Honda', year: '2018').support, ObdSupport.partial);
    final old = adviceFor(moto: true, make: 'Suzuki', year: '2008');
    expect(old.support, ObdSupport.no);
    expect(old.items.any((i) => i.title.contains('ELM327')), isFalse);
    expect(old.items.any((i) => i.title.contains('chaîne')), isTrue);
    expect(motoConnectorFor('ktm')!.$1, contains('6 broches'));
    expect(parseYear('03/2012'), 2012);
  });

  test('tutos : séparés voiture et moto', () {
    final car = tutosFor(moto: false);
    final moto = tutosFor(moto: true);
    expect(car.length, greaterThanOrEqualTo(6));
    expect(moto.length, greaterThanOrEqualTo(6));
    expect(moto.any((t) => t.title.contains('chaîne')), isTrue);
    expect(car.any((t) => t.title.contains('chaîne')), isFalse);
    for (final t in tutos) {
      expect(t.steps, isNotEmpty);
    }
  });
}
