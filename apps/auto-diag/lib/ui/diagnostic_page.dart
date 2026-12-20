import 'package:flutter/material.dart';

import '../app_state.dart';
import 'codes_page.dart';
import 'health_page.dart';
import 'modules_page.dart';
import 'options_page.dart';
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
    // « Options et fonctions » n'apparaît que si un calculateur a donné son
    // codage (lu pendant le scan de tous les calculateurs).
    final showOptions = state.hasCodableModules;
    return DefaultTabController(
      key: ValueKey(showOptions),
      length: showOptions ? 6 : 5,
      child: Column(children: [
        TabBar(tabs: [
          const Tab(icon: Icon(Icons.warning_amber), text: 'Codes défaut'),
          const Tab(icon: Icon(Icons.monitor_heart), text: 'En direct'),
          const Tab(icon: Icon(Icons.favorite), text: 'Bilan santé'),
          const Tab(icon: Icon(Icons.hub), text: 'Tous les calculateurs'),
          const Tab(icon: Icon(Icons.timer), text: 'Performances'),
          if (showOptions) const Tab(icon: Icon(Icons.toggle_on), text: 'Options et fonctions'),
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
              if (showOptions) OptionsPage(state: state),
            ],
          ),
        ),
      ]),
    );
  }
}
