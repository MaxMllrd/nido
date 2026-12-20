/// Estimation indicative du prix des pièces et de la main-d'œuvre.
///
/// Fourchettes de prix publics en France (pièces de marque équipementier,
/// hors pièces d'origine constructeur), observées chez les vendeurs en ligne.
/// Ce ne sont pas des devis : le prix réel dépend du véhicule et du vendeur.
library;

import 'vehicle.dart';

/// Taux horaire moyen d'un garage indépendant en France (TTC).
double garageHourlyRate = 70.0;

class PriceEstimate {
  const PriceEstimate(this.min, this.max, this.laborHours, {this.unit = ''});
  final double min;
  final double max;

  /// Temps de main-d'œuvre typique (heures).
  final double laborHours;

  /// Précision sur la quantité (ex. « les 4 »).
  final String unit;

  double get laborCost => laborHours * garageHourlyRate;
  double get mid => (min + max) / 2;

  PriceEstimate operator +(PriceEstimate o) => PriceEstimate(min + o.min, max + o.max, laborHours + o.laborHours);

  static const zero = PriceEstimate(0, 0, 0);
}

String euros(double v) => '${v.round()} €';
String range(double a, double b) => a.round() == b.round() ? euros(a) : '${a.round()} à ${b.round()} €';

class _Rule {
  const _Rule(this.keywords, this.price, {this.diesel});
  final List<String> keywords;
  final PriceEstimate price;

  /// Prix différent pour un diesel (souvent plus cher : injection, turbo…).
  final PriceEstimate? diesel;
}

