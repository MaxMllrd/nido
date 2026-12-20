// Base des codes défaut OBD-II génériques (SAE J2012 / ISO 15031-6),
// traduits et expliqués en français.
//
// Les intitulés sont des traductions des libellés génériques. Les codes
// propres à une marque (P1xxx, P3xxx, B1xxx, C1xxx, U1xxx…) ont un sens qui
// change selon le constructeur : ils reçoivent une description de famille.

import 'dtc_extra.dart';
import 'dtc_model.dart';

class DtcDatabase {
  DtcDatabase._() {
    _build();
    addExtraCodes(_add, _codes.containsKey);
  }

  static final DtcDatabase instance = DtcDatabase._();

  final Map<String, DtcInfo> _codes = {};

  int get size => _codes.length;

  Iterable<DtcInfo> get all => _codes.values;

  void _add(String code, String phrase, String title, [List<String> parts = const []]) {
    _codes[code] = DtcInfo(code: code, phrase: phrase, title: title, parts: parts);
  }

  /// Renvoie la description d'un code. Si le code est inconnu, renvoie une
  /// description déduite de sa famille avec [DtcInfo.exact] à `false`.
  DtcInfo lookup(String rawCode) {
    final code = rawCode.trim().toUpperCase();
    final known = _codes[code];
    if (known != null) return known;
    return _fallback(code);
  }

  // ---------------------------------------------------------------------------
  // Générateurs de familles
  // ---------------------------------------------------------------------------

  static String _code(String prefix, int n) => '$prefix${n.toString().padLeft(3, '0')}';

  static String _bank(int b) => 'banc $b';

  /// Sondes lambda : 6 codes par sonde (circuit, tension basse, tension haute,
  /// réponse lente, inactive, chauffage).
  void _o2Sensor(int start, int bank, int sensor) {
    final where = sensor == 1
        ? 'la sonde lambda avant (avant le catalyseur), ${_bank(bank)}'
        : sensor == 2
            ? 'la sonde lambda arrière (après le catalyseur), ${_bank(bank)}'
            : 'la troisième sonde lambda, ${_bank(bank)}';
    final t = 'Sonde à oxygène (${_bank(bank)}, sonde $sensor)';
    final parts = sensor == 1
        ? ['Sonde lambda amont', 'Faisceau / connecteur de sonde', 'Joint d\'échappement']
        : ['Sonde lambda aval', 'Faisceau / connecteur de sonde'];
    _add(_code('P0', start), 'Le calculateur détecte un problème électrique sur $where.',
        '$t – Dysfonctionnement du circuit', parts);
    _add(_code('P0', start + 1), 'La tension envoyée par $where reste trop basse : le moteur semble trop pauvre, ou la sonde est usée.',
        '$t – Tension basse du circuit', parts);
    _add(_code('P0', start + 2), 'La tension envoyée par $where reste trop haute : le moteur semble trop riche, ou la sonde est en court-circuit.',
        '$t – Tension haute du circuit', parts);
    _add(_code('P0', start + 3), '$where réagit trop lentement aux changements du mélange air-carburant : elle est probablement encrassée ou usée.'.capitalize(),
        '$t – Réponse lente du circuit', parts);
    _add(_code('P0', start + 4), '$where ne donne aucun signal : elle est débranchée, coupée ou hors service.'.capitalize(),
        '$t – Aucune activité détectée', parts);
    _add(_code('P0', start + 5), 'Le chauffage interne de $where ne fonctionne pas : la sonde met longtemps à donner une mesure fiable à froid.',
        '$t – Dysfonctionnement du circuit de chauffage', [...parts, 'Fusible du chauffage de sonde']);
  }

  /// Commande du chauffage des sondes lambda (P0030 et suivants).
  void _o2Heater(int start, int bank, int sensor) {
    final t = 'Circuit de commande du chauffage de sonde à oxygène (${_bank(bank)}, sonde $sensor)';
    final where = sensor == 1 ? 'avant' : 'arrière';
    final parts = [sensor == 1 ? 'Sonde lambda amont' : 'Sonde lambda aval', 'Fusible du chauffage de sonde', 'Faisceau / connecteur de sonde'];
    _add(_code('P0', start), 'Le chauffage de la sonde lambda $where (${_bank(bank)}) a un défaut électrique.', t, parts);
    _add(_code('P0', start + 1), 'Le circuit de chauffage de la sonde lambda $where (${_bank(bank)}) est coupé ou à la masse : tension trop basse.', '$t – Tension basse', parts);
    _add(_code('P0', start + 2), 'Le circuit de chauffage de la sonde lambda $where (${_bank(bank)}) est en court-circuit : tension trop haute.', '$t – Tension haute', parts);
  }

  /// Capteur classique : circuit, plage/performance, bas, haut, intermittent.
  void _sensor5(int start, String name, String what, List<String> parts, {String prefix = 'P0'}) {
    _add(_code(prefix, start), 'Le calculateur détecte un problème électrique sur $what.', '$name – Dysfonctionnement du circuit', parts);
    _add(_code(prefix, start + 1), '$what donne des valeurs incohérentes avec le fonctionnement du moteur.'.capitalize(), '$name – Problème de plage ou de performance du circuit', parts);
    _add(_code(prefix, start + 2), '$what envoie un signal trop faible : fil coupé, mauvais contact ou capteur défectueux.'.capitalize(), '$name – Signal bas du circuit', parts);
    _add(_code(prefix, start + 3), '$what envoie un signal trop fort : court-circuit ou capteur défectueux.'.capitalize(), '$name – Signal haut du circuit', parts);
    _add(_code(prefix, start + 4), '$what envoie un signal qui se coupe par moments, souvent à cause d\'un mauvais contact.'.capitalize(), '$name – Circuit intermittent', parts);
  }

