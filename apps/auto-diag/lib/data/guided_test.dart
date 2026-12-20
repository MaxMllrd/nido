// Tests guidés pour isoler la cause d'un code défaut : contrôles à faire à
// la main (questions oui / non) et mesures enregistrées en direct, puis un
// verdict. Il y a un test spécifique pour les familles de codes courantes
// et un test générique, construit à partir des pièces du code, pour tous
// les autres.

import 'dart:math';

import 'repair.dart';
import 'vehicle.dart';

class Finding {
  const Finding(this.text, {this.componentId, this.suspect = false});
  final String text;
  final String? componentId;

  /// true = oriente vers une panne, false = élément vérifié correct.
  final bool suspect;
}

typedef Recordings = Map<String, Map<int, List<double>>>;

class TestStep {
  /// Contrôle à faire à la main, avec ce que signifie « oui ».
  const TestStep.question(this.id, this.title, this.instruction, {required this.yes, required this.no})
      : pids = const [],
        seconds = 0,
        analyze = null;

  /// Mesure en direct pendant [seconds] secondes.
  const TestStep.measure(this.id, this.title, this.instruction, {required this.pids, required this.seconds, required this.analyze})
      : yes = null,
        no = null;

  final String id;
  final String title;
  final String instruction;
  final Finding? yes;
  final Finding? no;
  final List<int> pids;
  final int seconds;
  final List<Finding> Function(Recordings rec, Vehicle v)? analyze;

  bool get isMeasure => analyze != null;
}

class GuidedTest {
  const GuidedTest(this.title, this.intro, this.steps);
  final String title;
  final String intro;
  final List<TestStep> steps;
}

// --- Outils de calcul -------------------------------------------------------

double? _max(List<double>? l) => l == null || l.isEmpty ? null : l.reduce(max);
double? _min(List<double>? l) => l == null || l.isEmpty ? null : l.reduce(min);
double? _avg(List<double>? l) => l == null || l.isEmpty ? null : l.reduce((a, b) => a + b) / l.length;
double? _sd(List<double>? l) {
  final a = _avg(l);
  if (a == null || l!.length < 3) return null;
  return sqrt(l.map((x) => (x - a) * (x - a)).reduce((x, y) => x + y) / l.length);
}

/// Nombre de passages au-dessus / en dessous de [mid] (oscillations d'une sonde).
int _crossings(List<double>? l, double mid) {
  if (l == null || l.length < 2) return 0;
  var n = 0;
  for (var i = 1; i < l.length; i++) {
    if ((l[i - 1] - mid).sign != (l[i] - mid).sign) n++;
  }
  return n;
}

bool _diesel(Vehicle v) => v.fuel.toLowerCase().contains('diesel');

const _noData = Finding('La voiture n\'a pas donné ces valeurs : passe à l\'étape suivante.');

// --- Tests spécifiques -------------------------------------------------------

