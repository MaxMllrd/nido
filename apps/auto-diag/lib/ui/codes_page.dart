import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../core/elm327.dart';
import '../data/dtc_database.dart';
import '../data/parts_search.dart';

class CodesPage extends StatelessWidget {
  const CodesPage({super.key, required this.state, required this.goToConnection});
  final AppState state;
  final VoidCallback goToConnection;

  Future<void> _confirmClear(BuildContext context) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Effacer les codes défaut ?'),
        content: const Text(
          'Le voyant moteur va s\'éteindre et les codes seront supprimés du calculateur.\n\n'
          '• Note les codes avant : ils ne pourront plus être relus.\n'
          '• Les tests antipollution repartent de zéro (utile à savoir avant un contrôle technique).\n'
          '• Si la panne est toujours là, le code reviendra.\n'
          '• Les codes « permanents » ne s\'effacent pas : ils partent seuls une fois la réparation confirmée.\n\n'
          'Mets le contact, moteur arrêté.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Annuler')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Effacer')),
        ],
      ),
    );
    if (ok == true && context.mounted) {
      final done = await state.clearCodes();
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(done ? 'Codes effacés.' : (state.error ?? 'Échec de l\'effacement.')),
        ));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = state;
    final theme = Theme.of(context);
    if (s.conn != ConnState.connected) {
      return Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.link_off, size: 48),
          const SizedBox(height: 12),
          const Text('Connecte d\'abord l\'adaptateur.'),
          const SizedBox(height: 12),
          FilledButton(onPressed: goToConnection, child: const Text('Aller à la connexion')),
        ]),
      );
    }
    final scan = s.scan;
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Wrap(spacing: 12, runSpacing: 12, crossAxisAlignment: WrapCrossAlignment.center, children: [
          FilledButton.icon(
            onPressed: s.busy ? null : s.readCodes,
            icon: s.busy
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.search),
            label: const Text('Lire les codes'),
          ),
          OutlinedButton.icon(
            onPressed: s.busy || scan == null ? null : () => _confirmClear(context),
            icon: const Icon(Icons.delete_sweep),
            label: const Text('Effacer les codes'),
          ),
          if (!s.vehicle.isEmpty) Chip(avatar: const Icon(Icons.directions_car, size: 18), label: Text(s.vehicle.label)),
        ]),
        if (s.error != null) ...[
          const SizedBox(height: 16),
          Card(
            color: theme.colorScheme.errorContainer,
            child: Padding(padding: const EdgeInsets.all(12), child: Text(s.error!)),
          ),
        ],
        if (scan != null) ...[
          const SizedBox(height: 16),
          if (scan.mil != null)
            Card(
              child: ListTile(
                leading: Icon(Icons.engineering,
                    color: scan.mil!.milOn ? Colors.orange : Colors.green, size: 32),
                title: Text(scan.mil!.milOn ? 'Voyant moteur allumé' : 'Voyant moteur éteint'),
                subtitle: Text('${scan.mil!.dtcCount} code(s) enregistré(s) signalé(s) par le calculateur'),
              ),
            ),
          if (scan.dtcs.isEmpty)
            const Card(
              child: ListTile(
                leading: Icon(Icons.check_circle, color: Colors.green, size: 32),
                title: Text('Aucun code défaut'),
                subtitle: Text('Le calculateur moteur ne signale aucun problème.'),
              ),
            ),
          for (final d in scan.dtcs) _DtcCard(reading: d, state: s),
          for (final w in scan.warnings)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text('ℹ️ $w', style: theme.textTheme.bodySmall),
            ),
        ],
        const SizedBox(height: 24),
        Text(
          'Lecture et effacement par les commandes OBD standard : moteur et antipollution, toutes marques. '
          'ABS, airbag et habitacle utilisent des protocoles propres à chaque marque et ne sont pas encore lus.',
          style: theme.textTheme.bodySmall,
        ),
      ],
    );
  }
}

class _DtcCard extends StatelessWidget {
  const _DtcCard({required this.reading, required this.state});
  final DtcReading reading;
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final info = DtcDatabase.instance.lookup(reading.code);
    final statusColor = switch (reading.status) {
      DtcStatus.stored => Colors.orange,
      DtcStatus.pending => Colors.amber,
      DtcStatus.permanent => Colors.red,
    };
    return Card(
      margin: const EdgeInsets.only(top: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(info.phrase, style: theme.textTheme.titleMedium),
            const SizedBox(height: 8),
            Row(children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: theme.colorScheme.primaryContainer,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: SelectableText(reading.code,
                    style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.bold)),
              ),
              const SizedBox(width: 8),
              Expanded(child: Text(info.title, style: theme.textTheme.bodyMedium)),
            ]),
            const SizedBox(height: 8),
            Wrap(spacing: 8, children: [
              Chip(
                visualDensity: VisualDensity.compact,
                avatar: Icon(Icons.circle, size: 10, color: statusColor),
                label: Text(reading.status.label),
              ),
              Chip(visualDensity: VisualDensity.compact, label: Text(reading.ecu)),
              if (!info.exact)
                const Chip(visualDensity: VisualDensity.compact, label: Text('Description approximative')),
            ]),
            if (info.parts.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text('Pièces à vérifier, de la plus probable à la moins probable :',
                  style: theme.textTheme.labelLarge),
              const SizedBox(height: 4),
              for (final p in info.parts)
                Row(children: [
                  const Text('•  '),
                  Expanded(child: Text(p)),
                  for (final e in PartsSearch.links(p, state.vehicle).entries)
                    TextButton(
                      onPressed: () => launchUrl(e.value),
                      child: Text(e.key),
                    ),
                ]),
              if (state.vehicle.isEmpty)
                Text('Renseigne ton véhicule pour des recherches de pièces plus précises.',
                    style: theme.textTheme.bodySmall),
            ],
          ],
        ),
      ),
    );
  }
}
