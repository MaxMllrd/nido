// Aide à la réparation d'un code défaut : test guidé pour isoler la cause,
// schéma du circuit avec les pièces concernées en surbrillance, et vue du
// dessus d'un compartiment moteur pour repérer les pièces. Les dessins sont
// des schémas de principe, pas des plans constructeur.

import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../core/pids.dart';
import '../data/dtc_database.dart';
import '../data/guided_test.dart';
import '../data/parts_search.dart';
import '../data/pricing.dart';
import '../data/repair.dart';
import '../data/troubleshoot.dart';
import 'codes_page.dart' show PenibilityGauge;

const _indicative = 'Schéma indicatif : l\'emplacement réel varie selon le moteur.';

Future<void> openRepairHelp(BuildContext context, AppState state, String code) {
  return Navigator.of(context).push(MaterialPageRoute(builder: (_) => RepairPage(state: state, code: code)));
}

class RepairPage extends StatefulWidget {
  const RepairPage({super.key, required this.state, required this.code, this.initialTab = 0});
  final AppState state;
  final String code;
  final int initialTab;

  @override
  State<RepairPage> createState() => _RepairPageState();
}

class _RepairPageState extends State<RepairPage> {
  late final RepairFocus focus = focusFor(widget.code, widget.state.vehicle);
  String? selected;

  @override
  void initState() {
    super.initState();
    if (focus.highlighted.isNotEmpty) selected = focus.highlighted.first.id;
  }

  void _select(String id) => setState(() => selected = id);