List<TestStep> _turboSteps() => [
      const TestStep.question('t_hoses', 'Durites et échangeur', 'Moteur arrêté : regarde les durites entre le turbo, l\'échangeur et l\'admission. Y a-t-il une durite fendue, un collier desserré ou des traces d\'huile grasse ?',
          yes: Finding('Fuite visible sur le circuit d\'air comprimé : c\'est la cause la plus probable.', componentId: 'intercooler', suspect: true),
          no: Finding('Durites et colliers visiblement en bon état.', componentId: 'intercooler')),
      const TestStep.question('t_rod', 'Actionneur du turbo', 'Regarde la tige de l\'actionneur du turbo pendant que quelqu\'un démarre puis coupe le moteur (ou pousse-la à la main moteur froid). Est-ce qu\'elle reste immobile ou bouge avec des à-coups ?',
          yes: Finding('Actionneur ou géométrie variable grippé : très fréquent, souvent réparable par décalaminage.', componentId: 'vnt', suspect: true),
          no: Finding('La tige de l\'actionneur bouge librement.', componentId: 'vnt')),
      const TestStep.question('t_valve', 'Électrovanne de turbo', 'Contact mis, moteur arrêté : l\'électrovanne de régulation du turbo cliquette-t-elle ? Ses petites durites de dépression sont-elles en bon état ? Réponds « oui » si tu as trouvé un problème (pas de clic, durite fendue ou débranchée).',
          yes: Finding('Électrovanne ou durites de dépression en défaut.', componentId: 'boost_valve', suspect: true),
          no: Finding('Électrovanne et durites de dépression correctes.', componentId: 'boost_valve')),
      TestStep.measure('t_idle', 'Capteur de pression au repos', 'Moteur arrêté, contact mis (ou au ralenti) : le logiciel compare la pression d\'admission à la pression atmosphérique.',
          pids: const [0x0B, 0x33], seconds: 5, analyze: (rec, v) {
        final map = _avg(rec['t_idle']?[0x0B]);
        final baro = _avg(rec['t_idle']?[0x33]) ?? 101;
        if (map == null) return const [_noData];
        if (map < baro - 25 && map > 20) {
          return const [Finding('Au ralenti, la dépression d\'admission est normale (moteur atmosphérique ou ralenti).', componentId: 'map')];
        }
        if ((map - baro).abs() > 15 && map > baro) {
          return [Finding('Le capteur de pression lit ${map.round()} kPa au repos alors que l\'air est à ${baro.round()} kPa : capteur faussé ou encrassé.', componentId: 'map', suspect: true)];
        }
        return [Finding('Capteur de pression cohérent au repos (${map.round()} kPa pour ${baro.round()} kPa d\'air).', componentId: 'map')];
      }),
      TestStep.measure('t_pull', 'Essai sur route', 'Sur une route dégagée et en toute sécurité : en 3e, à environ 1 500 tr/min, accélère à fond jusqu\'à 3 500 tr/min. Le passager lance la mesure juste avant.',
          pids: const [0x0B, 0x10, 0x0C, 0x33], seconds: 15, analyze: (rec, v) {
        final r = rec['t_pull'] ?? const {};
        final mapMax = _max(r[0x0B]);
        final rpmMax = _max(r[0x0C]);
        final mafMax = _max(r[0x10]);
        final baro = _avg(r[0x33]) ?? _avg(rec['t_idle']?[0x33]) ?? 101;
        if (mapMax == null || rpmMax == null) return const [_noData];
        if (rpmMax < 2500) return [Finding('Le régime n\'a atteint que ${rpmMax.round()} tr/min : refais l\'essai en montant jusqu\'à 3 500 tr/min.')];
        final boost = mapMax - baro;
        final expected = _diesel(v) ? 80.0 : 50.0;
        final out = <Finding>[Finding('Pression maximale : ${(boost / 100).toStringAsFixed(2)} bar au-dessus de l\'air ambiant (attendu : au moins ${(expected / 100).toStringAsFixed(1)} bar).')];
        if (boost > expected * 1.5) {
          out.add(const Finding('Surpression : l\'actionneur reste fermé ou l\'électrovanne ne régule plus.', componentId: 'vnt', suspect: true));
        } else if (boost >= expected * 0.85) {
          out.add(const Finding('La pression est correcte pendant cet essai : le défaut est intermittent. Surveille l\'actionneur (grippage à chaud) et les durites sous pression.', componentId: 'vnt'));
        } else if (mafMax != null && mafMax > (_diesel(v) ? 60 : 45)) {
          out.add(Finding('Beaucoup d\'air entre (${mafMax.round()} g/s) mais la pression ne monte pas : l\'air s\'échappe après le turbo, cherche une fuite de durite ou d\'échangeur.', componentId: 'intercooler', suspect: true));
        } else {
          out.add(const Finding('Peu d\'air et peu de pression : le turbo ne charge pas. Actionneur ou géométrie grippée, électrovanne, ou turbo usé.', componentId: 'vnt', suspect: true));
        }
        return out;
      }),
    ];

