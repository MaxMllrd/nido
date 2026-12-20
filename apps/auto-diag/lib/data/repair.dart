// Aide à la réparation : circuits du moteur, pièces repérées, schémas.
//
// Les schémas sont INDICATIFS : ils montrent le principe de fonctionnement
// et l'emplacement habituel des pièces, pas le plan exact d'un moteur précis
// (ces plans appartiennent aux constructeurs).

import 'dtc_database.dart';
import 'vehicle.dart';

class Component {
  const Component(this.id, this.name, this.keywords, this.role, this.test,
      {required this.top, this.part, this.exploded = const [], this.dieselOnly = false, this.petrolOnly = false});
  final String id;
  final String name;

  /// Mots qui relient une pièce citée par un code défaut à ce composant.
  final List<String> keywords;
  final String role;
  final String test;

  /// Position habituelle vue du dessus (0..1, avant de la voiture en haut).
  final (double, double) top;

  /// Nom de pièce pour la recherche (Autodoc…), par défaut [name].
  final String? part;

  /// Vue éclatée simplifiée : sous-ensembles, de l'extérieur vers l'intérieur.
  final List<String> exploded;
  final bool dieselOnly;
  final bool petrolOnly;

  String get partName => part ?? name;
  bool fitsFuel(String fuel) {
    final d = fuel.toLowerCase().contains('diesel');
    final p = fuel.isNotEmpty && !d;
    return !(dieselOnly && p) && !(petrolOnly && d);
  }
}

