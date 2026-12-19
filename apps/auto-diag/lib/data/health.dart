/// Bilan santé : les valeurs du moteur comparées aux valeurs normales d'une
/// voiture en bon état, selon les conditions (moteur froid ou chaud, ralenti
/// ou en roulant, essence ou diesel).
///
/// Ce sont des repères généraux : chaque moteur a ses particularités, une
/// valeur « à surveiller » n'est pas forcément une panne.
library;

import 'dart:math' as math;

import '../core/mode06.dart';
import '../core/elm327.dart';
import '../core/obd_parser.dart';
import '../core/pids.dart';
import 'vehicle.dart';

enum HealthLevel {
  ok('Normal'),
  info('Info'),
  warn('À surveiller'),
  alert('Anormal');

  const HealthLevel(this.label);
  final String label;
}

class HealthCheck {
  HealthCheck(this.title, this.value, this.normal, this.level, this.advice, {this.pid});
  final String title;
  final String value;
  final String normal;
  final HealthLevel level;
  final String advice;
  final int? pid;
}

/// Conditions de mesure déduites des valeurs.
class HealthContext {
  HealthContext(this.v, this.vehicle);
  final Map<int, double> v;
  final Vehicle vehicle;

  bool get diesel => vehicle.fuel.toLowerCase().contains('diesel');
  double? get rpm => v[0x0C];
  double? get speed => v[0x0D];
  double? get coolant => v[0x05];
  bool get running => (rpm ?? 0) > 300;
  bool get warm => (coolant ?? 0) >= 75;
  bool get idle => running && (speed ?? 0) < 3 && (rpm ?? 0) < 1300;

  /// Cylindrée en litres lue dans la motorisation (« 1.5 dCi » → 1,5).
  double? get displacement {
    final m = RegExp(r'(\d)[.,](\d)').firstMatch(vehicle.engine);
    return m == null ? null : double.parse('${m.group(1)}.${m.group(2)}');
  }
}

String _f(int pid, double v) => pidById[pid]?.format(v) ?? v.toStringAsFixed(1);
String _n(num a, num b, String unit) => '${_num(a)} à ${_num(b)} $unit'.trim();
String _num(num x) => x == x.roundToDouble() ? x.round().toString() : x.toStringAsFixed(1).replaceAll('.', ',');