  @override
  Widget build(BuildContext context) {
    final info = DtcDatabase.instance.lookup(widget.code);
    final v = widget.state.vehicle;
    return DefaultTabController(
      length: 3,
      initialIndex: widget.initialTab,
      child: Scaffold(
        appBar: AppBar(
          title: Text('Aide à la réparation – ${widget.code}'),
          bottom: const TabBar(tabs: [
            Tab(icon: Icon(Icons.checklist), text: 'Test guidé'),
            Tab(icon: Icon(Icons.account_tree_outlined), text: 'Schéma du circuit'),
            Tab(icon: Icon(Icons.grid_view), text: 'Vue du moteur (dessus)'),
          ]),
        ),
        body: Column(children: [
          Container(
            width: double.infinity,
            color: Theme.of(context).colorScheme.surfaceContainerHighest,
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 10),
            child: Text(
              '${info.phrase}  ·  ${info.title}${v.label.isEmpty ? '' : '  ·  ${v.label}'}',
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          ),
          Expanded(
            child: TabBarView(children: [
              GuidedTestView(state: widget.state, code: widget.code, focus: focus, onSuspect: _select),
              _SplitView(
                drawing: CircuitView(focus: focus, selected: selected, onTap: _select),
                panel: _panel(),
              ),
              _SplitView(
                drawing: EngineTopView(focus: focus, selected: selected, onTap: _select, diesel: v.fuel.toLowerCase().contains('diesel')),
                panel: _panel(),
              ),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _panel() {
    final c = selected == null ? null : componentById(selected!);
    return ComponentPanel(
      state: widget.state,
      component: c,
      focus: focus,
      onSelect: _select,
    );
  }
}

/// Dessin à gauche, fiche de la pièce à droite (en dessous sur petit écran).
class _SplitView extends StatelessWidget {
  const _SplitView({required this.drawing, required this.panel});
  final Widget drawing;
  final Widget panel;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(builder: (context, c) {
      if (c.maxWidth >= 1000) {
        return Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Expanded(flex: 3, child: Padding(padding: const EdgeInsets.all(24), child: drawing)),
          const VerticalDivider(width: 1),
          SizedBox(width: math.min(460, c.maxWidth * 0.38), child: SingleChildScrollView(padding: const EdgeInsets.all(24), child: panel)),
        ]);
      }
      return ListView(padding: const EdgeInsets.all(16), children: [
        SizedBox(height: 420, child: drawing),
        const SizedBox(height: 16),
        panel,
      ]);
    });
  }
}

// --- Fiche d'une pièce --------------------------------------------------------

class ComponentPanel extends StatelessWidget {
  const ComponentPanel({super.key, required this.state, required this.component, required this.focus, required this.onSelect});
  final AppState state;
  final Component? component;
  final RepairFocus focus;
  final void Function(String id) onSelect;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final v = state.vehicle;
    final c = component;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text('Pièces concernées par ${focus.code}', style: theme.textTheme.titleMedium),
      const SizedBox(height: 6),
      if (focus.highlighted.isEmpty)
        Text('Aucune pièce précise pour ce code : vérifie d\'abord les connecteurs et la batterie.', style: theme.textTheme.bodySmall),
      Wrap(spacing: 6, runSpacing: 6, children: [
        for (final (i, h) in focus.highlighted.indexed)
          ChoiceChip(
            label: Text('${i + 1}. ${h.name}'),
            selected: c?.id == h.id,
            onSelected: (_) => onSelect(h.id),
          ),
      ]),
      const Divider(height: 32),
      if (c == null)
        Text('Clique sur une pièce du dessin pour voir son rôle, comment la tester et où l\'acheter.', style: theme.textTheme.bodyMedium)
      else ...[
        Text(c.name, style: theme.textTheme.headlineSmall),
        const SizedBox(height: 12),
        _label(theme, 'Son rôle'),
        Text(c.role),
        const SizedBox(height: 12),
        _label(theme, 'Comment la tester'),
        Text(c.test),
        const SizedBox(height: 12),
        Builder(builder: (context) {
          final part = c.part ?? c.name;
          final (level, reason) = penibilityFor(part, vehicle: v);
          final price = estimatePart(part, vehicle: v);
          return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            _label(theme, 'Pénibilité et prix'),
            PenibilityGauge(level: level),
            Text(reason, style: theme.textTheme.bodySmall),
            if (price != null) ...[
              const SizedBox(height: 4),
              Text('Pièce : ${range(price.min, price.max)}  ·  au garage : ${range(price.min + price.laborCost, price.max + price.laborCost)}'),
            ],
            const SizedBox(height: 10),
            Wrap(spacing: 8, runSpacing: 8, children: [
              FilledButton.icon(
                onPressed: () => launchUrl(PartsSearch.autodoc(part, v)),
                icon: const Icon(Icons.shopping_cart_outlined),
                label: const Text('Voir sur Autodoc'),
              ),
              OutlinedButton.icon(
                onPressed: () => launchUrl(PartsSearch.google(part, v)),
                icon: const Icon(Icons.search),
                label: const Text('Rechercher'),
              ),
            ]),
          ]);
        }),
        if (c.exploded.isNotEmpty) ...[
          const SizedBox(height: 20),
          _label(theme, 'Vue éclatée simplifiée'),
          const SizedBox(height: 6),
          ExplodedView(parts: c.exploded),
        ],
      ],
      const SizedBox(height: 16),
      Text(_indicative, style: theme.textTheme.bodySmall?.copyWith(fontStyle: FontStyle.italic)),
    ]);
  }

  Widget _label(ThemeData theme, String t) => Padding(
        padding: const EdgeInsets.only(bottom: 2),
        child: Text(t, style: theme.textTheme.labelLarge?.copyWith(color: theme.colorScheme.primary)),
      );
}

/// Sous-ensemble démonté : les éléments empilés dans l'ordre de démontage,
/// écartés les uns des autres le long d'un axe.
class ExplodedView extends StatelessWidget {
  const ExplodedView({super.key, required this.parts});
  final List<String> parts;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(children: [
      for (final (i, p) in parts.indexed) ...[
        if (i > 0)
          Row(children: [
            const SizedBox(width: 26),
            Container(width: 2, height: 14, color: theme.colorScheme.outline),
            const SizedBox(width: 4),
            Icon(Icons.arrow_downward, size: 14, color: theme.colorScheme.outline),
          ]),
        Padding(
          padding: EdgeInsets.only(left: (i.isEven ? 0 : 18).toDouble()),
          child: Row(children: [
            CircleAvatar(radius: 14, backgroundColor: theme.colorScheme.primaryContainer, child: Text('${i + 1}', style: theme.textTheme.labelMedium)),
            const SizedBox(width: 10),
            Expanded(
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(
                  border: Border.all(color: theme.colorScheme.outlineVariant),
                  borderRadius: BorderRadius.circular(8),
                  color: theme.colorScheme.surface,
                ),
                child: Text(p),
              ),
            ),
          ]),
        ),
      ],
      const SizedBox(height: 4),
      Text('Dans l\'ordre de démontage.', style: theme.textTheme.bodySmall),
    ]);
  }
}