const components = <Component>[
  // Air et turbo
  Component('air_filter', 'Filtre à air', ['filtre à air'], 'Filtre l\'air aspiré par le moteur.', 'Démonte le couvercle : un filtre noir ou déformé se remplace. Vérifie aussi que le boîtier ferme bien.',
      top: (0.17, 0.33), exploded: ['Couvercle du boîtier', 'Élément filtrant', 'Joint', 'Boîtier']),
  Component('maf', 'Débitmètre d\'air', ['débitmètre'], 'Mesure la quantité d\'air qui entre dans le moteur.', 'En direct, au ralenti il doit lire environ 2 à 5 g/s sur une petite cylindrée. Débranché, si le moteur tourne mieux, il est faussé.',
      top: (0.26, 0.40), exploded: ['Connecteur', 'Capteur (fil chaud)', 'Joint torique', 'Manchon / boîtier']),
  Component('turbo', 'Turbo', ['turbo (', 'turbo'], 'Comprime l\'air grâce aux gaz d\'échappement pour donner de la puissance.', 'Moteur arrêté et froid : la roue du compresseur ne doit avoir aucun jeu radial marqué ni toucher le carter. Traces d\'huile côté admission = joints usés.',
      top: (0.37, 0.63), exploded: ['Carter de compresseur', 'Roue de compresseur', 'Cartouche centrale (paliers)', 'Roue de turbine', 'Carter de turbine', 'Actionneur / tige de géométrie variable']),
  Component('vnt', 'Actionneur de turbo (wastegate / géométrie variable)', ['wastegate', 'géométrie variable', 'géométrie grippée'], 'Règle la pression du turbo en ouvrant ou fermant les ailettes ou la soupape.', 'Moteur arrêté, fais agir la tige à la main ou regarde-la bouger au démarrage et à l\'arrêt du moteur : elle doit se déplacer franchement, sans point dur.',
      top: (0.42, 0.68), exploded: ['Capsule à dépression / moteur électrique', 'Tige', 'Clip', 'Levier de géométrie']),
  Component('boost_valve', 'Électrovanne de régulation de turbo', ['électrovanne de régulation de turbo'], 'Pilote l\'actionneur du turbo avec la dépression (souvent appelée N75 chez VAG).', 'Contact mis, elle doit cliqueter légèrement. Vérifie que ses petites durites de dépression ne sont ni fendues ni inversées.',
      top: (0.26, 0.55), exploded: ['Connecteur', 'Électrovanne', 'Durites de dépression', 'Support']),
  Component('intercooler', 'Échangeur et durites de turbo', ['durite de turbo', 'échangeur', 'intercooler'], 'Refroidit l\'air comprimé et l\'amène jusqu\'à l\'admission.', 'Cherche des traces d\'huile, des colliers desserrés ou une durite fendue (pince le manchon). Une fuite siffle en accélération.',
      top: (0.22, 0.07), exploded: ['Durite sortie turbo', 'Collier', 'Échangeur', 'Collier', 'Durite vers admission']),
  Component('map', 'Capteur de pression de suralimentation', ['capteur de pression de suralimentation', 'capteur de pression d\'admission', 'map)'], 'Mesure la pression dans l\'admission.', 'Moteur arrêté, contact mis : il doit lire la pression atmosphérique (environ 100 kPa). Nettoie l\'orifice souvent bouché par l\'huile.',
      top: (0.62, 0.30), exploded: ['Connecteur', 'Capteur', 'Joint torique', 'Vis']),
  Component('throttle', 'Papillon / volet d\'admission', ['papillon', 'volet d\'admission', 'vanne de régulation de ralenti'], 'Dose l\'air (essence) ou coupe l\'air à l\'arrêt (diesel).', 'Démonte la durite : un papillon noir de calamine se nettoie. Il doit bouger sans point dur.',
      top: (0.68, 0.38), exploded: ['Durite', 'Corps de papillon', 'Moteur / capteur intégré', 'Joint']),
  Component('egr', 'Vanne EGR', ['egr'], 'Renvoie une partie des gaz d\'échappement à l\'admission pour réduire les oxydes d\'azote.', 'Démonte-la : beaucoup de calamine = nettoyage ou remplacement. Elle doit s\'ouvrir et se refermer complètement.',
      top: (0.73, 0.46), exploded: ['Connecteur', 'Moteur / capteur de position', 'Clapet', 'Joints', 'Refroidisseur EGR (selon moteur)']),
  Component('intake_leak', 'Prise d\'air à l\'admission', ['prise d\'air', 'joint de collecteur d\'admission', 'reniflard'], 'Toute entrée d\'air non mesurée fausse le mélange.', 'Moteur au ralenti, écoute les sifflements. Vaporise un peu de nettoyant frein autour des joints : si le régime change, la fuite est là.',
      top: (0.50, 0.33)),
  // Carburant
  Component('fuel_pump', 'Pompe à carburant', ['pompe à carburant', 'relais de pompe', 'filtre à carburant / pompe'], 'Envoie le carburant du réservoir vers le moteur.', 'Contact mis, tu dois l\'entendre bourdonner 2 secondes (essence). Vérifie fusible et relais.',
      top: (0.92, 0.95), exploded: ['Bague de serrage', 'Module de jauge', 'Pompe', 'Crépine', 'Joint']),
  Component('fuel_filter', 'Filtre à carburant', ['filtre à carburant', 'filtre à gazole', 'filtre à essence', 'purge du filtre'], 'Retient les impuretés et l\'eau du carburant.', 'À changer selon l\'entretien. Sur diesel, purge l\'eau par la vis du bas.',
      top: (0.86, 0.28), exploded: ['Couvercle', 'Cartouche', 'Joints', 'Vis de purge']),
  Component('hp_pump', 'Pompe haute pression / régulateur', ['pompe haute pression', 'pompe d\'injection', 'régulateur de pression', 'régulateur de débit'], 'Monte le carburant à très haute pression pour l\'injection.', 'Pièce chère : vérifie d\'abord filtre, pression d\'alimentation et capteur de rampe. Mesure la pression de rampe en direct.',
      top: (0.79, 0.55), exploded: ['Régulateur de débit', 'Pompe', 'Pignon / poulie', 'Raccords']),
  Component('rail', 'Rampe et capteur de pression', ['capteur de pression de rampe', 'rampe d\'injection', 'raccords haute pression'], 'Distribue le carburant aux injecteurs et mesure sa pression.', 'Cherche des suintements aux raccords. Moteur arrêté, le capteur doit lire 0.',
      top: (0.50, 0.40), exploded: ['Capteur de pression', 'Rampe', 'Tubes haute pression', 'Clapet / régulateur']),
  Component('injectors', 'Injecteurs', ['injecteur'], 'Pulvérisent le carburant dans les cylindres.', 'Test de retour (diesel) : un injecteur qui renvoie beaucoup plus que les autres est usé. En direct, regarde les corrections par cylindre si la voiture les donne.',
      top: (0.50, 0.46), exploded: ['Connecteur', 'Corps d\'injecteur', 'Bride de fixation', 'Rondelle pare-flamme', 'Joint torique']),
  // Allumage et préchauffage
  Component('coils', 'Bobines d\'allumage', ['bobine'], 'Produisent l\'étincelle de chaque cylindre.', 'Inverse la bobine du cylindre en défaut avec une autre : si le raté change de cylindre, c\'est la bobine.',
      top: (0.50, 0.50), petrolOnly: true, exploded: ['Connecteur', 'Bobine crayon', 'Capuchon caoutchouc', 'Bougie']),
  Component('plugs', 'Bougies d\'allumage', ['bougie d\'allumage', 'bougies d\'allumage', 'bougie du cylindre'], 'Enflamment le mélange.', 'Démonte et regarde : électrode usée, fissure ou dépôt = remplacement (toujours le jeu complet).',
      top: (0.53, 0.53), petrolOnly: true, exploded: ['Bobine', 'Bougie', 'Joint de bougie']),
  Component('glow', 'Bougies et boîtier de préchauffage', ['préchauffage'], 'Chauffent les cylindres pour démarrer à froid (diesel).', 'Mesure chaque bougie à l\'ohmmètre (environ 0,5 à 2 Ω). Attention : elles cassent facilement, desserre moteur chaud avec du dégrippant.',
      top: (0.47, 0.53), dieselOnly: true, exploded: ['Boîtier de préchauffage', 'Faisceau', 'Écrou de connexion', 'Bougie de préchauffage']),
  Component('crank', 'Capteur de vilebrequin', ['capteur de vilebrequin', 'cible du volant'], 'Donne le régime et la position du moteur.', 'Vérifie son connecteur et qu\'il n\'est pas couvert de limaille. Au démarreur, le compte-tours doit bouger.',
      top: (0.40, 0.78), exploded: ['Connecteur', 'Capteur', 'Joint torique', 'Vis']),
  Component('cam', 'Capteur d\'arbre à cames et distribution', ['capteur d\'arbre à cames', 'distribution', 'déphaseur', 'électrovanne de distribution'], 'Repère la position des soupapes ; la distribution synchronise le moteur.', 'Vérifie le connecteur. Si le code parle de corrélation, contrôle le calage de distribution.',
      top: (0.30, 0.46), exploded: ['Connecteur', 'Capteur', 'Joint', 'Cible / roue dentée']),
  Component('knock', 'Capteur de cliquetis', ['capteur de cliquetis'], 'Écoute les détonations du moteur.', 'Il doit être serré au bon couple sur le bloc. Vérifie son fil.',
      top: (0.56, 0.60), petrolOnly: true),
  // Échappement
  Component('o2_up', 'Sonde lambda amont', ['sonde lambda amont', 'sonde lambda'], 'Mesure l\'oxygène avant le catalyseur pour régler le mélange.', 'En direct, moteur chaud : elle doit osciller vite entre 0,1 et 0,9 V (essence).',
      top: (0.37, 0.76), exploded: ['Connecteur', 'Faisceau', 'Sonde', 'Joint']),
  Component('cat', 'Catalyseur', ['catalyseur'], 'Nettoie les gaz d\'échappement.', 'En direct : la sonde aval doit rester stable. Si elle oscille comme l\'amont, le catalyseur est usé.',
      top: (0.47, 0.88), exploded: ['Bride avant', 'Joint', 'Catalyseur', 'Joint', 'Bride arrière']),
  Component('o2_down', 'Sonde lambda aval', ['sonde lambda aval'], 'Surveille l\'efficacité du catalyseur.', 'En direct moteur chaud : tension stable autour de 0,6 à 0,7 V (essence).',
      top: (0.55, 0.92)),
  Component('dpf', 'Filtre à particules et capteur de pression', ['filtre à particules', 'capteur de pression différentielle', 'durites du capteur'], 'Piège les suies du diesel ; le capteur mesure son encrassement.', 'Vérifie d\'abord les deux petites durites du capteur (fendues ou inversées). Un trajet de 20 min sur voie rapide aide la régénération.',
      top: (0.60, 0.86), dieselOnly: true, exploded: ['Capteur de pression', 'Durites', 'Filtre', 'Sondes de température']),
  Component('exhaust_leak', 'Fuite d\'échappement', ['joint / tube d\'échappement', 'joint d\'échappement'], 'Une fuite avant les sondes fausse leurs mesures.', 'Moteur froid au ralenti, écoute un « tac-tac » et cherche les traces noires aux brides.',
      top: (0.42, 0.82)),
  Component('adblue', 'Système AdBlue', ['adblue', 'scr', 'capteur nox'], 'Réduit les oxydes d\'azote (diesel récent).', 'Vérifie le niveau et la qualité de l\'AdBlue, puis les cristaux blancs sur l\'injecteur.',
      top: (0.75, 0.94), dieselOnly: true),
  Component('evap', 'Canister et purge', ['canister', 'purge', 'bouchon de réservoir', 'vapeurs d\'essence', 'détection de fuite'], 'Récupère les vapeurs d\'essence du réservoir.', 'Commence par le bouchon de réservoir (joint). Puis l\'électrovanne de purge doit être fermée sans courant.',
      top: (0.90, 0.85), petrolOnly: true),
  // Refroidissement
  Component('thermostat', 'Thermostat', ['thermostat'], 'Régule la température du moteur.', 'Moteur froid, la durite du haut du radiateur doit rester froide puis chauffer d\'un coup vers 85-90 °C.',
      top: (0.72, 0.62), exploded: ['Boîtier', 'Joint', 'Thermostat', 'Sonde (selon moteur)']),
  Component('coolant_sensor', 'Sonde de température d\'eau', ['sonde de température d\'eau'], 'Mesure la température du moteur.', 'En direct moteur froid : elle doit lire la température extérieure, puis monter régulièrement.',
      top: (0.67, 0.55)),
  Component('water_pump', 'Pompe à eau', ['pompe à eau'], 'Fait circuler le liquide de refroidissement.', 'Fuite par le trou témoin ou jeu sur la poulie = remplacement (souvent avec la distribution).',
      top: (0.81, 0.67)),
  Component('radiator', 'Radiateur et ventilateur', ['radiateur', 'motoventilateur', 'ventilateur', 'condenseur'], 'Évacue la chaleur du moteur.', 'Le ventilateur doit se mettre en route vers 95-100 °C ou dès que la clim est allumée.',
      top: (0.50, 0.08)),
  Component('coolant', 'Liquide de refroidissement', ['liquide de refroidissement', 'durites de refroidissement', 'vase d\'expansion'], 'Transporte la chaleur.', 'Niveau entre mini et maxi moteur froid. Ne jamais ouvrir le vase moteur chaud.',
      top: (0.86, 0.17)),
  // Électricité
  Component('battery', 'Batterie', ['batterie'], 'Alimente le démarrage et les calculateurs.', 'Moteur arrêté, au repos : 12,6 V ou plus. En dessous de 12,2 V, recharge ou remplacement.',
      top: (0.14, 0.19)),
  Component('alternator', 'Alternateur', ['alternateur', 'courroie d\'accessoires'], 'Recharge la batterie moteur tournant.', 'Moteur tournant : 13,8 à 14,7 V à la batterie.',
      top: (0.79, 0.77)),
  Component('grounds', 'Masses et cosses', ['cosses', 'masses', 'faisceau', 'connecteur', 'fusible'], 'Les connexions électriques : la cause la plus fréquente des défauts « circuit ».', 'Débranche, nettoie et rebranche le connecteur de la pièce en défaut. Cherche un fil pincé ou rongé.',
      top: (0.20, 0.27)),
  Component('ecu', 'Calculateur moteur', ['calculateur moteur', 'calculateur', 'programmation', 'codage'], 'Pilote le moteur.', 'Rarement en panne : vérifie d\'abord son alimentation, ses masses et la batterie.',
      top: (0.11, 0.45)),
  // Boîte, freins, réseau
  Component('gearbox', 'Boîte de vitesses', ['boîte', 'embrayage', 'électrovannes de boîte', 'convertisseur', 'sélecteur'], 'Transmet la puissance aux roues.', 'Contrôle le niveau et l\'état de l\'huile de boîte, puis les connecteurs de la boîte.',
      top: (0.15, 0.64)),
  Component('abs', 'ABS et capteurs de roue', ['abs', 'capteur de vitesse véhicule', 'cible abs'], 'Empêche les roues de bloquer au freinage.', 'Regarde le capteur de la roue concernée (fil arraché, saleté). Une cible ou un roulement abîmé fausse le signal.',
      top: (0.08, 0.90)),
  Component('can', 'Réseau entre calculateurs', ['réseau can', 'calculateur concerné'], 'Relie les calculateurs entre eux.', 'Vérifie d\'abord la batterie (une tension basse provoque ces codes), puis le connecteur du calculateur qui ne répond plus.',
      top: (0.30, 0.20)),
];