  void _build() {
    // --- P00xx : distribution variable, turbo, chauffage sondes ------------
    for (final (start, bank) in [(10, 1), (20, 2)]) {
      final t = 'Actionneur de position d\'arbre à cames « A » (admission), ${_bank(bank)}';
      final p = ['Électrovanne de distribution variable (VVT)', 'Huile moteur (niveau / qualité)', 'Déphaseur d\'arbre à cames'];
      _add(_code('P0', start), 'L\'électrovanne qui règle le calage de l\'arbre à cames d\'admission (${_bank(bank)}) a un défaut électrique.', '$t – Circuit', p);
      _add(_code('P0', start + 1), 'Le calage de l\'arbre à cames d\'admission (${_bank(bank)}) est trop en avance : souvent une huile trop vieille ou une électrovanne grippée.', '$t – Calage trop avancé ou performance du système', p);
      _add(_code('P0', start + 2), 'Le calage de l\'arbre à cames d\'admission (${_bank(bank)}) est trop en retard : souvent une huile trop vieille ou une électrovanne grippée.', '$t – Calage trop retardé', p);
      _add(_code('P0', start + 3), 'L\'électrovanne qui règle le calage de l\'arbre à cames d\'échappement (${_bank(bank)}) a un défaut électrique.', 'Actionneur de position d\'arbre à cames « B » (échappement), ${_bank(bank)} – Circuit', p);
      _add(_code('P0', start + 4), 'Le calage de l\'arbre à cames d\'échappement (${_bank(bank)}) est trop en avance.', 'Actionneur de position d\'arbre à cames « B », ${_bank(bank)} – Calage trop avancé ou performance du système', p);
      _add(_code('P0', start + 5), 'Le calage de l\'arbre à cames d\'échappement (${_bank(bank)}) est trop en retard.', 'Actionneur de position d\'arbre à cames « B », ${_bank(bank)} – Calage trop retardé', p);
    }
    const timing = ['Chaîne ou courroie de distribution', 'Capteur d\'arbre à cames', 'Capteur de vilebrequin', 'Déphaseur d\'arbre à cames'];
    _add('P0016', 'La position du vilebrequin et celle de l\'arbre à cames d\'admission ne concordent pas (banc 1). La distribution a peut-être sauté une dent ou la chaîne est détendue.', 'Corrélation position vilebrequin / arbre à cames – banc 1, capteur A', timing);
    _add('P0017', 'La position du vilebrequin et celle de l\'arbre à cames d\'échappement ne concordent pas (banc 1). La distribution est peut-être décalée.', 'Corrélation position vilebrequin / arbre à cames – banc 1, capteur B', timing);
    _add('P0018', 'La position du vilebrequin et celle de l\'arbre à cames d\'admission ne concordent pas (banc 2).', 'Corrélation position vilebrequin / arbre à cames – banc 2, capteur A', timing);
    _add('P0019', 'La position du vilebrequin et celle de l\'arbre à cames d\'échappement ne concordent pas (banc 2).', 'Corrélation position vilebrequin / arbre à cames – banc 2, capteur B', timing);

    _o2Heater(30, 1, 1);
    _o2Heater(36, 1, 2);
    _o2Heater(50, 2, 1);
    _o2Heater(56, 2, 2);

    const turboSol = ['Électrovanne de régulation de turbo', 'Durites de dépression', 'Actionneur de wastegate / géométrie variable'];
    _add('P0033', 'La commande de la soupape de décharge du turbo a un défaut électrique.', 'Circuit de commande de la soupape de décharge du turbocompresseur', turboSol);
    _add('P0045', 'La commande électrique qui règle la pression du turbo a un défaut (fil coupé ou électrovanne HS).', 'Circuit de commande de régulation de pression de suralimentation « A » – Circuit ouvert', turboSol);
    _add('P0046', 'La commande de régulation du turbo ne se comporte pas comme prévu.', 'Circuit de commande de régulation de pression de suralimentation « A » – Plage ou performance', turboSol);
    _add('P0047', 'La commande de régulation du turbo a une tension trop basse.', 'Circuit de commande de régulation de pression de suralimentation « A » – Signal bas', turboSol);
    _add('P0048', 'La commande de régulation du turbo a une tension trop haute.', 'Circuit de commande de régulation de pression de suralimentation « A » – Signal haut', turboSol);
    _add('P0068', 'La quantité d\'air mesurée ne correspond pas à la position du papillon : prise d\'air ou débitmètre faussé.', 'Corrélation capteur MAP / MAF / position papillon', ['Durite d\'admission (prise d\'air)', 'Débitmètre d\'air', 'Corps de papillon']);
    _add('P0069', 'La pression mesurée dans le collecteur d\'admission ne correspond pas à la pression atmosphérique.', 'Corrélation pression absolue collecteur / pression barométrique', ['Capteur de pression d\'admission (MAP)', 'Durites d\'admission']);

    // --- Pression de carburant ---------------------------------------------
    const rail = ['Filtre à carburant', 'Pompe à carburant', 'Régulateur de pression', 'Capteur de pression de rampe'];
    _add('P0087', 'La pression du carburant dans la rampe d\'injection est trop basse. Le moteur peut manquer de puissance ou caler. Cause fréquente : filtre à gazole colmaté ou pompe faible.', 'Pression de rampe / système d\'alimentation – Trop basse', rail);
    _add('P0088', 'La pression du carburant dans la rampe d\'injection est trop haute.', 'Pression de rampe / système d\'alimentation – Trop haute', ['Régulateur de pression', 'Capteur de pression de rampe', 'Pompe haute pression']);
    _add('P0089', 'Le régulateur de pression du carburant ne régule pas correctement.', 'Régulateur de pression de carburant 1 – Performance', ['Régulateur de pression', 'Pompe haute pression']);
    _add('P0090', 'La commande électrique du régulateur de pression de carburant a un défaut.', 'Régulateur de pression de carburant 1 – Circuit de commande', ['Régulateur de pression', 'Faisceau / connecteur']);
    _add('P0093', 'Le calculateur détecte une grosse fuite de carburant dans le circuit haute pression. À vérifier rapidement (risque d\'incendie).', 'Fuite importante détectée dans le système de carburant', ['Raccords haute pression', 'Injecteurs (retour)', 'Rampe d\'injection']);

    // --- Mesure d'air et capteurs (P01xx) -----------------------------------
    const maf = ['Débitmètre d\'air', 'Filtre à air', 'Durite d\'admission (prise d\'air)'];
    _sensor5(100, 'Débit massique d\'air ou débit volumique « A »', 'le débitmètre d\'air (capteur qui mesure l\'air aspiré par le moteur)', maf);
    _sensor5(105, 'Pression absolue collecteur / pression barométrique', 'le capteur de pression d\'admission (MAP)', ['Capteur de pression d\'admission (MAP)', 'Durite de dépression']);
    _sensor5(110, 'Température d\'air d\'admission, capteur 1', 'la sonde de température de l\'air d\'admission', ['Sonde de température d\'air', 'Faisceau / connecteur']);
    _add('P0112', 'La sonde de température de l\'air d\'admission indique une température anormalement haute (signal bas) : souvent un court-circuit.', 'Température d\'air d\'admission, capteur 1 – Signal bas du circuit', ['Sonde de température d\'air', 'Faisceau / connecteur']);
    _add('P0113', 'La sonde de température de l\'air d\'admission indique une température anormalement basse (signal haut) : souvent débranchée ou coupée.', 'Température d\'air d\'admission, capteur 1 – Signal haut du circuit', ['Sonde de température d\'air', 'Faisceau / connecteur']);
    _sensor5(115, 'Température du liquide de refroidissement moteur', 'la sonde de température du liquide de refroidissement', ['Sonde de température d\'eau', 'Thermostat', 'Faisceau / connecteur']);
    _sensor5(120, 'Capteur de position papillon / pédale « A »', 'le capteur de position du papillon des gaz', ['Corps de papillon', 'Capteur de position papillon', 'Faisceau / connecteur']);
    _add('P0125', 'Le moteur met trop longtemps à atteindre sa température de fonctionnement. Le thermostat reste sans doute ouvert.', 'Température du liquide de refroidissement insuffisante pour la régulation en boucle fermée', ['Thermostat', 'Sonde de température d\'eau']);
    _add('P0128', 'Le moteur chauffe trop lentement : le thermostat reste sans doute bloqué ouvert. Consommation en hausse et chauffage moins efficace.', 'Thermostat de refroidissement – Température du liquide inférieure à la température de régulation', ['Thermostat', 'Sonde de température d\'eau']);

    _o2Sensor(130, 1, 1);
    _o2Sensor(136, 1, 2);
    _o2Sensor(142, 1, 3);
    _o2Sensor(150, 2, 1);
    _o2Sensor(156, 2, 2);
    _o2Sensor(162, 2, 3);

    const lean = ['Prise d\'air à l\'admission (durites, joint)', 'Débitmètre d\'air', 'Filtre à carburant / pompe', 'Injecteurs encrassés', 'Sonde lambda amont'];
    const rich = ['Injecteur qui fuit', 'Régulateur de pression de carburant', 'Débitmètre d\'air', 'Sonde lambda amont', 'Filtre à air colmaté'];
    _add('P0170', 'Le calculateur n\'arrive pas à corriger le mélange air-carburant (banc 1).', 'Correction de carburant – banc 1 – Dysfonctionnement', lean);
    _add('P0171', 'Le moteur reçoit trop d\'air par rapport au carburant (mélange trop pauvre, banc 1). Cause la plus fréquente : une prise d\'air sur une durite ou un débitmètre encrassé.', 'Système trop pauvre – banc 1', lean);
    _add('P0172', 'Le moteur reçoit trop de carburant par rapport à l\'air (mélange trop riche, banc 1). Consommation en hausse, odeur d\'essence possible.', 'Système trop riche – banc 1', rich);
    _add('P0173', 'Le calculateur n\'arrive pas à corriger le mélange air-carburant (banc 2).', 'Correction de carburant – banc 2 – Dysfonctionnement', lean);
    _add('P0174', 'Le moteur reçoit trop d\'air par rapport au carburant (mélange trop pauvre, banc 2).', 'Système trop pauvre – banc 2', lean);
    _add('P0175', 'Le moteur reçoit trop de carburant par rapport à l\'air (mélange trop riche, banc 2).', 'Système trop riche – banc 2', rich);
    _sensor5(180, 'Capteur de température de carburant « A »', 'la sonde de température du carburant', ['Sonde de température de carburant']);
    _sensor5(190, 'Capteur de pression de rampe d\'injection « A »', 'le capteur de pression de la rampe d\'injection', ['Capteur de pression de rampe', 'Faisceau / connecteur']);

    // --- Injecteurs (P02xx) -------------------------------------------------
    _add('P0200', 'La commande électrique des injecteurs a un défaut général.', 'Circuit d\'injecteur – Circuit ouvert', ['Faisceau des injecteurs', 'Calculateur moteur']);
    for (var cyl = 1; cyl <= 12; cyl++) {
      final inj = ['Injecteur du cylindre $cyl', 'Connecteur de l\'injecteur $cyl', 'Faisceau des injecteurs'];
      _add(_code('P0', 200 + cyl), 'L\'injecteur du cylindre $cyl a un défaut électrique : il est débranché, coupé ou en panne.', 'Circuit de l\'injecteur – Cylindre $cyl', inj);
      final b = 261 + 3 * (cyl - 1);
      _add(_code('P0', b), 'La commande de l\'injecteur du cylindre $cyl a une tension trop basse (fil à la masse ou injecteur en court-circuit).', 'Circuit de l\'injecteur du cylindre $cyl – Signal bas', inj);
      _add(_code('P0', b + 1), 'La commande de l\'injecteur du cylindre $cyl a une tension trop haute (fil coupé ou injecteur coupé).', 'Circuit de l\'injecteur du cylindre $cyl – Signal haut', inj);
      _add(_code('P0', b + 2), 'Le cylindre $cyl ne fournit pas la même puissance que les autres : l\'injecteur est sans doute encrassé ou usé.', 'Cylindre $cyl – Contribution / équilibrage', inj);
    }
    _add('P0217', 'Le moteur surchauffe ! Arrête-toi dès que possible et vérifie le niveau de liquide de refroidissement.', 'Condition de surchauffe du moteur', ['Liquide de refroidissement', 'Thermostat', 'Pompe à eau', 'Motoventilateur', 'Radiateur']);
    _add('P0218', 'La boîte de vitesses surchauffe. Évite de forcer et laisse refroidir.', 'Condition de surchauffe de la transmission', ['Huile de boîte', 'Refroidisseur de boîte']);
    _add('P0219', 'Le moteur a dépassé son régime maximal autorisé.', 'Condition de surrégime du moteur');
    _sensor5(220, 'Capteur de position papillon / pédale « B »', 'le second capteur de position du papillon ou de la pédale', ['Corps de papillon', 'Pédale d\'accélérateur']);
    _add('P0230', 'Le circuit qui alimente la pompe à carburant a un défaut (relais ou fusible).', 'Circuit primaire de la pompe à carburant', ['Relais de pompe à carburant', 'Fusible', 'Pompe à carburant']);
    _add('P0234', 'Le turbo souffle plus fort que prévu (surpression). Le moteur passe souvent en mode dégradé pour se protéger.', 'Turbocompresseur / compresseur « A » – Condition de surpression', ['Électrovanne de régulation de turbo', 'Actionneur de wastegate / géométrie variable', 'Turbo (géométrie grippée)']);
    _sensor5(235, 'Capteur de pression de suralimentation « A »', 'le capteur de pression du turbo', ['Capteur de pression de suralimentation', 'Durite de pression']);
    _add('P0299', 'Le turbo ne souffle pas assez fort (manque de pression). Le moteur manque de puissance. Causes fréquentes : durite percée, électrovanne ou géométrie variable grippée.', 'Turbocompresseur / compresseur « A » – Pression de suralimentation insuffisante', ['Durite de turbo / échangeur (fuite)', 'Électrovanne de régulation de turbo', 'Actionneur de wastegate / géométrie variable', 'Turbo']);

    // --- Allumage et ratés (P03xx) ------------------------------------------
    _add('P0300', 'Le moteur a des ratés d\'allumage sur plusieurs cylindres : il tremble ou manque de puissance. Si le voyant clignote, roule doucement, le catalyseur peut être endommagé.', 'Ratés d\'allumage aléatoires ou multiples détectés', ['Bougies d\'allumage', 'Bobines d\'allumage', 'Injecteurs', 'Prise d\'air', 'Pression de carburant']);
    for (var cyl = 1; cyl <= 12; cyl++) {
      _add(_code('P0', 300 + cyl), 'Le cylindre $cyl a des ratés : il brûle mal le mélange, le moteur peut trembler. Le plus souvent, c\'est la bougie, la bobine ou l\'injecteur de ce cylindre.', 'Raté d\'allumage détecté – Cylindre $cyl', ['Bougie du cylindre $cyl', 'Bobine d\'allumage du cylindre $cyl', 'Injecteur du cylindre $cyl']);
    }
    _add('P0313', 'Des ratés ont été détectés alors que le réservoir est presque vide.', 'Raté d\'allumage détecté avec faible niveau de carburant', ['Carburant (faire le plein)', 'Pompe à carburant']);
    _add('P0314', 'Un seul cylindre a des ratés, mais le calculateur ne sait pas lequel.', 'Raté d\'allumage sur un seul cylindre (cylindre non précisé)', ['Bougies d\'allumage', 'Bobines d\'allumage']);
    _add('P0316', 'Des ratés ont été détectés dans les 1 000 premiers tours après le démarrage.', 'Raté d\'allumage détecté au démarrage (1 000 premiers tours)', ['Bougies d\'allumage', 'Bobines d\'allumage']);
    _add('P0320', 'Le calculateur ne reçoit plus correctement le signal de régime moteur.', 'Circuit d\'entrée du signal de régime / allumage', ['Capteur de vilebrequin', 'Faisceau / connecteur']);
    const knock = ['Capteur de cliquetis', 'Faisceau / connecteur', 'Carburant de bonne qualité'];
    for (final (start, bank) in [(325, 1), (330, 2)]) {
      final t = 'Capteur de cliquetis ${bank == 1 ? 1 : 2} (${_bank(bank)})';
      _add(_code('P0', start), 'Le capteur de cliquetis (qui détecte les détonations du moteur) a un défaut électrique, ${_bank(bank)}.', '$t – Dysfonctionnement du circuit', knock);
      _add(_code('P0', start + 1), 'Le capteur de cliquetis envoie un signal incohérent, ${_bank(bank)}.', '$t – Plage ou performance du circuit', knock);
      _add(_code('P0', start + 2), 'Le capteur de cliquetis envoie un signal trop faible, ${_bank(bank)}.', '$t – Signal bas du circuit', knock);
      _add(_code('P0', start + 3), 'Le capteur de cliquetis envoie un signal trop fort, ${_bank(bank)}.', '$t – Signal haut du circuit', knock);
      _add(_code('P0', start + 4), 'Le signal du capteur de cliquetis se coupe par moments, ${_bank(bank)}.', '$t – Circuit intermittent', knock);
    }
    const crank = ['Capteur de vilebrequin (PMH)', 'Faisceau / connecteur', 'Cible du volant moteur'];
    _add('P0335', 'Le calculateur ne reçoit plus le signal du capteur de vilebrequin. Le moteur peut caler ou refuser de démarrer.', 'Capteur de position de vilebrequin « A » – Dysfonctionnement du circuit', crank);
    _add('P0336', 'Le signal du capteur de vilebrequin est incohérent (cible abîmée ou capteur sale).', 'Capteur de position de vilebrequin « A » – Plage ou performance du circuit', crank);
    _add('P0337', 'Le signal du capteur de vilebrequin est trop faible.', 'Capteur de position de vilebrequin « A » – Signal bas du circuit', crank);
    _add('P0338', 'Le signal du capteur de vilebrequin est trop fort.', 'Capteur de position de vilebrequin « A » – Signal haut du circuit', crank);
    _add('P0339', 'Le signal du capteur de vilebrequin se coupe par moments. Le moteur peut caler sans prévenir.', 'Capteur de position de vilebrequin « A » – Circuit intermittent', crank);
    const cam = ['Capteur d\'arbre à cames', 'Faisceau / connecteur', 'Chaîne ou courroie de distribution'];
    for (final (start, bank) in [(340, 1), (345, 2)]) {
      final t = 'Capteur de position d\'arbre à cames « A » (${_bank(bank)} ou capteur unique)';
      _add(_code('P0', start), 'Le calculateur ne reçoit pas correctement le signal du capteur d\'arbre à cames (${_bank(bank)}). Démarrage parfois long.', '$t – Dysfonctionnement du circuit', cam);
      _add(_code('P0', start + 1), 'Le signal du capteur d\'arbre à cames (${_bank(bank)}) est incohérent.', '$t – Plage ou performance du circuit', cam);
      _add(_code('P0', start + 2), 'Le signal du capteur d\'arbre à cames (${_bank(bank)}) est trop faible.', '$t – Signal bas du circuit', cam);
      _add(_code('P0', start + 3), 'Le signal du capteur d\'arbre à cames (${_bank(bank)}) est trop fort.', '$t – Signal haut du circuit', cam);
      _add(_code('P0', start + 4), 'Le signal du capteur d\'arbre à cames (${_bank(bank)}) se coupe par moments.', '$t – Circuit intermittent', cam);
    }
    for (var cyl = 1; cyl <= 12; cyl++) {
      _add(_code('P0', 350 + cyl), 'La bobine d\'allumage du cylindre $cyl a un défaut électrique. Ce cylindre risque d\'avoir des ratés.', 'Circuit primaire / secondaire de la bobine d\'allumage « ${String.fromCharCode(64 + cyl)} »', ['Bobine d\'allumage du cylindre $cyl', 'Connecteur de bobine', 'Bougie du cylindre $cyl']);
    }
    const glow = ['Bougies de préchauffage', 'Boîtier / relais de préchauffage', 'Faisceau de préchauffage'];
    _add('P0380', 'Le circuit de préchauffage (diesel) a un défaut. Démarrage difficile à froid.', 'Circuit de bougie de préchauffage / chauffage « A »', glow);
    _add('P0381', 'Le témoin de préchauffage du tableau de bord a un défaut électrique.', 'Circuit du témoin de bougie de préchauffage', ['Témoin du tableau de bord', 'Faisceau']);
    _add('P0382', 'Le second circuit de préchauffage a un défaut.', 'Circuit de bougie de préchauffage / chauffage « B »', glow);
    _add('P0383', 'Le boîtier de commande du préchauffage a une tension trop basse.', 'Module de commande des bougies de préchauffage – Signal bas', glow);
    _add('P0384', 'Le boîtier de commande du préchauffage a une tension trop haute.', 'Module de commande des bougies de préchauffage – Signal haut', glow);

    // --- Antipollution (P04xx) ----------------------------------------------
    const egr = ['Vanne EGR', 'Conduits EGR (encrassement)', 'Électrovanne / capteur de position EGR'];
    _add('P0400', 'Le système de recyclage des gaz d\'échappement (vanne EGR) ne fonctionne pas correctement.', 'Débit de recirculation des gaz d\'échappement (EGR) « A » – Dysfonctionnement', egr);
    _add('P0401', 'Pas assez de gaz d\'échappement recyclés : la vanne EGR ou ses conduits sont sans doute encrassés.', 'Débit de recirculation des gaz d\'échappement « A » – Insuffisant', egr);
    _add('P0402', 'Trop de gaz d\'échappement recyclés : la vanne EGR reste sans doute bloquée ouverte. Le moteur peut fumer noir ou manquer de puissance.', 'Débit de recirculation des gaz d\'échappement « A » – Excessif', egr);
    _add('P0403', 'La commande électrique de la vanne EGR a un défaut.', 'Circuit de commande de recirculation des gaz d\'échappement « A »', egr);
    _add('P0404', 'La vanne EGR ne s\'ouvre pas comme demandé.', 'Circuit de commande de recirculation des gaz d\'échappement « A » – Plage ou performance', egr);
    _add('P0405', 'Le capteur de position de la vanne EGR envoie un signal trop faible.', 'Capteur « A » de recirculation des gaz d\'échappement – Signal bas', egr);
    _add('P0406', 'Le capteur de position de la vanne EGR envoie un signal trop fort.', 'Capteur « A » de recirculation des gaz d\'échappement – Signal haut', egr);
    _add('P0410', 'Le système d\'injection d\'air secondaire (pompe à air à l\'échappement) a un défaut.', 'Système d\'injection d\'air secondaire – Dysfonctionnement', ['Pompe à air secondaire', 'Vanne d\'air secondaire']);
    _add('P0411', 'Le débit d\'air secondaire est incorrect.', 'Système d\'injection d\'air secondaire – Débit incorrect détecté', ['Pompe à air secondaire', 'Vanne d\'air secondaire']);
    _add('P0420', 'Le catalyseur ne nettoie plus assez les gaz d\'échappement (banc 1). Il est peut-être usé, mais vérifie d\'abord la sonde lambda arrière et l\'absence de fuite d\'échappement.', 'Efficacité du système catalytique inférieure au seuil – banc 1', ['Catalyseur', 'Sonde lambda aval', 'Joint / tube d\'échappement']);
    _add('P0421', 'Le catalyseur met trop longtemps à devenir efficace après le démarrage (banc 1).', 'Efficacité du catalyseur en phase de chauffe inférieure au seuil – banc 1', ['Catalyseur', 'Sonde lambda aval']);
    _add('P0430', 'Le catalyseur ne nettoie plus assez les gaz d\'échappement (banc 2).', 'Efficacité du système catalytique inférieure au seuil – banc 2', ['Catalyseur', 'Sonde lambda aval', 'Joint / tube d\'échappement']);
    _add('P0431', 'Le catalyseur met trop longtemps à devenir efficace après le démarrage (banc 2).', 'Efficacité du catalyseur en phase de chauffe inférieure au seuil – banc 2', ['Catalyseur', 'Sonde lambda aval']);
    const evap = ['Bouchon de réservoir', 'Électrovanne de purge canister', 'Canister', 'Durites de vapeurs d\'essence'];
    _add('P0440', 'Le système qui récupère les vapeurs d\'essence du réservoir a un défaut.', 'Système de contrôle des émissions par évaporation – Dysfonctionnement', evap);
    _add('P0441', 'Le débit de purge des vapeurs d\'essence est incorrect.', 'Système de contrôle des émissions par évaporation – Débit de purge incorrect', evap);
    _add('P0442', 'Une petite fuite de vapeurs d\'essence a été détectée. Vérifie d\'abord que le bouchon du réservoir est bien serré.', 'Système de contrôle des émissions par évaporation – Petite fuite détectée', evap);
    _add('P0443', 'L\'électrovanne de purge du canister a un défaut électrique.', 'Circuit de la vanne de purge du système d\'évaporation', ['Électrovanne de purge canister', 'Faisceau / connecteur']);
    _add('P0446', 'La mise à l\'air du système de vapeurs d\'essence ne fonctionne pas.', 'Circuit de commande de mise à l\'air du système d\'évaporation', evap);
    _add('P0455', 'Une grosse fuite de vapeurs d\'essence a été détectée. Le bouchon du réservoir est peut-être mal fermé ou absent.', 'Système de contrôle des émissions par évaporation – Fuite importante détectée', evap);
    _add('P0456', 'Une très petite fuite de vapeurs d\'essence a été détectée. Vérifie d\'abord le joint du bouchon de réservoir.', 'Système de contrôle des émissions par évaporation – Très petite fuite détectée', evap);
    _sensor5(460, 'Capteur de niveau de carburant « A »', 'la jauge à carburant', ['Jauge / flotteur de réservoir', 'Faisceau / connecteur']);
    _add('P0480', 'La commande du motoventilateur de refroidissement a un défaut. Risque de surchauffe dans les bouchons.', 'Circuit de commande du ventilateur de refroidissement 1', ['Motoventilateur', 'Relais / module de ventilateur', 'Fusible']);
    _add('P0481', 'La commande du second motoventilateur (ou de sa deuxième vitesse) a un défaut.', 'Circuit de commande du ventilateur de refroidissement 2', ['Motoventilateur', 'Relais / module de ventilateur']);

    // --- Vitesse, ralenti, tension (P05xx) ----------------------------------
    const vss = ['Capteur de vitesse véhicule', 'Capteur ABS de roue', 'Faisceau / connecteur'];
    _add('P0500', 'Le calculateur ne reçoit pas correctement la vitesse du véhicule. Le compteur peut se bloquer.', 'Capteur de vitesse du véhicule « A »', vss);
    _add('P0501', 'La vitesse mesurée est incohérente.', 'Capteur de vitesse du véhicule « A » – Plage ou performance', vss);
    _add('P0502', 'Le signal de vitesse du véhicule est trop faible ou absent.', 'Capteur de vitesse du véhicule « A » – Signal bas', vss);
    _add('P0503', 'Le signal de vitesse du véhicule est instable ou trop fort.', 'Capteur de vitesse du véhicule « A » – Intermittent, erratique ou haut', vss);
    const idle = ['Corps de papillon (nettoyage)', 'Vanne de régulation de ralenti', 'Prise d\'air'];
    _add('P0505', 'Le ralenti n\'est pas régulé correctement : régime instable ou moteur qui cale.', 'Système de commande du ralenti – Dysfonctionnement', idle);
    _add('P0506', 'Le régime de ralenti est plus bas que prévu. Le papillon est souvent encrassé.', 'Système de commande du ralenti – Régime inférieur à la valeur attendue', idle);
    _add('P0507', 'Le régime de ralenti est plus haut que prévu. Il y a souvent une prise d\'air.', 'Système de commande du ralenti – Régime supérieur à la valeur attendue', idle);
    _add('P0520', 'Le capteur de pression d\'huile moteur a un défaut électrique.', 'Circuit du capteur / contacteur de pression d\'huile moteur', ['Mano-contact de pression d\'huile', 'Faisceau']);
    _add('P0524', 'La pression d\'huile moteur est trop basse ! Arrête le moteur et vérifie le niveau d\'huile.', 'Pression d\'huile moteur trop basse', ['Huile moteur', 'Pompe à huile', 'Mano-contact de pression d\'huile']);
    _add('P0530', 'Le capteur de pression de la climatisation a un défaut électrique.', 'Circuit du capteur de pression de réfrigérant de climatisation « A »', ['Capteur de pression de clim', 'Recharge de clim']);
    _add('P0560', 'La tension électrique du véhicule est anormale.', 'Tension du système – Dysfonctionnement', ['Batterie', 'Alternateur', 'Cosses / masses']);
    _add('P0562', 'La tension électrique du véhicule est trop basse. La batterie est faible ou l\'alternateur ne charge plus assez.', 'Tension du système – Basse', ['Batterie', 'Alternateur', 'Cosses / masses']);
    _add('P0563', 'La tension électrique du véhicule est trop haute. Le régulateur de l\'alternateur est sans doute défaillant.', 'Tension du système – Haute', ['Alternateur (régulateur)']);
    _add('P0571', 'Le contacteur de pédale de frein envoie un signal incohérent. Le régulateur de vitesse peut ne plus fonctionner.', 'Contacteur de frein « A » – Circuit', ['Contacteur de pédale de frein']);

    // --- Calculateur (P06xx) ------------------------------------------------
    const ecu = ['Calculateur moteur', 'Alimentation / masse du calculateur', 'Batterie'];
    _add('P0600', 'Le calculateur moteur n\'arrive plus à dialoguer avec un autre calculateur.', 'Liaison de communication série', ecu);
    _add('P0601', 'La mémoire du calculateur moteur est corrompue (erreur de contrôle).', 'Module de commande interne – Erreur de somme de contrôle de la mémoire', ecu);
    _add('P0602', 'Le calculateur moteur n\'est pas programmé correctement.', 'Module de commande – Erreur de programmation', ecu);
    _add('P0603', 'Le calculateur moteur a perdu sa mémoire de fonctionnement, souvent après un débranchement de batterie ou une batterie faible.', 'Module de commande interne – Erreur de mémoire permanente (KAM)', ecu);
    _add('P0604', 'Le calculateur moteur a une erreur de mémoire vive (RAM).', 'Module de commande interne – Erreur de mémoire vive (RAM)', ecu);
    _add('P0605', 'Le calculateur moteur a une erreur de mémoire morte (ROM).', 'Module de commande interne – Erreur de mémoire morte (ROM)', ecu);
    _add('P0606', 'Le processeur du calculateur moteur a un défaut interne.', 'Processeur du module de commande', ecu);
    _add('P0627', 'La commande de la pompe à carburant a un défaut électrique (fil coupé).', 'Circuit de commande de la pompe à carburant « A » – Ouvert', ['Pompe à carburant', 'Relais / module de pompe', 'Faisceau']);
    _add('P0638', 'Le papillon motorisé ne suit pas la position demandée.', 'Commande de l\'actionneur de papillon – Plage ou performance (banc 1)', ['Corps de papillon motorisé']);
    _add('P0641', 'L\'alimentation 5 volts des capteurs « A » est hors tolérance : un capteur en court-circuit peut en être la cause.', 'Tension de référence du capteur « A » – Circuit ouvert', ['Capteur en court-circuit', 'Faisceau', 'Calculateur moteur']);
    _add('P0650', 'Le voyant moteur du tableau de bord a un défaut électrique.', 'Circuit de commande du témoin de dysfonctionnement (MIL)', ['Témoin du tableau de bord', 'Faisceau']);
    _add('P0651', 'L\'alimentation 5 volts des capteurs « B » est hors tolérance.', 'Tension de référence du capteur « B » – Circuit ouvert', ['Capteur en court-circuit', 'Faisceau', 'Calculateur moteur']);
    _add('P0670', 'Le boîtier de commande du préchauffage (diesel) a un défaut. Démarrage difficile à froid.', 'Circuit du module de commande des bougies de préchauffage', glow);
    for (var cyl = 1; cyl <= 8; cyl++) {
      _add(_code('P0', 670 + cyl), 'La bougie de préchauffage du cylindre $cyl ne chauffe plus (diesel). Démarrage plus difficile à froid.', 'Circuit de la bougie de préchauffage du cylindre $cyl', ['Bougie de préchauffage du cylindre $cyl', 'Boîtier / relais de préchauffage']);
    }
    _add('P0685', 'Le relais d\'alimentation du calculateur moteur a un défaut.', 'Circuit de commande du relais d\'alimentation du module de commande – Ouvert', ['Relais principal', 'Fusible']);

    // --- Transmission (P07xx) -----------------------------------------------
    const gearbox = ['Huile de boîte automatique', 'Électrovannes de boîte', 'Calculateur de boîte'];
    _add('P0700', 'Le calculateur de boîte automatique signale un défaut. Il faut lire les codes de la boîte pour en savoir plus.', 'Système de commande de transmission – Demande d\'allumage du témoin', gearbox);
    _add('P0705', 'Le capteur de position du levier de vitesses a un défaut.', 'Capteur de position de la gamme de transmission « A » – Circuit (entrée PRNDL)', ['Contacteur multifonction de boîte', 'Câble de commande']);
    _add('P0715', 'Le capteur de vitesse d\'entrée de la boîte automatique a un défaut.', 'Capteur de vitesse d\'entrée / turbine « A » – Circuit', ['Capteur de vitesse d\'entrée de boîte']);
    _add('P0720', 'Le capteur de vitesse de sortie de la boîte automatique a un défaut.', 'Capteur de vitesse de sortie – Circuit', ['Capteur de vitesse de sortie de boîte']);
    _add('P0730', 'Le rapport engagé ne correspond pas à celui demandé : la boîte patine.', 'Rapport de démultiplication incorrect', gearbox);
    for (var g = 1; g <= 6; g++) {
      _add(_code('P0', 730 + g), 'La ${g == 1 ? '1re' : '${g}e'} vitesse de la boîte automatique patine ou n\'a pas le bon rapport.', 'Rapport de démultiplication incorrect – Rapport $g', gearbox);
    }
    _add('P0740', 'L\'embrayage de verrouillage du convertisseur de couple a un défaut électrique.', 'Circuit de l\'embrayage du convertisseur de couple – Ouvert', ['Électrovanne de pontage', 'Convertisseur de couple']);
    _add('P0741', 'L\'embrayage de verrouillage du convertisseur de couple patine ou reste désengagé.', 'Circuit de l\'embrayage du convertisseur de couple – Performance ou bloqué désengagé', ['Huile de boîte automatique', 'Électrovanne de pontage', 'Convertisseur de couple']);
    for (final (code, letter) in [(750, 'A'), (755, 'B'), (760, 'C'), (765, 'D'), (770, 'E')]) {
      _add(_code('P0', code), 'L\'électrovanne de passage de vitesse « $letter » de la boîte automatique a un défaut.', 'Électrovanne de passage « $letter »', ['Électrovanne de passage $letter', 'Huile de boîte automatique']);
    }

    // --- P2xxx génériques fréquents -----------------------------------------
    _add('P2002', 'Le filtre à particules (diesel) ne retient plus assez les suies : il est peut-être fissuré ou percé.', 'Efficacité du filtre à particules diesel inférieure au seuil – banc 1', ['Filtre à particules (FAP)', 'Capteur de pression différentielle']);
    _add('P2003', 'Le filtre à particules (banc 2) ne retient plus assez les suies.', 'Efficacité du filtre à particules diesel inférieure au seuil – banc 2', ['Filtre à particules (FAP)']);
    const dpfSensor = ['Capteur de pression différentielle FAP', 'Durites du capteur FAP'];
    _add('P2452', 'Le capteur qui surveille l\'encrassement du filtre à particules a un défaut électrique.', 'Capteur de pression du filtre à particules diesel « A » – Circuit', dpfSensor);
    _add('P2453', 'Le capteur de pression du filtre à particules donne des valeurs incohérentes. Ses petites durites sont souvent fendues ou bouchées.', 'Capteur de pression du filtre à particules diesel « A » – Plage ou performance', dpfSensor);
    _add('P2454', 'Le capteur de pression du filtre à particules envoie un signal trop faible.', 'Capteur de pression du filtre à particules diesel « A » – Signal bas', dpfSensor);
    _add('P2455', 'Le capteur de pression du filtre à particules envoie un signal trop fort.', 'Capteur de pression du filtre à particules diesel « A » – Signal haut', dpfSensor);
    _add('P2463', 'Le filtre à particules est trop chargé en suie. Fais un trajet sur voie rapide (20 min à plus de 2 500 tr/min) pour le régénérer, sinon un nettoyage sera nécessaire.', 'Filtre à particules diesel – Accumulation de suie', ['Filtre à particules (FAP)', 'Additif FAP (si équipé)', 'Capteur de pression différentielle']);
    _add('P242F', 'Le filtre à particules est encrassé par des cendres qui ne brûlent pas en régénération. Il faut le nettoyer ou le remplacer.', 'Restriction du filtre à particules diesel – Accumulation de cendres', ['Filtre à particules (FAP)']);
    _add('P244A', 'La différence de pression mesurée sur le filtre à particules est trop faible : capteur ou durites à vérifier.', 'Pression différentielle du filtre à particules diesel trop basse – banc 1', dpfSensor);
    _add('P244B', 'La différence de pression mesurée sur le filtre à particules est trop forte : le filtre est sans doute bouché.', 'Pression différentielle du filtre à particules diesel trop haute – banc 1', ['Filtre à particules (FAP)', ...dpfSensor]);
    _add('P2263', 'Le turbo ne produit pas la pression attendue (performance insuffisante).', 'Système de suralimentation turbo / compresseur – Performance', ['Durite de turbo / échangeur (fuite)', 'Électrovanne de régulation de turbo', 'Turbo']);
    const throttle = ['Corps de papillon motorisé', 'Faisceau / connecteur'];
    _add('P2101', 'Le moteur du papillon des gaz ne répond pas correctement. La voiture peut passer en mode dégradé.', 'Circuit de commande du moteur de l\'actionneur de papillon – Plage ou performance', throttle);
    _add('P2106', 'Le système de commande du papillon a forcé le mode dégradé (puissance limitée).', 'Système de commande de l\'actionneur de papillon – Puissance limitée forcée', throttle);
    _add('P2111', 'Le papillon des gaz reste bloqué ouvert.', 'Système de commande de l\'actionneur de papillon – Bloqué ouvert', throttle);
    _add('P2112', 'Le papillon des gaz reste bloqué fermé.', 'Système de commande de l\'actionneur de papillon – Bloqué fermé', throttle);
    _add('P2119', 'Le papillon motorisé ne revient pas dans sa position de repos.', 'Boîtier de papillon de l\'actionneur – Plage ou performance', throttle);
    _add('P2135', 'Les deux capteurs de position du papillon ne donnent pas la même valeur.', 'Corrélation tension capteur de position papillon / pédale « A » / « B »', throttle);
    _add('P2138', 'Les deux capteurs de la pédale d\'accélérateur ne donnent pas la même valeur. La voiture peut passer en mode dégradé.', 'Corrélation tension capteur de position pédale « D » / « E »', ['Pédale d\'accélérateur', 'Faisceau / connecteur']);
    _add('P2187', 'Le moteur est trop pauvre au ralenti (banc 1) : une prise d\'air est probable.', 'Système trop pauvre au ralenti – banc 1', lean);
    _add('P2188', 'Le moteur est trop riche au ralenti (banc 1).', 'Système trop riche au ralenti – banc 1', rich);
    _add('P2195', 'La sonde lambda avant indique un mélange pauvre alors qu\'il devrait être équilibré (banc 1).', 'Signal de la sonde O2 bloqué pauvre – banc 1, sonde 1', ['Sonde lambda amont', 'Prise d\'air']);
    _add('P2196', 'La sonde lambda avant indique un mélange riche alors qu\'il devrait être équilibré (banc 1).', 'Signal de la sonde O2 bloqué riche – banc 1, sonde 1', ['Sonde lambda amont', 'Injecteur qui fuit']);
    _add('P2270', 'La sonde lambda arrière reste bloquée sur pauvre (banc 1).', 'Signal de la sonde O2 bloqué pauvre – banc 1, sonde 2', ['Sonde lambda aval', 'Fuite d\'échappement']);
    _add('P2271', 'La sonde lambda arrière reste bloquée sur riche (banc 1).', 'Signal de la sonde O2 bloqué riche – banc 1, sonde 2', ['Sonde lambda aval']);
    _add('P2279', 'Une prise d\'air a été détectée à l\'admission : de l\'air non mesuré entre dans le moteur.', 'Fuite d\'air au système d\'admission', ['Durite d\'admission (prise d\'air)', 'Joint de collecteur d\'admission', 'Reniflard / recyclage des vapeurs d\'huile']);
    _add('P20EE', 'Le catalyseur SCR (AdBlue) ne réduit pas assez les oxydes d\'azote.', 'Efficacité du catalyseur SCR NOx inférieure au seuil – banc 1', ['Qualité de l\'AdBlue', 'Injecteur d\'AdBlue', 'Catalyseur SCR', 'Capteur NOx']);
    _add('P203F', 'Le niveau d\'AdBlue est trop bas. Fais le plein d\'AdBlue avant que le démarrage ne soit bloqué.', 'Niveau d\'agent réducteur (AdBlue) trop bas', ['AdBlue']);
    _add('P20E8', 'La pression d\'AdBlue est trop basse : pompe ou filtre à AdBlue à vérifier.', 'Pression d\'agent réducteur (AdBlue) trop basse', ['Pompe à AdBlue', 'Filtre à AdBlue', 'Conduites d\'AdBlue (cristallisation)']);

    // --- Réseau (U0xxx) -----------------------------------------------------
    const can = ['Faisceau du réseau CAN', 'Batterie (tension)', 'Calculateur concerné'];
    _add('U0001', 'Le réseau de communication rapide (CAN) entre calculateurs a un défaut.', 'Bus de communication CAN haute vitesse', can);
    _add('U0073', 'Un calculateur a coupé sa connexion au réseau de communication.', 'Bus de communication du module de commande « A » hors service', can);
    _add('U0100', 'Le calculateur moteur ne répond plus aux autres calculateurs du véhicule.', 'Perte de communication avec le calculateur moteur / groupe motopropulseur « A »', can);
    _add('U0101', 'Le calculateur de boîte de vitesses ne répond plus.', 'Perte de communication avec le calculateur de transmission (TCM)', can);
    _add('U0121', 'Le calculateur d\'ABS ne répond plus. Les voyants ABS et ESP peuvent être allumés.', 'Perte de communication avec le module de commande ABS', ['Calculateur / bloc ABS', 'Fusible ABS', ...can]);
    _add('U0140', 'Le boîtier de servitude (BSI / BCM) ne répond plus.', 'Perte de communication avec le module de commande de carrosserie (BCM)', can);
    _add('U0151', 'Le calculateur d\'airbag ne répond plus. Le voyant airbag est sans doute allumé.', 'Perte de communication avec le module de commande des dispositifs de retenue (airbag)', can);
    _add('U0155', 'Le tableau de bord ne répond plus aux autres calculateurs.', 'Perte de communication avec le combiné d\'instruments (IPC)', can);
    _add('U0164', 'Le calculateur de climatisation ne répond plus.', 'Perte de communication avec le module de commande de climatisation (HVAC)', can);
    _add('U0401', 'Le calculateur moteur envoie des données invalides aux autres calculateurs.', 'Données invalides reçues du calculateur moteur / groupe motopropulseur « A »', can);
  }

