import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'app_state.dart';
import 'data/portal_look.dart';
import 'ui/adapter_guide.dart';
import 'ui/apps_menu.dart';
import 'ui/assistant_page.dart';
import 'ui/diagnostic_page.dart';
import 'ui/garage_page.dart';
import 'ui/history_page.dart';
import 'ui/intro_page.dart';
import 'ui/maintenance_page.dart';
import 'ui/settings_page.dart';
import 'ui/shop_page.dart';
import 'ui/sync_page.dart';
import 'ui/theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final state = AppState();
  PortalLook.watch();
  runApp(AutoDiagApp(state: state));
  state.load();
}

class AutoDiagApp extends StatelessWidget {
  const AutoDiagApp({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    // Thème et couleur choisis dans « Nido » (suivis en direct).
    return ValueListenableBuilder<PortalLook>(
      valueListenable: PortalLook.current,
      builder: (context, look, _) => MaterialApp(
      title: 'Auto dIAg',
      debugShowCheckedModeBanner: false,
      locale: const Locale('fr', 'FR'),
      supportedLocales: const [Locale('fr', 'FR')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      themeMode: look.mode,
      theme: buildTheme(look.seed, Brightness.light),
      darkTheme: buildTheme(look.seed, Brightness.dark),
      home: HomePage(state: state),
      ),
    );
  }
}

/// Huit onglets seulement : les réglages sont rangés dans « Paramètres » et
/// les écrans de mesure dans « Diagnostic ».
enum AppTab { intro, garage, diagnostic, maintenance, shop, assistant, history, settings }

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.state});
  final AppState state;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  AppTab _tab = AppTab.garage;
  int _settingsTab = 0;

  /// Téléphone : 4 onglets avec leur nom, le reste dans « Plus ».
  static const _phoneTabs = [AppTab.garage, AppTab.diagnostic, AppTab.maintenance, AppTab.assistant];
  static const _moreTabs = [AppTab.intro, AppTab.shop, AppTab.history, AppTab.settings];

  static const _destinations = [
    (Icons.school, 'Introduction'),
    (Icons.garage, 'Mon garage'),
    (Icons.troubleshoot, 'Diagnostic'),
    (Icons.build, 'Travaux'),
    (Icons.shopping_cart, 'Boutique'),
    (Icons.smart_toy, 'Assistant IA'),
    (Icons.history, 'Historique'),
    (Icons.settings, 'Paramètres'),
  ];

  void _go(AppTab t, {int settingsTab = 0}) => setState(() {
    _tab = t;
    _settingsTab = settingsTab;
  });

  (IconData, String) _dest(AppTab t) => _destinations[t.index];

  Future<void> _openMore() async {
    final t = await showModalBottomSheet<AppTab>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final t in _moreTabs)
              ListTile(
                leading: Icon(_dest(t).$1),
                title: Text(_dest(t).$2),
                selected: _tab == t,
                onTap: () => Navigator.pop(ctx, t),
              ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
    if (t != null) _go(t);
  }

  void _goToConnection() => _go(AppTab.settings, settingsTab: AppState.hasCable ? 0 : SettingsPage.syncTab);
  void _goToSync() => _go(AppTab.settings, settingsTab: SettingsPage.syncTab);

  @override
  void initState() {
    super.initState();
    // Pas d'adaptateur à choisir dans la version en ligne (sauf dans l'appli mère).
    if (AppState.hasCable) WidgetsBinding.instance.addPostFrameCallback((_) => maybeShowAdapterGuide(context));
  }

  Widget _page(AppState s) => switch (_tab) {
    AppTab.intro => IntroPage(key: ValueKey(s.garage.selected?.id), state: s),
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
        // Téléphone : barre plus compacte, le reste est identique.
        final narrow = MediaQuery.sizeOf(context).width < 760;
        return Scaffold(
          appBar: AppBar(
            // Version en ligne : retour au choix des ateliers (sauf si la barre
            // « Nido » du site est déjà affichée au-dessus).
            leading: AppState.online && !PortalLook.hasPortalBar ? const AppsMenu() : null,
            // Le nom de l'appli est déjà dans la barre « Nido » du site.
            title: PortalLook.hasPortalBar ? null : Text(narrow ? 'dIAg' : 'Auto dIAg', maxLines: 1, softWrap: false),
            titleSpacing: narrow ? 4 : null,
            actions: [
              _VehicleSelector(state: s, compact: narrow, onAdded: () => _go(AppTab.garage)),
              SizedBox(width: narrow ? 4 : 16),
              if (narrow)
                IconButton(
                  tooltip: 'Compte et synchronisation',
                  onPressed: _goToSync,
                  icon: ListenableBuilder(
                    listenable: s.sync,
                    builder: (context, _) => Icon(s.sync.signedIn ? Icons.cloud_done : Icons.cloud_off),
                  ),
                )
              else
                SyncBadge(state: s, onTap: _goToSync),
              if (AppState.hasCable) ...[
                const SizedBox(width: 16),
                _ConnectButton(state: s, openSettings: _goToConnection),
              ],
              SizedBox(width: narrow ? 4 : 16),
            ],
          ),
          body: SafeArea(
            child: narrow
                ? _page(s)
                : Row(
                    // Étirer les pages sur toute la hauteur (sinon une page courte
                    // se retrouve centrée verticalement, avec un grand vide en haut).
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      NavigationRail(
                        selectedIndex: _tab.index,
                        onDestinationSelected: (i) => _go(AppTab.values[i]),
                        labelType: NavigationRailLabelType.all,
                        minWidth: 96,
                        destinations: [
                          for (final (icon, label) in _destinations)
                            NavigationRailDestination(icon: Icon(icon), label: Text(label)),
                        ],
                      ),
                      const VerticalDivider(width: 1),
                      Expanded(child: _page(s)),
                    ],
                  ),
          ),
          // Téléphone : les onglets passent en bas de l'écran.
          bottomNavigationBar: narrow
              ? NavigationBar(
                  selectedIndex: _phoneTabs.contains(_tab) ? _phoneTabs.indexOf(_tab) : _phoneTabs.length,
                  onDestinationSelected: (i) => i < _phoneTabs.length ? _go(_phoneTabs[i]) : _openMore(),
                  labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
                  height: 68,
                  destinations: [
                    for (final t in _phoneTabs)
                      NavigationDestination(
                        icon: Icon(_dest(t).$1),
                        label: switch (t) {
                          AppTab.garage => 'Garage',
                          AppTab.assistant => 'Assistant',
                          _ => _dest(t).$2,
                        },
                      ),
                    const NavigationDestination(icon: Icon(Icons.more_horiz), label: 'Plus'),
                  ],
                )
              : null,
        );
      },
    );
  }
}

