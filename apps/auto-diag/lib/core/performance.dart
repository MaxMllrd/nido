/// Mesure des performances à partir de la vitesse lue par la prise OBD.
library;

enum PerfMode {
  zeroTo100('0 à 100 km/h', 0, 100),
  eightyTo120('Reprise 80 à 120 km/h', 80, 120);

  const PerfMode(this.label, this.from, this.to);
  final String label;
  final double from;
  final double to;
}

enum PerfPhase { waiting, armed, running, done }

class PerfSample {
  PerfSample(this.t, this.speed);
  final double t; // secondes
  final double speed; // km/h
}

/// Analyse une suite d'échantillons de vitesse pour un essai.
///
/// La puissance est estimée par P = m·a·v + résistance au roulement +
/// résistance de l'air. C'est une puissance à la roue approximative : la
/// précision dépend de la masse saisie, de la pente et du vent.
class PerfAnalyzer {
  PerfAnalyzer(this.mode, {required this.massKg, this.cda = 0.7, this.crr = 0.012});

  final PerfMode mode;
  final double massKg;
  final double cda;
  final double crr;

  PerfPhase phase = PerfPhase.waiting;
  double? startT;
  double? result; // durée en secondes
  double maxPowerKw = 0;
  double currentSpeed = 0;
  final List<PerfSample> samples = [];
  PerfSample? _prev;

  /// Durée écoulée depuis le départ (pendant l'essai).
  double elapsed(double now) => startT == null ? 0 : (result ?? now - startT!);

  double get maxPowerHp => maxPowerKw / 0.7355;

  static double _interp(PerfSample a, PerfSample b, double target) {
    if (b.speed == a.speed) return b.t;
    final k = (target - a.speed) / (b.speed - a.speed);
    return a.t + k * (b.t - a.t);
  }

  void add(PerfSample s) {
    currentSpeed = s.speed;
    final prev = _prev;
    _prev = s;
    switch (phase) {
      case PerfPhase.waiting:
        if (mode == PerfMode.zeroTo100 ? s.speed == 0 : (s.speed < mode.from && s.speed > mode.from - 30)) {
          phase = PerfPhase.armed;
        }
      case PerfPhase.armed:
        if (mode == PerfMode.zeroTo100) {
          if (s.speed > 0 && prev != null) {
            // Départ : dernier instant à l'arrêt.
            startT = prev.t;
            phase = PerfPhase.running;
            samples..clear()..add(prev)..add(s);
          }
        } else {
          if (s.speed >= mode.from && prev != null && prev.speed < mode.from) {
            startT = _interp(prev, s, mode.from);
            phase = PerfPhase.running;
            samples..clear()..add(prev)..add(s);
          } else if (s.speed <= mode.from - 30) {
            phase = PerfPhase.waiting;
          }
        }
      case PerfPhase.running:
        samples.add(s);
        _updatePower();
        if (s.speed >= mode.to && prev != null) {
          result = _interp(prev, s, mode.to) - startT!;
          phase = PerfPhase.done;
        } else if (prev != null && s.speed < prev.speed - 5) {
          // Freinage ou lever de pied net : essai annulé.
          reset();
        }
      case PerfPhase.done:
        break;
    }
  }

  void _updatePower() {
    // Pente de la vitesse sur une fenêtre d'environ 1 s (régression linéaire).
    if (samples.length < 4) return;
    final last = samples.last;
    final window = samples.where((x) => last.t - x.t <= 1.0).toList();
    if (window.length < 3) return;
    final n = window.length;
    final mt = window.map((x) => x.t).reduce((a, b) => a + b) / n;
    final mv = window.map((x) => x.speed).reduce((a, b) => a + b) / n;
    var num = 0.0, den = 0.0;
    for (final x in window) {
      num += (x.t - mt) * (x.speed - mv);
      den += (x.t - mt) * (x.t - mt);
    }
    if (den == 0) return;
    final accel = (num / den) / 3.6; // m/s²
    final v = mv / 3.6; // m/s
    const rho = 1.2, g = 9.81;
    final power = massKg * accel * v + crr * massKg * g * v + 0.5 * rho * cda * v * v * v;
    if (power / 1000 > maxPowerKw) maxPowerKw = power / 1000;
  }

  void reset() {
    phase = PerfPhase.waiting;
    startT = null;
    result = null;
    maxPowerKw = 0;
    samples.clear();
  }
}