List<TestStep> _mixtureSteps() => [
      TestStep.measure('m_idle', 'Corrections au ralenti', 'Moteur chaud au ralenti, sans toucher à rien.', pids: const [0x06, 0x07, 0x10, 0x0C], seconds: 20, analyze: (rec, v) {
        final st = _avg(rec['m_idle']?[0x06]);
        final lt = _avg(rec['m_idle']?[0x07]);
        if (st == null || lt == null) return const [_noData];
        final total = st + lt;
        return [Finding('Correction totale au ralenti : ${total.toStringAsFixed(1)} % (normal entre -10 et +10 %).', suspect: total.abs() > 10)];
      }),
      TestStep.measure('m_2500', 'Corrections à 2 500 tr/min', 'Maintiens le moteur à environ 2 500 tr/min, à l\'arrêt, pendant la mesure.', pids: const [0x06, 0x07, 0x10, 0x0C], seconds: 20, analyze: (rec, v) {
        final i = rec['m_idle'] ?? const {};
        final h = rec['m_2500'] ?? const {};
        final idle = (_avg(i[0x06]) ?? 0) + (_avg(i[0x07]) ?? 0);
        final high = (_avg(h[0x06]) ?? double.nan) + (_avg(h[0x07]) ?? 0);
        if (high.isNaN) return const [_noData];
        if (idle > 10 && high < idle - 6) {
          return const [Finding('Le mélange est pauvre surtout au ralenti et s\'améliore en accélérant : signe typique d\'une prise d\'air.', componentId: 'intake_leak', suspect: true)];
        }
        if (idle > 10 && high > 10) {
          return const [Finding('Mélange pauvre à tous les régimes : débitmètre faussé ou manque de carburant (pompe, filtre).', componentId: 'maf', suspect: true)];
        }
        if (idle < -10 || high < -10) {
          return const [Finding('Mélange trop riche : injecteur qui fuit, débitmètre ou sonde lambda.', componentId: 'injectors', suspect: true)];
        }
        return [Finding('Corrections normales (${idle.toStringAsFixed(1)} % au ralenti, ${high.toStringAsFixed(1)} % à 2 500 tr/min) : défaut intermittent.')];
      }),
    ];

List<TestStep> _misfireSteps() => [
      TestStep.measure('f_idle', 'Stabilité du ralenti', 'Moteur chaud au ralenti.', pids: const [0x0C], seconds: 15, analyze: (rec, v) {
        final sd = _sd(rec['f_idle']?[0x0C]);
        if (sd == null) return const [_noData];
        return [Finding('Variation du régime au ralenti : ±${sd.round()} tr/min${sd > 40 ? ' (instable, ratés probables)' : ' (stable)'}.', suspect: sd > 40)];
      }),
      const TestStep.question('f_swap', 'Inversion de bobine', 'Moteur arrêté : inverse la bobine du cylindre en défaut avec celle d\'un cylindre voisin, efface le code et roule. Le raté a-t-il changé de cylindre ?',
          yes: Finding('Le raté suit la bobine : c\'est la bobine.', componentId: 'coils', suspect: true),
          no: Finding('Le raté reste sur le même cylindre : regarde la bougie, puis l\'injecteur de ce cylindre.', componentId: 'plugs', suspect: true)),
      const TestStep.question('f_plug', 'État de la bougie', 'Démonte la bougie du cylindre en défaut. Est-elle usée, fissurée, très noire ou mouillée ?',
          yes: Finding('Bougie en mauvais état : remplace le jeu complet.', componentId: 'plugs', suspect: true),
          no: Finding('Bougie correcte.', componentId: 'plugs')),
    ];

