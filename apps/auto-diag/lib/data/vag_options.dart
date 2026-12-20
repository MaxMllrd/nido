// Options cachées et fonctions spéciales par calculateur.
//
// Seules les définitions « vérifiées » (testées sur une vraie voiture avec
// la même référence de calculateur) sont proposées en mode normal. Les
// autres n'apparaissent qu'en mode expert, avec une mise en garde.

class CodingOption {
  const CodingOption({
    required this.address,
    required this.name,
    required this.byte,
    required this.bit,
    this.description = '',
    this.partPrefixes = const [],
    this.verified = false,
  });

  /// Adresse VAG du calculateur (« 17 » = tableau de bord…).
  final String address;
  final String name;

  /// Position dans le codage long : octet (0 = premier) et bit (0 à 7).
  final int byte;
  final int bit;
  final String description;

  /// Références de calculateur concernées (début de la référence).
  final List<String> partPrefixes;
  final bool verified;

  bool appliesTo(String address, String? part) =>
      this.address == address && (partPrefixes.isEmpty || (part != null && partPrefixes.any(part.startsWith)));
}

/// Fonction spéciale (test d'actionneur, réglage de base, remise à zéro…).
class SpecialFunction {
  const SpecialFunction({
    required this.address,
    required this.name,
    required this.request,
    this.description = '',
    this.partPrefixes = const [],
    this.verified = false,
    this.warning = '',
  });
  final String address;
  final String name;

  /// Requête UDS envoyée (ex. « 3101xxxx »), après passage en session étendue.
  final String request;
  final String description;
  final List<String> partPrefixes;
  final bool verified;
  final String warning;
}

/// Options connues. La liste est vide tant qu'aucune n'a été vérifiée sur
/// une voiture réelle : on préfère ne rien proposer que proposer faux.
const codingOptions = <CodingOption>[];

/// Fonctions spéciales connues (même règle).
const specialFunctions = <SpecialFunction>[];

/// Familles de fonctions demandées, affichées comme « à venir » tant
/// qu'aucune adresse n'est confirmée.
const plannedFunctions = <(String, String)>[
  ('Tests des actionneurs', 'Faire fonctionner une électrovanne, un ventilateur ou un injecteur pour le tester.'),
  ('Remise à zéro de l\'entretien', 'Remettre à zéro l\'indicateur de vidange du tableau de bord.'),
  ('Réglages de base', 'Réapprentissage du papillon et de la vanne EGR, régénération forcée du FAP.'),
  ('Ouverture des étriers', 'Mode atelier du frein de parking électrique pour changer les plaquettes arrière.'),
  ('Codage de la batterie', 'Déclarer une batterie neuve (voitures avec Start & Stop).'),
];
