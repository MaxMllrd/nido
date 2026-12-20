import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../core/elm327.dart';
import '../core/obd_parser.dart';
import '../core/pids.dart';
import '../data/dtc_database.dart';
import '../data/history.dart';
import '../data/maintenance.dart';
import '../data/parts_search.dart';
import '../data/pdf_report.dart';
import '../data/pricing.dart';
import '../data/troubleshoot.dart';
import 'job_dialog.dart';
import 'repair_page.dart';
import 'layout.dart';

class CodesPage extends StatelessWidget {
  const CodesPage({super.key, required this.state, required this.goToConnection, required this.askAssistant});
  final AppState state;
  final VoidCallback goToConnection;
  final void Function(String question) askAssistant;

  Future<void> _confirmClear(BuildContext context) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Effacer les codes défaut ?'),
        content: const Text(
          'Le voyant moteur va s\'éteindre et les codes seront supprimés du calculateur.\n\n'
          '• Les codes sont gardés dans l\'historique du logiciel.\n'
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
    final connected = s.conn == ConnState.connected;
    final scan = s.scan;

    final actions = Wrap(spacing: 12, runSpacing: 12, crossAxisAlignment: WrapCrossAlignment.center, children: [
      FilledButton.icon(
        onPressed: !connected || s.busy ? null : s.readCodes,
        icon: s.busy
            ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
            : const Icon(Icons.search),
        label: const Text('Lire les codes'),
      ),
      OutlinedButton.icon(
        onPressed: !connected || s.busy || scan == null ? null : () => _confirmClear(context),
        icon: const Icon(Icons.delete_sweep),
        label: const Text('Effacer les codes'),
      ),
      OutlinedButton.icon(
        onPressed: s.busy || scan == null
            ? null
            : () async {
                final path = await exportPdf([HistoryEntry.fromScan(s.vehicle, scan)]);
                await launchUrl(Uri.file(path));
              },
        icon: const Icon(Icons.picture_as_pdf),
        label: const Text('Rapport PDF'),
      ),
      if (!connected)
        if (!AppState.online)
          TextButton.icon(onPressed: goToConnection, icon: const Icon(Icons.cable), label: const Text('Se connecter')),
    ]);

    final left = <Widget>[
      if (scan == null && AppState.online) ..._fromPc(context, s)
      else if (scan == null)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 32),
          child: Text(
            connected
                ? 'Clique sur « Lire les codes » pour interroger le véhicule.'
                : 'Connecte l\'adaptateur depuis la barre du haut, puis lis les codes.',
            style: theme.textTheme.titleMedium,
          ),
        )
      else ...[
        if (scan.dtcs.isEmpty)
          const Card(
            child: ListTile(
              leading: Icon(Icons.check_circle, color: Colors.green, size: 32),
              title: Text('Aucun code défaut'),
              subtitle: Text('Le calculateur moteur ne signale aucun problème.'),
            ),
          ),
        for (final d in scan.dtcs) _DtcCard(reading: d, state: s, askAssistant: askAssistant),
      ],
    ];

    final right = <Widget>[
      if (scan?.mil != null)
        Card(
          child: ListTile(
            leading: Icon(Icons.engineering, color: scan!.mil!.milOn ? Colors.orange : Colors.green, size: 32),
            title: Text(scan.mil!.milOn ? 'Voyant moteur allumé' : 'Voyant moteur éteint'),
            subtitle: Text([
              '${scan.mil!.dtcCount} code(s) enregistré(s)',
              if (scan.kmSinceClear != null) '${scan.kmSinceClear} km depuis le dernier effacement',
              if (scan.kmWithMil != null && scan.kmWithMil! > 0) '${scan.kmWithMil} km voyant allumé',
            ].join('\n')),
          ),
        ),
      if (scan?.mil != null && scan!.mil!.monitors.isNotEmpty) _ReadinessCard(mil: scan.mil!),
      if (scan?.freezeFrame != null && scan!.freezeFrame!.values.isNotEmpty) _FreezeFrameCard(ff: scan.freezeFrame!),
      if (scan != null)
        for (final w in scan.warnings)
          Padding(padding: const EdgeInsets.only(top: 4), child: Text('ℹ️ $w', style: theme.textTheme.bodySmall)),
    ];

    return PageFrame(
      title: 'Codes défaut',
      subtitle: s.garage.selected == null ? null : s.vehicle.label,
      actions: actions,
      error: s.error,
      left: left,
      right: right,
      footer: 'Lecture et effacement par les commandes OBD standard : moteur et antipollution, toutes marques. '
          'Les prix sont des fourchettes indicatives (pièces en ligne, main-d\'œuvre à ${garageHourlyRate.round()} €/h), pas des devis.',
    );
  }
}