// --- Schéma du circuit --------------------------------------------------------

class CircuitView extends StatelessWidget {
  const CircuitView({super.key, required this.focus, required this.selected, required this.onTap});
  final RepairFocus focus;
  final String? selected;
  final void Function(String id) onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final sys = focus.system;
    final rank = {for (final (i, c) in focus.highlighted.indexed) c.id: i};
    final outside = focus.highlighted.where((c) => !sys.nodes.containsKey(c.id)).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(sys.name, style: theme.textTheme.titleLarge),
      Text(sys.description, style: theme.textTheme.bodyMedium),
      const SizedBox(height: 12),
      Expanded(
        child: Container(
          decoration: BoxDecoration(
            color: theme.colorScheme.surfaceContainerLow,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: theme.colorScheme.outlineVariant),
          ),
          child: LayoutBuilder(builder: (context, c) {
            const pad = 70.0;
            Offset at((double, double) p) => Offset(pad + p.$1 * (c.maxWidth - 2 * pad), 40 + p.$2 * (c.maxHeight - 80));
            return Stack(children: [
              Positioned.fill(
                child: CustomPaint(
                  painter: _LinksPainter(
                    [for (final (a, b) in sys.links) if (sys.nodes[a] != null && sys.nodes[b] != null) (at(sys.nodes[a]!), at(sys.nodes[b]!))],
                    theme.colorScheme.outline,
                  ),
                ),
              ),
              for (final e in sys.nodes.entries)
                if (componentById(e.key) != null)
                  _node(context, componentById(e.key)!, at(e.value), rank[e.key]),
            ]);
          }),
        ),
      ),
      const SizedBox(height: 8),
      _Legend(),
      if (outside.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text('Aussi concernées, hors de ce circuit :', style: theme.textTheme.bodySmall),
            for (final o in outside) ActionChip(label: Text(o.name), onPressed: () => onTap(o.id)),
          ]),
        ),
    ]);
  }

  Widget _node(BuildContext context, Component comp, Offset p, int? rank) {
    final theme = Theme.of(context);
    final hot = rank != null;
    final sel = selected == comp.id;
    final color = hot ? (rank == 0 ? Colors.red.shade600 : Colors.orange.shade700) : theme.colorScheme.outline;
    const w = 128.0;
    return Positioned(
      left: p.dx - w / 2,
      top: p.dy - 26,
      width: w,
      child: Tooltip(
        message: comp.role,
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: () => onTap(comp.id),
          child: Container(
            constraints: const BoxConstraints(minHeight: 52),
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
            decoration: BoxDecoration(
              color: hot ? Color.alphaBlend(color.withValues(alpha: 0.16), theme.colorScheme.surface) : theme.colorScheme.surface,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: sel ? theme.colorScheme.primary : color, width: sel ? 3 : (hot ? 2 : 1)),
              boxShadow: hot ? [BoxShadow(color: color.withValues(alpha: 0.35), blurRadius: 12)] : null,
            ),
            child: Row(children: [
              if (hot)
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: CircleAvatar(radius: 10, backgroundColor: color, child: Text('${rank + 1}', style: const TextStyle(fontSize: 11, color: Colors.white))),
                ),
              Expanded(
                child: Text(comp.name,
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.bodySmall?.copyWith(fontWeight: hot ? FontWeight.w600 : null)),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

class _LinksPainter extends CustomPainter {
  _LinksPainter(this.links, this.color);
  final List<(Offset, Offset)> links;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 2.5
      ..style = PaintingStyle.stroke;
    for (final (a, b) in links) {
      canvas.drawLine(a, b, paint);
      // Flèche au milieu, dans le sens du flux.
      final m = Offset.lerp(a, b, 0.5)!;
      final ang = math.atan2(b.dy - a.dy, b.dx - a.dx);
      final path = Path()
        ..moveTo(m.dx + 9 * math.cos(ang), m.dy + 9 * math.sin(ang))
        ..lineTo(m.dx + 9 * math.cos(ang + 2.5), m.dy + 9 * math.sin(ang + 2.5))
        ..lineTo(m.dx + 9 * math.cos(ang - 2.5), m.dy + 9 * math.sin(ang - 2.5))
        ..close();
      canvas.drawPath(path, Paint()..color = color);
    }
  }

  @override
  bool shouldRepaint(_LinksPainter old) => old.links != links || old.color != color;
}

class _Legend extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    Widget dot(Color c, String t) => Row(mainAxisSize: MainAxisSize.min, children: [
          Container(width: 12, height: 12, decoration: BoxDecoration(color: c, shape: BoxShape.circle)),
          const SizedBox(width: 6),
          Text(t, style: theme.textTheme.bodySmall),
        ]);
    return Wrap(spacing: 18, runSpacing: 4, children: [
      dot(Colors.red.shade600, 'Pièce la plus probable'),
      dot(Colors.orange.shade700, 'Autres pièces concernées'),
      dot(theme.colorScheme.outline, 'Reste du circuit'),
      Text(_indicative, style: theme.textTheme.bodySmall?.copyWith(fontStyle: FontStyle.italic)),
    ]);
  }
}

// --- Vue du dessus du compartiment moteur ------------------------------------

class EngineTopView extends StatelessWidget {
  const EngineTopView({super.key, required this.focus, required this.selected, required this.onTap, required this.diesel});
  final RepairFocus focus;
  final String? selected;
  final void Function(String id) onTap;
  final bool diesel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final rank = {for (final (i, c) in focus.highlighted.indexed) c.id: i};
    final fuel = diesel ? 'Diesel' : 'Essence';
    final shown = components.where((c) => c.fitsFuel(fuel)).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text('Compartiment moteur vu du dessus', style: theme.textTheme.titleLarge),
      Text('Avant de la voiture en haut. Les pièces concernées par ${focus.code} sont en couleur, les autres pièces du circuit en gris ; clique sur un point pour sa fiche.',
          style: theme.textTheme.bodyMedium),
      const SizedBox(height: 12),
      Expanded(
        child: Center(
          child: AspectRatio(
            aspectRatio: 1.25,
            child: LayoutBuilder(builder: (context, c) {
              Offset at((double, double) p) => Offset(p.$1 * c.maxWidth, p.$2 * c.maxHeight);
              return Stack(clipBehavior: Clip.none, children: [
                Positioned.fill(child: CustomPaint(painter: _BayPainter(theme, diesel))),
                // Pièces non concernées d'abord, puis les concernées par-dessus.
                for (final comp in shown.where((x) => !rank.containsKey(x.id) && focus.system.nodes.containsKey(x.id))) _dot(context, comp, at(comp.top), null),
                for (final comp in focus.highlighted.reversed) _dot(context, comp, at(comp.top), rank[comp.id]),
              ]);
            }),
          ),
        ),
      ),
      const SizedBox(height: 8),
      _Legend(),
    ]);
  }

  Widget _dot(BuildContext context, Component comp, Offset p, int? rank) {
    final theme = Theme.of(context);
    final hot = rank != null;
    final sel = selected == comp.id;
    final color = hot ? (rank == 0 ? Colors.red.shade600 : Colors.orange.shade700) : theme.colorScheme.outline;
    final r = hot ? 13.0 : 7.0;
    return Positioned(
      left: p.dx - r,
      top: p.dy - r,
      child: Tooltip(
        message: comp.name,
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: () => onTap(comp.id),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Container(
              width: r * 2,
              height: r * 2,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: color,
                shape: BoxShape.circle,
                border: Border.all(color: sel ? theme.colorScheme.primary : Colors.white, width: sel ? 3 : 2),
                boxShadow: hot ? [BoxShadow(color: color.withValues(alpha: 0.5), blurRadius: 10, spreadRadius: 2)] : null,
              ),
              child: hot ? Text('${rank + 1}', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold)) : null,
            ),
            if (hot)
              Container(
                margin: const EdgeInsets.only(left: 4),
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(color: theme.colorScheme.surface.withValues(alpha: 0.9), borderRadius: BorderRadius.circular(6)),
                child: Text(comp.name, style: theme.textTheme.labelSmall?.copyWith(fontWeight: FontWeight.w600)),
              ),
          ]),
        ),
      ),
    );
  }
}

