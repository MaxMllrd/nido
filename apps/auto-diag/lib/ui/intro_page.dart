import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../data/catalog.dart';
import '../data/intro_guide.dart';
import 'layout.dart';

/// Introduction : ce qu'il faut acheter pour commencer selon le véhicule
/// (type, marque, modèle, année), puis une série de petits tutos.
class IntroPage extends StatefulWidget {
  const IntroPage({super.key, required this.state});
  final AppState state;

  @override
  State<IntroPage> createState() => _IntroPageState();
}

class _IntroPageState extends State<IntroPage> {
  final _make = TextEditingController();
  final _model = TextEditingController();
  final _year = TextEditingController();
  bool _moto = false;
  String _fuel = '';

  static const _fuels = ['', 'Essence', 'Diesel', 'Hybride essence', 'Hybride diesel', 'GPL', 'Électrique'];

  @override
  void initState() {
    super.initState();
    _fromGarage();
  }

  /// Reprend le véhicule choisi dans « Mon garage ».
  void _fromGarage() {
    final v = widget.state.garage.selected;
    _make.text = v?.make ?? '';
    _model.text = v?.model ?? '';
    _year.text = v == null ? '' : (v.year.isNotEmpty ? v.year : v.firstRegistration);
    _moto = v?.isMoto ?? false;
    _fuel = _fuels.contains(v?.fuel) ? v!.fuel : '';
  }

