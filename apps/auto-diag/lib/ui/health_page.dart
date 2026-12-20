import 'package:flutter/material.dart';

import '../app_state.dart';
import '../core/mode06.dart';
import '../data/battery_test.dart';
import '../data/health.dart';
import '../data/history.dart';
import 'layout.dart';

Color levelColor(HealthLevel l) => switch (l) {
      HealthLevel.ok => Colors.green.shade600,
      HealthLevel.info => Colors.blueGrey,
      HealthLevel.warn => Colors.orange.shade700,
      HealthLevel.alert => Colors.red.shade600,
    };

IconData levelIcon(HealthLevel l) => switch (l) {
      HealthLevel.ok => Icons.check_circle,
      HealthLevel.info => Icons.info,
      HealthLevel.warn => Icons.error,
      HealthLevel.alert => Icons.cancel,
    };

/// Bilan santé : note globale, valeurs comparées aux normales, test batterie
/// et autotests de la voiture.
class HealthPage extends StatelessWidget {
  const HealthPage({super.key, required this.state, required this.goToConnection});
  final AppState state;
  final VoidCallback goToConnection;

  @override
  Widget build(BuildContext context) {
    final s = state;
    final theme = Theme.of(context);
    final connected = s.conn == ConnState.connected;
    final v = s.vehicle;
    final checks = evaluateLive(s.healthValues, v, history: s.healthHistory);
    final battery = parseVolt(s.battery);
    final score = computeScore(
      checks: checks,
      dtcs: s.scan?.dtcs ?? const [],
      mil: s.scan?.mil,
      tests: s.monitorTests,
      battery: battery,
    );
    final hasData = s.healthValues.isNotEmpty || s.scan != null || s.monitorTests.isNotEmpty;

    final actions = Wrap(spacing: 12, runSpacing: 8, children: [
      if (!connected)
        FilledButton.icon(onPressed: goToConnection, icon: const Icon(Icons.link), label: const Text('Se connecter d\'abord'))
      else ...[
        FilledButton.icon(
          onPressed: s.busy ? null : () => s.sampleHealth(),
          icon: s.busy
              ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.favorite),
          label: const Text('Lancer le bilan (12 s)'),
        ),
        OutlinedButton.icon(
          onPressed: s.busy ? null : s.readCodes,
          icon: const Icon(Icons.search),
          label: Text(s.scan == null ? 'Lire les codes' : 'Relire les codes'),
        ),
        OutlinedButton.icon(
          onPressed: s.busy ? null : s.readMonitorTests,
          icon: const Icon(Icons.fact_check),
          label: const Text('Lire les autotests'),
        ),
      ],
    ]);

    final left = <Widget>[
      if (hasData) _ScoreCard(score: score),
      Section(
        title: 'Valeurs comparées aux normales',
        subtitle: 'Pour des repères fiables : moteur chaud, au ralenti, puis en roulant. Ce sont des valeurs générales, pas celles du constructeur.',
        children: [
          if (checks.isEmpty)
            Text(connected ? 'Lance le bilan pour mesurer les valeurs.' : 'Connecte-toi puis lance le bilan.')
          else
            for (final c in checks)
              Card(
                child: ListTile(
                  leading: Icon(levelIcon(c.level), color: levelColor(c.level)),
                  title: Row(children: [
                    Expanded(child: Text(c.title, style: theme.textTheme.titleSmall)),
                    Text(c.value, style: theme.textTheme.titleSmall?.copyWith(color: levelColor(c.level))),
                  ]),
                  subtitle: Text('Normal : ${c.normal}\n${c.advice}'),
                  isThreeLine: true,
                ),
              ),
        ],
      ),
    ];

    final right = <Widget>[
      _BatteryTestCard(state: s),
      _AutotestSection(state: s),
    ];

    return PageFrame(
      title: 'Bilan santé',
      subtitle: v.label,
      actions: actions,
      error: s.error,
      left: left,
      right: right,
      footer: s.healthAt == null ? null : 'Dernière mesure : ${s.healthAt!.hour.toString().padLeft(2, '0')}h${s.healthAt!.minute.toString().padLeft(2, '0')}',
    );
  }
}

