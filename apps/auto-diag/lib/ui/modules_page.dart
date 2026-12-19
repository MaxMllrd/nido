import 'package:flutter/material.dart';

import '../app_state.dart';
import '../core/uds.dart';
import '../data/dtc_database.dart';
import 'layout.dart';

/// Tous les calculateurs : scan et codes constructeur (ABS, airbag, boîte…).
class ModulesPage extends StatelessWidget {
  const ModulesPage({super.key, required this.state, required this.goToConnection, required this.askAssistant});
  final AppState state;
  final VoidCallback goToConnection;
  final void Function(String) askAssistant;

  static String describe(UdsDtc d) {
    final known = udsCodeNames[d.base];
    if (known != null) return known;
    final info = DtcDatabase.instance.lookup(d.base);
    return info.exact ? info.title : 'Code constructeur (pas encore traduit)';
  }

  Future<void> _clear(BuildContext context, ModuleScan scan) async {
    final m = scan.module;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Effacer les codes : ${m.name} ?'),
        content: SizedBox(
          width: 560,
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Efface seulement si la panne est réparée : un défaut toujours présent revient aussitôt. '
                'Note les codes avant (ils restent dans cette page jusqu\'au prochain scan).'),
            if (m.sensitive) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(12),
                color: Theme.of(ctx).colorScheme.errorContainer,
                child: const Text(
                  'Airbag : l\'effacement en lui-même est sans danger, mais le témoin restera allumé si le défaut est réel, '
                  'et ton airbag peut alors ne pas fonctionner en cas de choc. Ne débranche jamais un connecteur d\'airbag contact mis, '
                  'ne mesure jamais un allumeur au multimètre. Les données de collision ne s\'effacent pas : le calculateur doit être remplacé ou réinitialisé par un spécialiste.',
                ),
              ),
            ],
            const SizedBox(height: 12),
            const Text('Contact mis, moteur coupé.'),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Annuler')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Effacer')),
        ],
      ),
    );
    if (ok != true) return;
    final msg = await state.clearModuleCodes(m);
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg ?? 'Codes effacés : ${m.name}.')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = state;
    final theme = Theme.of(context);
    final v = s.vehicle;
    final modules = modulesForMake(v.make);
    final connected = s.conn == ConnState.connected;
    final present = s.moduleScans.where((x) => x.present).toList();
    final absent = s.moduleScans.where((x) => !x.present).toList();
    final totalCodes = present.fold<int>(0, (a, x) => a + x.dtcs.length);

    final actions = Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
      if (!connected)
        FilledButton.icon(onPressed: goToConnection, icon: const Icon(Icons.link), label: const Text('Se connecter d\'abord'))
      else
        FilledButton.icon(
          onPressed: s.busy || modules == null ? null : s.scanModules,
          icon: s.busy
              ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.radar),
          label: const Text('Scanner tous les calculateurs'),
        ),
      if (s.moduleProgress != null) Text(s.moduleProgress!),
    ]);

    final left = <Widget>[
      if (modules == null)
        Card(
          color: theme.colorScheme.tertiaryContainer,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Text(
              v.make.isEmpty
                  ? 'Renseigne la marque du véhicule dans Mon garage.'
                  : 'Le diagnostic constructeur est pour l\'instant disponible pour Seat, Cupra, Volkswagen, Skoda et Audi. '
                      '« ${v.make} » viendra plus tard.',
            ),
          ),
        ),
      if (s.moduleScans.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(bottom: 16),
          child: Text(
            '${present.length} calculateur(s) trouvé(s), $totalCodes code(s) défaut.',
            style: theme.textTheme.titleMedium,
          ),
        ),
      for (final x in present) _ModuleCard(scan: x, onClear: () => _clear(context, x), askAssistant: askAssistant, busy: s.busy),
      if (absent.isNotEmpty)
        Text('Sans réponse (absents ou non joignables) : ${absent.map((x) => '${x.module.address} ${x.module.name}').join(', ')}.',
            style: theme.textTheme.bodySmall),
    ];

    final right = <Widget>[
      Section(title: 'Comment ça marche', children: [
        const Text(
          'Le logiciel interroge un à un les calculateurs de la voiture (ABS, airbag, boîte, climatisation, tableau de bord…) '
          'et lit leurs codes défaut, avec le type de défaut et s\'il est actif ou seulement mémorisé.',
        ),
        const SizedBox(height: 8),
        Text(
          'Compatible : Seat, Cupra, VW, Skoda, Audi récentes (environ 2012 et après, plateformes MQB et suivantes). '
          'Les modèles plus anciens utilisent un protocole qu\'un ELM327 ne sait pas parler.',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 8),
        Text(
          'Il faut un vrai ELM327 ou une bonne copie (v1.4b ou plus récente) : les copies les plus limitées refusent de parler aux autres calculateurs, le logiciel te le dira.',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: 8),
        Text('Les libellés des codes constructeur sont encore partiels : le code complet s\'affiche toujours, tu peux le demander à l\'assistant.',
            style: theme.textTheme.bodySmall),
      ]),
    ];

    return PageFrame(
      title: 'Tous les calculateurs',
      subtitle: v.label,
      actions: actions,
      error: s.error,
      left: left,
      right: right,
    );
  }
}