/// Compare les valeurs du moment aux normales. [history] : dernières valeurs
/// de chaque PID (pour juger si une sonde lambda oscille).
List<HealthCheck> evaluateLive(Map<int, double> values, Vehicle vehicle, {Map<int, List<double>> history = const {}}) {
  final c = HealthContext(values, vehicle);
  final out = <HealthCheck>[];
  void add(int pid, String normal, HealthLevel level, String advice) =>
      out.add(HealthCheck(pidById[pid]?.label ?? 'PID $pid', _f(pid, values[pid]!), normal, level, advice, pid: pid));

  // Température d'eau
  final t = c.coolant;
  if (t != null) {
    if (t > 110) {
      add(0x05, '80 à 105 °C', HealthLevel.alert, 'Surchauffe : arrête-toi, vérifie le niveau de liquide, le ventilateur et la pompe à eau.');
    } else if (t > 105) {
      add(0x05, '80 à 105 °C', HealthLevel.warn, 'Un peu chaud : surveille, surtout dans les bouchons (ventilateur, radiateur encrassé).');
    } else if (c.running && t < 70 && (values[0x1F] ?? 0) > 900) {
      add(0x05, '80 à 105 °C', HealthLevel.warn, 'Moteur toujours froid après 15 min : thermostat probablement bloqué ouvert.');
    } else if (!c.warm) {
      add(0x05, '80 à 105 °C une fois chaud', HealthLevel.info, 'Moteur froid : refais le bilan moteur chaud pour des repères fiables.');
    } else {
      add(0x05, '80 à 105 °C', HealthLevel.ok, 'Température de fonctionnement correcte.');
    }
  }

  // Régime de ralenti (moteur chaud)
  final rpm = c.rpm;
  if (rpm != null && c.idle && c.warm) {
    final (lo, hi) = c.diesel ? (750.0, 950.0) : (600.0, 950.0);
    if (rpm > 1100) {
      add(0x0C, _n(lo, hi, 'tr/min'), HealthLevel.warn, 'Ralenti élevé : prise d\'air, papillon encrassé ou climatisation en marche.');
    } else if (rpm < lo - 80) {
      add(0x0C, _n(lo, hi, 'tr/min'), HealthLevel.warn, 'Ralenti bas : papillon ou vanne de ralenti encrassés, risque de calage.');
    } else {
      add(0x0C, _n(lo, hi, 'tr/min'), HealthLevel.ok, 'Ralenti stable dans la norme.');
    }
  }

  // Corrections de mélange
  for (final (st, lt, bank) in [(0x06, 0x07, 1), (0x08, 0x09, 2)]) {
    final l = values[lt];
    final s = values[st];
    if (l != null) {
      final total = l + (s ?? 0);
      final level = !c.warm
          ? HealthLevel.info
          : total.abs() > 15 || l.abs() > 10
              ? HealthLevel.alert
              : l.abs() > 5
                  ? HealthLevel.warn
                  : HealthLevel.ok;
      final advice = switch (level) {
        HealthLevel.ok => 'Mélange bien dosé, le calculateur corrige peu.',
        HealthLevel.info => 'Moteur froid : les corrections ne sont pas encore significatives.',
        _ => total > 0
            ? 'Le calculateur ajoute du carburant (banc $bank) : prise d\'air, débitmètre encrassé ou pression d\'essence faible.'
            : 'Le calculateur retire du carburant (banc $bank) : injecteur qui fuit, pression trop forte ou sonde lambda.',
      };
      add(lt, '-5 à +5 % (court + long terme < 10 %)', level, advice);
    }
  }

  // Débit d'air au ralenti chaud
  final maf = values[0x10];
  final disp = c.displacement;
  if (maf != null && c.idle && c.warm) {
    if (disp == null) {
      add(0x10, 'Renseigne la cylindrée dans la motorisation', HealthLevel.info, 'Ex. « 1.5 dCi » : la cylindrée sert à juger le débit d\'air.');
    } else {
      final lo = disp * (c.diesel ? 2.5 : 1.8), hi = disp * (c.diesel ? 6 : 4.5);
      add(
          0x10,
          _n(lo, hi, 'g/s'),
          maf < lo * 0.8 ? HealthLevel.warn : maf > hi * 1.3 ? HealthLevel.warn : HealthLevel.ok,
          maf < lo * 0.8
              ? 'Débit faible pour ce moteur : débitmètre encrassé ou prise d\'air après le débitmètre.'
              : maf > hi * 1.3
                  ? 'Débit élevé au ralenti : charge inhabituelle (clim, alternateur) ou débitmètre qui dérive.'
                  : 'Débit d\'air cohérent avec la cylindrée.');
    }
  }

  // Pression d'admission au ralenti
  final map = values[0x0B];
  if (map != null && c.idle && c.warm) {
    if (c.diesel) {
      add(0x0B, '95 à 110 kPa (sans dépression)', map < 85 || map > 125 ? HealthLevel.warn : HealthLevel.ok,
          map < 85 || map > 125 ? 'Valeur inhabituelle au ralenti : capteur de pression ou turbo à vérifier.' : 'Pression normale au ralenti.');
    } else {
      add(0x0B, '25 à 45 kPa', map > 55 ? HealthLevel.warn : HealthLevel.ok,
          map > 55 ? 'Dépression faible : prise d\'air, distribution décalée ou compression faible.' : 'Bonne dépression au ralenti.');
    }
  }

  // Charge moteur au ralenti
  final load = values[0x04];
  if (load != null && c.idle && c.warm) {
    add(0x04, '15 à 35 %', load > 45 ? HealthLevel.warn : HealthLevel.ok,
        load > 45 ? 'Charge élevée au ralenti : consommateurs allumés, frottements ou capteur qui dérive.' : 'Charge normale au ralenti.');
  }

  // Sondes lambda (essence, moteur chaud)
  if (!c.diesel && c.warm && c.running) {
    final up = history[0x14];
    if (up != null && up.length >= 10) {
      final spread = up.reduce(math.max) - up.reduce(math.min);
      final mean = up.reduce((a, b) => a + b) / up.length;
      final ok = spread > 0.5;
      out.add(HealthCheck('Lambda amont', 'oscille entre ${up.reduce(math.min).toStringAsFixed(2)} et ${up.reduce(math.max).toStringAsFixed(2)} V',
          'oscille entre 0,1 et 0,9 V', ok ? HealthLevel.ok : HealthLevel.warn,
          ok ? 'La sonde amont réagit bien.' : mean < 0.3 ? 'Sonde bloquée côté pauvre : prise d\'air ou sonde usée.' : mean > 0.6 ? 'Sonde bloquée côté riche : excès de carburant ou sonde usée.' : 'Sonde lente : probablement encrassée ou usée.',
          pid: 0x14));
    }
    final down = history[0x15];
    if (down != null && down.length >= 10) {
      final spread = down.reduce(math.max) - down.reduce(math.min);
      out.add(HealthCheck('Lambda aval', 'varie de ${spread.toStringAsFixed(2)} V', 'stable vers 0,6 à 0,8 V',
          spread > 0.4 ? HealthLevel.warn : HealthLevel.ok,
          spread > 0.4 ? 'La sonde aval oscille comme l\'amont : le catalyseur stocke mal l\'oxygène (usé).' : 'Sonde aval stable : catalyseur efficace.',
          pid: 0x15));
    }
  }

  // Tension
  final volt = values[0x42];
  if (volt != null) {
    if (c.running) {
      add(0x42, '13,5 à 14,8 V moteur tournant', volt < 13.0 ? HealthLevel.alert : volt < 13.5 ? HealthLevel.warn : volt > 15.0 ? HealthLevel.alert : HealthLevel.ok,
          volt < 13.5 ? 'Charge insuffisante : courroie, alternateur ou régulateur.' : volt > 15.0 ? 'Surcharge : régulateur d\'alternateur défaillant, la batterie peut souffrir.' : 'Charge correcte.');
    } else {
      add(0x42, '12,4 à 12,8 V moteur coupé', volt < 12.2 ? HealthLevel.warn : HealthLevel.ok,
          volt < 12.2 ? 'Batterie déchargée ou fatiguée : fais le test batterie.' : 'Batterie bien chargée.');
    }
  }

  // Huile
  final oil = values[0x5C];
  if (oil != null && c.running && c.warm) {
    add(0x5C, '80 à 120 °C', oil > 130 ? HealthLevel.alert : oil > 120 ? HealthLevel.warn : HealthLevel.ok,
        oil > 120 ? 'Huile très chaude : niveau, radiateur d\'huile, conduite très sollicitée.' : 'Température d\'huile correcte.');
  }

  // Pression de rampe (diesel au ralenti)
  final rail = values[0x23];
  if (rail != null && c.diesel && c.idle && c.warm) {
    add(0x23, '250 à 400 bar au ralenti', rail < 200 ? HealthLevel.warn : HealthLevel.ok,
        rail < 200 ? 'Pression faible : filtre à gazole colmaté, pompe de gavage ou injecteur qui fuit en retour.' : 'Pression de rampe correcte.');
  }

  // Air d'admission
  final iat = values[0x0F];
  if (iat != null) {
    final ext = values[0x46];
    final hot = ext != null ? iat - ext > 35 && (c.speed ?? 0) > 50 : iat > 70;
    add(0x0F, ext != null ? 'quelques degrés au-dessus de l\'extérieur en roulant' : 'moins de 60 °C en roulant', hot ? HealthLevel.warn : HealthLevel.ok,
        hot ? 'Air très chaud en roulant : échangeur (intercooler) encrassé ou capteur qui dérive.' : 'Température d\'air cohérente.');
  }

  // Carburant
  final fuel = values[0x2F];
  if (fuel != null && fuel < 10) add(0x2F, 'plus de 10 %', HealthLevel.warn, 'Réserve : pense à faire le plein.');

  return out;
}