/// Compartiment moteur de principe : pare-chocs, radiateur, moteur
/// transversal, boîte, batterie, boîtier de filtre, tablier.
class _BayPainter extends CustomPainter {
  _BayPainter(this.theme, this.diesel);
  final ThemeData theme;
  final bool diesel;

  @override
  void paint(Canvas canvas, Size s) {
    final cs = theme.colorScheme;
    final line = Paint()
      ..color = cs.outline
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2;
    Rect r(double l, double t, double w, double h) => Rect.fromLTWH(l * s.width, t * s.height, w * s.width, h * s.height);
    void block(Rect rect, Color fill, String label, {double radius = 10}) {
      final rr = RRect.fromRectAndRadius(rect, Radius.circular(radius));
      canvas.drawRRect(rr, Paint()..color = fill);
      canvas.drawRRect(rr, line);
      final tp = TextPainter(
        text: TextSpan(text: label, style: theme.textTheme.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
        textDirection: TextDirection.ltr,
        textAlign: TextAlign.center,
      )..layout(maxWidth: rect.width - 8);
      tp.paint(canvas, Offset(rect.center.dx - tp.width / 2, rect.bottom - tp.height - 4));
    }

    // Caisse : ailes et tablier.
    final body = Path()
      ..moveTo(0.08 * s.width, 0.10 * s.height)
      ..quadraticBezierTo(0.5 * s.width, 0.0, 0.92 * s.width, 0.10 * s.height)
      ..lineTo(0.96 * s.width, 0.96 * s.height)
      ..lineTo(0.04 * s.width, 0.96 * s.height)
      ..close();
    canvas.drawPath(body, Paint()..color = cs.surfaceContainerLow);
    canvas.drawPath(body, line);

    final metal = cs.surfaceContainerHighest;
    block(r(0.14, 0.05, 0.72, 0.06), cs.surfaceContainerHigh, 'Pare-chocs avant', radius: 16);
    block(r(0.16, 0.13, 0.68, 0.08), Colors.blueGrey.withValues(alpha: 0.18), 'Radiateur et ventilateur');
    block(r(0.30, 0.30, 0.42, 0.36), metal, diesel ? 'Moteur (diesel)' : 'Moteur (essence)');
    // Cache culbuteurs et cylindres.
    final head = r(0.34, 0.34, 0.34, 0.12);
    canvas.drawRRect(RRect.fromRectAndRadius(head, const Radius.circular(8)), Paint()..color = cs.surface);
    canvas.drawRRect(RRect.fromRectAndRadius(head, const Radius.circular(8)), line);
    for (var i = 0; i < 4; i++) {
      canvas.drawCircle(Offset(head.left + head.width * (0.125 + i * 0.25), head.center.dy), head.height * 0.25, line);
    }
    block(r(0.72, 0.34, 0.18, 0.28), metal, 'Boîte de vitesses');
    block(r(0.07, 0.24, 0.16, 0.18), Colors.amber.withValues(alpha: 0.18), 'Boîtier de filtre à air');
    block(r(0.06, 0.62, 0.16, 0.16), Colors.green.withValues(alpha: 0.15), 'Batterie');
    block(r(0.30, 0.70, 0.42, 0.10), metal, 'Collecteur / échappement sous le moteur');
    block(r(0.06, 0.84, 0.88, 0.08), cs.surfaceContainerHigh, 'Tablier (vers l\'habitacle)', radius: 6);

    // Flèche « avant ».
    final tp = TextPainter(
      text: TextSpan(text: 'AVANT DE LA VOITURE', style: theme.textTheme.labelMedium?.copyWith(color: cs.primary)),
      textDirection: TextDirection.ltr,
    )..layout();
    tp.paint(canvas, Offset(s.width * 0.5 - tp.width / 2, 0.012 * s.height));
  }

  @override
  bool shouldRepaint(_BayPainter old) => old.diesel != diesel || old.theme != theme;
}

// --- Test guidé ---------------------------------------------------------------

class GuidedTestView extends StatefulWidget {
  const GuidedTestView({super.key, required this.state, required this.code, required this.focus, required this.onSuspect});
  final AppState state;
  final String code;
  final RepairFocus focus;
  final void Function(String id) onSuspect;