List<TestStep> _catalystSteps() => [
      TestStep.measure('c_o2', 'Sondes avant et après le catalyseur', 'Moteur bien chaud (après 15 min de route), à 2 000 tr/min à l\'arrêt.', pids: const [0x14, 0x15], seconds: 20, analyze: (rec, v) {
        final up = rec['c_o2']?[0x14];
        final down = rec['c_o2']?[0x15];
        if (up == null || down == null) return const [_noData];
        final cu = _crossings(up, 0.45);
        final cd = _crossings(down, 0.45);
        final out = <Finding>[Finding('Oscillations : sonde avant $cu, sonde arrière $cd.')];
        if (cu < 4) {
          out.add(const Finding('La sonde avant oscille trop peu : elle est lente ou usée, à vérifier avant le catalyseur.', componentId: 'o2_up', suspect: true));
        } else if (cd > cu * 0.6) {
          out.add(const Finding('La sonde arrière copie la sonde avant : le catalyseur ne stocke plus l\'oxygène, il est usé.', componentId: 'cat', suspect: true));
        } else {
          out.add(const Finding('La sonde arrière reste stable : le catalyseur fonctionne à ce moment. Cherche une fuite d\'échappement ou une sonde arrière faussée.', componentId: 'exhaust_leak'));
        }
        return out;
      }),
    ];

List<TestStep> _coolingSteps() => [
      TestStep.measure('w_warm', 'Montée en température', 'Démarre le moteur froid et laisse-le tourner (ou roule doucement) pendant la mesure de 3 minutes.', pids: const [0x05], seconds: 180, analyze: (rec, v) {
        final t = rec['w_warm']?[0x05];
        if (t == null || t.length < 3) return const [_noData];
        final rise = t.last - t.first;
        final maxT = _max(t)!;
        if (maxT > 108) return [Finding('Température trop haute (${maxT.round()} °C) : niveau, ventilateur, pompe à eau ou thermostat bloqué fermé.', componentId: 'radiator', suspect: true)];
        if (t.first > 70) return [Finding('Le moteur était déjà chaud (${t.first.round()} °C) : refais l\'essai moteur froid pour juger le thermostat.')];
        if (rise < 15) return [Finding('Le moteur chauffe très lentement (+${rise.round()} °C en 3 min) : thermostat bloqué ouvert.', componentId: 'thermostat', suspect: true)];
        return [Finding('Montée en température normale (+${rise.round()} °C en 3 min).', componentId: 'thermostat')];
      }),
    ];

List<TestStep> _chargingSteps() => [
      TestStep.measure('e_run', 'Tension moteur tournant', 'Moteur au ralenti, puis allume phares, ventilation et dégivrage arrière pendant la mesure.', pids: const [0x42], seconds: 15, analyze: (rec, v) {
        final l = rec['e_run']?[0x42];
        if (l == null) return const [_noData];
        final lo = _min(l)!, hi = _max(l)!;
        if (hi > 15.0) return [Finding('Tension trop haute (${hi.toStringAsFixed(1)} V) : régulateur d\'alternateur défaillant.', componentId: 'alternator', suspect: true)];
        if (lo < 13.2) return [Finding('Tension trop basse (${lo.toStringAsFixed(1)} V) : alternateur faible, courroie qui patine ou mauvaise masse.', componentId: 'alternator', suspect: true)];
        return [Finding('Charge correcte (${lo.toStringAsFixed(1)} à ${hi.toStringAsFixed(1)} V).', componentId: 'alternator')];
      }),
    ];

List<TestStep> _componentChecks(RepairFocus f) => [
      for (final c in f.highlighted.take(4))
        TestStep.question('k_${c.id}', c.name, '${c.test}\n\nAs-tu trouvé un problème ?',
            yes: Finding('${c.name} : problème constaté.', componentId: c.id, suspect: true),
            no: Finding('${c.name} : contrôle correct.', componentId: c.id)),
    ];

