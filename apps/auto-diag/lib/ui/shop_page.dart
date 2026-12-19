import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../data/dtc_database.dart';
import '../data/history.dart';
import '../data/maintenance.dart';
import '../data/parts_search.dart';
import '../data/pricing.dart';
import '../data/shopping.dart';
import '../data/troubleshoot.dart';
import 'codes_page.dart' show PenibilityGauge;
import 'layout.dart';

/// Boutique : choisir les codes défaut à résoudre, cocher les pièces, puis
/// ouvrir les recherches Autodoc déjà filtrées pour le véhicule.
class ShopPage extends StatefulWidget {
  const ShopPage({super.key, required this.state});
  final AppState state;

  @override
  State<ShopPage> createState() => _ShopPageState();
}

class _ShopPageState extends State<ShopPage> {
  final _code = TextEditingController();

  AppState get s => widget.state;

  @override
  void initState() {
    super.initState();
    // Au premier passage, on coche tous les codes actifs avec leur pièce n°1.
    if (s.shop.isEmpty) {
      for (final c in _activeCodes()) {
        s.shop[c] = defaultPartsFor(c, vehicle: s.vehicle);
      }
    }
  }

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  List<String> _activeCodes() {
    final v = s.garage.selected;
    final codes = <String>{
      ...?s.scan?.dtcs.map((d) => d.code),
      if (v != null)
        for (final t in s.history.tracks)
          if (t.vehicleKey == HistoryEntry.keyFor(v) && (t.state == TrackState.active || t.state == TrackState.returned)) t.code,
    };
    return codes.toList()..sort();
  }