class _ScoreCard extends StatelessWidget {
  const _ScoreCard({required this.score});
  final HealthScore score;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = score.score >= 85
        ? Colors.green.shade600
        : score.score >= 65
            ? Colors.orange.shade700
            : Colors.red.shade600;
    return Card(
      margin: const EdgeInsets.only(bottom: 24),
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(
            width: 96,
            height: 96,
            child: Stack(alignment: Alignment.center, children: [
              SizedBox(
                width: 96,
                height: 96,
                child: CircularProgressIndicator(
                  value: score.score / 100,
                  strokeWidth: 9,
                  color: color,
                  backgroundColor: theme.colorScheme.surfaceContainerHighest,
                ),
              ),
              Text('${score.score}', style: theme.textTheme.headlineMedium?.copyWith(color: color, fontWeight: FontWeight.bold)),
            ]),
          ),
          const SizedBox(width: 24),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(score.label, style: theme.textTheme.headlineSmall),
              const SizedBox(height: 6),
              if (score.reasons.isEmpty)
                const Text('Rien d\'anormal dans les mesures, les codes et les autotests.')
              else
                for (final r in score.reasons) Text(r, style: theme.textTheme.bodyMedium),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// Test batterie et alternateur guidé, en 4 étapes.
class _BatteryTestCard extends StatefulWidget {
  const _BatteryTestCard({required this.state});
  final AppState state;

  @override
  State<_BatteryTestCard> createState() => _BatteryTestCardState();
}

class _BatteryTestCardState extends State<_BatteryTestCard> {
  int _step = 0;
  bool _measuring = false;
  double? _rest, _crank, _running, _loaded;
  double? _now;
  String? _error;

  static const _steps = [
    ('Moteur coupé, contact mis', 'Idéalement après au moins 30 minutes d\'arrêt, phares éteints.', 'Mesurer au repos'),
    ('Démarrage', 'Clique, puis démarre le moteur dans les 5 secondes.', 'Je démarre maintenant'),
    ('Ralenti', 'Moteur au ralenti, tous les consommateurs éteints.', 'Mesurer au ralenti'),
    ('Avec consommateurs', 'Allume phares, ventilation à fond et dégivrage arrière, et tiens environ 2 000 tr/min.', 'Mesurer avec consommateurs'),
  ];

  Future<double?> _read() async {
    final e = widget.state.elm;
    if (e == null) return null;
    final v = parseVolt(await e.batteryVoltage());
    if (mounted && v != null) setState(() => _now = v);
    return v;
  }

  Future<double?> _average(int n) async {
    final vals = <double>[];
    for (var i = 0; i < n; i++) {
      final v = await _read();
      if (v != null) vals.add(v);
      await Future<void>.delayed(const Duration(milliseconds: 150));
    }
    return vals.isEmpty ? null : vals.reduce((a, b) => a + b) / vals.length;
  }

  Future<void> _measure() async {
    final s = widget.state;
    if (s.elm == null) return;
    await s.live.stop();
    setState(() {
      _measuring = true;
      _error = null;
    });
    try {
      switch (_step) {
        case 0:
          _rest = await _average(4);
        case 1:
          // Lecture aussi rapide que possible pendant 8 s : on garde le minimum.
          double? min;
          final end = DateTime.now().add(const Duration(seconds: 8));
          while (DateTime.now().isBefore(end)) {
            final v = await _read();
            if (v != null && (min == null || v < min)) min = v;
          }
          _crank = min;
        case 2:
          _running = await _average(6);
        case 3:
          _loaded = await _average(6);
      }
      setState(() => _step++);
    } catch (e) {
      setState(() => _error = 'Mesure impossible : $e. Si l\'adaptateur s\'est déconnecté au démarrage, la tension est descendue très bas.');
    } finally {
      if (mounted) setState(() => _measuring = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final connected = widget.state.conn == ConnState.connected;
    final verdicts = evaluateBattery(rest: _rest, crankMin: _crank, running: _running, loaded: _loaded);
    return Section(
      title: 'Test batterie et alternateur',
      trailing: _step == 0
          ? null
          : TextButton.icon(
              onPressed: _measuring
                  ? null
                  : () => setState(() {
                        _step = 0;
                        _rest = _crank = _running = _loaded = null;
                      }),
              icon: const Icon(Icons.restart_alt),
              label: const Text('Recommencer'),
            ),
      children: [
        if (_step < _steps.length)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Étape ${_step + 1} sur 4 : ${_steps[_step].$1}', style: theme.textTheme.titleSmall),
                const SizedBox(height: 4),
                Text(_steps[_step].$2),
                const SizedBox(height: 12),
                Row(children: [
                  FilledButton.icon(
                    onPressed: !connected || _measuring ? null : _measure,
                    icon: _measuring
                        ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Icon(Icons.bolt),
                    label: Text(_steps[_step].$3),
                  ),
                  const SizedBox(width: 16),
                  if (_now != null && _measuring) Text('${_now!.toStringAsFixed(1)} V', style: theme.textTheme.titleLarge),
                  if (_step == 3 && !_measuring)
                    TextButton(onPressed: () => setState(() => _step = 4), child: const Text('Passer')),
                ]),
                if (!connected) const Text('Connecte-toi pour faire le test.'),
              ]),
            ),
          ),
        if (_error != null) Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
        for (final b in verdicts)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(levelIcon(b.level), color: levelColor(b.level)),
            title: Row(children: [
              Expanded(child: Text(b.title)),
              Text(b.value, style: theme.textTheme.titleSmall?.copyWith(color: levelColor(b.level))),
            ]),
            subtitle: Text('Normal : ${b.normal}. ${b.advice}'),
          ),
      ],
    );
  }
}