const _connectorStep = TestStep.question('k_wiring', 'Connecteur et faisceau', 'Débranche le connecteur de la pièce concernée : broches vertes, tordues ou fil abîmé ? Nettoie, rebranche bien à fond.',
    yes: Finding('Connecteur ou fil abîmé : répare-le, efface le code et vérifie s\'il revient.', componentId: 'grounds', suspect: true),
    no: Finding('Connecteur et fils en bon état.', componentId: 'grounds'));

bool _inRange(String code, String from, String to) => code.compareTo(from) >= 0 && code.compareTo(to) <= 0;

/// Test guidé pour un code : spécifique quand la famille est connue, sinon
/// construit à partir des pièces du code. Tous les codes ont un test.
GuidedTest guidedTestFor(String code, RepairFocus f, Vehicle v) {
  final c = code.toUpperCase();
  final circuit = c.length == 5 && RegExp(r'[0-9]$').hasMatch(c) && f.highlighted.any((x) => x.id == 'grounds');
  List<TestStep> specific = const [];
  var title = 'Test guidé – ${f.system.name}';
  var intro = 'Contrôles du plus simple au plus pénible, en commençant par les pièces les plus probables.';
  if (['P0299', 'P0234', 'P2263', 'P0049'].contains(c) || _inRange(c, 'P0045', 'P0048') || _inRange(c, 'P0243', 'P0250') || _inRange(c, 'P2562', 'P2565')) {
    specific = _turboSteps();
    title = 'Test guidé – pression de turbo';
    intro = 'Trois contrôles à l\'arrêt, une mesure au repos, puis un essai sur route enregistré. Le logiciel compare à ce que doit faire un moteur ${_diesel(v) ? 'diesel turbo' : 'turbo'}.';
  } else if (['P0170', 'P0171', 'P0172', 'P0173', 'P0174', 'P0175'].contains(c) || _inRange(c, 'P2177', 'P2190') || _inRange(c, 'P0100', 'P0104')) {
    specific = _mixtureSteps();
    title = 'Test guidé – mélange air / carburant';
  } else if (_inRange(c, 'P0300', 'P0316') || _inRange(c, 'P0351', 'P0362') || _inRange(c, 'P2300', 'P2335')) {
    specific = _diesel(v) ? const [] : _misfireSteps();
    title = 'Test guidé – ratés d\'allumage';
  } else if (['P0420', 'P0421', 'P0422', 'P0430', 'P0431', 'P0432'].contains(c)) {
    specific = _catalystSteps();
    title = 'Test guidé – catalyseur';
  } else if (_inRange(c, 'P0115', 'P0128') || ['P0217', 'P2181'].contains(c)) {
    specific = _coolingSteps();
    title = 'Test guidé – refroidissement';
  } else if (_inRange(c, 'P0560', 'P0563') || _inRange(c, 'P0620', 'P0626') || _inRange(c, 'P2500', 'P2504')) {
    specific = _chargingSteps();
    title = 'Test guidé – charge et batterie';
  }
  final steps = <TestStep>[
    if (circuit) _connectorStep,
    ...specific,
    ..._componentChecks(f).where((s) => !specific.any((x) => x.yes?.componentId != null && x.yes?.componentId == s.yes?.componentId)),
  ];
  if (steps.isEmpty) steps.add(_connectorStep);
  return GuidedTest(title, intro, steps);
}

/// Classement final : pièces les plus suspectes d'abord.
List<(Component, int)> rankSuspects(List<Finding> findings) {
  final score = <String, int>{};
  for (final f in findings) {
    if (f.componentId == null) continue;
    score[f.componentId!] = (score[f.componentId!] ?? 0) + (f.suspect ? 2 : -1);
  }
  final out = [
    for (final e in score.entries)
      if (e.value > 0 && componentById(e.key) != null) (componentById(e.key)!, e.value),
  ]..sort((a, b) => b.$2.compareTo(a.$2));
  return out;
}