Component? componentById(String id) {
  for (final c in components) {
    if (c.id == id) return c;
  }
  return null;
}

/// Circuits du moteur, avec leurs schémas de principe.
class RepairSystem {
  const RepairSystem(this.id, this.name, this.nodes, this.links, {this.description = ''});
  final String id;
  final String name;
  final String description;

  /// Composant → position dans le schéma (0..1).
  final Map<String, (double, double)> nodes;

  /// Liaisons (de, vers) dans le sens du flux.
  final List<(String, String)> links;
}

const repairSystems = <RepairSystem>[
  RepairSystem('air', 'Admission d\'air et turbo', {
    'air_filter': (0.06, 0.30), 'maf': (0.22, 0.30), 'turbo': (0.40, 0.30), 'vnt': (0.40, 0.70), 'boost_valve': (0.22, 0.70),
    'intercooler': (0.58, 0.12), 'throttle': (0.74, 0.30), 'map': (0.74, 0.62), 'egr': (0.90, 0.62), 'intake_leak': (0.58, 0.48),
  }, [('air_filter', 'maf'), ('maf', 'turbo'), ('turbo', 'intercooler'), ('intercooler', 'throttle'), ('boost_valve', 'vnt'), ('vnt', 'turbo'), ('egr', 'throttle'), ('throttle', 'map')],
      description: 'L\'air passe par le filtre, est mesuré par le débitmètre, comprimé par le turbo, refroidi par l\'échangeur puis entre dans le moteur.'),
  RepairSystem('fuel', 'Alimentation en carburant', {
    'fuel_pump': (0.06, 0.40), 'fuel_filter': (0.24, 0.40), 'hp_pump': (0.44, 0.40), 'rail': (0.64, 0.40), 'injectors': (0.86, 0.40),
  }, [('fuel_pump', 'fuel_filter'), ('fuel_filter', 'hp_pump'), ('hp_pump', 'rail'), ('rail', 'injectors')],
      description: 'La pompe du réservoir envoie le carburant au filtre, puis à la pompe haute pression, à la rampe et aux injecteurs.'),
  RepairSystem('ignition', 'Allumage et capteurs moteur', {
    'crank': (0.08, 0.25), 'cam': (0.08, 0.65), 'ecu': (0.38, 0.45), 'coils': (0.66, 0.45), 'plugs': (0.90, 0.45), 'knock': (0.38, 0.85), 'glow': (0.90, 0.80),
  }, [('crank', 'ecu'), ('cam', 'ecu'), ('knock', 'ecu'), ('ecu', 'coils'), ('coils', 'plugs'), ('ecu', 'glow')],
      description: 'Le calculateur lit les capteurs de vilebrequin et d\'arbre à cames, puis commande l\'allumage (essence) ou le préchauffage (diesel).'),
  RepairSystem('exhaust', 'Échappement et antipollution', {
    'exhaust_leak': (0.06, 0.40), 'o2_up': (0.24, 0.40), 'cat': (0.44, 0.40), 'dpf': (0.62, 0.40), 'o2_down': (0.80, 0.40), 'adblue': (0.80, 0.80), 'egr': (0.24, 0.80), 'evap': (0.06, 0.85),
  }, [('exhaust_leak', 'o2_up'), ('o2_up', 'cat'), ('cat', 'dpf'), ('dpf', 'o2_down'), ('o2_up', 'egr')],
      description: 'Les gaz sortent du moteur, passent devant la sonde amont, dans le catalyseur (et le FAP en diesel), puis devant la sonde aval.'),
  RepairSystem('cooling', 'Refroidissement', {
    'water_pump': (0.10, 0.45), 'coolant_sensor': (0.35, 0.20), 'thermostat': (0.60, 0.45), 'radiator': (0.88, 0.45), 'coolant': (0.60, 0.85),
  }, [('water_pump', 'coolant_sensor'), ('coolant_sensor', 'thermostat'), ('thermostat', 'radiator'), ('radiator', 'water_pump'), ('coolant', 'water_pump')],
      description: 'La pompe à eau fait circuler le liquide dans le moteur ; le thermostat l\'envoie au radiateur une fois chaud.'),
  RepairSystem('electrical', 'Charge et électricité', {
    'battery': (0.12, 0.45), 'alternator': (0.45, 0.15), 'grounds': (0.45, 0.80), 'ecu': (0.82, 0.45), 'can': (0.82, 0.85),
  }, [('alternator', 'battery'), ('battery', 'grounds'), ('battery', 'ecu'), ('ecu', 'can')],
      description: 'L\'alternateur recharge la batterie, qui alimente les calculateurs par des fils et des masses.'),
  RepairSystem('chassis', 'Boîte, freins et réseau', {
    'gearbox': (0.15, 0.30), 'ecu': (0.45, 0.30), 'can': (0.45, 0.75), 'abs': (0.80, 0.30), 'battery': (0.80, 0.75),
  }, [('ecu', 'gearbox'), ('ecu', 'can'), ('can', 'abs'), ('battery', 'can')],
      description: 'Les calculateurs (moteur, boîte, ABS…) dialoguent par le réseau CAN.'),
];

