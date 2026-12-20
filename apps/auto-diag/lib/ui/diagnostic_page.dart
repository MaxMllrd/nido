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
        if (!AppState.hasCable) _OnlineBanner(state: state),
        TabBar(isScrollable: !AppState.hasCable, tabs: [
          const Tab(icon: Icon(Icons.warning_amber), text: 'Codes défaut'),
          const Tab(icon: Icon(Icons.monitor_heart), text: 'En direct'),
          const Tab(icon: Icon(Icons.favorite), text: 'Bilan santé'),
          const Tab(icon: Icon(Icons.hub), text: 'Tous les calculateurs'),
          const Tab(icon: Icon(Icons.timer), text: 'Performances'),
          if (showOptions) const Tab(icon: Icon(Icons.toggle_on), text: 'Options'),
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

/// Version en ligne : le vrai diagnostic se fait sur le PC, ici on peut
/// essayer avec la fausse voiture.
class _OnlineBanner extends StatelessWidget {
  const _OnlineBanner({required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final connected = state.conn == ConnState.connected;
    return Card(
      margin: const EdgeInsets.fromLTRB(12, 12, 12, 4),
      color: theme.colorScheme.secondaryContainer,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          const Icon(Icons.phone_iphone),
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: const Text(
              'Version en ligne : le branchement sur la voiture se fait avec le logiciel du PC. '
              'Les diagnostics faits sur le PC arrivent dans Historique. Ici, tu peux essayer avec une fausse voiture.',
            ),
          ),
          if (connected)
            OutlinedButton.icon(onPressed: state.disconnect, icon: const Icon(Icons.stop), label: const Text('Arrêter la démo'))
          else
            FilledButton.icon(
              onPressed: state.conn == ConnState.connecting ? null : state.connect,
              icon: const Icon(Icons.play_arrow),
              label: const Text('Démo (fausse voiture)'),
            ),
        ]),
      ),
    );
  }
}
