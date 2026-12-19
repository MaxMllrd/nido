import 'package:auto_diag/app_state.dart';
import 'package:auto_diag/core/cable_type.dart';
import 'package:auto_diag/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('parcours complet avec le simulateur', (tester) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(1400, 1000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final state = AppState();
    await tester.runAsync(state.load);
    state.setCable(CableType.simulator);
    await tester.pumpWidget(AutoDiagApp(state: state));

    await tester.runAsync(state.connect);
    await tester.pump();
    expect(state.conn, ConnState.connected);
    expect(find.textContaining('Connecté'), findsOneWidget);

    // Codes défaut
    await tester.tap(find.text('Codes défaut'));
    await tester.pump();
    await tester.runAsync(state.readCodes);
    await tester.pump();
    expect(find.text('P0301'), findsOneWidget);
    await tester.scrollUntilVisible(find.textContaining('Données figées'), 300,
        scrollable: find.descendant(of: find.byType(ListView), matching: find.byType(Scrollable)).first);
    expect(find.textContaining('Données figées'), findsOneWidget);
    await tester.scrollUntilVisible(find.textContaining('voyant moteur allumé'), 300,
        scrollable: find.descendant(of: find.byType(ListView), matching: find.byType(Scrollable)).first);

    // En direct
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 500)));
    await tester.tap(find.text('En direct'));
    await tester.pump();
    expect(find.text('Démarrer'), findsOneWidget);

    // Performances et historique
    await tester.tap(find.text('Performances'));
    await tester.pump();
    expect(find.text('Lancer la mesure'), findsOneWidget);
    await tester.tap(find.text('Historique'));
    await tester.pump();
    expect(find.textContaining('Diagnostic du'), findsOneWidget);

    await tester.runAsync(state.disconnect);
  });
}
