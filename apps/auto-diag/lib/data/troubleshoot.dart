/// Ordre de recherche d'une panne : par probabilité seule, ou en tenant
/// compte aussi de la pénibilité et du prix de chaque vérification.
///
/// Principe : pour trouver une panne au moindre effort, on vérifie d'abord ce
/// qui a le meilleur rapport « chance que ce soit ça » / « effort pour le
/// vérifier ou le changer ». Une cause un peu moins probable mais qui se
/// contrôle en 5 minutes passe avant une cause probable qui demande une
/// demi-journée.
library;

import 'pricing.dart';
import 'vehicle.dart';

/// Niveau de pénibilité, de 1 (facile) à 5 (très pénible).
const penibilityLabels = ['', 'Facile', 'Assez facile', 'Moyen', 'Pénible', 'Très pénible'];

class _Pen {
  const _Pen(this.keywords, this.level, this.reason, {this.dieselLevel, this.dieselReason});
  final List<String> keywords;
  final int level;
  final String reason;
  final int? dieselLevel;
  final String? dieselReason;
}

/// Du plus précis au plus général (le premier mot-clé trouvé gagne).
const _pens = <_Pen>[
  _Pen(['bougie de préchauffage', 'bougies de préchauffage'], 5,
      'Souvent grippées : elles cassent dans la culasse au démontage. Teste-les d\'abord à l\'ohmmètre (0,5 à 2 Ω).'),
  _Pen(['boîtier / relais de préchauffage', 'relais de préchauffage'], 2, 'Boîtier accessible, se teste au multimètre.'),
  _Pen(['durites du capteur fap'], 1, 'Contrôle visuel : durite fendue ou débranchée.'),
  _Pen(['capteur de pression différentielle'], 2, 'Accessible sur la plupart des moteurs, deux durites et une prise.'),
  _Pen(['filtre à particules'], 4, 'Vis d\'échappement souvent grippées, chaleur, accès par-dessous.'),
  _Pen(['additif fap'], 3, 'Réservoir d\'additif souvent près du réservoir de carburant.'),
  _Pen(['catalyseur'], 4, 'Vis d\'échappement souvent grippées, accès par-dessous.'),
  _Pen(['turbo'], 5, 'Accès difficile, nombreux raccords (huile, eau, échappement), souvent par-dessous.'),
  _Pen(['actionneur de wastegate', 'géométrie variable'], 3, 'Accès souvent difficile, réglage précis de la tige.'),
  _Pen(['électrovanne de régulation de turbo'], 1, 'Se teste et se change facilement : deux durites et une prise.'),
  _Pen(['durite de turbo', 'échangeur'], 2, 'Contrôle visuel des durites et colliers (traces d\'huile).'),
  _Pen(['injecteur d\'adblue', 'pompe à adblue', 'capteur nox'], 3, 'Sous le véhicule, connecteurs souvent oxydés.'),
  _Pen(['injecteur'], 3, 'Accès correct, joints et rampe à remplacer.',
      dieselLevel: 4, dieselReason: 'Démontage délicat (joints, retours, propreté) et codage au calculateur sur beaucoup de diesels.'),
  _Pen(['pompe haute pression'], 5, 'Calage et propreté absolue du circuit : intervention lourde.'),
  _Pen(['pompe à carburant', 'pompe à essence'], 4, 'Dans le réservoir, souvent sous la banquette arrière.'),
  _Pen(['capteur de pression de rampe', 'régulateur de pression'], 3, 'Sur la rampe : propreté du circuit indispensable.'),
  _Pen(['rampe d\'injection', 'raccords haute pression'], 4, 'Circuit haute pression : démontage soigné, pièces neuves.'),
  _Pen(['bougie'], 2, 'Simple sur la plupart des moteurs, parfois cachée sous le collecteur.'),
  _Pen(['bobine'], 1, 'Se débranche et se change en quelques minutes. Astuce : inverse-la avec un autre cylindre pour voir si le défaut suit.'),
  _Pen(['sonde lambda'], 2, 'Accessible mais souvent grippée : il faut une douille spéciale.'),
  _Pen(['débitmètre'], 1, 'Deux colliers et une prise. Astuce : débranche-le, si le moteur tourne mieux, il est en cause.'),
  _Pen(['vanne egr'], 4, 'Souvent mal placée, vis grippées et joints à changer.'),
  _Pen(['conduits egr'], 4, 'Démontage de l\'admission pour nettoyer.'),
  _Pen(['corps de papillon'], 2, 'Accessible, souvent un simple nettoyage suffit.'),
  _Pen(['pédale d\'accélérateur'], 2, 'Sous le tableau de bord, quelques vis.'),
  _Pen(['vanne de régulation de ralenti'], 2, 'Accessible sur le boîtier papillon, souvent un nettoyage suffit.'),
  _Pen(['électrovanne de distribution'], 2, 'Accessible sur la culasse sur la plupart des moteurs.'),
  _Pen(['déphaseur', 'kit de distribution', 'chaîne ou courroie de distribution'], 5,
      'Calage moteur et outillage spécifique : une erreur peut casser le moteur.'),
  _Pen(['pompe à eau'], 4, 'Souvent entraînée par la courroie de distribution : à changer avec elle.'),
  _Pen(['courroie d\'accessoires', 'galet'], 2, 'Accessible, un outil pour détendre le galet.'),
  _Pen(['thermostat'], 3, 'Vidange partielle du liquide et purge du circuit.'),
  _Pen(['motoventilateur'], 3, 'Dépose du bouclier sur certains véhicules.'),
  _Pen(['radiateur'], 3, 'Vidange, dépose du bouclier sur certains véhicules, purge.'),
  _Pen(['liquide de refroidissement'], 2, 'Vidange et purge du circuit.'),
  _Pen(['capteur de vilebrequin'], 3, 'Souvent caché près du volant moteur, accès par-dessous.'),
  _Pen(['capteur d\'arbre à cames'], 2, 'Sur la culasse, généralement accessible.'),
  _Pen(['capteur de cliquetis'], 4, 'Sous le collecteur d\'admission sur beaucoup de moteurs.'),
  _Pen(['sonde de température'], 2, 'Accessible, prévoir un peu de perte de liquide.'),
  _Pen(['capteur abs', 'capteur de vitesse'], 2, 'Accès par la roue, vis parfois grippée.'),
  _Pen(['capteur'], 2, 'Généralement accessible.'),
  _Pen(['calculateur', 'bloc abs'], 4, 'Codage ou programmation souvent nécessaire après remplacement.'),
  _Pen(['alternateur', 'démarreur'], 3, 'Accès variable, parfois par-dessous.'),
  _Pen(['batterie'], 1, 'Se teste au multimètre et se change en 10 minutes.'),
  _Pen(['fusible', 'relais'], 1, 'Contrôle en quelques minutes dans la boîte à fusibles.'),
  _Pen(['faisceau', 'connecteur'], 2, 'Contrôle visuel rapide, mais une coupure cachée peut être longue à trouver.'),
  _Pen(['durite', 'prise d\'air'], 1, 'Contrôle visuel et à l\'oreille moteur tournant (sifflement).'),
  _Pen(['cosses', 'masses'], 1, 'Contrôle visuel et nettoyage.'),
  _Pen(['bouchon de réservoir'], 1, 'Se vérifie et se change en une minute.'),
  _Pen(['canister'], 3, 'Souvent près du réservoir, accès par-dessous.'),
  _Pen(['joint d\'échappement', 'joint de collecteur', 'tube d\'échappement', 'silencieux'], 3,
      'Vis d\'échappement souvent grippées.'),
  _Pen(['embrayage', 'volant moteur', 'convertisseur de couple'], 5, 'Dépose de la boîte de vitesses.'),
  _Pen(['pompe à huile'], 5, 'Dépose du carter, parfois de la distribution.'),
  _Pen(['électrovanne'], 2, 'Généralement accessible.'),
  _Pen(['huile', 'filtre'], 1, 'Entretien courant.'),
];