/// Note globale sur 100.
class HealthScore {
  HealthScore(this.score, this.reasons);
  final int score;
  final List<String> reasons;

  String get label => score >= 85
      ? 'Bonne santé'
      : score >= 65
          ? 'Quelques points à surveiller'
          : score >= 40
              ? 'À faire vérifier'
              : 'Problèmes importants';
}

HealthScore computeScore({
  List<HealthCheck> checks = const [],
  List<DtcReading> dtcs = const [],
  MilStatus? mil,
  List<MonitorTest> tests = const [],
  double? battery,
}) {
  var score = 100.0;
  final reasons = <String>[];
  void hit(double n, String why) {
    score -= n;
    reasons.add('-${n.round()} : $why');
  }

  for (final c in checks) {
    if (c.level == HealthLevel.alert) hit(15, '${c.title} anormal');
    if (c.level == HealthLevel.warn) hit(6, '${c.title} à surveiller');
  }
  final stored = dtcs.where((d) => d.status != DtcStatus.pending).length;
  final pending = dtcs.where((d) => d.status == DtcStatus.pending).length;
  if (stored > 0) hit(math.min(30, stored * 10).toDouble(), '$stored code(s) défaut enregistré(s)');
  if (pending > 0) hit(math.min(10, pending * 4).toDouble(), '$pending code(s) en attente');
  if (mil?.milOn ?? false) hit(10, 'voyant moteur allumé');
  final failed = tests.where((t) => !t.passed).length;
  final close = tests.where((t) => t.passed && t.margin < 15).length;
  if (failed > 0) hit(math.min(20, failed * 8).toDouble(), '$failed autotest(s) hors limite');
  if (close > 0) hit(math.min(10, close * 3).toDouble(), '$close autotest(s) proche(s) de la limite');
  if (battery != null && battery < 12.2) hit(8, 'batterie faible');
  return HealthScore(score.clamp(0, 100).round(), reasons);
}

/// Texte court du bilan pour l'assistant IA.
String healthSummaryText(List<HealthCheck> checks) => [
      for (final c in checks) '- ${c.title} : ${c.value} (normal : ${c.normal}) → ${c.level.label}. ${c.advice}',
    ].join('\n');