/// Règles par mots-clés, de la plus précise à la plus générale.
const _rules = <_Rule>[
  _Rule(['capteur de pression de clim'], PriceEstimate(20, 60, 0.5)),
  _Rule(['électrovanne de purge'], PriceEstimate(20, 70, 0.3)),
  _Rule(['filtre à particules'], PriceEstimate(250, 900, 2.0)),
  _Rule(['additif fap'], PriceEstimate(30, 80, 0.5)),
  _Rule(['catalyseur scr'], PriceEstimate(500, 1500, 2.5)),
  _Rule(['catalyseur'], PriceEstimate(120, 600, 1.5)),
  _Rule(['turbo'], PriceEstimate(350, 1100, 4.0), diesel: PriceEstimate(400, 1300, 4.5)),
  _Rule(['actionneur de wastegate', 'géométrie variable'], PriceEstimate(60, 250, 1.5)),
  _Rule(['électrovanne de régulation de turbo'], PriceEstimate(25, 90, 0.5)),
  _Rule(['durite de turbo', 'échangeur'], PriceEstimate(25, 120, 1.0)),
  _Rule(['injecteur d\'adblue'], PriceEstimate(150, 450, 1.0)),
  _Rule(['pompe à adblue'], PriceEstimate(300, 900, 2.0)),
  _Rule(['capteur nox'], PriceEstimate(150, 450, 1.0)),
  _Rule(['adblue'], PriceEstimate(10, 25, 0.1)),
  _Rule(['injecteur'], PriceEstimate(60, 180, 0.8), diesel: PriceEstimate(150, 450, 1.5)),
  _Rule(['pompe haute pression'], PriceEstimate(250, 900, 3.0)),
  _Rule(['pompe à carburant', 'pompe à essence'], PriceEstimate(70, 250, 1.5)),
  _Rule(['régulateur de pression'], PriceEstimate(40, 200, 1.0)),
  _Rule(['capteur de pression de rampe'], PriceEstimate(40, 150, 0.8)),
  _Rule(['rampe d\'injection'], PriceEstimate(150, 500, 2.0)),
  _Rule(['raccords haute pression'], PriceEstimate(20, 80, 1.0)),
  _Rule(['bougie de préchauffage', 'bougies de préchauffage'], PriceEstimate(40, 100, 1.5, unit: 'le jeu')),
  _Rule(['boîtier / relais de préchauffage', 'relais de préchauffage'], PriceEstimate(30, 120, 0.5)),
  _Rule(['bougie'], PriceEstimate(25, 70, 0.7, unit: 'le jeu')),
  _Rule(['bobine'], PriceEstimate(25, 80, 0.3)),
  _Rule(['sonde lambda'], PriceEstimate(35, 130, 0.5)),
  _Rule(['débitmètre'], PriceEstimate(50, 180, 0.3)),
  _Rule(['vanne egr'], PriceEstimate(80, 300, 1.5)),
  _Rule(['conduits egr'], PriceEstimate(0, 30, 2.0)),
  _Rule(['corps de papillon'], PriceEstimate(80, 280, 0.8)),
  _Rule(['pédale d\'accélérateur'], PriceEstimate(50, 150, 0.5)),
  _Rule(['vanne de régulation de ralenti'], PriceEstimate(40, 120, 0.5)),
  _Rule(['électrovanne de distribution variable', 'électrovanne de distribution'], PriceEstimate(30, 120, 0.8)),
  _Rule(['déphaseur'], PriceEstimate(80, 300, 4.0)),
  _Rule(['kit de distribution', 'chaîne ou courroie de distribution'], PriceEstimate(90, 300, 4.0)),
  _Rule(['pompe à eau'], PriceEstimate(30, 120, 1.0)),
  _Rule(['courroie d\'accessoires'], PriceEstimate(30, 90, 1.0)),
  _Rule(['galet'], PriceEstimate(20, 60, 0.5)),
  _Rule(['thermostat'], PriceEstimate(15, 70, 1.0)),
  _Rule(['motoventilateur'], PriceEstimate(80, 250, 1.0)),
  _Rule(['radiateur'], PriceEstimate(70, 220, 1.5)),
  _Rule(['liquide de refroidissement'], PriceEstimate(15, 35, 0.8)),
  _Rule(['capteur de vilebrequin'], PriceEstimate(20, 70, 0.5)),
  _Rule(['capteur d\'arbre à cames'], PriceEstimate(20, 70, 0.5)),
  _Rule(['capteur de cliquetis'], PriceEstimate(20, 70, 0.8)),
  _Rule(['capteur de pression différentielle'], PriceEstimate(35, 120, 0.5)),
  _Rule(['durites du capteur fap'], PriceEstimate(5, 20, 0.3)),
  _Rule(['sonde de température'], PriceEstimate(10, 40, 0.3)),
  _Rule(['capteur abs', 'capteur de vitesse'], PriceEstimate(20, 70, 0.5)),
  _Rule(['capteur'], PriceEstimate(20, 90, 0.5)),
  _Rule(['calculateur / bloc abs', 'bloc abs'], PriceEstimate(200, 800, 2.0)),
  _Rule(['calculateur'], PriceEstimate(250, 900, 1.5)),
  _Rule(['alternateur'], PriceEstimate(120, 350, 1.5)),
  _Rule(['batterie'], PriceEstimate(70, 180, 0.3)),
  _Rule(['démarreur'], PriceEstimate(100, 300, 1.5)),
  _Rule(['plaquettes'], PriceEstimate(20, 60, 0.8, unit: 'par essieu')),
  _Rule(['disques'], PriceEstimate(40, 130, 1.0, unit: 'la paire')),
  _Rule(['tambours'], PriceEstimate(50, 130, 1.0, unit: 'la paire')),
  _Rule(['mâchoires', 'segments'], PriceEstimate(30, 80, 1.2, unit: 'par essieu')),
  _Rule(['étrier'], PriceEstimate(50, 150, 1.0)),
  _Rule(['flexible'], PriceEstimate(10, 30, 0.5)),
  _Rule(['liquide de frein'], PriceEstimate(8, 20, 0.7)),
  _Rule(['huile moteur'], PriceEstimate(30, 70, 0)),
  _Rule(['huile de boîte'], PriceEstimate(25, 90, 1.0)),
  _Rule(['filtre à huile'], PriceEstimate(6, 20, 0.6)),
  _Rule(['joint de bouchon'], PriceEstimate(1, 3, 0)),
  _Rule(['filtre à air'], PriceEstimate(8, 30, 0.2)),
  _Rule(['filtre d\'habitacle'], PriceEstimate(8, 30, 0.3)),
  _Rule(['filtre à gazole', 'filtre à carburant', 'filtre à essence'], PriceEstimate(12, 45, 0.5)),
  _Rule(['filtre à adblue'], PriceEstimate(20, 60, 0.5)),
  _Rule(['kit d\'embrayage', 'embrayage'], PriceEstimate(120, 350, 5.0)),
  _Rule(['volant moteur'], PriceEstimate(200, 600, 1.0)),
  _Rule(['amortisseur'], PriceEstimate(60, 180, 1.5, unit: 'la paire')),
  _Rule(['coupelle'], PriceEstimate(20, 60, 0.3, unit: 'la paire')),
  _Rule(['biellette', 'rotule'], PriceEstimate(10, 40, 0.5)),
  _Rule(['silent'], PriceEstimate(10, 50, 1.0)),
  _Rule(['pneu'], PriceEstimate(60, 140, 0.3, unit: 'l\'unité')),
  _Rule(['recharge de clim'], PriceEstimate(50, 90, 0.5)),
  _Rule(['joint / tube d\'échappement', 'tube d\'échappement', 'silencieux'], PriceEstimate(20, 150, 1.0)),
  _Rule(['joint d\'échappement', 'joint de collecteur'], PriceEstimate(5, 40, 1.0)),
  _Rule(['canister'], PriceEstimate(50, 200, 1.0)),
  _Rule(['bouchon de réservoir'], PriceEstimate(10, 30, 0)),
  _Rule(['jauge'], PriceEstimate(40, 150, 1.0)),
  _Rule(['mano-contact', 'manocontact'], PriceEstimate(8, 30, 0.3)),
  _Rule(['pompe à huile'], PriceEstimate(60, 250, 4.0)),
  _Rule(['électrovanne', 'électrovannes'], PriceEstimate(25, 120, 1.0)),
  _Rule(['convertisseur de couple'], PriceEstimate(300, 900, 6.0)),
  _Rule(['contacteur'], PriceEstimate(10, 50, 0.5)),
  _Rule(['relais'], PriceEstimate(8, 40, 0.2)),
  _Rule(['fusible'], PriceEstimate(1, 5, 0.1)),
  _Rule(['faisceau', 'connecteur'], PriceEstimate(5, 60, 1.0)),
  _Rule(['durite', 'prise d\'air'], PriceEstimate(10, 60, 0.7)),
  _Rule(['huile'], PriceEstimate(20, 60, 0.5)),
  _Rule(['cosses', 'masses'], PriceEstimate(3, 20, 0.5)),
];