/// Pénibilité (1 à 5) et sa raison pour une pièce ou une vérification.
(int, String) penibilityFor(String part, {Vehicle? vehicle}) {
  final p = part.toLowerCase();
  final diesel = vehicle?.fuel.toLowerCase().contains('diesel') ?? false;
  // Règle la plus précise d'abord : le mot-clé le plus long qui correspond
  // (« durite de turbo » l'emporte sur « turbo »).
  final matches = [
    for (final r in _pens)
      for (final k in r.keywords)
        if (p.contains(k)) (r, k.length),
  ]..sort((a, b) => b.$2.compareTo(a.$2));
  for (final (r, _) in matches.take(1)) {
    {
      if (diesel && r.dieselLevel != null) return (r.dieselLevel!, r.dieselReason ?? r.reason);
      return (r.level, r.reason);
    }
  }
  // Pièce inconnue : on estime d'après le temps de main-d'œuvre.
  final h = estimatePart(part, vehicle: vehicle)?.laborHours;
  if (h == null) return (3, 'Pénibilité inconnue pour cette pièce.');
  final level = h <= 0.3 ? 1 : h <= 0.8 ? 2 : h <= 1.5 ? 3 : h <= 3 ? 4 : 5;
  return (level, 'Estimée d\'après le temps de main-d\'œuvre habituel (${h.toStringAsFixed(1).replaceAll('.', ',')} h).');
}

