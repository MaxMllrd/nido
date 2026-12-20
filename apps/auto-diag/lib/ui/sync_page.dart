import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../data/cloud_sync.dart';
import '../data/portal_look.dart';

/// Petit badge de l'état de la synchronisation, en haut à droite.
class SyncBadge extends StatelessWidget {
  const SyncBadge({super.key, required this.state, required this.onTap});
  final AppState state;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: state.sync,
      builder: (context, _) {
        final s = state.sync;
        final (IconData icon, String label, Color? color) = switch (s.status) {
          SyncStatus.off => (Icons.cloud_off, 'Pas synchronisé', Colors.grey),
          SyncStatus.syncing => (Icons.cloud_sync, 'Synchronisation…', null),
          SyncStatus.ok => (Icons.cloud_done, 'Synchronisé', Colors.green),
          SyncStatus.offline => (Icons.cloud_off, 'Hors ligne', Colors.orange),
          SyncStatus.error => (Icons.error_outline, 'Erreur de synchro', Colors.red),
        };
        return Tooltip(
          message: s.email == null ? 'Se connecter pour retrouver ses données partout' : 'Compte : ${s.email}',
          child: ActionChip(avatar: Icon(icon, size: 18, color: color), label: Text(label), onPressed: onTap),
        );
      },
    );
  }
}

/// Compte et synchronisation entre le PC et la version en ligne.
class SyncSettingsView extends StatefulWidget {
  const SyncSettingsView({super.key, required this.state});
  final AppState state;

  @override
  State<SyncSettingsView> createState() => _SyncSettingsViewState();
}

class _SyncSettingsViewState extends State<SyncSettingsView> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  String? _msg;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _run(Future<String?> Function() f) async {
    setState(() {
      _busy = true;
      _msg = null;
    });
    final err = await f();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _msg = err;
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListenableBuilder(
      listenable: widget.state.sync,
      builder: (context, _) {
        final s = widget.state.sync;
        return ListView(padding: const EdgeInsets.all(24), children: [
          Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 640),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Compte et synchronisation', style: theme.textTheme.headlineSmall),
                const SizedBox(height: 8),
                Text(
                  'Avec un compte, ton garage, ton entretien et l\'historique des diagnostics '
                  'sont les mêmes sur le PC et sur la version en ligne (téléphone, tablette). '
                  'C\'est le même compte que pour dIAy, l\'atelier menuiserie.',
                  style: theme.textTheme.bodyLarge,
                ),
                const SizedBox(height: 24),
                if (s.signedIn) ...[
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.account_circle, size: 40),
                      title: Text(s.email ?? 'Connecté'),
                      subtitle: Text(switch (s.status) {
                        SyncStatus.ok => 'Synchronisé${s.lastSync == null ? '' : ' à ${_hm(s.lastSync!)}'}',
                        SyncStatus.syncing => 'Synchronisation…',
                        SyncStatus.offline => 'Hors ligne : tout sera envoyé au retour du réseau.',
                        SyncStatus.error => 'Erreur : ${s.message ?? ''}',
                        SyncStatus.off => 'Pas encore synchronisé',
                      }),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Wrap(spacing: 12, runSpacing: 12, children: [
                    FilledButton.icon(
                      onPressed: s.status == SyncStatus.syncing ? null : s.syncNow,
                      icon: const Icon(Icons.sync),
                      label: const Text('Synchroniser maintenant'),
                    ),
                    OutlinedButton.icon(onPressed: s.signOut, icon: const Icon(Icons.logout), label: const Text('Se déconnecter')),
                  ]),
                ] else if (AppState.online) ...[
                  // En ligne : une seule page de connexion, celle de « Mes ateliers ».
                  FilledButton.icon(
                    onPressed: PortalLook.openPortalLogin,
                    icon: const Icon(Icons.login),
                    label: const Text('Se connecter avec Mes ateliers'),
                  ),
                  const SizedBox(height: 8),
                  Text('Tu reviens ici tout de suite après.', style: theme.textTheme.bodyMedium),
                ] else ...[
                  TextField(
                    controller: _email,
                    keyboardType: TextInputType.emailAddress,
                    autofillHints: const [AutofillHints.email],
                    decoration: const InputDecoration(labelText: 'E-mail', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _password,
                    obscureText: true,
                    autofillHints: const [AutofillHints.password],
                    decoration: const InputDecoration(labelText: 'Mot de passe', border: OutlineInputBorder()),
                    onSubmitted: (_) => _run(() => s.signIn(_email.text, _password.text)),
                  ),
                  const SizedBox(height: 16),
                  Wrap(spacing: 12, runSpacing: 12, children: [
                    FilledButton.icon(
                      onPressed: _busy ? null : () => _run(() => s.signIn(_email.text, _password.text)),
                      icon: const Icon(Icons.login),
                      label: const Text('Se connecter'),
                    ),
                    OutlinedButton.icon(
                      onPressed: _busy ? null : () => _run(() => s.signUp(_email.text, _password.text)),
                      icon: const Icon(Icons.person_add),
                      label: const Text('Créer le compte'),
                    ),
                    if (_busy) const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2)),
                  ]),
                  const SizedBox(height: 8),
                  Text('Tu as déjà un compte dIAy ? Utilise les mêmes identifiants.', style: theme.textTheme.bodySmall),
                ],
                if (_msg != null) ...[
                  const SizedBox(height: 12),
                  Text(_msg!, style: TextStyle(color: theme.colorScheme.error)),
                ],
                const SizedBox(height: 32),
                if (!AppState.online)
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.phone_iphone),
                      title: const Text('Version en ligne'),
                      subtitle: const Text(siteUrl),
                      trailing: const Icon(Icons.open_in_new),
                      onTap: () => launchUrl(Uri.parse(siteUrl)),
                    ),
                  )
                else
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.info_outline),
                      title: const Text('Ce qui se fait seulement sur le PC'),
                      subtitle: const Text(
                          'Brancher la voiture (ELM327 Bluetooth ou câble), lire et effacer les codes, valeurs en direct, '
                          'bilan santé, calculateurs et options. Ici tu retrouves les résultats, ton garage, l\'entretien, '
                          'la boutique et l\'assistant IA (avec une clé API ; Ollama ne marche que sur le PC).'),
                    ),
                  ),
              ]),
            ),
          ),
        ]);
      },
    );
  }

  static String _hm(DateTime d) => '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
}