class _DtcCard extends StatelessWidget {
  const _DtcCard({required this.reading, required this.state, required this.askAssistant});
  final DtcReading reading;
  final AppState state;
  final void Function(String) askAssistant;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final info = DtcDatabase.instance.lookup(reading.code);
    final v = state.vehicle;
    final budget = budgetFor(info.parts, vehicle: v);
    final likely = budget.likely;
    final overall = budget.overall;
    final byProb = byProbability(info.parts, vehicle: v);
    final smart = smartOrder(info.parts, vehicle: v);
    final sameOrder = [for (final x in smart) x.rank].join(',') == [for (final x in byProb) x.rank].join(',');
    final statusColor = switch (reading.status) {
      DtcStatus.stored => Colors.orange,
      DtcStatus.pending => Colors.amber,
      DtcStatus.permanent => Colors.red,
    };
    return Card(
      margin: const EdgeInsets.only(bottom: 16),
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(info.phrase, style: theme.textTheme.titleMedium?.copyWith(height: 1.35)),
            const SizedBox(height: 10),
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
              const SizedBox(width: 10),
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
              if (!info.exact) const Chip(visualDensity: VisualDensity.compact, label: Text('Description approximative')),
            ]),
            if (info.parts.isNotEmpty) ...[
              const SizedBox(height: 12),
              Text('1. Par probabilité', style: theme.textTheme.titleSmall),
              const SizedBox(height: 6),
              Table(
                columnWidths: const {
                  0: FixedColumnWidth(28),
                  1: FlexColumnWidth(3),
                  2: FlexColumnWidth(1.4),
                  3: FlexColumnWidth(1.6),
                  4: IntrinsicColumnWidth(),
                },
                defaultVerticalAlignment: TableCellVerticalAlignment.middle,
                children: [
                  TableRow(children: [
                    const SizedBox(),
                    Text('Pièce ou vérification', style: theme.textTheme.labelSmall),
                    Text('Prix des pièces', style: theme.textTheme.labelSmall),
                    Text('Pénibilité', style: theme.textTheme.labelSmall),
                    const SizedBox(),
                  ]),
                  for (final st in byProb)
                    TableRow(children: [
                      Text('${st.rank}.', style: theme.textTheme.bodySmall),
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 4),
                        child: Text.rich(TextSpan(children: [
                          TextSpan(text: st.part),
                          TextSpan(text: '  ${st.likelihood.toLowerCase()}', style: theme.textTheme.bodySmall),
                        ])),
                      ),
                      Text(
                        st.estimate == null
                            ? '—'
                            : '${range(st.estimate!.min, st.estimate!.max)}${st.estimate!.unit.isEmpty ? '' : ' (${st.estimate!.unit})'}',
                        style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600),
                      ),
                      Tooltip(message: st.reason, child: PenibilityGauge(level: st.level)),
                      Wrap(children: [
                        for (final e in PartsSearch.links(st.part, v).entries)
                          TextButton(
                            style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
                            onPressed: () => launchUrl(e.value),
                            child: Text(e.key),
                          ),
                      ]),
                    ]),
                ],
              ),
              if (smart.length > 1) ...[
                const SizedBox(height: 14),
                Text('2. Par où commencer (probabilité, pénibilité et prix)', style: theme.textTheme.titleSmall),
                const SizedBox(height: 2),
                Text(
                  sameOrder
                      ? 'Même ordre : la cause la plus probable est aussi la plus simple à vérifier.'
                      : 'Vérifie d\'abord ce qui est rapide et pas cher avant d\'attaquer une grosse intervention.',
                  style: theme.textTheme.bodySmall,
                ),
                const SizedBox(height: 6),
                for (final (i, st) in smart.indexed)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      SizedBox(width: 28, child: Text('${i + 1}.', style: theme.textTheme.bodySmall)),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Wrap(spacing: 10, crossAxisAlignment: WrapCrossAlignment.center, children: [
                            Text(st.part, style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                            PenibilityGauge(level: st.level),
                            Text('${st.likelihood} (n°${st.rank})', style: theme.textTheme.bodySmall),
                          ]),
                          Text(st.reason, style: theme.textTheme.bodySmall),
                        ]),
                      ),
                    ]),
                  ),
              ],
              if (likely != null) ...[
                const SizedBox(height: 10),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.secondaryContainer,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('Budget estimé', style: theme.textTheme.labelLarge),
                    const SizedBox(height: 4),
                    Text('Si c\'est la cause n°1 (${likely.$1}) : '
                        '${range(likely.$2.min, likely.$2.max)} de pièces, '
                        'soit ${range(likely.$2.min + likely.$2.laborCost, likely.$2.max + likely.$2.laborCost)} au garage.'),
                    if (overall != null && budget.items.length > 1)
                      Text('Selon la pièce en cause : ${range(overall.min, overall.max)} de pièces, '
                          '${range(overall.min + overall.laborCost, overall.max + overall.laborCost)} au garage.'),
                  ]),
                ),
              ],
              if (state.garage.selected == null)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text('Ajoute ton véhicule dans Mon garage pour des recherches de pièces précises.',
                      style: theme.textTheme.bodySmall),
                ),
            ],
            const SizedBox(height: 12),
            Wrap(spacing: 8, runSpacing: 8, children: [
              FilledButton.icon(
                onPressed: () => openRepairHelp(context, state, reading.code),
                icon: const Icon(Icons.healing_outlined),
                label: const Text('Aide à la réparation'),
              ),
              OutlinedButton.icon(
                onPressed: () => askAssistant(
                    'J\'ai le code défaut ${reading.code} (${reading.status.label.toLowerCase()}, ${reading.ecu}). '
                    'Qu\'est-ce que ça veut dire sur ma voiture, que dois-je vérifier en premier et combien ça peut coûter ?'),
                icon: const Icon(Icons.smart_toy_outlined),
                label: const Text('Demander à l\'assistant'),
              ),
              OutlinedButton.icon(
                onPressed: state.garage.selected == null
                    ? null
                    : () async {
                        final job = Job(
                          vehicleId: state.vehicle.id,
                          title: 'Réparation ${reading.code} – ${info.title}',
                          dtcCodes: [reading.code],
                          partsReplaced: info.parts.isEmpty ? [] : [info.parts.first],
                        );
                        final saved = await showJobDialog(context, state, job);
                        if (saved != null) await state.saveJob(saved);
                      },
                icon: const Icon(Icons.build_outlined),
                label: const Text('Créer une intervention'),
              ),
            ]),
          ],
        ),
      ),
    );
  }
}