  @override
  State<GuidedTestView> createState() => _GuidedTestViewState();
}

class _GuidedTestViewState extends State<GuidedTestView> {
  late final GuidedTest test = guidedTestFor(widget.code, widget.focus, widget.state.vehicle);
  final Recordings rec = {};
  final Map<String, List<Finding>> results = {};
  int index = 0;
  double? progress;
  Map<int, double> last = {};
  String? error;

  List<Finding> get findings => [for (final s in test.steps) ...?results[s.id]];
  bool get done => index >= test.steps.length;

  void _answer(TestStep s, Finding? f) {
    setState(() {
      results[s.id] = [if (f != null) f];
      index++;
    });
  }

  Future<void> _measure(TestStep s) async {
    final st = widget.state;
    if (st.conn != ConnState.connected || st.elm == null) {
      setState(() => error = 'Connecte-toi à la voiture pour cette mesure (bouton en haut), ou passe l\'étape.');
      return;
    }
    setState(() {
      error = null;
      progress = 0;
      last = {};
    });
    try {
      final data = await st.recordPids(s.pids, s.seconds, progress: (d, l) {
        if (mounted) {
          setState(() {
            progress = d;
            last = l;
          });
        }
      });
      rec[s.id] = data;
      final out = s.analyze!(rec, st.vehicle);
      if (!mounted) return;
      setState(() {
        results[s.id] = out;
        progress = null;
        index++;
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          progress = null;
          error = 'Mesure impossible : $e';
        });
      }
    }
  }

