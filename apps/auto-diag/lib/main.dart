import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'app_state.dart';
import 'ui/codes_page.dart';
import 'ui/connection_page.dart';
import 'ui/history_page.dart';
import 'ui/live_page.dart';
import 'ui/performance_page.dart';
import 'ui/vehicle_page.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final state = AppState();
  runApp(AutoDiagApp(state: state));
  state.load();
}

class AutoDiagApp extends StatelessWidget {
  const AutoDiagApp({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Auto dIAg',
      debugShowCheckedModeBanner: false,
      locale: const Locale('fr', 'FR'),
      supportedLocales: const [Locale('fr', 'FR')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      theme: ThemeData(colorSchemeSeed: const Color(0xFF1565C0), useMaterial3: true),
      darkTheme: ThemeData(
          colorSchemeSeed: const Color(0xFF1565C0), brightness: Brightness.dark, useMaterial3: true),
      home: HomePage(state: state),
    );
  }
}

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.state});
  final AppState state;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.state,
      builder: (context, _) {
        final s = widget.state;
        final pages = [
          ConnectionPage(state: s),
          VehiclePage(state: s),
          CodesPage(state: s, goToConnection: () => setState(() => _index = 0)),
          LivePage(state: s, goToConnection: () => setState(() => _index = 0)),
          PerformancePage(state: s, goToConnection: () => setState(() => _index = 0)),
          HistoryPage(state: s),
        ];
        return Scaffold(
          appBar: AppBar(
            title: const Text('Auto dIAg – Diagnostic OBD'),
            actions: [
              Padding(
                padding: const EdgeInsets.only(right: 16),
                child: _StatusChip(state: s),
              ),
            ],
          ),
          body: Row(
            children: [
              NavigationRail(
                selectedIndex: _index,
                onDestinationSelected: (i) => setState(() => _index = i),
                labelType: NavigationRailLabelType.all,
                destinations: const [
                  NavigationRailDestination(icon: Icon(Icons.cable), label: Text('Connexion')),
                  NavigationRailDestination(icon: Icon(Icons.directions_car), label: Text('Véhicule')),
                  NavigationRailDestination(icon: Icon(Icons.warning_amber), label: Text('Codes défaut')),
                  NavigationRailDestination(icon: Icon(Icons.monitor_heart), label: Text('En direct')),
                  NavigationRailDestination(icon: Icon(Icons.timer), label: Text('Performances')),
                  NavigationRailDestination(icon: Icon(Icons.history), label: Text('Historique')),
                ],
              ),
              const VerticalDivider(width: 1),
              Expanded(child: pages[_index]),
            ],
          ),
        );
      },
    );
  }
}

class _StatusChip extends StatelessWidget {
  const _StatusChip({required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final (label, color) = switch (state.conn) {
      ConnState.connected => ('Connecté${state.battery.isNotEmpty ? ' · ${state.battery}' : ''}', Colors.green),
      ConnState.connecting => ('Connexion…', Colors.orange),
      ConnState.disconnected => ('Déconnecté', Colors.grey),
    };
    return Chip(
      avatar: Icon(Icons.circle, size: 12, color: color),
      label: Text(label),
    );
  }
}
