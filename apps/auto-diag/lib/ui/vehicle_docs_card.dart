import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../data/cloud_sync.dart' show hubUrl;
import '../data/vehicle.dart';
import '../data/vehicle_docs.dart';

/// « Documents du véhicule » : carte grise, factures, contrôles techniques…
/// rangés dans les Documents de Nido (privés, 150 Mo par personne).
class VehicleDocsCard extends StatefulWidget {
  const VehicleDocsCard({super.key, required this.state, required this.vehicle});
  final AppState state;
  final Vehicle vehicle;

  @override
  State<VehicleDocsCard> createState() => _VehicleDocsCardState();
}

class _VehicleDocsCardState extends State<VehicleDocsCard> {
  List<VehicleDoc>? _docs;
  bool _busy = false;
  String? _error;

  VehicleDocs? get _api => widget.state.docs;

  @override
  void initState() {
    super.initState();
    _load();
  }

  /// Relit la liste sur le serveur (après chaque écriture aussi : le serveur a raison).
  Future<void> _load() async {
    final api = _api;
    if (api == null) return;
    try {
      final d = await api.list(widget.vehicle);
      if (mounted) setState(() => _docs = d);
    } catch (e) {
      if (mounted) setState(() => _error = 'Documents injoignables pour l\'instant (pas d\'internet ?).');
    }
  }

  Future<void> _run(Future<void> Function(VehicleDocs api) f) async {
    final api = _api;
    if (api == null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await f(api);
    } on DocsException catch (e) {
      _error = e.message;
    } catch (e) {
      _error = 'Opération impossible : $e';
    }
    await _load();
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _add() async {
    final f = await openFile(acceptedTypeGroups: const [
      XTypeGroup(
        label: 'Documents',
        extensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic'],
        mimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'],
        uniformTypeIdentifiers: ['com.adobe.pdf', 'public.image'],
      ),
    ]);
    if (f == null || !mounted) return;
    final choice = await showDialog<(String, String)>(context: context, builder: (_) => _KindDialog(fileName: f.name));
    if (choice == null) return;
    final bytes = await f.readAsBytes();
    await _run((api) => api.add(widget.vehicle, bytes: bytes, fileName: f.name, kind: choice.$1, title: choice.$2));
  }

  Future<void> _open(VehicleDoc d) => _run((api) async {
        await launchUrl(await api.link(d), mode: LaunchMode.externalApplication);
      });

  Future<void> _rename(VehicleDoc d) async {
    final c = TextEditingController(text: d.title);
    final t = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Renommer'),
        content: TextField(controller: c, autofocus: true, decoration: const InputDecoration(labelText: 'Titre')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Annuler')),
          FilledButton(onPressed: () => Navigator.pop(ctx, c.text), child: const Text('Enregistrer')),
        ],
      ),
    );
    c.dispose();
    if (t == null || t.trim().isEmpty) return;
    await _run((api) => api.rename(d, t.trim()));
  }

  Future<void> _trash(VehicleDoc d) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Mettre à la corbeille ?'),
        content: Text('« ${d.title} » part dans la corbeille de Nido. Tu peux l\'y récupérer pendant 30 jours (Nido › Documents).'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Annuler')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Corbeille')),
        ],
      ),
    );
    if (ok == true) await _run((api) => api.trash(d));
  }

  static IconData _icon(String kind) => switch (kind) {
        'carte-grise' => Icons.badge_outlined,
        'facture' => Icons.receipt_long_outlined,
        'controle-technique' => Icons.fact_check_outlined,
        'assurance' => Icons.shield_outlined,
        'entretien' => Icons.menu_book_outlined,
        'notice' => Icons.description_outlined,
        _ => Icons.insert_drive_file_outlined,
      };

  static String _size(int b) => b < 1024 * 1024 ? '${(b / 1024).ceil()} Ko' : '${(b / 1048576).toStringAsFixed(1)} Mo';

  static String _date(DateTime d) => '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final signedIn = widget.state.sync.signedIn;
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 12, 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Icon(Icons.folder_outlined, color: theme.colorScheme.primary),
            const SizedBox(width: 10),
            Expanded(child: Text('Documents du véhicule', style: theme.textTheme.titleMedium)),
            if (_busy) const Padding(padding: EdgeInsets.all(8), child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))),
            if (signedIn)
              FilledButton.tonalIcon(onPressed: _busy ? null : _add, icon: const Icon(Icons.upload_file), label: const Text('Ajouter')),
          ]),
          const SizedBox(height: 4),
          Text(
            signedIn
                ? 'Carte grise, factures, contrôles techniques, assurance… rangés dans tes Documents Nido, privés et lisibles sur tous tes appareils.'
                : 'Connecte-toi à Nido (Paramètres › Compte et synchro) pour ranger ici la carte grise, les factures et les contrôles techniques.',
            style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(_error!, style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.error)),
            ),
          if (signedIn) ...[
            const SizedBox(height: 8),
            if (_docs == null && _error == null)
              const Padding(padding: EdgeInsets.all(12), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
            else if (_docs != null && _docs!.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Text('Aucun document pour ce véhicule.', style: theme.textTheme.bodyMedium),
              )
            else
              for (final d in _docs ?? const <VehicleDoc>[])
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                  leading: CircleAvatar(
                    backgroundColor: theme.colorScheme.secondaryContainer,
                    child: Icon(_icon(d.kind), color: theme.colorScheme.onSecondaryContainer),
                  ),
                  title: Text(d.title, maxLines: 1, overflow: TextOverflow.ellipsis),
                  subtitle: Text('${docKindLabel(d.kind)} · ${_date(d.modified)} · ${_size(d.size)}'),
                  onTap: _busy ? null : () => _open(d),
                  trailing: PopupMenuButton<String>(
                    tooltip: 'Plus',
                    onSelected: (a) => switch (a) {
                      'open' => _open(d),
                      'rename' => _rename(d),
                      _ => _trash(d),
                    },
                    itemBuilder: (_) => const [
                      PopupMenuItem(value: 'open', child: ListTile(leading: Icon(Icons.open_in_new), title: Text('Ouvrir'))),
                      PopupMenuItem(value: 'rename', child: ListTile(leading: Icon(Icons.edit_outlined), title: Text('Renommer'))),
                      PopupMenuItem(value: 'trash', child: ListTile(leading: Icon(Icons.delete_outline), title: Text('Corbeille'))),
                    ],
                  ),
                ),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: () => launchUrl(Uri.parse('$hubUrl/#documents')),
                icon: const Icon(Icons.open_in_new, size: 18),
                label: const Text('Tous mes documents dans Nido'),
              ),
            ),
          ],
        ]),
      ),
    );
  }
}

