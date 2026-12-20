import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'app_state.dart';
import 'ui/adapter_guide.dart';
import 'ui/assistant_page.dart';
import 'ui/diagnostic_page.dart';
import 'ui/garage_page.dart';
import 'ui/history_page.dart';
import 'ui/maintenance_page.dart';
import 'ui/settings_page.dart';
import 'ui/shop_page.dart';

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

/// Sept onglets seulement : les réglages sont rangés dans « Paramètres » et
/// les écrans de mesure dans « Diagnostic ».
enum AppTab { garage, diagnostic, maintenance, shop, assistant, history, settings }

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.state});
  final AppState state;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  AppTab _tab = AppTab.garage;
  int _settingsTab = 0;

  void _go(AppTab t, {int settingsTab = 0}) => setState(() {
        _tab = t;
        _settingsTab = settingsTab;
      });

  void _goToConnection() => _go(AppTab.settings, settingsTab: 0);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => maybeShowAdapterGuide(context));
  }

  Widget _page(AppState s) => switch (_tab) {
        AppTab.garage => GaragePage(state: s),
        AppTab.diagnostic => DiagnosticPage(
            state: s,
            goToConnection: _goToConnection,
            askAssistant: (q) {
              s.assistantDraft = q;
              _go(AppTab.assistant);
            },
          ),
        AppTab.maintenance => MaintenancePage(state: s),
        AppTab.shop => ShopPage(state: s),
        AppTab.assistant => AssistantPage(state: s),
        AppTab.history => HistoryPage(state: s),
        AppTab.settings => SettingsPage(key: ValueKey(_settingsTab), state: s, initialTab: _settingsTab),
      };

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.state,
      builder: (context, _) {
        final s = widget.state;
        return Scaffold(
          appBar: AppBar(
            title: const Text('Auto dIAg'),
            actions: [
              _VehicleSelector(state: s, onAdded: () => _go(AppTab.garage)),
              const SizedBox(width: 16),
              _ConnectButton(state: s, openSettings: _goToConnection),
              const SizedBox(width: 16),
            ],
          ),
          body: Row(
            children: [
              NavigationRail(
                selectedIndex: _tab.index,
                onDestinationSelected: (i) => _go(AppTab.values[i]),
                labelType: NavigationRailLabelType.all,
                minWidth: 96,
                destinations: const [
                  NavigationRailDestination(icon: Icon(Icons.garage), label: Text('Mon garage')),
                  NavigationRailDestination(icon: Icon(Icons.troubleshoot), label: Text('Diagnostic')),
                  NavigationRailDestination(icon: Icon(Icons.build), label: Text('Travaux')),
                  NavigationRailDestination(icon: Icon(Icons.shopping_cart), label: Text('Boutique')),
                  NavigationRailDestination(icon: Icon(Icons.smart_toy), label: Text('Assistant IA')),
                  NavigationRailDestination(icon: Icon(Icons.history), label: Text('Historique')),
                  NavigationRailDestination(icon: Icon(Icons.settings), label: Text('Paramètres')),
                ],
              ),
              const VerticalDivider(width: 1),
              Expanded(child: _page(s)),
            ],
          ),
        );
      },
    );
  }
}

/// Choix du véhicule, toujours visible, avec un + pour en ajouter un.
class _VehicleSelector extends StatelessWidget {
  const _VehicleSelector({required this.state, required this.onAdded});
  final AppState state;
  final VoidCallback onAdded;

  @override
  Widget build(BuildContext context) {
    final g = state.garage;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      const Icon(Icons.directions_car, size: 20),
      const SizedBox(width: 8),
      if (g.vehicles.isEmpty)
        const Text('Aucun véhicule')
      else
        DropdownButton<String>(
          value: g.selected?.id,
          underline: const SizedBox.shrink(),
          items: [
            for (final v in g.vehicles)
              DropdownMenuItem(
                value: v.id,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 260),
                  child: Text(
                    v.plate.isEmpty ? v.label : '${v.label} · ${v.plate}',
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
          ],
          onChanged: (id) {
            if (id != null) state.selectVehicle(id);
          },
        ),
      IconButton(
        tooltip: 'Ajouter un véhicule',
        onPressed: () async {
          await state.addVehicle();
          onAdded();
        },
        icon: const Icon(Icons.add_circle_outline),
      ),
    ]);
  }
}

/// État de la connexion et bouton pour se connecter avec les réglages
/// enregistrés, sans passer par les paramètres.
class _ConnectButton extends StatelessWidget {
  const _ConnectButton({required this.state, required this.openSettings});
  final AppState state;
  final VoidCallback openSettings;

  @override
  Widget build(BuildContext context) {
    final s = state;
    final label = s.cable.label;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      switch (s.conn) {
        ConnState.connected => Chip(
            avatar: const Icon(Icons.circle, size: 12, color: Colors.green),
            label: Text('Connecté${s.battery.isNotEmpty ? ' · ${s.battery}' : ''}'),
          ),
        ConnState.connecting => const Chip(
            avatar: SizedBox(width: 12, height: 12, child: CircularProgressIndicator(strokeWidth: 2)),
            label: Text('Connexion…'),
          ),
        ConnState.disconnected => Tooltip(
            message: 'Câble : $label',
            child: const Chip(avatar: Icon(Icons.circle, size: 12, color: Colors.grey), label: Text('Déconnecté')),
          ),
      },
      const SizedBox(width: 8),
      if (s.conn == ConnState.connected)
        OutlinedButton.icon(onPressed: s.disconnect, icon: const Icon(Icons.link_off), label: const Text('Déconnecter'))
      else
        FilledButton.icon(
          onPressed: s.conn == ConnState.connecting ? null : s.connect,
          icon: const Icon(Icons.link),
          label: const Text('Se connecter'),
        ),
      IconButton(tooltip: 'Réglages du câble', onPressed: openSettings, icon: const Icon(Icons.tune)),
    ]);
  }
}