class _AutotestSection extends StatelessWidget {
  const _AutotestSection({required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tests = [...state.monitorTests]..sort((a, b) {
        int rank(MonitorTest t) => !t.passed ? 0 : t.margin < 15 ? 1 : 2;
        final c = rank(a).compareTo(rank(b));
        return c != 0 ? c : a.mid.compareTo(b.mid);
      });
    final key = HistoryEntry.keyFor(state.vehicle);
    final sessions = state.autotests.sessionsFor(key).length;
    return Section(
      title: 'Autotests de la voiture',
      subtitle: 'Résultats des derniers autotests du calculateur, avec ses limites. Une valeur proche d\'une limite annonce souvent une panne avant le voyant.',
      children: [
        if (tests.isEmpty)
          const Text('Clique sur « Lire les autotests » (réseau CAN, voitures d\'environ 2008 et après).')
        else
          for (final t in tests) _TestTile(test: t, trend: state.autotests.trend(key, t.mid, t.tid)),
        if (sessions > 0)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              '$sessions relevé(s) gardé(s) pour ce véhicule. Historique limité à 20 relevés par véhicule et 512 Ko en tout.',
              style: theme.textTheme.bodySmall,
            ),
          ),
      ],
    );
  }
}

class _TestTile extends StatelessWidget {
  const _TestTile({required this.test, required this.trend});
  final MonitorTest test;
  final List<double> trend;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = test;
    final (label, color) = !t.passed
        ? ('Hors limite', Colors.red.shade600)
        : t.margin < 15
            ? ('Proche de la limite', Colors.orange.shade700)
            : ('Correct', Colors.green.shade600);
    final previous = trend.length > 1 ? trend.sublist(0, trend.length - 1).reversed.take(3).toList().reversed : const <double>[];
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(t.monitorName, style: theme.textTheme.titleSmall)),
            Text(label, style: theme.textTheme.labelLarge?.copyWith(color: color)),
          ]),
          Text(t.testName, style: theme.textTheme.bodySmall),
          const SizedBox(height: 8),
          LayoutBuilder(builder: (context, c) {
            final pos = t.position.clamp(0.0, 1.0);
            return Stack(clipBehavior: Clip.none, children: [
              Container(
                height: 8,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(4),
                  gradient: LinearGradient(colors: [
                    t.hasLowLimit ? Colors.orange.shade200 : Colors.green.shade300,
                    Colors.green.shade300,
                    Colors.green.shade300,
                    t.hasHighLimit ? Colors.orange.shade200 : Colors.green.shade300,
                  ], stops: const [0, 0.15, 0.85, 1]),
                ),
              ),
              Positioned(
                left: (c.maxWidth * pos - 6).clamp(-6, c.maxWidth - 6),
                top: -4,
                child: Container(width: 12, height: 16, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(3))),
              ),
            ]);
          }),
          const SizedBox(height: 6),
          Row(children: [
            Text(t.fmt(t.min), style: theme.textTheme.bodySmall),
            Expanded(child: Center(child: Text('Mesuré : ${t.fmt(t.value)}', style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)))),
            Text(t.fmt(t.max), style: theme.textTheme.bodySmall),
          ]),
          if (previous.isNotEmpty)
            Text('Relevés précédents : ${previous.map(t.fmt).join(', puis ')}', style: theme.textTheme.bodySmall),
        ]),
      ),
    );
  }
}
