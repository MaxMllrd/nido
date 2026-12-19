import 'dart:io';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../core/pids.dart';
import 'sparkline.dart';

class LivePage extends StatelessWidget {
  const LivePage({super.key, required this.state, required this.goToConnection});
  final AppState state;
  final VoidCallback goToConnection;

  @override
  Widget build(BuildContext context) {
    if (state.conn != ConnState.connected) {
      return _NotConnected(goToConnection: goToConnection);
    }
    return ListenableBuilder(
      listenable: state.live,
      builder: (context, _) {
        final live = state.live;
        final theme = Theme.of(context);
        final active = live.active;
        return ListView(
          padding: const EdgeInsets.all(24),
          children: [
            Wrap(spacing: 12, runSpacing: 12, crossAxisAlignment: WrapCrossAlignment.center, children: [
              if (!live.running)
                FilledButton.icon(
                  onPressed: live.loadingSupported ? null : live.start,
                  icon: const Icon(Icons.play_arrow),
                  label: const Text('Démarrer'),
                )
              else
                FilledButton.tonalIcon(
                  onPressed: live.stop,
                  icon: const Icon(Icons.stop),
                  label: const Text('Arrêter'),
                ),
              if (!live.recording)
                OutlinedButton.icon(
                  onPressed: live.running ? () => live.startRecording(state.vehicle.label) : null,
                  icon: const Icon(Icons.fiber_manual_record, color: Colors.red),
                  label: const Text('Enregistrer (CSV)'),
                )
              else
                OutlinedButton.icon(
                  onPressed: live.stopRecording,
                  icon: const Icon(Icons.stop_circle),
                  label: const Text('Arrêter l\'enregistrement'),
                ),
              if (live.running)
                Chip(
                  avatar: const Icon(Icons.speed, size: 18),
                  label: Text('${live.rate.toStringAsFixed(1)} mesures/s'),
                ),
            ]),
            if (live.csvPath != null) ...[
              const SizedBox(height: 8),
              Row(children: [
                Expanded(
                  child: Text(
                    '${live.recording ? 'Enregistrement en cours' : 'Dernier enregistrement'} : ${live.csvPath}',
                    style: theme.textTheme.bodySmall,
                  ),
                ),
                TextButton(
                  onPressed: () => launchUrl(Uri.file(File(live.csvPath!).parent.path)),
                  child: const Text('Ouvrir le dossier'),
                ),
              ]),
            ],
            if (live.error != null) ...[
              const SizedBox(height: 12),
              Card(
                color: theme.colorScheme.errorContainer,
                child: Padding(padding: const EdgeInsets.all(12), child: Text(live.error!)),
              ),
            ],
            const SizedBox(height: 16),
            if (live.loadingSupported)
              const Row(children: [
                SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)),
                SizedBox(width: 12),
                Text('Recherche des valeurs disponibles sur ce véhicule…'),
              ])
            else if (active.isEmpty)
              const Text('Choisis au moins une valeur dans la liste ci-dessous.')
            else
              LayoutBuilder(builder: (context, c) {
                final cols = (c.maxWidth / 280).floor().clamp(1, 4);
                return GridView.count(
                  crossAxisCount: cols,
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  mainAxisSpacing: 12,
                  crossAxisSpacing: 12,
                  childAspectRatio: 1.7,
                  children: [for (final pid in active) _Gauge(pid: pid, state: state)],
                );
              }),
            const SizedBox(height: 24),
            Text('Valeurs à afficher', style: theme.textTheme.titleMedium),
            const SizedBox(height: 4),
            Text(
              'Seules les valeurs fournies par ce véhicule sont proposées. '
              'Moins tu en choisis, plus l\'affichage est rapide.',
              style: theme.textTheme.bodySmall,
            ),
            const SizedBox(height: 8),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final p in live.available)
                FilterChip(
                  label: Text(p.label),
                  tooltip: p.name,
                  selected: live.selected.contains(p.pid),
                  onSelected: live.recording ? null : (_) => live.toggle(p.pid),
                ),
            ]),
          ],
        );
      },
    );
  }
}

class _Gauge extends StatelessWidget {
  const _Gauge({required this.pid, required this.state});
  final int pid;
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final def = pidById[pid]!;
    final theme = Theme.of(context);
    final v = state.live.values[pid];
    final h = state.live.history[pid] ?? const [];
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(def.label, style: theme.textTheme.labelLarge, maxLines: 1, overflow: TextOverflow.ellipsis),
            Text(
              v == null ? '—' : def.format(v),
              style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 4),
            Expanded(child: Sparkline(data: h, min: def.min, max: def.max)),
          ],
        ),
      ),
    );
  }
}

class _NotConnected extends StatelessWidget {
  const _NotConnected({required this.goToConnection});
  final VoidCallback goToConnection;

  @override
  Widget build(BuildContext context) {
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
}