  @override
  void dispose() {
    _make.dispose();
    _model.dispose();
    _year.dispose();
    for (final f in _focus.values) {
      f.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final advice = adviceFor(moto: _moto, make: _make.text, model: _model.text, year: _year.text, fuel: _fuel);
    final hasGarage = widget.state.garage.selected != null;

    final left = <Widget>[
      Section(
        title: 'Ton véhicule',
        subtitle: 'Les conseils s\'adaptent au type, à la marque, au modèle et à l\'année.',
        trailing: hasGarage
            ? TextButton.icon(
                onPressed: () => setState(_fromGarage),
                icon: const Icon(Icons.garage),
                label: const Text('Mon véhicule'),
              )
            : null,
        children: [
          SegmentedButton<bool>(
            segments: const [
              ButtonSegment(value: false, icon: Icon(Icons.directions_car), label: Text('Voiture')),
              ButtonSegment(value: true, icon: Icon(Icons.two_wheeler), label: Text('Moto ou scooter')),
            ],
            selected: {_moto},
            onSelectionChanged: (s) => setState(() => _moto = s.first),
          ),
          const SizedBox(height: 12),
          Wrap(spacing: 12, runSpacing: 12, children: [
            SizedBox(width: 220, child: _auto(_make, 'Marque', (q) => matchMakes(q, moto: _moto))),
            SizedBox(
              width: 220,
              child: _auto(_model, 'Modèle', (q) {
                final t = q.toLowerCase().trim();
                final models = modelsFor(_make.text, moto: _moto);
                return t.isEmpty ? models : models.where((m) => m.toLowerCase().contains(t));
              }),
            ),
            SizedBox(
              width: 120,
              child: TextField(
                controller: _year,
                keyboardType: TextInputType.number,
                onChanged: (_) => setState(() {}),
                decoration: const InputDecoration(labelText: 'Année', hintText: '2012', border: OutlineInputBorder()),
              ),
            ),
            if (!_moto)
              SizedBox(
                width: 200,
                child: DropdownButtonFormField<String>(
                  key: ValueKey('fuel$_fuel'),
                  isExpanded: true,
                  initialValue: _fuel,
                  decoration: const InputDecoration(labelText: 'Énergie', border: OutlineInputBorder()),
                  items: [for (final f in _fuels) DropdownMenuItem(value: f, child: Text(f.isEmpty ? '—' : f))],
                  onChanged: (f) => setState(() => _fuel = f ?? ''),
                ),
              ),
          ]),
          const SizedBox(height: 16),
          _verdict(theme, advice),
        ],
      ),
      Section(
        title: 'Ce qu\'il faut acheter',
        subtitle: 'Les boutons ouvrent une recherche Amazon. Choisis un produit avec le badge « Choix d\'Amazon » '
            'et une note d\'au moins 4 étoiles, et vérifie dans les avis qu\'il convient à ton modèle.',
        children: [
          for (final p in BuyPriority.values)
            if (advice.byPriority(p).isNotEmpty) ...[
              Padding(
                padding: const EdgeInsets.only(top: 8, bottom: 4),
                child: Text(p.label, style: theme.textTheme.titleMedium),
              ),
              for (final i in advice.byPriority(p)) _buyCard(theme, i),
            ],
        ],
      ),
    ];

    final list = tutosFor(moto: _moto);
    final right = <Widget>[
      Section(
        title: 'Petits tutos',
        subtitle: '${list.length} fiches de quelques minutes pour bien démarrer.',
        children: [for (final (n, t) in list.indexed) _tutoCard(theme, n + 1, t)],
      ),
    ];

    return PageFrame(
      title: 'Introduction',
      subtitle: _moto ? 'Bien démarrer avec ta moto' : 'Bien démarrer avec ta voiture',
      left: left,
      right: right,
      footer: 'Prix indicatifs. dIAg ne touche aucune commission sur ces liens et ne peut pas vérifier lui-même '
          'les badges ni les notes Amazon, qui changent souvent.',
    );
  }

  Widget _verdict(ThemeData theme, IntroAdvice a) {
    final cs = theme.colorScheme;
    final (icon, bg, fg) = switch (a.support) {
      ObdSupport.yes => (Icons.check_circle, cs.primaryContainer, cs.onPrimaryContainer),
      ObdSupport.partial => (Icons.info, cs.tertiaryContainer, cs.onTertiaryContainer),
      ObdSupport.no => (Icons.block, cs.errorContainer, cs.onErrorContainer),
      ObdSupport.unknown => (Icons.help, cs.surfaceContainerHighest, cs.onSurface),
    };
    return Card(
      color: bg,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, color: fg),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(a.support.label, style: theme.textTheme.labelLarge?.copyWith(color: fg)),
              const SizedBox(height: 2),
              Text(a.verdict, style: theme.textTheme.titleSmall?.copyWith(color: fg)),
              for (final d in a.details)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(d, style: theme.textTheme.bodyMedium?.copyWith(color: fg)),
                ),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _buyCard(ThemeData theme, BuyItem i) => Card(
        margin: const EdgeInsets.only(bottom: 8),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(i.title, style: theme.textTheme.titleSmall)),
              const SizedBox(width: 8),
              Text(i.price, style: theme.textTheme.labelLarge?.copyWith(color: theme.colorScheme.primary)),
            ]),
            const SizedBox(height: 4),
            Text(i.why),
            if (i.tip != null) ...[
              const SizedBox(height: 4),
              Text(i.tip!, style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
            ],
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: () => launchUrl(i.amazon),
              icon: const Icon(Icons.shopping_cart_outlined),
              label: const Text('Chercher sur Amazon'),
            ),
          ]),
        ),
      );

  Widget _tutoCard(ThemeData theme, int n, Tuto t) => Card(
        margin: const EdgeInsets.only(bottom: 8),
        clipBehavior: Clip.antiAlias,
        child: ExpansionTile(
          leading: CircleAvatar(radius: 14, child: Text('$n', style: theme.textTheme.labelMedium)),
          title: Text(t.title),
          subtitle: Text([
            '${t.minutes} min',
            if (t.tools.isNotEmpty) t.tools.join(', '),
          ].join(' · ')),
          childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          expandedCrossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final (k, s) in t.steps.indexed)
              Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  SizedBox(width: 24, child: Text('${k + 1}.', style: theme.textTheme.labelLarge)),
                  Expanded(child: Text(s)),
                ]),
              ),
            if (t.warning != null)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Icon(Icons.warning_amber, size: 18, color: theme.colorScheme.error),
                  const SizedBox(width: 6),
                  Expanded(child: Text(t.warning!, style: TextStyle(color: theme.colorScheme.error))),
                ]),
              ),
          ],
        ),
      );

  final Map<TextEditingController, FocusNode> _focus = {};

  /// Champ avec suggestions, saisie libre.
  Widget _auto(TextEditingController c, String label, Iterable<String> Function(String) options) {
    return RawAutocomplete<String>(
      textEditingController: c,
      focusNode: _focus.putIfAbsent(c, FocusNode.new),
      optionsBuilder: (v) => options(v.text).take(40),
      onSelected: (_) => setState(() {}),
      fieldViewBuilder: (context, controller, focusNode, onSubmit) => TextField(
        controller: controller,
        focusNode: focusNode,
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(labelText: label, border: const OutlineInputBorder(), suffixIcon: const Icon(Icons.arrow_drop_down)),
      ),
      optionsViewBuilder: (context, onSelected, opts) => Align(
        alignment: Alignment.topLeft,
        child: Material(
          elevation: 4,
          borderRadius: BorderRadius.circular(8),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 320, maxWidth: 320),
            child: ListView(
              padding: EdgeInsets.zero,
              shrinkWrap: true,
              children: [for (final o in opts) ListTile(dense: true, title: Text(o), onTap: () => onSelected(o))],
            ),
          ),
        ),
      ),
    );
  }
}