/// Choix du véhicule, toujours visible, avec un + pour en ajouter un.
class _VehicleSelector extends StatelessWidget {
  const _VehicleSelector({required this.state, required this.onAdded, this.compact = false});
  final AppState state;
  final VoidCallback onAdded;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final g = state.garage;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (!compact) ...[Icon(g.selected?.isMoto == true ? Icons.two_wheeler : Icons.directions_car, size: 20), const SizedBox(width: 8)],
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
                    constraints: BoxConstraints(maxWidth: compact ? 112 : 260),
                    child: Text(
                      v.plate.isEmpty || compact ? v.label : '${v.label} · ${v.plate}',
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
      ],
    );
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
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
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
            child: const Chip(
              avatar: Icon(Icons.circle, size: 12, color: Colors.grey),
              label: Text('Déconnecté'),
            ),
          ),
        },
        const SizedBox(width: 8),
        if (s.conn == ConnState.connected)
          OutlinedButton.icon(
            onPressed: s.disconnect,
            icon: const Icon(Icons.link_off),
            label: const Text('Déconnecter'),
          )
        else
          FilledButton.icon(
            onPressed: s.conn == ConnState.connecting ? null : s.connect,
            icon: const Icon(Icons.link),
            label: const Text('Se connecter'),
          ),
        IconButton(tooltip: 'Réglages du câble', onPressed: openSettings, icon: const Icon(Icons.tune)),
      ],
    );
  }
}