/// Estimation pour une pièce, ou `null` si la pièce n'est pas reconnue.
PriceEstimate? estimatePart(String part, {Vehicle? vehicle}) {
  final p = part.toLowerCase();
  final diesel = vehicle?.fuel.toLowerCase().contains('diesel') ?? false;
  // Règle la plus précise d'abord : le mot-clé le plus long qui correspond
  // (« durite de turbo » l'emporte sur « turbo »).
  final matches = [
    for (final r in _rules)
      for (final k in r.keywords)
        if (p.contains(k)) (r, k.length),
  ]..sort((a, b) => b.$2.compareTo(a.$2));
  for (final (r, _) in matches.take(1)) {
    {
      return diesel && r.diesel != null ? r.diesel! : r.price;
    }
  }
  return null;
}

/// Budget de réparation pour un code défaut.
class RepairBudget {
  RepairBudget(this.items);

  /// Pièces dans l'ordre de probabilité, avec leur estimation.
  final List<(String, PriceEstimate?)> items;

  /// Cause la plus probable (première pièce chiffrée).
  (String, PriceEstimate)? get likely {
    for (final i in items) {
      if (i.$2 != null) return (i.$1, i.$2!);
    }
    return null;
  }

  /// Fourchette globale : la réparation concerne en général une seule des
  /// pièces de la liste, de la moins chère à la plus chère.
  PriceEstimate? get overall {
    final known = items.where((i) => i.$2 != null).map((i) => i.$2!).toList();
    if (known.isEmpty) return null;
    var min = known.first.min, max = known.first.max;
    var hMin = known.first.laborHours, hMax = known.first.laborHours;
    for (final k in known) {
      if (k.min < min) min = k.min;
      if (k.max > max) max = k.max;
      if (k.laborHours < hMin) hMin = k.laborHours;
      if (k.laborHours > hMax) hMax = k.laborHours;
    }
    return PriceEstimate(min, max, (hMin + hMax) / 2);
  }
}

RepairBudget budgetFor(List<String> parts, {Vehicle? vehicle}) =>
    RepairBudget([for (final p in parts) (p, estimatePart(p, vehicle: vehicle))]);
