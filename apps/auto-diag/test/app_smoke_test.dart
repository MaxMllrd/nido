import 'dart:io';

import 'package:auto_diag/app_state.dart';
import 'package:auto_diag/core/cable_type.dart';
import 'package:auto_diag/data/storage.dart';
import 'package:auto_diag/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('parcours complet avec le simulateur', (tester) async {
    SharedPreferences.setMockInitialValues({'adapterGuideSeen': true});
    AppStorage.override = await tester.runAsync(() => Directory.systemTemp.createTemp('autodiag_ui'));
    tester.view.physicalSize = const Size(1600, 1000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final state = AppState();
    await tester.runAsync(state.load);
    state.setCable(CableType.simulator);
    final v = (await tester.runAsync(state.addVehicle))!
      ..make = 'Renault'
      ..model = 'Clio III'
      ..fuel = 'Diesel'
      ..mileage = 150000;
    await tester.runAsync(() => state.saveVehicle(v));
    await tester.pumpWidget(AutoDiagApp(state: state));

    // Six onglets principaux
    for (final t in ['Introduction', 'Mon garage', 'Diagnostic', 'Travaux', 'Boutique', 'Assistant IA', 'Historique', 'Paramètres']) {
      expect(find.text(t), findsWidgets);
    }

    // Introduction : conseils d'achat et tutos pour la voiture du garage
    await tester.tap(find.text('Introduction'));
    await tester.pumpAndSettle();
    expect(find.text('Ce qu\'il faut acheter'), findsOneWidget);
    expect(find.text('Petits tutos'), findsOneWidget);
    await tester.tap(find.text('Moto ou scooter'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Câble adaptateur moto'), findsOneWidget);
    await tester.tap(find.text('Mon garage').first);
    await tester.pumpAndSettle();

    // Connexion depuis la barre du haut
    expect(find.text('Se connecter'), findsOneWidget);
    await tester.runAsync(state.connect);
    await tester.pump();
    expect(state.conn, ConnState.connected);
    expect(find.textContaining('Connecté'), findsOneWidget);

    // Diagnostic > Codes défaut
    await tester.tap(find.text('Diagnostic'));
    await tester.pumpAndSettle();
    await tester.runAsync(state.readCodes);
    await tester.pump();
    expect(find.text('P0301'), findsWidgets);
    expect(find.textContaining('Budget estimé'), findsWidgets);
    expect(find.textContaining('Par où commencer'), findsWidgets);

    // Sous-onglets En direct et Performances
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 300)));
    await tester.tap(find.text('En direct'));
    await tester.pumpAndSettle();
    expect(find.text('Démarrer'), findsOneWidget);
    await tester.tap(find.text('Bilan santé'));
    await tester.pumpAndSettle();
    await tester.runAsync(() => state.sampleHealth(duration: const Duration(seconds: 2)));
    await tester.runAsync(state.readMonitorTests);
    await tester.pumpAndSettle();
    expect(state.healthValues, isNotEmpty);
    expect(state.monitorTests, isNotEmpty);
    expect(find.textContaining('Valeurs comparées aux normales'), findsOneWidget);
    expect(find.text('Test batterie et alternateur'), findsOneWidget);
    await tester.tap(find.text('Tous les calculateurs'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Seat, Cupra'), findsWidgets); // véhicule Renault : message
    await tester.tap(find.text('Performances'));
    await tester.pumpAndSettle();
    expect(find.text('Lancer la mesure'), findsOneWidget);

    // Travaux > assistant guidé « Freins »
    await tester.tap(find.text('Travaux'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Nouvelle intervention'));
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 100)));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Freins'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Les deux'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Suivant'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Purge du liquide de frein').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Suivant'));
    await tester.pumpAndSettle();
    expect(find.text('Freins avant et arrière : plaquettes'), findsOneWidget);
    await tester.tap(find.text('Envoyer le compte rendu par mail'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Enregistrer').last);
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
    await tester.pumpAndSettle();
    expect(state.maintenance.jobsFor(v.id).single.partsReplaced,
        containsAll(['Plaquettes de frein avant', 'Plaquettes de frein arrière', 'Liquide de frein DOT 4']));

    // Boutique : codes cochés d'office, panier rempli
    await tester.tap(find.text('Boutique'));
    await tester.pumpAndSettle();
    expect(find.text('Tout ouvrir sur Autodoc'), findsOneWidget);
    expect(state.shop.keys, contains('P0301'));

    // Historique et Paramètres
    await tester.tap(find.text('Historique'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Diagnostic du'), findsWidgets);
    await tester.tap(find.text('Paramètres'));
    await tester.pumpAndSettle();
    expect(find.text('Câble et connexion'), findsOneWidget);
    await tester.tap(find.text('Mail et budget'));
    await tester.pumpAndSettle();
    expect(find.text('Taux horaire d\'un garage (€/h)'), findsOneWidget);

    await tester.runAsync(state.disconnect);
    await tester.pump();
  });
}