/// Choix du genre de document et de son titre avant l'envoi.
class _KindDialog extends StatefulWidget {
  const _KindDialog({required this.fileName});
  final String fileName;

  @override
  State<_KindDialog> createState() => _KindDialogState();
}

class _KindDialogState extends State<_KindDialog> {
  String _kind = 'facture';
  late final TextEditingController _title = TextEditingController(text: _suggest('facture'));
  bool _edited = false;

  static String _suggest(String kind) {
    final n = DateTime.now();
    return '${docKindLabel(kind)} ${n.day.toString().padLeft(2, '0')}/${n.month.toString().padLeft(2, '0')}/${n.year}';
  }

  @override
  void dispose() {
    _title.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Ranger le document'),
        content: SizedBox(
          width: 420,
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(widget.fileName, style: Theme.of(context).textTheme.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis),
            const SizedBox(height: 12),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final (tag, label) in docKinds)
                ChoiceChip(
                  label: Text(label),
                  selected: _kind == tag,
                  onSelected: (_) => setState(() {
                    _kind = tag;
                    if (!_edited) _title.text = _suggest(tag);
                  }),
                ),
            ]),
            const SizedBox(height: 16),
            TextField(
              controller: _title,
              onChanged: (_) => _edited = true,
              decoration: const InputDecoration(labelText: 'Titre'),
            ),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Annuler')),
          FilledButton(onPressed: () => Navigator.pop(context, (_kind, _title.text)), child: const Text('Ranger')),
        ],
      );
}