class _ModuleCard extends StatelessWidget {
  const _ModuleCard({required this.scan, required this.onClear, required this.askAssistant, required this.busy});
  final ModuleScan scan;
  final VoidCallback onClear;
  final void Function(String) askAssistant;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final m = scan.module;
    final has = scan.dtcs.isNotEmpty;
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Icon(has ? Icons.warning_amber : Icons.check_circle, color: has ? Colors.orange.shade700 : Colors.green.shade600),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${m.address} – ${m.name}', style: theme.textTheme.titleMedium),
                if (scan.partNumber != null && scan.partNumber!.isNotEmpty)
                  Text('Référence ${scan.partNumber}', style: theme.textTheme.bodySmall),
              ]),
            ),
            Text(has ? '${scan.dtcs.length} code(s)' : 'Aucun code', style: theme.textTheme.labelLarge),
          ]),
          if (scan.error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(scan.error!, style: TextStyle(color: theme.colorScheme.error))),
          for (final d in scan.dtcs)
            Padding(
              padding: const EdgeInsets.only(top: 10, left: 36),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Wrap(spacing: 10, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(color: theme.colorScheme.primaryContainer, borderRadius: BorderRadius.circular(6)),
                    child: SelectableText(d.code, style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.bold)),
                  ),
                  Chip(
                    visualDensity: VisualDensity.compact,
                    avatar: Icon(Icons.circle, size: 10, color: d.active ? Colors.red : Colors.orange),
                    label: Text(d.statusLabel),
                  ),
                  if (d.warningLamp) const Chip(visualDensity: VisualDensity.compact, label: Text('Témoin allumé')),
                ]),
                const SizedBox(height: 4),
                Text('${ModulesPage.describe(d)} : ${d.faultType}.', style: theme.textTheme.bodyLarge),
              ]),
            ),
          const SizedBox(height: 12),
          Wrap(spacing: 8, children: [
            if (has)
              OutlinedButton.icon(
                onPressed: busy ? null : onClear,
                icon: const Icon(Icons.delete_sweep),
                label: const Text('Effacer les codes de ce calculateur'),
              ),
            if (has)
              OutlinedButton.icon(
                onPressed: () => askAssistant(
                  'Calculateur ${m.address} ${m.name} : codes ${scan.dtcs.map((d) => '${d.code} (${ModulesPage.describe(d)}, ${d.faultType}, ${d.statusLabel.toLowerCase()})').join(' ; ')}. '
                  'Qu\'est-ce que ça veut dire, que dois-je vérifier en premier et combien ça peut coûter ?',
                ),
                icon: const Icon(Icons.smart_toy),
                label: const Text('Demander à l\'assistant'),
              ),
          ]),
        ]),
      ),
    );
  }
}