/// Une piste de recherche de panne.
class TroubleshootStep {
  TroubleshootStep(this.part, this.rank, this.weight, this.estimate, this.level, this.reason);

  final String part;

  /// Rang dans la liste par probabilité (1 = le plus probable).
  final int rank;

  /// Poids de probabilité estimé (somme = 1 sur la liste).
  final double weight;
  final PriceEstimate? estimate;
  final int level;
  final String reason;

  String get levelLabel => penibilityLabels[level];

  String get likelihood => weight >= 0.35
      ? 'Très probable'
      : weight >= 0.2
          ? 'Probable'
          : 'Possible';

  /// Effort pour vérifier ou changer cette pièce : la pénibilité compte
  /// beaucoup (chaque niveau double l'effort), le prix un peu.
  double get effort {
    const byLevel = [0.0, 1.0, 2.0, 4.0, 8.0, 16.0];
    final price = estimate?.mid ?? 100;
    return byLevel[level] + price / 50;
  }

  /// Plus c'est grand, plus il faut commencer par là.
  double get priority => weight / effort;
}

/// Poids de probabilité selon le rang (la base de codes ne donne qu'un ordre) :
/// le premier compte nettement plus que les suivants.
List<double> _weights(int n) {
  final raw = [for (var i = 0; i < n; i++) 1 / ((i + 1) * (i + 1) * 0.6 + 0.4)];
  final sum = raw.fold<double>(0, (a, b) => a + b);
  return [for (final r in raw) r / sum];
}

/// Pistes dans l'ordre de probabilité (celui de la base de codes).
List<TroubleshootStep> byProbability(List<String> parts, {Vehicle? vehicle}) {
  final w = _weights(parts.length);
  return [
    for (final (i, p) in parts.indexed)
      () {
        final (level, reason) = penibilityFor(p, vehicle: vehicle);
        return TroubleshootStep(p, i + 1, w[i], estimatePart(p, vehicle: vehicle), level, reason);
      }(),
  ];
}

/// Pistes dans l'ordre conseillé : probabilité, pénibilité et prix.
List<TroubleshootStep> smartOrder(List<String> parts, {Vehicle? vehicle}) {
  final steps = byProbability(parts, vehicle: vehicle);
  steps.sort((a, b) {
    final c = b.priority.compareTo(a.priority);
    return c != 0 ? c : a.rank.compareTo(b.rank);
  });
  return steps;
}
