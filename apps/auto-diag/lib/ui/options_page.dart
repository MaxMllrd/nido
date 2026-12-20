import 'package:flutter/material.dart';

import '../app_state.dart';
import '../core/uds.dart';
import '../data/vag_options.dart';
import 'layout.dart';

String _date(DateTime d) =>
    '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year} ${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';

/// « Options et fonctions » : codage des calculateurs (avec sauvegarde,
/// annulation et retour à l'origine), valeurs des calculateurs et fonctions
/// spéciales. Ce sous-onglet n'apparaît que si la voiture le permet.
class OptionsPage extends StatefulWidget {
  const OptionsPage({super.key, required this.state});
  final AppState state;

  @override
  State<OptionsPage> createState() => _OptionsPageState();
}

class _OptionsPageState extends State<OptionsPage> {
  AppState get s => widget.state;

  void _snack(String? err, String ok) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err ?? ok)));
  }

  Future<bool> _confirm(String title, String text, String action) async =>
      await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(title),
          content: SizedBox(width: 520, child: Text(text)),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Annuler')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(action)),
          ],
        ),
      ) ??
      false;

  Future<void> _toggle(ModuleIdentity id, int byte, int bit, bool on, String label) async {
    final first = !s.codingRecord.hasBackup;
    final ok = await _confirm(
      '${on ? 'Activer' : 'Désactiver'} : $label',
      '${first ? 'C\'est ta première modification : une sauvegarde complète du codage de tous les calculateurs va être faite avant. '
          'Tu pourras toujours revenir à l\'origine.\n\n' : ''}'
          'Contact mis, moteur arrêté, batterie bien chargée. Ne débranche pas l\'adaptateur pendant l\'écriture.',
      'Écrire',
    );
    if (!ok) return;
    final err = await s.setCodingBit(id, byte, bit, on, label);
    _snack(err, 'Modification écrite et vérifiée.');
  }

  Future<void> _expert(bool v) async {
    if (v) {
      final ok = await _confirm(
        'Mode expert',
        'Le mode expert affiche chaque bit du codage avec un interrupteur, sans savoir à quoi il sert. '
            'Changer un bit au hasard peut désactiver une fonction (éclairage, confort, sécurité). '
            'Chaque modification est enregistrée et peut être annulée, et la sauvegarde d\'origine permet de tout remettre.',
        'J\'ai compris',
      );
      if (!ok) return;
    }
    s.setExpertMode(v);
  }

  Future<void> _readDid(ModuleIdentity id) async {
    final ctrl = TextEditingController();
    final did = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Lire une valeur – ${id.module.name}'),
        content: SizedBox(
          width: 420,
          child: TextField(
            controller: ctrl,
            autofocus: true,
            decoration: const InputDecoration(
              labelText: 'Identifiant (4 caractères hexadécimaux)',
              hintText: 'F40C',
              helperText: 'F400 à F4FF : mêmes valeurs que le service 01 (F40C = régime). Autres : propres au calculateur.',
              helperMaxLines: 3,
              border: OutlineInputBorder(),
            ),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Annuler')),
          FilledButton(onPressed: () => Navigator.pop(ctx, ctrl.text.trim().toUpperCase()), child: const Text('Lire')),
        ],
      ),
    );
    ctrl.dispose();
    if (did == null || !RegExp(r'^[0-9A-F]{4}$').hasMatch(did)) return;
    final r = await s.readModuleDid(id.module, did);
    if (!mounted) return;
    final data = r?.data;
    final ascii = data == null ? '' : String.fromCharCodes(data.where((c) => c >= 0x20 && c < 0x7F));
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Valeur $did'),
        content: SelectableText(data == null
            ? (r?.error ?? s.error ?? 'Lecture impossible.')
            : 'Octets : ${hexOf(data)}\nDécimal : ${data.join(' ')}${ascii.length >= 3 ? '\nTexte : $ascii' : ''}'),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Fermer'))],
      ),
    );
  }

  Widget _backupCard(ThemeData theme) {
    final r = s.codingRecord;
    final last = r.changes.isEmpty ? null : r.changes.last;
    return Section(
      title: 'Sauvegarde et retour en arrière',
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Icon(r.hasBackup ? Icons.verified_user : Icons.shield_outlined, color: r.hasBackup ? Colors.green.shade700 : null),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(r.hasBackup
                      ? 'Sauvegarde complète d\'origine faite le ${_date(r.originalAt!)} (${r.original.length} calculateurs).'
                      : 'Aucune modification pour l\'instant. La sauvegarde complète sera faite automatiquement avant la première.'),
                ),
              ]),
              const SizedBox(height: 12),
              Text(last == null ? 'Dernière modification : aucune' : 'Dernière modification : ${last.label} (${_date(last.at)})'),
              const SizedBox(height: 12),
              Wrap(spacing: 8, runSpacing: 8, children: [
                OutlinedButton.icon(
                  onPressed: s.busy || last == null
                      ? null
                      : () async {
                          if (!await _confirm('Annuler la dernière modification', 'Remettre « ${last.label} » comme avant ?', 'Annuler la modification')) return;
                          _snack(await s.undoLastCoding(), 'Dernière modification annulée.');
                        },
                  icon: const Icon(Icons.undo),
                  label: const Text('Annuler la dernière modification'),
                ),
                OutlinedButton.icon(
                  onPressed: s.busy || !r.hasBackup
                      ? null
                      : () async {
                          if (!await _confirm('Revenir à l\'origine',
                              'Tous les calculateurs modifiés vont retrouver leur codage d\'origine, sauvegardé le ${_date(r.originalAt!)}.', 'Tout remettre')) {
                            return;
                          }
                          _snack(await s.restoreOriginalCoding(), 'Codage d\'origine remis partout.');
                        },
                  icon: const Icon(Icons.restore),
                  label: const Text('Revenir à l\'origine'),
                ),
              ]),
              if (r.changes.length > 1) ...[
                const SizedBox(height: 12),
                ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  title: Text('Journal (${r.changes.length} modifications)'),
                  children: [
                    for (final c in r.changes.reversed.take(30))
                      ListTile(dense: true, title: Text(c.label), subtitle: Text('${_date(c.at)} · calculateur ${c.address}')),
                  ],
                ),
              ],
            ]),
          ),
        ),
      ],
    );
  }

  Widget _moduleCard(ThemeData theme, ModuleIdentity id) {
    final options = codingOptions.where((o) => o.appliesTo(id.module.address, id.partNumber) && (o.verified || s.expertMode)).toList();
    final orig = s.codingRecord.originalCoding(id.module.address);
    final c = id.coding;
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text('${id.module.address} – ${id.module.name}', style: theme.textTheme.titleMedium)),
            TextButton.icon(onPressed: s.busy ? null : () => _readDid(id), icon: const Icon(Icons.speed), label: const Text('Lire une valeur')),
          ]),
          Text(
            [
              if (id.partNumber != null) 'Référence ${id.partNumber}',
              if (id.software != null) 'logiciel ${id.software}',
              if (id.hardware != null) 'matériel ${id.hardware}',
              if (id.name != null) id.name!,
            ].join(' · '),
            style: theme.textTheme.bodySmall,
          ),
          if (c != null && c.isNotEmpty) ...[
            const SizedBox(height: 8),
            SelectableText('Codage : ${id.codingHex}', style: const TextStyle(fontFamily: 'monospace')),
            if (orig != null && orig != id.codingHex)
              Text('Modifié (origine : $orig)', style: TextStyle(color: Colors.orange.shade800)),
            const SizedBox(height: 8),
            if (options.isEmpty && !s.expertMode)
              Text('Aucune option vérifiée pour ce calculateur pour l\'instant.', style: theme.textTheme.bodyMedium)
            else
              for (final o in options)
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(o.name + (o.verified ? '' : ' (non vérifiée)')),
                  subtitle: o.description.isEmpty ? null : Text(o.description),
                  value: o.byte < c.length && c[o.byte] & (1 << o.bit) != 0,
                  onChanged: s.busy || o.byte >= c.length ? null : (v) => _toggle(id, o.byte, o.bit, v, o.name),
                ),
            if (s.expertMode) _bitGrid(theme, id, c),
          ] else
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text('Ce calculateur ne donne pas de codage.', style: theme.textTheme.bodySmall),
            ),
        ]),
      ),
    );
  }

  /// Mode expert : un interrupteur par bit.
  Widget _bitGrid(ThemeData theme, ModuleIdentity id, List<int> c) {
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      title: const Text('Tous les bits du codage'),
      children: [
        for (var byte = 0; byte < c.length; byte++)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Row(children: [
              SizedBox(width: 110, child: Text('Octet $byte (${c[byte].toRadixString(16).padLeft(2, '0').toUpperCase()})', style: const TextStyle(fontFamily: 'monospace'))),
              for (var bit = 7; bit >= 0; bit--)
                Expanded(
                  child: Column(children: [
                    Text('bit $bit', style: theme.textTheme.labelSmall),
                    Switch(
                      value: c[byte] & (1 << bit) != 0,
                      onChanged: s.busy ? null : (v) => _toggle(id, byte, bit, v, 'Calculateur ${id.module.address}, octet $byte bit $bit'),
                    ),
                  ]),
                ),
            ]),
          ),
      ],
    );
  }

  /// Mode simple : une liste d'options en clair, un interrupteur chacune.
  Widget _simple(ThemeData theme) {
    final rows = <(CodingOption, ModuleIdentity)>[
      for (final o in codingOptions.where((o) => o.verified))
        for (final id in s.identities)
          if (o.appliesTo(id.module.address, id.partNumber) && id.coding != null && o.byte < id.coding!.length) (o, id),
    ];
    final cats = <String>[for (final (o, _) in rows) o.category].toSet().toList();
    final r = s.codingRecord;
    final last = r.changes.isEmpty ? null : r.changes.last;
    return PageFrame(
      title: 'Options',
      subtitle: 'Active ou désactive les options cachées de ta voiture.',
      error: s.error,
      actions: Row(mainAxisSize: MainAxisSize.min, children: [
        const Text('Mode expert'),
        Switch(value: s.expertMode, onChanged: s.busy ? null : _expert),
      ]),
      left: [
        if (s.moduleProgress != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(s.moduleProgress!)),
        if (rows.isEmpty)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Text(s.identities.isEmpty
                  ? 'Lance « Scanner tous les calculateurs » dans l\'onglet Tous les calculateurs pour voir les options de ta voiture.'
                  : 'Aucune option connue pour les calculateurs de cette voiture pour l\'instant.'),
            ),
          ),
        for (final cat in cats)
          Section(title: cat, children: [
            Card(
              child: Column(children: [
                for (final (o, id) in rows.where((e) => e.$1.category == cat))
                  SwitchListTile(
                    contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 6),
                    title: Text(o.name, style: theme.textTheme.titleMedium),
                    subtitle: Text(o.description),
                    value: id.coding![o.byte] & (1 << o.bit) != 0,
                    onChanged: s.busy ? null : (v) => _toggle(id, o.byte, o.bit, v, o.name),
                  ),
              ]),
            ),
          ]),
      ],
      right: [
        Section(title: 'Retour en arrière', children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(r.hasBackup
                    ? 'Réglages d\'origine sauvegardés le ${_date(r.originalAt!)}.'
                    : 'Tes réglages d\'origine seront sauvegardés automatiquement avant la première modification.'),
                if (last != null) ...[
                  const SizedBox(height: 6),
                  Text('Dernière modification : ${last.label}', style: theme.textTheme.bodySmall),
                ],
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: s.busy || last == null
                      ? null
                      : () async {
                          if (!await _confirm('Annuler la dernière modification', 'Remettre « ${last.label} » comme avant ?', 'Annuler la modification')) return;
                          _snack(await s.undoLastCoding(), 'Dernière modification annulée.');
                        },
                  icon: const Icon(Icons.undo),
                  label: const Text('Annuler la dernière modification'),
                ),
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  onPressed: s.busy || !r.hasBackup
                      ? null
                      : () async {
                          if (!await _confirm('Revenir à l\'origine', 'Toutes les options vont retrouver leur réglage d\'origine.', 'Tout remettre')) return;
                          _snack(await s.restoreOriginalCoding(), 'Réglages d\'origine remis.');
                        },
                  icon: const Icon(Icons.restore),
                  label: const Text('Revenir à l\'origine'),
                ),
              ]),
            ),
          ),
        ]),
        Section(
          title: 'Pas encore possible',
          subtitle: 'Ces réglages dépendent de la version exacte de chaque calculateur et ne peuvent pas être écrits de façon sûre avec un ELM327.',
          children: [
            for (final n in adaptationOnlyOptions)
              Padding(padding: const EdgeInsets.symmetric(vertical: 3), child: Text('• $n', style: theme.textTheme.bodyMedium)),
          ],
        ),
        Text('Options relevées dans les listes de la communauté VAG. Si une option n\'a aucun effet sur ta voiture, remets-la comme avant.',
            style: theme.textTheme.bodySmall?.copyWith(fontStyle: FontStyle.italic)),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (!s.expertMode) return _simple(theme);
    final codable = s.identities.where((i) => i.coding != null && i.coding!.isNotEmpty).toList();
    final others = s.identities.where((i) => i.coding == null || i.coding!.isEmpty).toList();
    final functions = specialFunctions.where((f) => f.verified || s.expertMode).toList();
    return PageFrame(
      title: 'Options – mode expert',
      subtitle: 'Codage brut des calculateurs, avec sauvegarde d\'origine, annulation et retour en arrière.',
      error: s.error,
      actions: Row(mainAxisSize: MainAxisSize.min, children: [
        const Text('Mode expert'),
        Switch(value: s.expertMode, onChanged: s.busy ? null : _expert),
        const SizedBox(width: 8),
        FilledButton.tonalIcon(
          onPressed: s.busy ? null : s.readIdentities,
          icon: s.busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.refresh),
          label: const Text('Relire les calculateurs'),
        ),
      ]),
      left: [
        if (s.moduleProgress != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(s.moduleProgress!)),
        Section(
          title: 'Options des calculateurs',
          subtitle: 'Un interrupteur par option. Chaque écriture est relue pour vérification.',
          children: [
            for (final id in codable) _moduleCard(theme, id),
            if (others.isNotEmpty)
              Text('Sans codage : ${others.map((i) => i.module.name).join(', ')}.', style: theme.textTheme.bodySmall),
          ],
        ),
      ],
      right: [
        _backupCard(theme),
        Section(
          title: 'Fonctions spéciales',
          children: [
            for (final f in functions)
              ListTile(contentPadding: EdgeInsets.zero, title: Text(f.name), subtitle: Text(f.description)),
            for (final (name, desc) in plannedFunctions)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.schedule),
                title: Text(name),
                subtitle: Text('$desc\nDisponible dès que les adresses seront confirmées sur une vraie voiture.'),
                isThreeLine: true,
              ),
          ],
        ),
      ],
    );
  }
}
