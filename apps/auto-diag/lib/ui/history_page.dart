import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../data/dtc_database.dart';
import '../data/history.dart';
import '../data/pdf_report.dart';

class HistoryPage extends StatefulWidget {
  const HistoryPage({super.key, required this.state});
  final AppState state;

  @override
  State<HistoryPage> createState() => _HistoryPageState();
}

class _HistoryPageState extends State<HistoryPage> {
  String? _vehicleKey;

  @override
  Widget build(BuildContext context) {
    final store = widget.state.history;
    final theme = Theme.of(context);
    final vehicles = store.vehicles;
    final key = _vehicleKey != null && vehicles.containsKey(_vehicleKey) ? _vehicleKey : null;
    final list = store.entries.where((e) => key == null || e.vehicleKey == key).toList();
    final db = DtcDatabase.instance;

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Row(children: [
          Expanded(
            child: DropdownButtonFormField<String?>(
              initialValue: key,
              decoration: const InputDecoration(labelText: 'Véhicule', border: OutlineInputBorder()),
              items: [
                const DropdownMenuItem(value: null, child: Text('Tous les véhicules')),
                for (final v in vehicles.entries) DropdownMenuItem(value: v.key, child: Text(v.value)),
              ],
              onChanged: (v) => setState(() => _vehicleKey = v),
            ),
          ),
          const SizedBox(width: 12),
          FilledButton.icon(
            onPressed: list.isEmpty
                ? null
                : () async {
                    final path = await exportPdf(list,
                        title: key == null ? 'Historique des diagnostics' : 'Historique – ${vehicles[key]}');
                    if (path.isNotEmpty) await launchUrl(Uri.file(path));
                  },
            icon: const Icon(Icons.picture_as_pdf),
            label: const Text('Exporter en PDF'),
          ),
        ]),
        const SizedBox(height: 8),
        if (!AppState.online) Row(children: [
          Expanded(
            child: Text(
              'Tout est sauvegardé automatiquement dans Documents\\AutoDiag : '
              '${HistoryStore.jsonName}, ${HistoryStore.csvName} (journal complet) et '
              '${HistoryStore.tracksName} (suivi par code), lisibles dans Excel.',
              style: theme.textTheme.bodySmall,
            ),
          ),
          TextButton.icon(
            onPressed: () async => launchUrl(Uri.file((await store.folder()).path)),
            icon: const Icon(Icons.folder_open),
            label: const Text('Ouvrir le dossier'),
          ),
        ]),
        if (store.lastSaveError != null)
          Card(
            color: theme.colorScheme.errorContainer,
            child: Padding(padding: const EdgeInsets.all(12), child: Text(store.lastSaveError!)),
          ),
        const SizedBox(height: 16),
        if (list.isNotEmpty) _TracksTable(tracks: buildCodeTracks(list), showVehicle: key == null),
        const SizedBox(height: 16),
        if (list.isNotEmpty) Text('Diagnostics', style: theme.textTheme.titleMedium),
        if (list.isEmpty)
          const Padding(
            padding: EdgeInsets.all(24),
            child: Text('Aucun diagnostic enregistré. Chaque lecture des codes est ajoutée ici automatiquement.'),
          ),
        for (final e in list)
          Card(
            child: ExpansionTile(
              leading: Icon(
                e.cleared ? Icons.delete_sweep : (e.codes.isEmpty ? Icons.check_circle : Icons.warning_amber),
                color: e.cleared ? Colors.blueGrey : (e.codes.isEmpty ? Colors.green : Colors.orange),
              ),
              title: Text('${e.cleared ? 'Effacement' : 'Diagnostic'} du ${formatDate(e.date)}'),
              subtitle: Text([
                e.vehicleLabel,
                '${e.codes.length} code(s)',
                'voyant ${e.milOn ? 'allumé' : 'éteint'}',
                if (e.kmSinceClear != null) '${e.kmSinceClear} km depuis effacement',
              ].join(' · ')),
              childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
              expandedCrossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final c in e.codes)
                  ListTile(
                    dense: true,
                    title: Text(db.lookup(c[0]).phrase),
                    subtitle: Text('${c[0]} – ${db.lookup(c[0]).title}\n${c[1]} · ${c.length > 2 ? c[2] : ''}'),
                  ),
                if (e.freezeFrame.isNotEmpty)
                  Text('Données figées : ${e.freezeFrame.entries.map((f) => '${f.key} ${f.value}').join(' · ')}',
                      style: theme.textTheme.bodySmall),
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton.icon(
                    onPressed: () async {
                      await store.remove(e);
                      setState(() {});
                    },
                    icon: const Icon(Icons.delete_outline),
                    label: const Text('Supprimer'),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

class _TracksTable extends StatelessWidget {
  const _TracksTable({required this.tracks, required this.showVehicle});
  final List<CodeTrack> tracks;
  final bool showVehicle;

  Color _color(TrackState s) => switch (s) {
        TrackState.active => Colors.orange,
        TrackState.returned => Colors.red,
        TrackState.cleared => Colors.blueGrey,
        TrackState.gone => Colors.green,
      };

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (tracks.isEmpty) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Suivi des codes', style: theme.textTheme.titleMedium),
      const SizedBox(height: 8),
      Card(
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: DataTable(
            columnSpacing: 20,
            columns: [
              if (showVehicle) const DataColumn(label: Text('Véhicule')),
              const DataColumn(label: Text('Code')),
              const DataColumn(label: Text('Situation')),
              const DataColumn(label: Text('Dernier état')),
              const DataColumn(label: Text('Vu la 1re fois')),
              const DataColumn(label: Text('Vu la dernière fois')),
              const DataColumn(label: Text('Lectures'), numeric: true),
              const DataColumn(label: Text('Effacé le')),
              const DataColumn(label: Text('Revenu')),
            ],
            rows: [
              for (final t in tracks)
                DataRow(cells: [
                  if (showVehicle) DataCell(Text(t.vehicleLabel)),
                  DataCell(Tooltip(
                    message: DtcDatabase.instance.lookup(t.code).phrase,
                    child: Text(t.code, style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.bold)),
                  )),
                  DataCell(Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(Icons.circle, size: 10, color: _color(t.state)),
                    const SizedBox(width: 6),
                    Text(t.state.label),
                  ])),
                  DataCell(Text(t.lastStatus)),
                  DataCell(Text(t.firstSeen == null ? '' : formatDate(t.firstSeen!))),
                  DataCell(Text(t.lastSeen == null ? '' : formatDate(t.lastSeen!))),
                  DataCell(Text('${t.timesSeen}')),
                  DataCell(Text(t.clearedOn.isEmpty ? 'Non' : t.clearedOn.map(formatDate).join('\n'))),
                  DataCell(Text(t.timesReturned == 0 ? 'Non' : '${t.timesReturned} fois')),
                ]),
            ],
          ),
        ),
      ),
    ]);
  }
}
