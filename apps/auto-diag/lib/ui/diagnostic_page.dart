import 'package:flutter/material.dart';

import '../app_state.dart';
import 'codes_page.dart';
import 'health_page.dart';
import 'modules_page.dart';
import 'live_page.dart';
import 'performance_page.dart';

/// Diagnostic : codes défaut, valeurs en direct et performances, en sous-onglets.
class DiagnosticPage extends StatelessWidget {
  const DiagnosticPage({super.key, required this.state, required this.goToConnection, required this.askAssistant});
  final AppState state;
  final VoidCallback goToConnection;
  final void Function(String question) askAssistant;

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 5,
      child: Column(children: [
        const TabBar(tabs: [
          Tab(icon: Icon(Icons.warning_amber), text: 'Codes défaut'),
          Tab(icon: Icon(Icons.monitor_heart), text: 'En direct'),
          Tab(icon: Icon(Icons.favorite), text: 'Bilan santé'),
          Tab(icon: Icon(Icons.hub), text: 'Tous les calculateurs'),
          Tab(icon: Icon(Icons.timer), text: 'Performances'),
        ]),
        Expanded(
          child: TabBarView(
            physics: const NeverScrollableScrollPhysics(),
            children: [
              CodesPage(state: state, goToConnection: goToConnection, askAssistant: askAssistant),
              LivePage(state: state, goToConnection: goToConnection),
              HealthPage(state: state, goToConnection: goToConnection),
              ModulesPage(state: state, goToConnection: goToConnection, askAssistant: askAssistant),
              PerformancePage(state: state, goToConnection: goToConnection),
            ],
          ),
        ),
      ]),
    );
  }
}
