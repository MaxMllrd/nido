import 'package:flutter/material.dart';

import '../ai/assistant_context.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../ai/providers.dart';
import '../app_state.dart';
import '../data/pricing.dart';
import 'connection_page.dart';
import 'layout.dart';
import 'sync_page.dart';

/// Tous les réglages au même endroit, en trois sous-onglets.
class SettingsPage extends StatelessWidget {
  const SettingsPage({super.key, required this.state, this.initialTab = 0});
  final AppState state;
  final int initialTab;

  /// Sous-onglet « Compte et synchro » (le premier dans la version en ligne
  /// sans câble, c'est-à-dire hors de l'appli mère « Nido »).
  static int get syncTab => AppState.hasCable ? 3 : 0;

  @override
  Widget build(BuildContext context) {
    final online = !AppState.hasCable;
    return DefaultTabController(
      length: online ? 3 : 4,
      initialIndex: initialTab,
      child: Column(children: [
        TabBar(isScrollable: online, tabs: [
          if (online) const Tab(icon: Icon(Icons.cloud_sync), text: 'Compte et synchro'),
          if (!online) const Tab(icon: Icon(Icons.cable), text: 'Câble et connexion'),
          const Tab(icon: Icon(Icons.smart_toy), text: 'Intelligence artificielle'),
          const Tab(icon: Icon(Icons.mail_outline), text: 'Mail et budget'),
          if (!online) const Tab(icon: Icon(Icons.cloud_sync), text: 'Compte et synchro'),
        ]),
        Expanded(
          child: TabBarView(children: [
            if (online) SyncSettingsView(state: state),
            if (!online) ConnectionPage(state: state),
            AiSettingsView(state: state),
            _MailBudgetView(state: state),
            if (!online) SyncSettingsView(state: state),
          ]),
        ),
      ]),
    );
  }
}

/// Choix de l'IA : détection d'Ollama / LM Studio sur le PC, ou clé API.
class AiSettingsView extends StatefulWidget {
  const AiSettingsView({super.key, required this.state});
  final AppState state;

  @override
  State<AiSettingsView> createState() => _AiSettingsViewState();
}

class _AiSettingsViewState extends State<AiSettingsView> {
  late AiSettings _ai;
  late final TextEditingController _url, _key, _model;
  Map<ProviderKind, List<String>>? _local;
  List<String> _models = [];
  String? _status;
  bool _ok = false;
  bool _busy = false;
  bool _showKey = false;

  @override
  void initState() {
    super.initState();
    final a = widget.state.ai;
    _ai = AiSettings(kind: a.kind, baseUrl: a.baseUrl, apiKey: a.apiKey, model: a.model)
      ..fromPortal = a.fromPortal
      ..portalPreview = a.portalPreview;
    _url = TextEditingController(text: _ai.baseUrl);
    _key = TextEditingController(text: _ai.fromPortal ? '•••• ${_ai.portalPreview}' : _ai.apiKey);
    _model = TextEditingController(text: _ai.model);
    _detect();
  }

  @override
  void dispose() {
    _url.dispose();
    _key.dispose();
    _model.dispose();
    super.dispose();
  }

  Future<void> _detect() async {
    setState(() => _local = null);
    final found = await detectLocalAi();
    if (mounted) setState(() => _local = found);
  }

  Future<void> _switch(ProviderKind k) async {
    final a = await AiSettings.forKind(k);
    setState(() {
      _ai = a;
      _url.text = a.baseUrl;
      _key.text = a.fromPortal ? '•••• ${a.portalPreview}' : a.apiKey;
      _model.text = a.model;
      _models = [];
      _status = null;
    });
  }

  void _apply() {
    _ai
      ..baseUrl = _url.text.trim()
      ..apiKey = _ai.fromPortal ? '' : _key.text.trim()
      ..model = _model.text.trim();
  }