  void _addCode() {
    final c = _code.text.trim().toUpperCase();
    if (!RegExp(r'^[PCBU][0-9A-F]{4}$').hasMatch(c)) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Code attendu sous la forme P0301.')));
      return;
    }
    setState(() {
      s.shop.putIfAbsent(c, () => defaultPartsFor(c, vehicle: s.vehicle));
      _code.clear();
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final v = s.vehicle;
    final db = DtcDatabase.instance;
    final codes = {..._activeCodes(), ...s.shop.keys}.toList()..sort();
    final selected = {for (final e in s.shop.entries) if (e.value.isNotEmpty) e.key: e.value};
    final items = buildShoppingList(selected, vehicle: v);
    final (min, max) = shoppingTotal(items);

    final left = <Widget>[
      Section(
        title: 'Codes défaut à résoudre',
        subtitle: 'Coche les codes, puis les pièces à acheter. La pièce « par où commencer » est cochée d\'office.',
        children: [
          if (codes.isEmpty)
            const Text('Aucun code défaut actif. Lis les codes dans Diagnostic, ou ajoute un code ci-dessous.'),
          for (final c in codes) _codeCard(c, db, theme),
          const SizedBox(height: 8),
          Row(children: [
            SizedBox(
              width: 220,
              child: TextField(
                controller: _code,
                onSubmitted: (_) => _addCode(),
                decoration: const InputDecoration(labelText: 'Ajouter un code', hintText: 'P0299', border: OutlineInputBorder(), isDense: true),
              ),
            ),
            const SizedBox(width: 8),
            OutlinedButton.icon(onPressed: _addCode, icon: const Icon(Icons.add), label: const Text('Ajouter')),
          ]),
        ],
      ),
    ];

    final right = <Widget>[
      Section(
        title: 'Panier (${items.length} pièce${items.length > 1 ? 's' : ''})',
        children: [
          if (items.isEmpty)
            const Text('Coche des pièces à gauche pour remplir la liste.')
          else ...[
            for (final i in items)
              Card(
                child: ListTile(
                  title: Text(i.part),
                  subtitle: Text([
                    'Pour ${i.codes.join(', ')}',
                    if (i.estimate != null) range(i.estimate!.min, i.estimate!.max),
                  ].join(' · ')),
                  trailing: FilledButton.tonal(
                    onPressed: () => launchUrl(PartsSearch.autodoc(i.part, v)),
                    child: const Text('Autodoc'),
                  ),
                ),
              ),
            const SizedBox(height: 8),
            if (max > 0)
              Text('Total estimé des pièces : ${range(min, max)}', style: theme.textTheme.titleMedium),
            const SizedBox(height: 12),
            Wrap(spacing: 8, runSpacing: 8, children: [
              FilledButton.icon(
                onPressed: () async {
                  for (final i in items) {
                    await launchUrl(PartsSearch.autodoc(i.part, v));
                  }
                },
                icon: const Icon(Icons.open_in_new),
                label: const Text('Tout ouvrir sur Autodoc'),
              ),
              OutlinedButton.icon(
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: shoppingText(items, v)));
                  if (context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Liste copiée')));
                  }
                },
                icon: const Icon(Icons.copy),
                label: const Text('Copier la liste'),
              ),
              OutlinedButton.icon(
                onPressed: s.garage.selected == null
                    ? null
                    : () async {
                        await s.saveJob(Job(
                          vehicleId: v.id,
                          title: 'Réparation ${selected.keys.join(', ')}',
                          dtcCodes: selected.keys.toList(),
                          partsReplaced: [for (final i in items) i.part],
                          cost: max > 0 ? ((min + max) / 2).roundToDouble() : null,
                        ));
                        if (context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(content: Text('Intervention ajoutée dans Travaux (à faire)')));
                        }
                      },
                icon: const Icon(Icons.build),
                label: const Text('Planifier dans Travaux'),
              ),
            ]),
          ],
          const SizedBox(height: 16),
          Text(
            'Autodoc ne permet pas à un logiciel de remplir le panier à ta place : chaque bouton ouvre la recherche '
            'déjà filtrée pour ton véhicule, tu ajoutes la bonne référence au panier en un clic. '
            'Vérifie la compatibilité avec ta plaque ou ton VIN sur le site.',
            style: theme.textTheme.bodySmall,
          ),
        ],
      ),
    ];

    return PageFrame(title: 'Boutique', subtitle: v.label, left: left, right: right);
  }

  Widget _codeCard(String code, DtcDatabase db, ThemeData theme) {
    final info = db.lookup(code);
    final chosen = s.shop[code];
    final on = chosen != null && chosen.isNotEmpty;
    final steps = smartOrder(info.parts, vehicle: s.vehicle);
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(8, 4, 16, 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          CheckboxListTile(
            value: on,
            onChanged: (val) => setState(() {
              s.shop[code] = val == true ? defaultPartsFor(code, vehicle: s.vehicle) : <String>{};
            }),
            controlAffinity: ListTileControlAffinity.leading,
            title: Text('$code – ${info.title}', style: theme.textTheme.titleSmall),
            subtitle: Text(info.phrase),
            contentPadding: EdgeInsets.zero,
          ),
          if (on)
            Padding(
              padding: const EdgeInsets.only(left: 48),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Pièces, dans l\'ordre « par où commencer » :', style: theme.textTheme.labelMedium),
                for (final (i, st) in steps.indexed)
                  CheckboxListTile(
                    dense: true,
                    value: chosen.contains(st.part),
                    onChanged: (val) => setState(() => val == true ? chosen.add(st.part) : chosen.remove(st.part)),
                    controlAffinity: ListTileControlAffinity.leading,
                    contentPadding: EdgeInsets.zero,
                    title: Text('${i + 1}. ${st.part}'),
                    subtitle: Wrap(spacing: 10, crossAxisAlignment: WrapCrossAlignment.center, children: [
                      if (st.estimate != null) Text(range(st.estimate!.min, st.estimate!.max)),
                      PenibilityGauge(level: st.level),
                      Text(st.likelihood),
                    ]),
                  ),
              ]),
            ),
        ]),
      ),
    );
  }
}
