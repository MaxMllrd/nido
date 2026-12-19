import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../data/dtc_database.dart';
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
                    await launchUrl(Uri.file(path));
                  },
            icon: const Icon(Icons.picture_as_pdf),
            label: const Text('Exporter en PDF'),
          ),
        ]),
        const SizedBox(height: 16),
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
              subtitle: Text('${e.vehicleLabel} · ${e.codes.length} code(s)'),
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