  // ---------------------------------------------------------------------------
  // Codes absents de la base : description par famille
  // ---------------------------------------------------------------------------

  DtcInfo _fallback(String code) {
    if (!RegExp(r'^[PCBU][0-3][0-9A-F]{3}$').hasMatch(code)) {
      return DtcInfo(code: code, phrase: 'Code inconnu.', title: 'Format de code non reconnu', exact: false);
    }
    final system = code[0];
    final d1 = code[1];
    final d2 = code[2];
    final manufacturer = d1 == '1' || (d1 == '3' && system == 'P') || (system != 'P' && d1 == '2');
    final systemName = switch (system) {
      'P' => 'moteur ou boîte de vitesses',
      'C' => 'châssis (freinage, direction, suspension)',
      'B' => 'carrosserie et habitacle (airbag, confort, éclairage)',
      _ => 'réseau de communication entre calculateurs',
    };
    String group = '';
    if (system == 'P' && !manufacturer) {
      group = switch (d2) {
        '0' => 'mesure de l\'air et du carburant, ou antipollution auxiliaire',
        '1' || '2' => 'mesure de l\'air et du carburant',
        '3' => 'allumage ou ratés d\'allumage',
        '4' => 'antipollution auxiliaire',
        '5' => 'vitesse du véhicule, ralenti ou entrées auxiliaires',
        '6' => 'calculateur ou sorties auxiliaires',
        '7' || '8' || '9' => 'boîte de vitesses',
        'A' => 'propulsion hybride ou électrique',
        _ => 'groupe motopropulseur',
      };
    }
    final where = group.isEmpty ? systemName : group;
    if (manufacturer) {
      return DtcInfo(
        code: code,
        phrase: 'Défaut propre à la marque sur le système $systemName. Sa signification exacte dépend du constructeur.',
        title: 'Code constructeur – $systemName (intitulé exact non disponible)',
        parts: familyParts(code),
        exact: false,
      );
    }
    return DtcInfo(
      code: code,
      phrase: 'Défaut détecté dans la famille « $where ». Ce code précis n\'est pas encore dans la base française.',
      title: 'Code générique – $where (intitulé exact non disponible)',
      parts: familyParts(code),
      exact: false,
    );
  }
}

extension on String {
  String capitalize() => isEmpty ? this : this[0].toUpperCase() + substring(1);
}
