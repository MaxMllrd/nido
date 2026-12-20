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
    this.category = 'Divers',
  });

  /// Rubrique affichée en mode simple (« Tableau de bord », « Climatisation »…).
  final String category;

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

/// Options connues pour les VAG récentes (plateforme MQB : Seat Leon III,
/// Ibiza 2017+, Arona, Ateca, Golf 7, Octavia 3…). Ce sont des options de
/// « codage long » relevées dans les listes de la communauté VAG (forums
/// Seat Cupra, listes de réglages Golf 7) et recoupées entre plusieurs
/// sources. Elles ne sont pas garanties pour chaque version de calculateur :
/// une option n'est proposée que si le codage du calculateur est assez long,
/// et la sauvegarde d'origine permet toujours de revenir en arrière.
///
/// Sources : seatcupra.net (guides VCDS Leon 5F et compilation de commandes
/// VCDS), autoinstruct.com.au (liste de réglages Golf 7), wolfeden.org
/// (réglages Golf R), vag-coding.net (Audi A3 8V).
///
/// Volontairement absents : ce qui touche à la sécurité (alerte de ceinture,
/// aide au démarrage en côte, ESP) et les options dont les sources se
/// contredisent selon la version du calculateur.
const codingOptions = <CodingOption>[
  CodingOption(address: '17', category: 'Tableau de bord', name: 'Balayage des aiguilles au démarrage', byte: 1, bit: 0, verified: true,
      description: 'Les aiguilles font un aller-retour complet quand tu mets le contact.'),
  CodingOption(address: '17', category: 'Tableau de bord', name: 'Température d\'huile dans le tableau de bord', byte: 10, bit: 1, verified: true,
      description: 'Ajoute la température d\'huile moteur dans les menus du tableau de bord.'),
  CodingOption(address: '17', category: 'Tableau de bord', name: 'Quantité ajoutée au plein', byte: 10, bit: 4, verified: true,
      description: 'Affiche combien de litres tu viens de mettre après un plein.'),
  CodingOption(address: '17', category: 'Tableau de bord', name: 'Chronomètre de tour', byte: 1, bit: 3, verified: true,
      description: 'Ajoute un chronomètre dans les menus du tableau de bord (selon le modèle de tableau de bord).'),
  CodingOption(address: '17', category: 'Tableau de bord', name: 'Boussole dans le tableau de bord', byte: 10, bit: 6, verified: true,
      description: 'Ajoute une boussole dans les menus du tableau de bord (si le tableau de bord la gère).'),
  CodingOption(address: '17', category: 'Tableau de bord', name: 'Alerte de vitesse réglable', byte: 0, bit: 6, verified: true,
      description: 'Ajoute dans les menus une alerte quand tu dépasses une vitesse choisie.'),
  CodingOption(address: '19', category: 'Tableau de bord', name: 'Profil de conduite affiché au démarrage', byte: 8, bit: 4, verified: true,
      description: 'Affiche le mode de conduite choisi (Eco, Normal, Sport…) au tableau de bord.'),
  CodingOption(address: '08', category: 'Climatisation', name: 'Vitesse de ventilation affichée en mode Auto', byte: 11, bit: 6, verified: true,
      description: 'Affiche la vitesse du ventilateur même quand la clim est en mode Auto.'),
];

/// Réglages souvent demandés qui passent par des « canaux d'adaptation »
/// propres à chaque version de calculateur : ils ne peuvent pas être écrits
/// sans la description exacte du calculateur, donc ils ne sont pas proposés.
const adaptationOnlyOptions = <String>[
  'Désactiver le Start & Stop par défaut',
  'Klaxon ou bip à la fermeture',
  'Nombre de clignotements du clignotant impulsionnel',
  'Feux de jour réglables dans le menu',
  'Rétroviseur qui s\'abaisse en marche arrière',
  'Fermeture des vitres par la télécommande',
];

/// Fonctions spéciales connues (même règle).
const specialFunctions = <SpecialFunction>[];

/// Familles de fonctions demandées, affichées comme « à venir » tant
/// qu'aucune adresse n'est confirmée.
const plannedFunctions = <(String, String)>[
  ('Tests des actionneurs', 'Faire fonctionner une électrovanne, un ventilateur ou un injecteur pour le tester.'),
  ('Réglages de base', 'Réapprentissage du papillon et de la vanne EGR, régénération forcée du FAP.'),
  ('Ouverture des étriers', 'Mode atelier du frein de parking électrique pour changer les plaquettes arrière.'),
  ('Codage de la batterie', 'Déclarer une batterie neuve (voitures avec Start & Stop).'),
];