  Future<void> _test() async {
    _apply();
    setState(() {
      _busy = true;
      _status = null;
    });
    try {
      final m = await _ai.client().listModels();
      setState(() {
        _models = m;
        _ok = true;
        _status = m.isEmpty ? 'Connexion réussie, mais aucun modèle trouvé.' : 'Connexion réussie : ${m.length} modèle(s).';
        if (_model.text.isEmpty && m.isNotEmpty) _model.text = m.first;
      });
    } catch (e) {
      setState(() {
        _ok = false;
        _status = '$e';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _save() async {
    _apply();
    await widget.state.saveAi(_ai);
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('IA enregistrée : ${_ai.kind.label}${_ai.model.isEmpty ? '' : ' · ${_ai.model}'}')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final detected = Section(
      title: 'IA déjà installées sur ce PC',
      children: [
        if (_local == null)
          const LinearProgressIndicator()
        else if (_local!.isEmpty)
          const Text('Aucune IA locale trouvée. Lance Ollama ou LM Studio, puis clique sur « Rechercher ».')
        else
          for (final e in _local!.entries)
            Card(
              child: ListTile(
                leading: const Icon(Icons.computer, color: Colors.green),
                title: Text(e.key.label),
                subtitle: Text(e.value.isEmpty ? 'Aucun modèle installé' : e.value.join(', ')),
                trailing: FilledButton.tonal(
                  onPressed: () async {
                    await _switch(e.key);
                    setState(() {
                      _models = e.value;
                      if (_model.text.isEmpty && e.value.isNotEmpty) _model.text = e.value.first;
                    });
                  },
                  child: const Text('Utiliser'),
                ),
              ),
            ),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(onPressed: _detect, icon: const Icon(Icons.search), label: const Text('Rechercher')),
        ),
        Text(
          'Une IA locale est gratuite et rien ne sort de ton PC. Les IA en ligne demandent une clé API, souvent payante à l\'usage.',
          style: theme.textTheme.bodySmall,
        ),
      ],
    );

    final config = Section(
      title: 'IA utilisée par l\'assistant',
      children: [
        DropdownButtonFormField<ProviderKind>(
          initialValue: _ai.kind,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Fournisseur', border: OutlineInputBorder()),
          items: [for (final k in ProviderKind.values) DropdownMenuItem(value: k, child: Text(k.label))],
          onChanged: (k) => k == null ? null : _switch(k),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _url,
          decoration: const InputDecoration(labelText: 'Adresse du service', border: OutlineInputBorder()),
        ),
        if (_ai.kind.needsKey || _ai.kind == ProviderKind.custom) ...[
          const SizedBox(height: 12),
          TextField(
            controller: _key,
            obscureText: !_showKey && !_ai.fromPortal,
            readOnly: _ai.fromPortal,
            decoration: InputDecoration(
              labelText: _ai.kind.needsKey ? 'Clé API' : 'Clé API (si nécessaire)',
              helperText: _ai.fromPortal
                  ? 'Rangée dans Nido › Réglages › Clés API : elle reste sur le serveur, l\'appli passe par Nido.'
                  : AiSettings.portalProviders.contains(_ai.kind.name)
                      ? 'Enregistrée sur cet appareil. Astuce : mets-la dans Nido › Réglages pour l\'avoir partout.'
                      : 'Enregistrée uniquement sur cet appareil.',
              helperMaxLines: 2,
              border: const OutlineInputBorder(),
              suffixIcon: _ai.fromPortal ? null : IconButton(
                icon: Icon(_showKey ? Icons.visibility_off : Icons.visibility),
                onPressed: () => setState(() => _showKey = !_showKey),
              ),
            ),
          ),
        ],
        const SizedBox(height: 12),
        if (_models.isNotEmpty)
          DropdownButtonFormField<String>(
            key: ValueKey(_models.join(',')),
            initialValue: _models.contains(_model.text) ? _model.text : null,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Modèle', border: OutlineInputBorder()),
            items: [for (final m in _models) DropdownMenuItem(value: m, child: Text(m, overflow: TextOverflow.ellipsis))],
            onChanged: (m) => setState(() => _model.text = m ?? ''),
          )
        else
          TextField(
            controller: _model,
            decoration: const InputDecoration(
              labelText: 'Modèle',
              helperText: 'Clique sur « Tester » pour voir la liste des modèles disponibles.',
              border: OutlineInputBorder(),
            ),
          ),
        if (modelAdvice(_model.text) != null) ...[
          const SizedBox(height: 8),
          Text(modelAdvice(_model.text)!, style: TextStyle(color: Colors.orange.shade800)),
        ],
        const SizedBox(height: 16),
        Row(children: [
          OutlinedButton.icon(
            onPressed: _busy ? null : _test,
            icon: _busy
                ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.wifi_tethering),
            label: const Text('Tester'),
          ),
          const SizedBox(width: 12),
          FilledButton.icon(onPressed: _save, icon: const Icon(Icons.save), label: const Text('Enregistrer')),
        ]),
        if (_status != null) ...[
          const SizedBox(height: 12),
          Text(_status!, style: TextStyle(color: _ok ? Colors.green.shade700 : theme.colorScheme.error)),
        ],
      ],
    );

    return PageFrame(title: 'Intelligence artificielle', subtitle: 'Choisis l\'IA de l\'assistant', left: [config], right: [detected]);
  }
}

class _MailBudgetView extends StatefulWidget {
  const _MailBudgetView({required this.state});
  final AppState state;

  @override
  State<_MailBudgetView> createState() => _MailBudgetViewState();
}

class _MailBudgetViewState extends State<_MailBudgetView> {
  final _to = TextEditingController();
  late final TextEditingController _rate;

  @override
  void initState() {
    super.initState();
    _rate = TextEditingController(text: garageHourlyRate.round().toString());
    SharedPreferences.getInstance().then((p) {
      if (mounted) _to.text = p.getString('mailTo') ?? '';
    });
  }

  @override
  void dispose() {
    _to.dispose();
    _rate.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final p = await SharedPreferences.getInstance();
    await p.setString('mailTo', _to.text.trim());
    final r = double.tryParse(_rate.text.replaceAll(',', '.'));
    if (r != null && r > 0) await widget.state.setHourlyRate(r);
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Réglages enregistrés')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return PageFrame(
      title: 'Mail et budget',
      left: [
        Section(title: 'Comptes rendus par mail', children: [
          TextField(
            controller: _to,
            decoration: const InputDecoration(
              labelText: 'Destinataire par défaut',
              hintText: 'adresse@exemple.fr',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Le logiciel ouvre ta messagerie avec le mail déjà rédigé : tu n\'as plus qu\'à cliquer sur Envoyer. '
            'Le PDF est créé à côté, à glisser dans le mail si tu veux le joindre.',
            style: theme.textTheme.bodySmall,
          ),
        ]),
      ],
      right: [
        Section(title: 'Estimation du budget', children: [
          TextField(
            controller: _rate,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(
              labelText: 'Taux horaire d\'un garage (€/h)',
              helperText: 'Sert à estimer la main-d\'œuvre si tu ne fais pas la réparation toi-même.',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 8),
          Text('Les prix des pièces sont des fourchettes indicatives, pas des devis.', style: theme.textTheme.bodySmall),
        ]),
        Align(
          alignment: Alignment.centerRight,
          child: FilledButton.icon(onPressed: _save, icon: const Icon(Icons.save), label: const Text('Enregistrer')),
        ),
      ],
    );
  }
}
