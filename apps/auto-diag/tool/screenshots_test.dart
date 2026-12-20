// ignore_for_file: invalid_use_of_visible_for_testing_member
// Génère des captures d'écran des principaux écrans (simulateur).
// flutter test tool/screenshots_test.dart --update-goldens
import 'dart:io';

import 'package:auto_diag/ai/providers.dart';
import 'package:auto_diag/app_state.dart';
import 'package:auto_diag/core/cable_type.dart';
import 'package:auto_diag/core/simulator_transport.dart';
import 'package:auto_diag/data/maintenance.dart';
import 'package:auto_diag/data/storage.dart';
import 'package:auto_diag/main.dart';
import 'package:auto_diag/ui/adapter_guide.dart';
import 'package:auto_diag/ui/repair_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<void> _font(String family, List<String> files) async {
  final l = FontLoader(family);
  for (final f in files) {
    l.addFont(Future.value(ByteData.sublistView(File(f).readAsBytesSync())));
  }
  await l.load();
}

void main() {
  testWidgets('captures', (tester) async {
    const fonts = '/opt/flutter/bin/cache/artifacts/material_fonts';
    await tester.runAsync(() async {
      await _font('Roboto', ['$fonts/Roboto-Regular.ttf', '$fonts/Roboto-Medium.ttf', '$fonts/Roboto-Bold.ttf']);
      await _font('MaterialIcons', ['$fonts/MaterialIcons-Regular.otf']);
      await _font('monospace', ['/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf']);
    });
    SimulatorTransport.warmStart = true;
    SharedPreferences.setMockInitialValues({'mailTo': 'max@exemple.fr', 'adapterGuideSeen': true});
    AppStorage.override = await tester.runAsync(() => Directory.systemTemp.createTemp('autodiag_shots'));
    tester.view.physicalSize = const Size(3200, 2000);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(tester.view.reset);

    final s = AppState();
    await tester.runAsync(s.load);
    s.setCable(CableType.simulator);
    await tester.runAsync(() async {
      final v = await s.addVehicle();
      v
        ..make = 'Renault'
        ..model = 'Clio III'
        ..year = '2008'
        ..engine = '1.5 dCi 86 ch'
        ..engineCode = 'K9K 766'
        ..fuel = 'Diesel'
        ..gearbox = 'Manuelle'
        ..plate = 'AB-123-CD'
        ..firstRegistration = '15/03/2008'
        ..mileage = 148500
        ..color = 0xFFC8202A;
      await s.saveVehicle(v);
      final f = await s.addVehicle();
      f
        ..make = 'Ford'
        ..model = 'Focus II'
        ..year = '2010'
        ..engine = '1.6 TDCi 110 ch'
        ..fuel = 'Diesel'
        ..plate = 'EF-456-GH'
        ..mileage = 182000
        ..color = 0xFF2E64C8;
      await s.saveVehicle(f);
      await s.selectVehicle(v.id);
      await s.saveJob(Job(vehicleId: v.id, title: 'Vidange et filtres : vidange, filtre à air', km: 131000, done: true,
          date: DateTime(2025, 11, 8), planItemIds: ['vidange', 'filtre_air'], partsReplaced: ['Huile moteur', 'Filtre à huile', 'Filtre à air'], cost: 85));
      s.ai = AiSettings(kind: ProviderKind.ollama, model: 'llama3.1:8b');
      await s.connect();
      await s.readCodes();
    });
    await tester.pumpWidget(AutoDiagApp(state: s));
    await tester.pumpAndSettle();

    Future<void> shot(String name) async {
      await tester.pumpAndSettle();
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('shots/$name.png'));
    }

    Future<void> tab(String t) async {
      await tester.tap(find.text(t).first);
      await tester.pumpAndSettle();
    }

    await shot('1_mon_garage');
    await tester.runAsync(() async {});
    showAdapterGuide(tester.element(find.byType(Scaffold).first));
    await shot('0_bienvenue_adaptateur');
    await tester.tap(find.text('Moto'));
    await shot('0b_bienvenue_moto');
    await tester.tap(find.text('C\'est compris'));
    await tester.pumpAndSettle();

    await tab('Diagnostic');
    await shot('2_codes_defaut');

    await tab('En direct');
    await tester.runAsync(() async {
      s.live.start();
      await Future<void>.delayed(const Duration(seconds: 5));
      await s.live.stop();
    });
    await shot('3_en_direct');

    // Bilan santé : mesures, autotests (deux relevés pour l'évolution) et test batterie
    await tab('Bilan santé');
    await tester.runAsync(() async {
      await s.readMonitorTests();
      s.autotests.sessionsFor('x');
      await s.sampleHealth(duration: const Duration(seconds: 4));
    });
    await tester.pumpAndSettle();
    for (final step in ['Mesurer au repos', 'Je démarre maintenant', 'Mesurer au ralenti', 'Mesurer avec consommateurs']) {
      await tester.tap(find.text(step));
      final end = DateTime.now().add(Duration(seconds: step.startsWith('Je') ? 9 : 2));
      while (DateTime.now().isBefore(end)) {
        await tester.pump(const Duration(milliseconds: 50));
      }
    }
    await shot('13_bilan_sante');
    await tester.drag(find.byType(Scrollable).last, const Offset(0, -700));
    await shot('14_bilan_sante_suite');

    await tab('Travaux');
    await shot('4_travaux');
    await tester.tap(find.text('Remise à zéro de l\'entretien'));
    await shot('4b_remise_a_zero_entretien');
    await tester.tap(find.text('Fermer'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Nouvelle intervention'));
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 100)));
    await shot('5_assistant_guide_choix');
    await tester.tap(find.text('Freins'));
    await tester.pumpAndSettle();
    await shot('6_assistant_guide_essieu');
    await tester.tap(find.text('Les deux'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Disques').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Suivant'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Purge du liquide de frein').last);
    await tester.pumpAndSettle();
    await shot('7_assistant_guide_en_meme_temps');
    await tester.tap(find.text('Suivant'));
    await shot('8_compte_rendu');
    await tester.tap(find.text('Annuler'));
    await tester.pumpAndSettle();

    await tab('Boutique');
    await shot('12_boutique');

    s.chat.addAll([
      ChatMessage('user', 'J\'ai le code P0301, par quoi je commence ?'),
      ChatMessage('assistant',
          'Sur ta Clio III 1.5 dCi (K9K), P0301 signale des ratés de combustion sur le cylindre 1.\n\n'
          'Par ordre de probabilité sur ce moteur :\n'
          '1. Injecteur du cylindre 1 (fuite en retour ou mauvaise pulvérisation) : fais un test de débit de retour.\n'
          '2. Bougie de préchauffage du cylindre 1, si les ratés apparaissent surtout à froid.\n'
          '3. Compression faible : test de compression si les deux premiers points sont bons.\n\n'
          'Ta dernière lecture montre aussi P0171 (mélange pauvre) : vérifie d\'abord les durites d\'admission.'),
    ]);
    await tab('Assistant IA');
    await shot('9_assistant_ia');

    await tab('Paramètres');
    await tab('Intelligence artificielle');
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 500)));
    await shot('10_parametres_ia');

    await tab('Historique');
    await shot('11_historique');

    // Seat : tous les calculateurs
    await tester.runAsync(() async {
      final seat = await s.addVehicle();
      seat
        ..make = 'Seat'
        ..model = 'Leon III'
        ..year = '2016'
        ..engine = '1.4 TSI 125 ch'
        ..fuel = 'Essence'
        ..plate = 'GH-789-JK';
      await s.saveVehicle(seat);
      await s.selectVehicle(seat.id);
      await s.scanModules();
    });
    await tab('Diagnostic');
    await tab('Tous les calculateurs');
    await shot('15_tous_les_calculateurs');
    await tab('Options');
    await shot('16_options_et_fonctions');

    // Aide à la réparation (P0299 sur la Clio diesel)
    final clio = s.garage.vehicles.firstWhere((x) => x.make == 'Renault');
    await tester.runAsync(() => s.selectVehicle(clio.id));
    await tester.pumpAndSettle();
    tester.state<NavigatorState>(find.byType(Navigator).first).push(MaterialPageRoute(builder: (_) => RepairPage(state: s, code: 'P0299')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Non').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Oui').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Non').first);
    await shot('17_test_guide');
    while (find.text('Passer cette étape').evaluate().isNotEmpty || find.text('Je ne sais pas / passer').evaluate().isNotEmpty) {
      final f = find.text('Passer cette étape').evaluate().isNotEmpty ? find.text('Passer cette étape') : find.text('Je ne sais pas / passer');
      await tester.tap(f.first);
      await tester.pumpAndSettle();
    }
    await shot('18_test_guide_verdict');
    await tab('Schéma du circuit');
    await shot('19_schema_circuit');
    await tab('Vue du moteur (dessus)');
    await shot('20_vue_moteur_dessus');
    tester.state<NavigatorState>(find.byType(Navigator).first).pop();
    await tester.pumpAndSettle();

    await tester.runAsync(s.disconnect);
    await tester.pump();
  });
}
