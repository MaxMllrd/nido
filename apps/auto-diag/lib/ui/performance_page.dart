import 'package:flutter/material.dart';

import '../app_state.dart';
import '../core/performance.dart';

class PerformancePage extends StatefulWidget {
  const PerformancePage({super.key, required this.state, required this.goToConnection});
  final AppState state;
  final VoidCallback goToConnection;

  @override
  State<PerformancePage> createState() => _PerformancePageState();
}

class _PerformancePageState extends State<PerformancePage> {
  PerfMode _mode = PerfMode.zeroTo100;
  final _mass = TextEditingController(text: '1400');
  PerfAnalyzer? _run;
  bool _running = false;
  bool _stop = false;
  String? _error;
  double _now = 0;
  final List<String> _results = [];

  @override
  void dispose() {
    _stop = true;
    _mass.dispose();
    super.dispose();
  }

  Future<void> _start() async {
    final elm = widget.state.elm;
    if (elm == null) return;
    await widget.state.live.stop();
    final mass = double.tryParse(_mass.text.replaceAll(',', '.')) ?? 1400;
    final run = PerfAnalyzer(_mode, massKg: mass);
    setState(() {
      _run = run;
      _running = true;
      _stop = false;
      _error = null;
    });
    final sw = Stopwatch()..start();
    while (!_stop && mounted) {
      try {
        final v = await elm.readPids(const [0x0D]);
        final speed = v[0x0D];
        if (speed == null) continue;
        _now = sw.elapsedMicroseconds / 1e6;
        run.add(PerfSample(_now, speed));
        if (run.phase == PerfPhase.done) {
          _results.insert(0,
              '${run.mode.label} : ${run.result!.toStringAsFixed(2)} s · puissance estimée ≈ ${run.maxPowerHp.round()} ch');
          _stop = true;
        }
        if (mounted) setState(() {});
      } catch (e) {
        _error = 'Mesure interrompue : $e';
        break;
      }
    }
    if (mounted) setState(() => _running = false);
  }

  String _instruction(PerfAnalyzer r) => switch (r.phase) {
        PerfPhase.waiting => r.mode == PerfMode.zeroTo100
            ? 'Arrête-toi complètement pour armer la mesure.'
            : 'Roule entre 50 et 79 km/h pour armer la mesure.',
        PerfPhase.armed => r.mode == PerfMode.zeroTo100
            ? 'Prêt ! Accélère à fond quand tu veux.'
            : 'Prêt ! Accélère à fond, le chrono part à 80 km/h.',
        PerfPhase.running => 'Mesure en cours…',
        PerfPhase.done => 'Terminé !',
      };

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final theme = Theme.of(context);
    if (s.conn != ConnState.connected) {
      return Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.link_off, size: 48),
          const SizedBox(height: 12),
          const Text('Connecte d\'abord l\'adaptateur.'),
          const SizedBox(height: 12),
          FilledButton(onPressed: widget.goToConnection, child: const Text('Aller à la connexion')),
        ]),
      );
    }
    final run = _run;
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Card(
          color: theme.colorScheme.tertiaryContainer,
          child: const Padding(
            padding: EdgeInsets.all(12),
            child: Text(
              '⚠️ Fais tes mesures uniquement sur circuit ou sur une route fermée, jamais sur route ouverte. '
              'Quelqu\'un d\'autre que le conducteur doit regarder l\'écran.',
            ),
          ),
        ),
        const SizedBox(height: 16),
        Row(children: [
          Expanded(
            child: SegmentedButton<PerfMode>(
              segments: [for (final m in PerfMode.values) ButtonSegment(value: m, label: Text(m.label))],
              selected: {_mode},
              onSelectionChanged: _running ? null : (v) => setState(() => _mode = v.first),
            ),
          ),
          const SizedBox(width: 16),
          SizedBox(
            width: 200,
            child: TextField(
              controller: _mass,
              enabled: !_running,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Masse avec occupants (kg)',
                border: OutlineInputBorder(),
              ),
            ),
          ),
        ]),
        const SizedBox(height: 16),
        Row(children: [
          if (!_running)
            FilledButton.icon(onPressed: _start, icon: const Icon(Icons.flag), label: const Text('Lancer la mesure'))
          else
            FilledButton.tonalIcon(
              onPressed: () => setState(() => _stop = true),
              icon: const Icon(Icons.stop),
              label: const Text('Annuler'),
            ),
        ]),
        if (_error != null) ...[
          const SizedBox(height: 12),
          Card(
            color: theme.colorScheme.errorContainer,
            child: Padding(padding: const EdgeInsets.all(12), child: Text(_error!)),
          ),
        ],
        if (run != null) ...[
          const SizedBox(height: 24),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(children: [
                Text(_instruction(run), style: theme.textTheme.titleMedium),
                const SizedBox(height: 12),
                Text(
                  '${run.elapsed(_now).toStringAsFixed(2)} s',
                  style: theme.textTheme.displayMedium?.copyWith(fontWeight: FontWeight.bold),
                ),
                Text('${run.currentSpeed.round()} km/h', style: theme.textTheme.headlineSmall),
                if (run.maxPowerKw > 0) ...[
                  const SizedBox(height: 8),
                  Text('Puissance estimée ≈ ${run.maxPowerHp.round()} ch (${run.maxPowerKw.round()} kW)'),
                ],
              ]),
            ),
          ),
        ],
        if (_results.isNotEmpty) ...[
          const SizedBox(height: 24),
          Text('Résultats', style: theme.textTheme.titleMedium),
          for (final r in _results) ListTile(leading: const Icon(Icons.timer), title: Text(r)),
        ],
        const SizedBox(height: 24),
        Text(
          'La vitesse OBD est arrondie au km/h et lue environ 10 à 20 fois par seconde : le temps est précis à '
          'environ 0,1 s près. La puissance est une estimation à la roue, calculée à partir de l\'accélération et '
          'de la masse saisie ; la pente et le vent la faussent. Fais plusieurs essais dans les deux sens.',
          style: theme.textTheme.bodySmall,
        ),
      ],
    );
  }
}