RepairSystem systemById(String id) => repairSystems.firstWhere((s) => s.id == id);

/// Ce que l'aide à la réparation montre pour un code : circuit et pièces
/// mises en surbrillance (de la plus probable à la moins probable).
class RepairFocus {
  RepairFocus(this.code, this.system, this.highlighted);
  final String code;
  final RepairSystem system;
  final List<Component> highlighted;
}

String _systemForFamily(String code, bool diesel) {
  if (code.isEmpty) return 'air';
  switch (code[0]) {
    case 'U':
    case 'C':
    case 'B':
      return 'chassis';
  }
  if (code.length < 3) return 'air';
  return switch (code[2]) {
    '0' || '1' => 'air',
    '2' => 'fuel',
    '3' => 'ignition',
    '4' => 'exhaust',
    '5' || '6' => 'electrical',
    _ => 'chassis',
  };
}

/// Trouve le circuit et les pièces concernées par un code, d'après les
/// pièces de sa fiche (marche pour tous les codes de la base).
RepairFocus focusFor(String code, Vehicle? v) {
  final info = DtcDatabase.instance.lookup(code);
  final fuel = v?.fuel ?? '';
  final diesel = fuel.toLowerCase().contains('diesel');
  final found = <Component>[];
  for (final part in info.parts) {
    final p = part.toLowerCase();
    // Le mot-clé le plus long l'emporte (« sonde lambda aval » avant « sonde lambda »).
    Component? best;
    var bestLen = 0;
    for (final c in components) {
      if (!c.fitsFuel(fuel)) continue;
      for (final k in c.keywords) {
        if (p.contains(k) && k.length > bestLen) {
          best = c;
          bestLen = k.length;
        }
      }
    }
    if (best != null && !found.contains(best)) found.add(best);
  }
  // Circuit : celui qui contient le plus de pièces trouvées (la première compte double).
  RepairSystem? sys;
  var score = 0;
  for (final s in repairSystems) {
    var n = 0;
    for (final (i, c) in found.indexed) {
      if (s.nodes.containsKey(c.id)) n += i == 0 ? 2 : 1;
    }
    if (n > score) {
      score = n;
      sys = s;
    }
  }
  sys ??= systemById(_systemForFamily(code, diesel));
  return RepairFocus(code, sys, found);
}