  void _restart() => setState(() {
        rec.clear();
        results.clear();
        index = 0;
        error = null;
      });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return LayoutBuilder(builder: (context, c) {
      final wide = c.maxWidth >= 1000;
      final main = Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(test.title, style: theme.textTheme.headlineSmall),
        const SizedBox(height: 4),
        Text(test.intro, style: theme.textTheme.bodyMedium),
        const SizedBox(height: 16),
        LinearProgressIndicator(value: test.steps.isEmpty ? 1 : index / test.steps.length),
        const SizedBox(height: 4),
        Text('Étape ${math.min(index + 1, test.steps.length)} sur ${test.steps.length}', style: theme.textTheme.bodySmall),
        const SizedBox(height: 16),
        if (!done) _stepCard(theme, test.steps[index]) else _verdict(theme),
        if (error != null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(error!, style: TextStyle(color: theme.colorScheme.error)),
          ),
      ]);
      final side = Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('Ce qui a été vérifié', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        for (final (i, s) in test.steps.indexed)
          ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            leading: Icon(
              results.containsKey(s.id)
                  ? ((results[s.id]!.any((f) => f.suspect)) ? Icons.error_outline : Icons.check_circle_outline)
                  : (i == index ? Icons.play_circle_outline : Icons.radio_button_unchecked),
              color: results.containsKey(s.id)
                  ? (results[s.id]!.any((f) => f.suspect) ? Colors.orange.shade700 : Colors.green.shade600)
                  : null,
            ),
            title: Text(s.title),
            subtitle: results[s.id]?.isNotEmpty == true ? Text(results[s.id]!.map((f) => f.text).join('\n')) : null,
          ),
      ]);
      if (wide) {
        return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(flex: 3, child: SingleChildScrollView(padding: const EdgeInsets.all(24), child: main)),
          const VerticalDivider(width: 1),
          SizedBox(width: 420, child: SingleChildScrollView(padding: const EdgeInsets.all(24), child: side)),
        ]);
      }
      return ListView(padding: const EdgeInsets.all(16), children: [main, const Divider(height: 32), side]);
    });
  }

  Widget _stepCard(ThemeData theme, TestStep s) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Icon(s.isMeasure ? Icons.speed : Icons.visibility_outlined, color: theme.colorScheme.primary),
            const SizedBox(width: 8),
            Expanded(child: Text(s.title, style: theme.textTheme.titleLarge)),
            Chip(label: Text(s.isMeasure ? 'Mesure en direct (${s.seconds} s)' : 'Contrôle à la main')),
          ]),
          const SizedBox(height: 12),
          Text(s.instruction, style: theme.textTheme.bodyLarge),
          const SizedBox(height: 20),
          if (s.isMeasure) ...[
            if (progress != null) ...[
              LinearProgressIndicator(value: progress),
              const SizedBox(height: 8),
              Wrap(spacing: 16, children: [
                for (final e in last.entries)
                  Text('${pidById[e.key]?.short ?? pidById[e.key]?.name ?? 'PID ${e.key}'} : ${e.value.toStringAsFixed(pidById[e.key]?.decimals ?? 0)} ${pidById[e.key]?.unit ?? ''}'),
              ]),
            ] else
              Wrap(spacing: 8, runSpacing: 8, children: [
                FilledButton.icon(onPressed: () => _measure(s), icon: const Icon(Icons.fiber_manual_record), label: const Text('Lancer la mesure')),
                TextButton(onPressed: () => _answer(s, null), child: const Text('Passer cette étape')),
              ]),
          ] else
            Wrap(spacing: 8, runSpacing: 8, children: [
              FilledButton.tonal(onPressed: () => _answer(s, s.yes), child: const Text('Oui')),
              FilledButton.tonal(onPressed: () => _answer(s, s.no), child: const Text('Non')),
              TextButton(onPressed: () => _answer(s, null), child: const Text('Je ne sais pas / passer')),
            ]),
        ]),
      ),
    );
  }

  Widget _verdict(ThemeData theme) {
    final ranked = rankSuspects(findings);
    final problems = findings.where((f) => f.suspect).toList();
    return Card(
      color: theme.colorScheme.secondaryContainer,
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('Verdict', style: theme.textTheme.titleLarge),
          const SizedBox(height: 8),
          if (ranked.isEmpty && problems.isEmpty)
            const Text('Aucun contrôle n\'a trouvé d\'anomalie. Efface le code, roule, et relis-le : s\'il revient, reprends le test ou demande à l\'assistant avec ces résultats.')
          else ...[
            if (ranked.isNotEmpty) ...[
              const Text('Pièces à regarder en priorité, d\'après tes réponses et les mesures :'),
              const SizedBox(height: 6),
              for (final (i, (comp, _)) in ranked.indexed)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: CircleAvatar(child: Text('${i + 1}')),
                  title: Text(comp.name),
                  subtitle: Text(comp.test, maxLines: 2, overflow: TextOverflow.ellipsis),
                  trailing: TextButton(
                    onPressed: () {
                      widget.onSuspect(comp.id);
                      DefaultTabController.of(context).animateTo(1);
                    },
                    child: const Text('Voir sur le schéma'),
                  ),
                ),
            ],
            for (final p in problems.where((f) => f.componentId == null))
              Padding(padding: const EdgeInsets.only(top: 4), child: Text('• ${p.text}')),
          ],
          const SizedBox(height: 12),
          Wrap(spacing: 8, children: [
            OutlinedButton.icon(onPressed: _restart, icon: const Icon(Icons.restart_alt), label: const Text('Recommencer le test')),
          ]),
        ]),
      ),
    );
  }
}