class _FreezeFrameCard extends StatelessWidget {
  const _FreezeFrameCard({required this.ff});
  final FreezeFrame ff;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      margin: const EdgeInsets.only(top: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Données figées${ff.dtc != null ? ' – défaut ${ff.dtc}' : ''}', style: theme.textTheme.titleMedium),
          const SizedBox(height: 4),
          Text('État du moteur enregistré au moment où le défaut est apparu.', style: theme.textTheme.bodySmall),
          const SizedBox(height: 8),
          for (final e in ff.values.entries)
            if (pidById[e.key] != null)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 3),
                child: Row(children: [
                  Expanded(child: Text(pidById[e.key]!.label)),
                  Text(pidById[e.key]!.format(e.value), style: const TextStyle(fontWeight: FontWeight.w600)),
                ]),
              ),
        ]),
      ),
    );
  }
}

class _ReadinessCard extends StatelessWidget {
  const _ReadinessCard({required this.mil});
  final MilStatus mil;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final ready = mil.readyForInspection;
    final inc = mil.incomplete.length;
    return Card(
      margin: const EdgeInsets.only(top: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Icon(ready ? Icons.verified : Icons.pending, color: ready ? Colors.green : Colors.orange),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                ready
                    ? 'Prêt pour le contrôle technique (antipollution)'
                    : mil.milOn
                        ? 'Contrôle technique : pas prêt, voyant moteur allumé'
                        : 'Contrôle technique : $inc test(s) antipollution non terminé(s)',
                style: theme.textTheme.titleMedium,
              ),
            ),
          ]),
          if (!ready && !mil.milOn)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                'Après un effacement des codes ou un débranchement de batterie, il faut rouler '
                'plusieurs jours (ville et route) pour que la voiture refasse ses tests.',
                style: theme.textTheme.bodySmall,
              ),
            ),
          const SizedBox(height: 8),
          for (final m in mil.monitors)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Row(children: [
                Icon(m.complete ? Icons.check : Icons.hourglass_empty,
                    size: 16, color: m.complete ? Colors.green : Colors.orange),
                const SizedBox(width: 8),
                Expanded(child: Text(m.name)),
              ]),
            ),
        ]),
      ),
    );
  }
}

/// Pénibilité en 5 clés à molette, avec son libellé.
class PenibilityGauge extends StatelessWidget {
  const PenibilityGauge({super.key, required this.level});
  final int level;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = switch (level) {
      <= 2 => Colors.green.shade600,
      3 => Colors.orange.shade700,
      _ => Colors.red.shade600,
    };
    return Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
      Row(mainAxisSize: MainAxisSize.min, children: [
        for (var i = 1; i <= 5; i++)
          Icon(Icons.build, size: 13, color: i <= level ? color : theme.colorScheme.outlineVariant),
      ]),
      Text(penibilityLabels[level], style: theme.textTheme.bodySmall?.copyWith(color: color)),
    ]);
  }
}

/// Version en ligne : codes encore présents d'après les diagnostics faits sur le PC.
List<Widget> _fromPc(BuildContext context, AppState s) {
  final theme = Theme.of(context);
  final v = s.garage.selected;
  final db = DtcDatabase.instance;
  final tracks = v == null
      ? const <CodeTrack>[]
      : s.history.tracks
          .where((t) => t.vehicleKey == HistoryEntry.keyFor(v))
          .where((t) => t.state == TrackState.active || t.state == TrackState.returned)
          .toList();
  return [
    const SizedBox(height: 8),
    Text('Codes lus sur le PC', style: theme.textTheme.titleLarge),
    const SizedBox(height: 8),
    if (tracks.isEmpty)
      Text('Aucun code défaut en cours pour ce véhicule. Les diagnostics faits avec le logiciel du PC apparaissent ici.',
          style: theme.textTheme.bodyLarge)
    else
      for (final t in tracks)
        Card(
          child: ListTile(
            leading: const Icon(Icons.warning_amber, color: Colors.orange),
            title: Text('${t.code} – ${db.lookup(t.code).phrase}'),
            subtitle: Text(db.lookup(t.code).title),
          ),
        ),
  ];
}
