// Compléments de la base des codes défaut génériques (SAE J2012 / ISO 15031-6).
//
// Les séries de codes qui suivent le même schéma (circuit, plage, signal bas,
// signal haut, intermittent…) sont générées à partir d'un modèle de phrase,
// pour couvrir le maximum de codes avec une explication en français.
// Un code déjà présent dans la base principale n'est jamais remplacé.

typedef AddCode = void Function(String code, String phrase, String title, List<String> parts);

class _Kind {
  const _Kind(this.suffix, this.phrase);
  final String suffix;

  /// `{n}` : nom de la pièce avec article (« la sonde… »), `{N}` : même nom
  /// avec majuscule en début de phrase.
  final String phrase;
}

const _kinds = <String, _Kind>{
  'c': _Kind('Circuit', 'Le calculateur détecte un problème électrique sur {n}.'),
  'r': _Kind('Plage ou performance du circuit', '{N} donne des valeurs incohérentes avec le fonctionnement du véhicule.'),
  'l': _Kind('Signal bas du circuit', '{N} envoie un signal trop faible : fil coupé, mauvais contact ou pièce défectueuse.'),
  'h': _Kind('Signal haut du circuit', '{N} envoie un signal trop fort : court-circuit ou pièce défectueuse.'),
  'i': _Kind('Circuit intermittent', 'Le signal de {n} se coupe par moments, souvent à cause d\'un mauvais contact.'),
  'o': _Kind('Circuit ouvert', 'Le circuit de {n} est ouvert : fil coupé, connecteur débranché ou pièce hors service.'),
  'cl': _Kind('Circuit de commande – Signal bas', 'La commande de {n} a une tension trop basse : fil à la masse ou pièce en court-circuit.'),
  'ch': _Kind('Circuit de commande – Signal haut', 'La commande de {n} a une tension trop haute : fil coupé ou pièce débranchée.'),
  'p': _Kind('Performance', '{N} ne fonctionne pas comme le calculateur l\'attend.'),
  'so': _Kind('Performance ou bloqué en position arrêt', '{N} ne s\'active pas ou reste bloqué(e) au repos.'),
  'sn': _Kind('Bloqué en position marche', '{N} reste bloqué(e) en position active.'),
  'e': _Kind('Électrique', '{N} a un défaut électrique.'),
  'ns': _Kind('Aucun signal', '{N} ne donne aucun signal : débranché(e), fil coupé ou pièce hors service.'),
  'hp': _Kind('Trop d\'impulsions', '{N} envoie trop d\'impulsions : signal parasité ou cible abîmée.'),
  'lp': _Kind('Pas assez d\'impulsions', '{N} n\'envoie pas assez d\'impulsions : capteur sale, entrefer trop grand ou cible abîmée.'),
};

String _cap(String s) => s.isEmpty ? s : s[0].toUpperCase() + s.substring(1);

/// Ajoute les codes complémentaires. [has] indique si un code est déjà connu.
void addExtraCodes(AddCode add, bool Function(String) has) {
  void one(String code, String phrase, String title, [List<String> parts = const []]) {
    if (!has(code)) add(code, phrase, title, parts);
  }

  /// Série de codes consécutifs à partir de [start] (ex. 'P0070'), un par
  /// type listé dans [kinds] (ex. 'c r l h i').
  void series(String start, String kinds, String title, String noun, List<String> parts) {
    final prefix = start.substring(0, 2);
    var n = int.parse(start.substring(2));
    for (final k in kinds.split(' ')) {
      final kind = _kinds[k]!;
      final code = '$prefix${n.toString().padLeft(3, '0')}';
      final phrase = kind.phrase.replaceAll('{N}', _cap(noun)).replaceAll('{n}', noun);
      one(code, phrase, '$title – ${kind.suffix}', parts);
      n++;
    }
  }

  String bank(int b) => 'banc $b';

  // ===========================================================================
  // P00xx : alimentation, distribution variable, sondes, turbo
  // ===========================================================================
  const fuelReg = ['Régulateur de débit de carburant (pompe haute pression)', 'Faisceau / connecteur', 'Pompe haute pression'];
  series('P0001', 'o r l h', 'Commande du régulateur de volume de carburant', 'le régulateur de débit de carburant', fuelReg);
  series('P0005', 'o cl ch', 'Commande de la vanne de coupure de carburant « A »', 'la vanne de coupure de carburant', ['Vanne de coupure de carburant', 'Faisceau / connecteur']);
  const enginePos = ['Capteur de vilebrequin', 'Capteur d\'arbre à cames', 'Chaîne ou courroie de distribution'];
  one('P0008', 'La position du vilebrequin et des arbres à cames ne concorde pas (banc 1) : chaîne de distribution détendue ou déphaseur usé.', 'Performance du système de position moteur – banc 1', enginePos);
  one('P0009', 'La position du vilebrequin et des arbres à cames ne concorde pas (banc 2).', 'Performance du système de position moteur – banc 2', enginePos);
  const valve = ['Électrovanne de commande des soupapes', 'Huile moteur (niveau / qualité)', 'Faisceau / connecteur'];
  one('P0026', 'L\'électrovanne de commande des soupapes d\'admission (banc 1) ne réagit pas comme prévu.', 'Électrovanne de commande des soupapes d\'admission – banc 1 – Plage ou performance', valve);
  one('P0027', 'L\'électrovanne de commande des soupapes d\'échappement (banc 1) ne réagit pas comme prévu.', 'Électrovanne de commande des soupapes d\'échappement – banc 1 – Plage ou performance', valve);
  one('P0028', 'L\'électrovanne de commande des soupapes d\'admission (banc 2) ne réagit pas comme prévu.', 'Électrovanne de commande des soupapes d\'admission – banc 2 – Plage ou performance', valve);
  one('P0029', 'L\'électrovanne de commande des soupapes d\'échappement (banc 2) ne réagit pas comme prévu.', 'Électrovanne de commande des soupapes d\'échappement – banc 2 – Plage ou performance', valve);
  const turboSol = ['Électrovanne de régulation de turbo', 'Durites de dépression', 'Faisceau / connecteur'];
  one('P0034', 'La commande de la soupape de décharge du turbo a une tension trop basse.', 'Circuit de commande de la soupape de décharge du turbocompresseur – Signal bas', turboSol);
  one('P0035', 'La commande de la soupape de décharge du turbo a une tension trop haute.', 'Circuit de commande de la soupape de décharge du turbocompresseur – Signal haut', turboSol);
  one('P0040', 'Les signaux des sondes lambda avant des bancs 1 et 2 semblent inversés : connecteurs intervertis.', 'Signaux des sondes à oxygène inversés – banc 1 sonde 1 / banc 2 sonde 1', ['Connecteurs de sondes lambda', 'Sonde lambda amont']);
  one('P0041', 'Les signaux des sondes lambda arrière des bancs 1 et 2 semblent inversés : connecteurs intervertis.', 'Signaux des sondes à oxygène inversés – banc 1 sonde 2 / banc 2 sonde 2', ['Connecteurs de sondes lambda', 'Sonde lambda aval']);
  const o2h3 = ['Sonde lambda', 'Fusible du chauffage de sonde', 'Faisceau / connecteur de sonde'];
  series('P0042', 'c cl ch', 'Circuit de commande du chauffage de sonde à oxygène (banc 1, sonde 3)', 'le chauffage de la troisième sonde lambda (banc 1)', o2h3);
  series('P0062', 'c cl ch', 'Circuit de commande du chauffage de sonde à oxygène (banc 2, sonde 3)', 'le chauffage de la troisième sonde lambda (banc 2)', o2h3);
  one('P0049', 'La turbine du turbo tourne trop vite (survitesse). Le moteur passe en mode dégradé pour la protéger.', 'Survitesse de la turbine du turbocompresseur / compresseur', ['Actionneur de wastegate / géométrie variable', 'Électrovanne de régulation de turbo', 'Turbo']);
  const airInj = ['Injecteur à assistance d\'air', 'Faisceau / connecteur'];
  one('P0065', 'Le système d\'injection assistée par air ne fonctionne pas comme prévu.', 'Commande d\'injecteur à assistance d\'air – Plage ou performance', airInj);
  one('P0066', 'La commande de l\'injection assistée par air a un défaut électrique.', 'Circuit de commande d\'injecteur à assistance d\'air ou signal bas', airInj);
  one('P0067', 'La commande de l\'injection assistée par air a une tension trop haute.', 'Circuit de commande d\'injecteur à assistance d\'air – Signal haut', airInj);
  series('P0070', 'c r l h i', 'Capteur de température d\'air ambiant', 'la sonde de température extérieure', ['Sonde de température extérieure (rétroviseur ou pare-chocs)', 'Faisceau / connecteur']);
  for (final (start, b, side) in [(75, 1, 'admission'), (78, 1, 'échappement'), (81, 2, 'admission'), (84, 2, 'échappement')]) {
    series('P${start.toString().padLeft(4, '0')}', 'c l h', 'Circuit de l\'électrovanne de commande des soupapes d\'$side – ${bank(b)}',
        'l\'électrovanne de calage des soupapes d\'$side (${bank(b)})', ['Électrovanne de distribution variable (VVT)', 'Faisceau / connecteur', 'Huile moteur (niveau / qualité)']);
  }
  one('P0091', 'La commande du régulateur de pression de carburant a une tension trop basse.', 'Régulateur de pression de carburant 1 – Circuit de commande – Signal bas', ['Régulateur de pression', 'Faisceau / connecteur']);
  one('P0092', 'La commande du régulateur de pression de carburant a une tension trop haute.', 'Régulateur de pression de carburant 1 – Circuit de commande – Signal haut', ['Régulateur de pression', 'Faisceau / connecteur']);
  one('P0094', 'Le calculateur détecte une petite fuite de carburant dans le circuit d\'alimentation.', 'Fuite légère détectée dans le système de carburant', ['Raccords haute pression', 'Injecteurs (retour)', 'Rampe d\'injection']);
  series('P0095', 'c r l h i', 'Température d\'air d\'admission, capteur 2', 'la seconde sonde de température d\'air d\'admission', ['Sonde de température d\'air', 'Faisceau / connecteur']);

  // ===========================================================================
  // P01xx : air, carburant, sondes
  // ===========================================================================
  one('P0126', 'Le moteur n\'atteint pas une température suffisante pour un fonctionnement stable : thermostat sans doute ouvert.', 'Température du liquide de refroidissement insuffisante pour un fonctionnement stable', ['Thermostat', 'Sonde de température d\'eau']);
  one('P0127', 'L\'air aspiré par le moteur est trop chaud : échangeur (intercooler) encrassé ou sonde défaillante.', 'Température d\'air d\'admission trop élevée', ['Échangeur / intercooler', 'Sonde de température d\'air']);
  one('P0129', 'La pression atmosphérique mesurée est trop basse.', 'Pression barométrique trop basse', ['Capteur de pression atmosphérique (souvent dans le calculateur)', 'Capteur de pression d\'admission (MAP)']);
  one('P0148', 'Le carburant n\'est pas délivré comme demandé : pompe, filtre ou régulateur à vérifier.', 'Erreur de distribution de carburant', ['Filtre à carburant', 'Pompe à carburant', 'Régulateur de pression']);
  one('P0149', 'Le moment d\'injection n\'est pas celui demandé par le calculateur.', 'Erreur de calage de l\'injection', ['Pompe d\'injection', 'Calage de distribution']);
  one('P0168', 'Le carburant est trop chaud : retour de carburant ou refroidisseur de gazole à vérifier.', 'Température de carburant trop élevée', ['Sonde de température de carburant', 'Refroidisseur de carburant']);
  one('P0169', 'La composition du carburant n\'est pas celle attendue : mauvais carburant ou eau dans le réservoir.', 'Composition du carburant incorrecte', ['Carburant (vidange du réservoir)', 'Filtre à carburant']);
  series('P0176', 'c r l h', 'Capteur de composition du carburant', 'le capteur de composition du carburant', ['Capteur de composition du carburant (flex-fuel)', 'Faisceau / connecteur']);
  series('P0185', 'c r l h i', 'Capteur de température de carburant « B »', 'la seconde sonde de température du carburant', ['Sonde de température de carburant']);
  series('P0195', 'c r l h i', 'Capteur de température d\'huile moteur', 'la sonde de température d\'huile', ['Sonde de température d\'huile', 'Faisceau / connecteur']);

  // ===========================================================================
  // P02xx : injecteurs, papillon, turbo
  // ===========================================================================
  one('P0213', 'L\'injecteur de démarrage à froid n° 1 a un défaut électrique.', 'Injecteur de démarrage à froid 1 – Dysfonctionnement', ['Injecteur de démarrage à froid', 'Faisceau / connecteur']);
  one('P0214', 'L\'injecteur de démarrage à froid n° 2 a un défaut électrique.', 'Injecteur de démarrage à froid 2 – Dysfonctionnement', ['Injecteur de démarrage à froid', 'Faisceau / connecteur']);
  one('P0215', 'L\'électrovanne d\'arrêt du moteur (coupure du gazole) a un défaut. Le moteur peut refuser de démarrer ou de s\'arrêter.', 'Électrovanne d\'arrêt du moteur – Dysfonctionnement', ['Électrovanne de stop de pompe d\'injection', 'Faisceau / connecteur']);
  one('P0216', 'La commande du calage de l\'injection a un défaut. Démarrage difficile ou fumée possible.', 'Circuit de commande du calage d\'injection', ['Pompe d\'injection (électrovanne d\'avance)', 'Faisceau / connecteur']);
  series('P0225', 'c r l h i', 'Capteur de position papillon / pédale « C »', 'le troisième capteur de position du papillon ou de la pédale', ['Pédale d\'accélérateur', 'Corps de papillon', 'Faisceau / connecteur']);
  one('P0231', 'Le circuit secondaire de la pompe à carburant a une tension trop basse.', 'Circuit secondaire de la pompe à carburant – Signal bas', ['Pompe à carburant', 'Relais de pompe à carburant', 'Fusible']);
  one('P0232', 'Le circuit secondaire de la pompe à carburant a une tension trop haute.', 'Circuit secondaire de la pompe à carburant – Signal haut', ['Pompe à carburant', 'Relais de pompe à carburant']);
  one('P0233', 'Le circuit secondaire de la pompe à carburant se coupe par moments.', 'Circuit secondaire de la pompe à carburant – Intermittent', ['Pompe à carburant', 'Relais de pompe à carburant', 'Faisceau / connecteur']);
  const boostB = ['Capteur de pression de suralimentation', 'Durite de pression', 'Faisceau / connecteur'];
  one('P0240', 'Le second capteur de pression du turbo donne des valeurs incohérentes.', 'Capteur de pression de suralimentation « B » – Plage ou performance', boostB);
  one('P0241', 'Le second capteur de pression du turbo envoie un signal trop faible.', 'Capteur de pression de suralimentation « B » – Signal bas', boostB);
  one('P0242', 'Le second capteur de pression du turbo envoie un signal trop fort.', 'Capteur de pression de suralimentation « B » – Signal haut', boostB);
  const wg = ['Électrovanne de régulation de turbo', 'Actionneur de wastegate / géométrie variable', 'Faisceau / connecteur'];
  series('P0243', 'c r l h', 'Électrovanne de wastegate du turbocompresseur « A »', 'l\'électrovanne qui pilote la soupape de décharge du turbo', wg);
  series('P0247', 'c r l h', 'Électrovanne de wastegate du turbocompresseur « B »', 'la seconde électrovanne de soupape de décharge du turbo', wg);
  const pumpMeter = ['Pompe d\'injection', 'Faisceau / connecteur', 'Filtre à carburant'];
  series('P0251', 'c r l h i', 'Commande de dosage de la pompe d\'injection « A »', 'la commande de dosage de la pompe d\'injection', pumpMeter);
  series('P0256', 'c r l h i', 'Commande de dosage de la pompe d\'injection « B »', 'la seconde commande de dosage de la pompe d\'injection', pumpMeter);
  one('P0297', 'Le véhicule a dépassé la vitesse maximale programmée.', 'Condition de survitesse du véhicule');
  one('P0298', 'L\'huile moteur est trop chaude. Évite de forcer et vérifie le niveau d\'huile et le refroidissement.', 'Température d\'huile moteur trop élevée', ['Huile moteur', 'Radiateur d\'huile', 'Sonde de température d\'huile']);

  // ===========================================================================
  // P03xx : allumage, capteurs de position
  // ===========================================================================
  one('P0315', 'Le calculateur n\'a pas encore appris les petites variations de la cible du vilebrequin (souvent après un remplacement de calculateur ou de capteur). Un apprentissage est nécessaire.', 'Variation du système de position de vilebrequin non apprise', ['Apprentissage avec outil de diagnostic', 'Capteur de vilebrequin']);
  one('P0317', 'Le capteur de route dégradée attendu par le calculateur est absent.', 'Matériel de détection de route dégradée absent', ['Calculateur (configuration)']);
  one('P0318', 'Le capteur de route dégradée a un défaut électrique.', 'Circuit du signal du capteur de route dégradée « A »', ['Capteur de route dégradée / ABS', 'Faisceau / connecteur']);
  one('P0321', 'Le signal de régime moteur est incohérent.', 'Circuit d\'entrée du régime moteur / allumage – Plage ou performance', ['Capteur de vilebrequin', 'Faisceau / connecteur']);
  one('P0322', 'Le calculateur ne reçoit aucun signal de régime moteur. Le moteur peut refuser de démarrer.', 'Circuit d\'entrée du régime moteur / allumage – Aucun signal', ['Capteur de vilebrequin', 'Faisceau / connecteur']);
  one('P0323', 'Le signal de régime moteur se coupe par moments.', 'Circuit d\'entrée du régime moteur / allumage – Intermittent', ['Capteur de vilebrequin', 'Faisceau / connecteur']);
  one('P0324', 'Le système de contrôle du cliquetis a un défaut. Le moteur peut perdre de la puissance par sécurité.', 'Erreur du système de contrôle du cliquetis', ['Capteur de cliquetis', 'Faisceau / connecteur', 'Carburant de bonne qualité']);
  const camB = ['Capteur d\'arbre à cames', 'Faisceau / connecteur', 'Chaîne ou courroie de distribution'];
  series('P0365', 'c r l h i', 'Capteur de position d\'arbre à cames « B » (banc 1)', 'le capteur d\'arbre à cames d\'échappement (banc 1)', camB);
  series('P0390', 'c r l h i', 'Capteur de position d\'arbre à cames « B » (banc 2)', 'le capteur d\'arbre à cames d\'échappement (banc 2)', camB);
  const ref = ['Capteur de vilebrequin', 'Cible du volant moteur', 'Faisceau / connecteur'];
  series('P0370', 'c hp lp i ns', 'Signal de référence haute résolution « A »', 'le signal de référence de régime haute résolution', ref);
  series('P0375', 'c hp lp i ns', 'Signal de référence haute résolution « B »', 'le second signal de référence de régime haute résolution', ref);
  const crankB = ['Capteur de vilebrequin (PMH)', 'Faisceau / connecteur', 'Cible du volant moteur'];
  series('P0385', 'c r l h i', 'Capteur de position de vilebrequin « B »', 'le second capteur de vilebrequin', crankB);
  one('P0350', 'Une bobine d\'allumage a un défaut électrique, sans que le cylindre soit précisé.', 'Circuit primaire / secondaire de bobine d\'allumage', ['Bobines d\'allumage', 'Connecteur de bobine', 'Bougies d\'allumage']);

  // ===========================================================================
  // P04xx : antipollution
  // ===========================================================================
  const egr = ['Vanne EGR', 'Conduits EGR (encrassement)', 'Électrovanne / capteur de position EGR'];
  one('P0407', 'Le second capteur de la vanne EGR envoie un signal trop faible.', 'Capteur « B » de recirculation des gaz d\'échappement – Signal bas', egr);
  one('P0408', 'Le second capteur de la vanne EGR envoie un signal trop fort.', 'Capteur « B » de recirculation des gaz d\'échappement – Signal haut', egr);
  one('P0409', 'Le capteur de position de la vanne EGR a un défaut électrique.', 'Circuit du capteur « A » de recirculation des gaz d\'échappement', egr);
  const air2 = ['Pompe à air secondaire', 'Vanne d\'air secondaire', 'Relais de pompe à air'];
  series('P0412', 'c o e', 'Vanne de commutation « A » d\'injection d\'air secondaire', 'la vanne d\'air secondaire « A »', air2);
  series('P0415', 'c o e', 'Vanne de commutation « B » d\'injection d\'air secondaire', 'la vanne d\'air secondaire « B »', air2);
  one('P0418', 'Le relais de la pompe à air secondaire « A » a un défaut.', 'Circuit du relais « A » d\'injection d\'air secondaire', air2);
  one('P0419', 'Le relais de la pompe à air secondaire « B » a un défaut.', 'Circuit du relais « B » d\'injection d\'air secondaire', air2);
  for (final (s, b) in [(422, 1), (432, 2)]) {
    final cat = ['Catalyseur', 'Sonde lambda aval', 'Joint / tube d\'échappement'];
    one('P0$s', 'Le catalyseur principal ne nettoie plus assez les gaz d\'échappement (${bank(b)}).', 'Efficacité du catalyseur principal inférieure au seuil – ${bank(b)}', cat);
    one('P0${s + 1}', 'Le catalyseur chauffé n\'est plus assez efficace (${bank(b)}).', 'Efficacité du catalyseur chauffé inférieure au seuil – ${bank(b)}', cat);
    one('P0${s + 2}', 'Le catalyseur chauffé n\'atteint pas sa température (${bank(b)}).', 'Température du catalyseur chauffé inférieure au seuil – ${bank(b)}', cat);
    series('P0${s + 3}', 'c r l h', 'Capteur de température du catalyseur (${bank(b)})', 'la sonde de température du catalyseur (${bank(b)})', ['Sonde de température d\'échappement', 'Faisceau / connecteur']);
    one('P0${s + 7}', 'La commande du chauffage du catalyseur a un défaut (${bank(b)}).', 'Circuit de commande du chauffage du catalyseur – ${bank(b)}', ['Faisceau / connecteur', 'Catalyseur']);
  }
  const evap = ['Bouchon de réservoir', 'Électrovanne de purge canister', 'Canister', 'Durites de vapeurs d\'essence'];
  one('P0444', 'Le circuit de l\'électrovanne de purge du canister est ouvert.', 'Circuit de la vanne de purge du système d\'évaporation – Ouvert', ['Électrovanne de purge canister', 'Faisceau / connecteur']);
  one('P0445', 'Le circuit de l\'électrovanne de purge du canister est en court-circuit.', 'Circuit de la vanne de purge du système d\'évaporation – Court-circuit', ['Électrovanne de purge canister', 'Faisceau / connecteur']);
  one('P0447', 'Le circuit de la vanne de mise à l\'air du canister est ouvert.', 'Circuit de commande de mise à l\'air du système d\'évaporation – Ouvert', evap);
  one('P0448', 'Le circuit de la vanne de mise à l\'air du canister est en court-circuit.', 'Circuit de commande de mise à l\'air du système d\'évaporation – Court-circuit', evap);
  one('P0449', 'La vanne de mise à l\'air du canister a un défaut électrique.', 'Circuit de la vanne / électrovanne de mise à l\'air du système d\'évaporation', evap);
  series('P0450', 'c r l h i', 'Capteur de pression du système d\'évaporation', 'le capteur de pression du réservoir', ['Capteur de pression de réservoir', 'Bouchon de réservoir', 'Faisceau / connecteur']);
  one('P0457', 'Une fuite de vapeurs d\'essence a été détectée : le bouchon du réservoir est mal fermé ou absent.', 'Fuite du système d\'évaporation détectée (bouchon de réservoir desserré ou absent)', ['Bouchon de réservoir', ...evap.skip(1)]);
  one('P0458', 'La commande de l\'électrovanne de purge du canister a une tension trop basse.', 'Circuit de la vanne de purge du système d\'évaporation – Signal bas', ['Électrovanne de purge canister', 'Faisceau / connecteur']);
  one('P0459', 'La commande de l\'électrovanne de purge du canister a une tension trop haute.', 'Circuit de la vanne de purge du système d\'évaporation – Signal haut', ['Électrovanne de purge canister', 'Faisceau / connecteur']);
  series('P0465', 'c r l h i', 'Capteur de débit de purge du système d\'évaporation', 'le capteur de débit de purge du canister', evap);
  series('P0470', 'c r l h i', 'Capteur de pression d\'échappement', 'le capteur de pression d\'échappement', ['Capteur de pression d\'échappement', 'Durite du capteur', 'Faisceau / connecteur']);
  series('P0475', 'c r l h i', 'Vanne de régulation de pression d\'échappement', 'la vanne de régulation de pression d\'échappement (frein moteur)', ['Vanne de pression d\'échappement', 'Faisceau / connecteur']);
  const fan = ['Motoventilateur', 'Relais / module de ventilateur', 'Fusible'];
  one('P0482', 'La commande du troisième motoventilateur a un défaut.', 'Circuit de commande du ventilateur de refroidissement 3', fan);
  one('P0483', 'Le motoventilateur ne fonctionne pas comme attendu.', 'Contrôle de cohérence du ventilateur de refroidissement', fan);
  one('P0484', 'Le motoventilateur consomme trop de courant : moteur grippé ou en court-circuit.', 'Surintensité du circuit du ventilateur de refroidissement', fan);
  one('P0485', 'L\'alimentation ou la masse du motoventilateur a un défaut.', 'Circuit d\'alimentation / masse du ventilateur de refroidissement', fan);
  one('P0486', 'Le second capteur de la vanne EGR a un défaut électrique.', 'Circuit du capteur « B » de recirculation des gaz d\'échappement', egr);
  one('P0487', 'La commande du volet d\'admission (papillon EGR) a un défaut électrique.', 'Circuit de commande de position du papillon EGR', ['Volet d\'admission / papillon diesel', 'Faisceau / connecteur']);
  one('P0488', 'Le volet d\'admission (papillon EGR) ne se place pas comme demandé, souvent encrassé.', 'Commande de position du papillon EGR – Plage ou performance', ['Volet d\'admission / papillon diesel', 'Conduits EGR (encrassement)']);
  one('P0489', 'La commande de la vanne EGR a une tension trop basse.', 'Circuit de commande de recirculation des gaz d\'échappement « A » – Signal bas', egr);
  one('P0490', 'La commande de la vanne EGR a une tension trop haute.', 'Circuit de commande de recirculation des gaz d\'échappement « A » – Signal haut', egr);
  one('P0491', 'Le débit d\'air secondaire est insuffisant (banc 1).', 'Système d\'injection d\'air secondaire insuffisant – banc 1', air2);
  one('P0492', 'Le débit d\'air secondaire est insuffisant (banc 2).', 'Système d\'injection d\'air secondaire insuffisant – banc 2', air2);
  one('P0493', 'Le motoventilateur tourne trop vite (embrayage de ventilateur).', 'Survitesse du ventilateur (embrayage de ventilateur)', fan);
  one('P0494', 'Le motoventilateur tourne trop lentement.', 'Régime du ventilateur trop bas', fan);
  one('P0495', 'Le motoventilateur tourne trop vite.', 'Régime du ventilateur trop élevé', fan);
  one('P0496', 'Le débit de purge des vapeurs d\'essence est trop élevé : l\'électrovanne de purge reste ouverte.', 'Système d\'évaporation – Débit de purge élevé', ['Électrovanne de purge canister', 'Canister']);
  one('P0497', 'Le débit de purge des vapeurs d\'essence est trop faible.', 'Système d\'évaporation – Débit de purge faible', evap);
  one('P0498', 'La commande de mise à l\'air du canister a une tension trop basse.', 'Commande de mise à l\'air du système d\'évaporation – Signal bas', evap);
  one('P0499', 'La commande de mise à l\'air du canister a une tension trop haute.', 'Commande de mise à l\'air du système d\'évaporation – Signal haut', evap);

  // ===========================================================================
  // P05xx : vitesse, ralenti, entrées auxiliaires
  // ===========================================================================
  one('P0504', 'Les deux contacts de la pédale de frein ne donnent pas la même information. Le régulateur de vitesse peut être désactivé.', 'Corrélation contacteur de frein « A » / « B »', ['Contacteur de pédale de frein']);
  const idle = ['Corps de papillon (nettoyage)', 'Vanne de régulation de ralenti', 'Faisceau / connecteur'];
  one('P0508', 'La commande de la vanne de ralenti a une tension trop basse.', 'Circuit de commande de l\'air de ralenti – Signal bas', idle);
  one('P0509', 'La commande de la vanne de ralenti a une tension trop haute.', 'Circuit de commande de l\'air de ralenti – Signal haut', idle);
  one('P0510', 'Le contacteur de papillon fermé (pied levé) a un défaut.', 'Contacteur de position papillon fermé – Dysfonctionnement', ['Corps de papillon', 'Pédale d\'accélérateur']);
  one('P0511', 'La vanne de régulation de ralenti a un défaut électrique.', 'Circuit de commande de l\'air de ralenti', idle);
  one('P0512', 'Le circuit de demande de démarrage a un défaut.', 'Circuit de demande du démarreur', ['Contacteur à clé / bouton de démarrage', 'Relais de démarreur']);
  one('P0513', 'La clé n\'est pas reconnue par l\'antidémarrage. Le moteur peut refuser de démarrer.', 'Clé d\'antidémarrage invalide', ['Clé / pile de clé', 'Antenne d\'antidémarrage (bague autour du barillet)']);
  series('P0515', 'c l h', 'Capteur de température de batterie', 'la sonde de température de la batterie', ['Sonde de température de batterie', 'Faisceau / connecteur']);
  const oilP = ['Mano-contact de pression d\'huile', 'Huile moteur', 'Faisceau / connecteur'];
  one('P0521', 'Le capteur de pression d\'huile donne une valeur incohérente. Vérifie d\'abord le niveau d\'huile.', 'Capteur / contacteur de pression d\'huile moteur – Plage ou performance', oilP);
  one('P0522', 'Le capteur de pression d\'huile envoie un signal trop faible. Vérifie d\'abord le niveau d\'huile.', 'Capteur / contacteur de pression d\'huile moteur – Signal bas', oilP);
  one('P0523', 'Le capteur de pression d\'huile envoie un signal trop fort.', 'Capteur / contacteur de pression d\'huile moteur – Signal haut', oilP);
  one('P0526', 'Le capteur de régime du ventilateur a un défaut électrique.', 'Circuit du capteur de régime du ventilateur', fan);
  one('P0527', 'Le capteur de régime du ventilateur donne des valeurs incohérentes.', 'Capteur de régime du ventilateur – Plage ou performance', fan);
  one('P0528', 'Le capteur de régime du ventilateur ne donne aucun signal.', 'Capteur de régime du ventilateur – Aucun signal', fan);
  const ac = ['Capteur de pression de clim', 'Recharge de clim', 'Faisceau / connecteur'];
  one('P0531', 'Le capteur de pression de clim donne une valeur incohérente. La clim peut manquer de gaz.', 'Capteur de pression de réfrigérant « A » – Plage ou performance', ac);
  one('P0532', 'Le capteur de pression de clim envoie un signal trop faible : souvent la clim est vide.', 'Capteur de pression de réfrigérant « A » – Signal bas', ac);
  one('P0533', 'Le capteur de pression de clim envoie un signal trop fort : surpression ou ventilateur défaillant.', 'Capteur de pression de réfrigérant « A » – Signal haut', ['Capteur de pression de clim', 'Motoventilateur', 'Condenseur de clim']);
  one('P0534', 'La climatisation a perdu son gaz : il y a une fuite.', 'Perte de charge de réfrigérant de climatisation', ['Recharge de clim', 'Recherche de fuite de clim', 'Condenseur de clim']);
  series('P0535', 'c r l h', 'Capteur de température de l\'évaporateur de climatisation', 'la sonde de température de l\'évaporateur', ['Sonde d\'évaporateur', 'Faisceau / connecteur']);
  one('P0540', 'Le réchauffeur d\'air d\'admission (aide au démarrage à froid) a un défaut.', 'Circuit du réchauffeur d\'air d\'admission « A »', ['Réchauffeur d\'air d\'admission', 'Relais', 'Fusible']);
  const egt = ['Sonde de température d\'échappement', 'Faisceau / connecteur'];
  series('P0544', 'c l h', 'Capteur de température des gaz d\'échappement (banc 1, sonde 1)', 'la sonde de température des gaz d\'échappement (banc 1)', egt);
  series('P0547', 'c l h', 'Capteur de température des gaz d\'échappement (banc 2, sonde 1)', 'la sonde de température des gaz d\'échappement (banc 2)', egt);
  series('P0550', 'c r l h i', 'Capteur de pression de direction assistée', 'le capteur de pression de direction assistée', ['Mano-contact de direction assistée', 'Liquide de direction', 'Faisceau / connecteur']);
  series('P0555', 'c r l h', 'Capteur de pression du servofrein', 'le capteur de dépression du servofrein', ['Capteur de dépression de servofrein', 'Pompe à vide', 'Durite de servofrein']);
  one('P0561', 'La tension électrique du véhicule est instable : batterie, alternateur ou masse à vérifier.', 'Tension du système instable', ['Batterie', 'Alternateur', 'Cosses / masses']);
  const cruise = ['Commodo de régulateur de vitesse', 'Ressort spiralé (contacteur tournant)', 'Faisceau / connecteur'];
  one('P0564', 'La commande du régulateur de vitesse envoie un signal incohérent.', 'Entrée multifonction « A » du régulateur de vitesse', cruise);
  for (final (n, what) in [(565, 'Marche'), (566, 'Arrêt'), (567, 'Reprise'), (568, 'Mémorisation'), (569, 'Décélération'), (570, 'Accélération')]) {
    one('P0$n', 'Le bouton « $what » du régulateur de vitesse envoie un signal incohérent.', 'Signal « $what » du régulateur de vitesse', cruise);
  }
  one('P0572', 'Le contacteur de pédale de frein envoie un signal trop faible. Feux stop et régulateur à vérifier.', 'Contacteur de frein « A » – Signal bas', ['Contacteur de pédale de frein', 'Fusible des feux stop']);
  one('P0573', 'Le contacteur de pédale de frein envoie un signal trop fort.', 'Contacteur de frein « A » – Signal haut', ['Contacteur de pédale de frein']);
  one('P0575', 'Le circuit des commandes du régulateur de vitesse a un défaut.', 'Circuit d\'entrée du régulateur de vitesse', cruise);
  one('P0579', 'La commande multifonction du régulateur donne des valeurs incohérentes.', 'Entrée multifonction « A » du régulateur de vitesse – Plage ou performance', cruise);
  one('P0580', 'La commande multifonction du régulateur envoie un signal trop faible.', 'Entrée multifonction « A » du régulateur de vitesse – Signal bas', cruise);
  one('P0581', 'La commande multifonction du régulateur envoie un signal trop fort.', 'Entrée multifonction « A » du régulateur de vitesse – Signal haut', cruise);

  // ===========================================================================
  // P06xx : calculateur et sorties
  // ===========================================================================
  const ecu = ['Calculateur moteur', 'Alimentation / masse du calculateur', 'Batterie'];
  one('P0607', 'Le calculateur moteur a un défaut de fonctionnement interne.', 'Performance du module de commande', ecu);
  one('P0608', 'La sortie « vitesse véhicule A » du calculateur a un défaut.', 'Sortie « A » du capteur de vitesse véhicule du module de commande', ecu);
  one('P0609', 'La sortie « vitesse véhicule B » du calculateur a un défaut.', 'Sortie « B » du capteur de vitesse véhicule du module de commande', ecu);
  one('P0610', 'Les options du véhicule enregistrées dans le calculateur sont incorrectes (codage).', 'Erreur des options véhicule du module de commande', ['Codage du calculateur', 'Calculateur moteur']);
  one('P0611', 'Le module de commande des injecteurs a un défaut interne.', 'Performance du module de commande des injecteurs', ['Module de commande des injecteurs', 'Faisceau / connecteur']);
  one('P0612', 'Le relais du module de commande des injecteurs a un défaut.', 'Commande du relais du module de commande des injecteurs', ['Relais', 'Module de commande des injecteurs']);
  one('P0613', 'Le processeur du calculateur de boîte a un défaut interne.', 'Processeur du calculateur de transmission (TCM)', ['Calculateur de boîte', 'Alimentation / masse du calculateur']);
  one('P0614', 'Le calculateur moteur et le calculateur de boîte ne sont pas compatibles entre eux.', 'Incompatibilité calculateur moteur / calculateur de boîte', ['Codage / logiciel des calculateurs']);
  series('P0615', 'c l h', 'Circuit du relais de démarreur', 'le relais du démarreur', ['Relais de démarreur', 'Démarreur', 'Faisceau / connecteur']);
  one('P0620', 'La commande de l\'alternateur a un défaut électrique.', 'Circuit de commande de l\'alternateur', ['Alternateur', 'Faisceau / connecteur']);
  one('P0621', 'La commande du témoin de charge de l\'alternateur a un défaut.', 'Circuit de commande du témoin « L » de l\'alternateur', ['Alternateur', 'Faisceau / connecteur']);
  one('P0622', 'La commande d\'excitation de l\'alternateur a un défaut : la batterie peut ne plus être chargée.', 'Circuit de commande d\'excitation « F » de l\'alternateur', ['Alternateur (régulateur)', 'Faisceau / connecteur']);
  one('P0625', 'La borne d\'excitation de l\'alternateur a une tension trop basse.', 'Circuit de la borne d\'excitation de l\'alternateur – Signal bas', ['Alternateur (régulateur)', 'Faisceau / connecteur']);
  one('P0626', 'La borne d\'excitation de l\'alternateur a une tension trop haute.', 'Circuit de la borne d\'excitation de l\'alternateur – Signal haut', ['Alternateur (régulateur)']);
  const pump = ['Pompe à carburant', 'Relais / module de pompe', 'Faisceau / connecteur'];
  one('P0628', 'La commande de la pompe à carburant a une tension trop basse.', 'Circuit de commande de la pompe à carburant « A » – Signal bas', pump);
  one('P0629', 'La commande de la pompe à carburant a une tension trop haute.', 'Circuit de commande de la pompe à carburant « A » – Signal haut', pump);
  one('P0630', 'Le numéro de châssis (VIN) n\'est pas programmé dans le calculateur moteur, ou ne correspond pas.', 'VIN non programmé ou incompatible – calculateur moteur', ['Programmation du calculateur']);
  one('P0631', 'Le numéro de châssis (VIN) n\'est pas programmé dans le calculateur de boîte.', 'VIN non programmé ou incompatible – calculateur de boîte', ['Programmation du calculateur']);
  one('P0632', 'Le kilométrage n\'est pas programmé dans le calculateur moteur.', 'Kilométrage non programmé – calculateur moteur', ['Programmation du calculateur']);
  one('P0633', 'La clé n\'est pas programmée dans le calculateur moteur (antidémarrage). Le moteur peut refuser de démarrer.', 'Clé d\'antidémarrage non programmée – calculateur moteur', ['Programmation des clés', 'Clé / pile de clé']);
  one('P0634', 'Le calculateur chauffe trop à l\'intérieur.', 'Température interne du calculateur trop élevée', ['Calculateur', 'Ventilation du calculateur']);
  series('P0635', 'c l h', 'Circuit de commande de la direction assistée', 'la commande de la direction assistée', ['Direction assistée (pompe ou moteur électrique)', 'Faisceau / connecteur']);
  one('P0638', 'Le papillon motorisé ne suit pas la commande (banc 1). Il est souvent encrassé.', 'Commande de l\'actionneur de papillon – Plage ou performance – banc 1', ['Corps de papillon (nettoyage)', 'Corps de papillon']);
  one('P0639', 'Le papillon motorisé ne suit pas la commande (banc 2).', 'Commande de l\'actionneur de papillon – Plage ou performance – banc 2', ['Corps de papillon (nettoyage)', 'Corps de papillon']);
  one('P0640', 'La commande du réchauffeur d\'air d\'admission a un défaut.', 'Circuit de commande du réchauffeur d\'air d\'admission', ['Réchauffeur d\'air d\'admission', 'Relais']);
  const vref = ['Capteur en court-circuit sur la même alimentation', 'Faisceau / connecteur', 'Calculateur moteur'];
  for (final (start, letter) in [(641, 'A'), (651, 'B'), (697, 'C')]) {
    one('P0$start', 'L\'alimentation 5 V « $letter » que le calculateur fournit aux capteurs est coupée. Plusieurs capteurs peuvent sembler en panne en même temps.', 'Tension de référence des capteurs « $letter » – Circuit ouvert', vref);
    one('P0${start + 1}', 'L\'alimentation 5 V « $letter » des capteurs est trop basse : souvent un capteur ou un fil en court-circuit à la masse.', 'Tension de référence des capteurs « $letter » – Signal bas', vref);
    one('P0${start + 2}', 'L\'alimentation 5 V « $letter » des capteurs est trop haute.', 'Tension de référence des capteurs « $letter » – Signal haut', vref);
  }
  one('P0644', 'La liaison entre le calculateur et l\'afficheur du tableau de bord a un défaut.', 'Communication série avec l\'afficheur conducteur', ['Tableau de bord', 'Faisceau / connecteur']);
  series('P0645', 'c l h', 'Circuit de commande du relais d\'embrayage de climatisation', 'le relais du compresseur de clim', ['Relais de compresseur de clim', 'Embrayage du compresseur', 'Fusible']);
  one('P0648', 'La commande du témoin d\'antidémarrage a un défaut.', 'Circuit de commande du témoin d\'antidémarrage', ['Tableau de bord', 'Faisceau / connecteur']);
  one('P0649', 'La commande du témoin du régulateur de vitesse a un défaut.', 'Circuit de commande du témoin de régulateur de vitesse', ['Tableau de bord', 'Faisceau / connecteur']);
  one('P0650', 'La commande du voyant moteur du tableau de bord a un défaut.', 'Circuit de commande du témoin de dysfonctionnement (MIL)', ['Tableau de bord', 'Faisceau / connecteur']);
  one('P0654', 'La sortie « régime moteur » du calculateur (vers le compte-tours) a un défaut.', 'Circuit de sortie du régime moteur', ['Tableau de bord', 'Faisceau / connecteur']);
  one('P0655', 'La commande du témoin de surchauffe moteur a un défaut.', 'Circuit de commande du témoin « moteur chaud »', ['Tableau de bord', 'Faisceau / connecteur']);
  one('P0656', 'La sortie « niveau de carburant » du calculateur a un défaut.', 'Circuit de sortie du niveau de carburant', ['Jauge / flotteur de réservoir', 'Tableau de bord']);
  series('P0657', 'o l h', 'Tension d\'alimentation des actionneurs « A »', 'l\'alimentation des actionneurs', ['Relais principal', 'Fusible', 'Faisceau / connecteur']);
  for (final (start, b) in [(660, 1), (663, 2)]) {
    series('P0$start', 'o l h', 'Circuit de commande du volet d\'admission variable – ${bank(b)}', 'le volet de collecteur d\'admission (${bank(b)})', ['Électrovanne / actionneur de volets d\'admission', 'Durite de dépression', 'Faisceau / connecteur']);
  }
  series('P0666', 'c r l h', 'Capteur de température interne du calculateur', 'la sonde de température interne du calculateur', ['Calculateur']);
  const glow = ['Bougies de préchauffage', 'Boîtier / relais de préchauffage', 'Faisceau de préchauffage'];
  one('P0670', 'Le boîtier de commande du préchauffage (diesel) a un défaut. Démarrage difficile à froid.', 'Circuit de commande du module des bougies de préchauffage', glow);
  for (var cyl = 1; cyl <= 12; cyl++) {
    one('P0${670 + cyl}', 'La bougie de préchauffage du cylindre $cyl a un défaut électrique (souvent la bougie elle-même est coupée). Démarrage plus difficile à froid.',
        'Circuit de la bougie de préchauffage – Cylindre $cyl', ['Bougie de préchauffage du cylindre $cyl', 'Boîtier / relais de préchauffage', 'Faisceau de préchauffage']);
  }
  one('P0683', 'Le boîtier de préchauffage ne communique plus correctement avec le calculateur moteur.', 'Communication entre le module de préchauffage et le calculateur moteur', glow);
  one('P0684', 'La communication avec le boîtier de préchauffage donne des valeurs incohérentes.', 'Communication module de préchauffage / calculateur – Plage ou performance', glow);
  const mainRelay = ['Relais principal du calculateur', 'Fusible', 'Faisceau / connecteur'];
  series('P0685', 'o l h', 'Circuit de commande du relais d\'alimentation du calculateur', 'la commande du relais principal du calculateur', mainRelay);
  series('P0688', 'o l h', 'Circuit de détection du relais d\'alimentation du calculateur', 'le retour du relais principal du calculateur', mainRelay);
  one('P0691', 'La commande du motoventilateur 1 a une tension trop basse.', 'Circuit de commande du ventilateur 1 – Signal bas', fan);
  one('P0692', 'La commande du motoventilateur 1 a une tension trop haute.', 'Circuit de commande du ventilateur 1 – Signal haut', fan);
  one('P0693', 'La commande du motoventilateur 2 a une tension trop basse.', 'Circuit de commande du ventilateur 2 – Signal bas', fan);
  one('P0694', 'La commande du motoventilateur 2 a une tension trop haute.', 'Circuit de commande du ventilateur 2 – Signal haut', fan);
  one('P0695', 'La commande du motoventilateur 3 a une tension trop basse.', 'Circuit de commande du ventilateur 3 – Signal bas', fan);
  one('P0696', 'La commande du motoventilateur 3 a une tension trop haute.', 'Circuit de commande du ventilateur 3 – Signal haut', fan);

  // ===========================================================================
  // P07xx / P08xx / P09xx : boîte de vitesses
  // ===========================================================================
  const tcm = ['Huile de boîte (niveau / vidange)', 'Calculateur de boîte', 'Faisceau / connecteur de boîte'];
  one('P0700', 'Le calculateur de boîte a enregistré un défaut et demande l\'allumage du voyant. Il faut lire les codes du calculateur de boîte.', 'Système de commande de la transmission (demande de voyant)', tcm);
  one('P0701', 'Le système de commande de la boîte ne fonctionne pas comme prévu.', 'Système de commande de la transmission – Plage ou performance', tcm);
  one('P0702', 'Le système de commande de la boîte a un défaut électrique.', 'Système de commande de la transmission – Électrique', tcm);
  one('P0703', 'Le second contact de pédale de frein (utilisé par la boîte) a un défaut.', 'Circuit du contacteur de frein « B »', ['Contacteur de pédale de frein']);
  one('P0704', 'Le contacteur de pédale d\'embrayage envoie un signal incohérent. Le régulateur ou le démarrage peuvent être gênés.', 'Dysfonctionnement du circuit d\'entrée du contacteur d\'embrayage', ['Contacteur de pédale d\'embrayage', 'Faisceau / connecteur']);
  series('P0705', 'c r l h i', 'Capteur de position du sélecteur de vitesses « A » (PRNDL)', 'le capteur de position du levier de vitesses', ['Contacteur multifonction / capteur de sélecteur', 'Câble de sélection', 'Faisceau / connecteur']);
  series('P0710', 'c r l h i', 'Capteur de température d\'huile de boîte « A »', 'la sonde de température d\'huile de boîte', ['Sonde de température d\'huile de boîte', 'Huile de boîte (niveau / vidange)', 'Faisceau / connecteur de boîte']);
  const spdIn = ['Capteur de vitesse d\'entrée de boîte', 'Faisceau / connecteur de boîte', 'Huile de boîte (niveau / vidange)'];
  series('P0715', 'c r ns i', 'Capteur de régime d\'entrée / turbine « A »', 'le capteur de régime d\'entrée de boîte', spdIn);
  one('P0719', 'Le second contact de pédale de frein envoie un signal trop faible.', 'Circuit du contacteur de frein « B » – Signal bas', ['Contacteur de pédale de frein']);
  const spdOut = ['Capteur de vitesse de sortie de boîte', 'Faisceau / connecteur de boîte'];
  series('P0720', 'c r ns i', 'Capteur de régime de sortie', 'le capteur de régime de sortie de boîte', spdOut);
  one('P0724', 'Le second contact de pédale de frein envoie un signal trop fort.', 'Circuit du contacteur de frein « B » – Signal haut', ['Contacteur de pédale de frein']);
  series('P0725', 'c r ns i', 'Entrée du régime moteur (calculateur de boîte)', 'le signal de régime moteur reçu par la boîte', ['Capteur de vilebrequin', 'Faisceau / connecteur']);
  const ratio = ['Huile de boîte (niveau / vidange)', 'Électrovannes de boîte', 'Embrayages internes de boîte (usure)'];
  one('P0729', 'La 6e vitesse ne donne pas le bon rapport : la boîte patine sur ce rapport.', 'Rapport incorrect – 6e vitesse', ratio);
  one('P0730', 'La boîte ne donne pas le bon rapport de démultiplication : elle patine. Vérifie d\'abord le niveau et l\'état de l\'huile de boîte.', 'Rapport de vitesse incorrect', ratio);
  for (var g = 1; g <= 5; g++) {
    one('P073$g', 'La ${g == 1 ? '1re' : '${g}e'} vitesse ne donne pas le bon rapport : la boîte patine sur ce rapport.', 'Rapport incorrect – ${g == 1 ? '1re' : '${g}e'} vitesse', ratio);
  }
  one('P0736', 'La marche arrière ne donne pas le bon rapport : la boîte patine.', 'Rapport incorrect – marche arrière', ratio);
  const tcc = ['Électrovanne d\'embrayage de convertisseur', 'Huile de boîte (niveau / vidange)', 'Convertisseur de couple'];
  series('P0740', 'c so sn e i', 'Électrovanne d\'embrayage du convertisseur de couple', 'l\'embrayage de pontage du convertisseur', tcc);
  const pcs = ['Électrovanne de régulation de pression de boîte', 'Huile de boîte (niveau / vidange)', 'Bloc hydraulique de boîte'];
  series('P0745', 'c so sn e i', 'Électrovanne de régulation de pression « A »', 'l\'électrovanne de pression de boîte « A »', pcs);
  series('P0775', 'c so sn e i', 'Électrovanne de régulation de pression « B »', 'l\'électrovanne de pression de boîte « B »', pcs);
  series('P0795', 'c so sn e i', 'Électrovanne de régulation de pression « C »', 'l\'électrovanne de pression de boîte « C »', pcs);
  const shift = ['Électrovannes de boîte', 'Huile de boîte (niveau / vidange)', 'Faisceau / connecteur de boîte'];
  for (final (start, letter) in [(750, 'A'), (755, 'B'), (760, 'C'), (765, 'D'), (770, 'E')]) {
    series('P0$start', 'c so sn e i', 'Électrovanne de passage de vitesse « $letter »', 'l\'électrovanne de passage « $letter » de la boîte', shift);
  }
  one('P0780', 'Un passage de vitesse ne s\'est pas fait correctement.', 'Dysfonctionnement de passage de vitesse', shift);
  for (final (n, from, to) in [(781, 1, 2), (782, 2, 3), (783, 3, 4), (784, 4, 5)]) {
    one('P0$n', 'Le passage de la ${from == 1 ? '1re' : '${from}e'} à la ${to}e vitesse se fait mal.', 'Passage de vitesse $from-$to – Dysfonctionnement', shift);
  }
  one('P0785', 'L\'électrovanne de temporisation des passages a un défaut.', 'Électrovanne de passage / temporisation', shift);
  series('P0791', 'c r ns', 'Capteur de régime d\'arbre intermédiaire « A »', 'le capteur de régime de l\'arbre intermédiaire de boîte', spdIn);
  one('P0801', 'La commande d\'interdiction de marche arrière a un défaut.', 'Circuit de commande d\'interdiction de marche arrière', shift);
  series('P0805', 'c r l h', 'Capteur de position d\'embrayage', 'le capteur de position d\'embrayage', ['Capteur de position d\'embrayage', 'Faisceau / connecteur']);
  one('P0810', 'La position d\'embrayage pilotée n\'est pas celle demandée.', 'Erreur de commande de position d\'embrayage', ['Actionneur d\'embrayage', 'Kit d\'embrayage']);
  one('P0811', 'L\'embrayage patine trop : il est sans doute usé.', 'Patinage excessif de l\'embrayage', ['Kit d\'embrayage', 'Volant moteur bimasse', 'Butée d\'embrayage']);
  one('P0815', 'Le contact de montée de vitesse (palette ou levier) a un défaut.', 'Circuit du contacteur de montée de vitesse', ['Palettes / commande de levier', 'Ressort spiralé (contacteur tournant)']);
  one('P0816', 'Le contact de descente de vitesse (palette ou levier) a un défaut.', 'Circuit du contacteur de descente de vitesse', ['Palettes / commande de levier', 'Ressort spiralé (contacteur tournant)']);
  one('P0820', 'Le capteur de position X-Y du levier de vitesses a un défaut.', 'Circuit du capteur de position X-Y du levier de vitesses', ['Capteur de position du levier', 'Faisceau / connecteur']);
  const clutchSw = ['Contacteur de pédale d\'embrayage', 'Faisceau / connecteur'];
  series('P0830', 'c l h', 'Contacteur de pédale d\'embrayage « A »', 'le contacteur de pédale d\'embrayage', clutchSw);
  series('P0833', 'c l h', 'Contacteur de pédale d\'embrayage « B »', 'le second contacteur de pédale d\'embrayage', clutchSw);
  const tfp = ['Capteur de pression d\'huile de boîte', 'Huile de boîte (niveau / vidange)', 'Faisceau / connecteur de boîte'];
  series('P0840', 'c r l h i', 'Capteur / contacteur de pression d\'huile de boîte « A »', 'le capteur de pression d\'huile de boîte', tfp);
  series('P0845', 'c r l h i', 'Capteur / contacteur de pression d\'huile de boîte « B »', 'le second capteur de pression d\'huile de boîte', tfp);
  one('P0850', 'Le contacteur Park / Neutre a un défaut. Le démarrage peut être refusé.', 'Circuit d\'entrée du contacteur Park / Neutre', ['Contacteur multifonction / capteur de sélecteur', 'Faisceau / connecteur']);
  one('P0868', 'La pression d\'huile de boîte est trop basse.', 'Pression d\'huile de transmission basse', ['Huile de boîte (niveau / vidange)', 'Filtre de boîte', 'Pompe à huile de boîte']);
  one('P0869', 'La pression d\'huile de boîte est trop haute.', 'Pression d\'huile de transmission haute', pcs);
  one('P0882', 'L\'alimentation du calculateur de boîte est trop basse : batterie ou fusible à vérifier.', 'Entrée d\'alimentation du calculateur de boîte – Signal bas', ['Batterie', 'Fusible', 'Masses de boîte']);
  one('P0883', 'L\'alimentation du calculateur de boîte est trop haute.', 'Entrée d\'alimentation du calculateur de boîte – Signal haut', ['Alternateur (régulateur)']);
  one('P0897', 'L\'huile de boîte est usée : une vidange de boîte est recommandée.', 'Huile de transmission détériorée', ['Huile de boîte (niveau / vidange)', 'Filtre de boîte']);
  series('P0900', 'o r l h', 'Circuit de l\'actionneur d\'embrayage', 'l\'actionneur d\'embrayage piloté', ['Actionneur d\'embrayage', 'Faisceau / connecteur']);

  // ===========================================================================
  // P2xxx : compléments génériques
  // ===========================================================================
  const dpf = ['Filtre à particules (régénération)', 'Capteur de pression différentielle', 'Durites du capteur de pression'];
  one('P2003', 'Le filtre à particules ne retient plus assez de suie (banc 2).', 'Efficacité du filtre à particules inférieure au seuil – banc 2', dpf);
  const imrc = ['Volets d\'admission (tubulure)', 'Actionneur de volets d\'admission', 'Durite de dépression'];
  one('P2004', 'Les volets de la tubulure d\'admission restent bloqués ouverts (banc 1).', 'Commande des volets de tubulure d\'admission bloquée ouverte – banc 1', imrc);
  one('P2005', 'Les volets de la tubulure d\'admission restent bloqués ouverts (banc 2).', 'Commande des volets de tubulure d\'admission bloquée ouverte – banc 2', imrc);
  one('P2006', 'Les volets de la tubulure d\'admission restent bloqués fermés (banc 1).', 'Commande des volets de tubulure d\'admission bloquée fermée – banc 1', imrc);
  one('P2007', 'Les volets de la tubulure d\'admission restent bloqués fermés (banc 2).', 'Commande des volets de tubulure d\'admission bloquée fermée – banc 2', imrc);
  series('P2008', 'o l h', 'Circuit de commande des volets de tubulure d\'admission – banc 1', 'la commande des volets d\'admission (banc 1)', imrc);
  series('P2011', 'o l h', 'Circuit de commande des volets de tubulure d\'admission – banc 2', 'la commande des volets d\'admission (banc 2)', imrc);
  series('P2014', 'c r l h i', 'Capteur de position des volets de tubulure d\'admission – banc 1', 'le capteur de position des volets d\'admission (banc 1)', imrc);
  series('P2031', 'c l h', 'Capteur de température des gaz d\'échappement (banc 1, sonde 2)', 'la sonde de température d\'échappement n° 2 (banc 1)', egt);
  one('P2047', 'Le circuit de l\'injecteur d\'AdBlue est ouvert.', 'Circuit de l\'injecteur d\'agent réducteur – banc 1 – Ouvert', ['Injecteur d\'AdBlue', 'Faisceau / connecteur']);
  one('P204F', 'Le système AdBlue ne fonctionne pas comme prévu.', 'Performance du système d\'agent réducteur', ['Qualité de l\'AdBlue', 'Pompe à AdBlue', 'Injecteur d\'AdBlue']);
  one('P2080', 'La sonde de température d\'échappement n° 1 donne des valeurs incohérentes.', 'Capteur de température des gaz d\'échappement (banc 1, sonde 1) – Plage ou performance', egt);
  one('P2084', 'La sonde de température d\'échappement n° 2 donne des valeurs incohérentes.', 'Capteur de température des gaz d\'échappement (banc 1, sonde 2) – Plage ou performance', egt);
  const vvt = ['Électrovanne de distribution variable (VVT)', 'Faisceau / connecteur', 'Huile moteur (niveau / qualité)'];
  one('P2088', 'La commande de l\'électrovanne de calage d\'admission (banc 1) a une tension trop basse.', 'Circuit de commande de l\'actionneur d\'arbre à cames « A » – banc 1 – Signal bas', vvt);
  one('P2089', 'La commande de l\'électrovanne de calage d\'admission (banc 1) a une tension trop haute.', 'Circuit de commande de l\'actionneur d\'arbre à cames « A » – banc 1 – Signal haut', vvt);
  one('P2090', 'La commande de l\'électrovanne de calage d\'échappement (banc 1) a une tension trop basse.', 'Circuit de commande de l\'actionneur d\'arbre à cames « B » – banc 1 – Signal bas', vvt);
  one('P2091', 'La commande de l\'électrovanne de calage d\'échappement (banc 1) a une tension trop haute.', 'Circuit de commande de l\'actionneur d\'arbre à cames « B » – banc 1 – Signal haut', vvt);
  const lean = ['Prise d\'air à l\'admission (durites, joint)', 'Débitmètre d\'air', 'Sonde lambda amont', 'Injecteurs encrassés'];
  const rich = ['Injecteur qui fuit', 'Débitmètre d\'air', 'Sonde lambda amont', 'Régulateur de pression de carburant'];
  one('P2096', 'Après le catalyseur, le mélange paraît trop pauvre (banc 1) : fuite d\'échappement ou sonde à vérifier.', 'Correction de carburant après catalyseur – trop pauvre – banc 1', ['Joint / tube d\'échappement', ...lean]);
  one('P2097', 'Après le catalyseur, le mélange paraît trop riche (banc 1).', 'Correction de carburant après catalyseur – trop riche – banc 1', ['Sonde lambda aval', ...rich]);
  one('P2098', 'Après le catalyseur, le mélange paraît trop pauvre (banc 2).', 'Correction de carburant après catalyseur – trop pauvre – banc 2', ['Joint / tube d\'échappement', ...lean]);
  one('P2099', 'Après le catalyseur, le mélange paraît trop riche (banc 2).', 'Correction de carburant après catalyseur – trop riche – banc 2', ['Sonde lambda aval', ...rich]);
  const tb = ['Corps de papillon', 'Corps de papillon (nettoyage)', 'Faisceau / connecteur'];
  series('P2100', 'o r l h', 'Circuit du moteur de l\'actionneur de papillon', 'le moteur du papillon motorisé', tb);
  one('P2104', 'Le papillon motorisé a un problème : le moteur reste au ralenti forcé (mode dégradé).', 'Système de commande de l\'actionneur de papillon – Ralenti forcé', tb);
  one('P2105', 'Le papillon motorisé a un problème grave : le calculateur a forcé l\'arrêt du moteur.', 'Système de commande de l\'actionneur de papillon – Arrêt moteur forcé', tb);
  one('P2106', 'Le papillon motorisé a un problème : la puissance est volontairement limitée (mode dégradé).', 'Système de commande de l\'actionneur de papillon – Puissance limitée forcée', ['Corps de papillon', 'Pédale d\'accélérateur', 'Faisceau / connecteur']);
  one('P2107', 'Le processeur qui pilote le papillon motorisé a un défaut.', 'Processeur du module de commande de l\'actionneur de papillon', ['Calculateur moteur', 'Corps de papillon']);
  one('P2108', 'Le module de commande du papillon ne fonctionne pas comme prévu.', 'Performance du module de commande de l\'actionneur de papillon', tb);
  one('P2110', 'Le papillon motorisé a un problème : le régime est volontairement limité.', 'Système de commande de l\'actionneur de papillon – Régime limité forcé', tb);
  one('P2111', 'Le papillon motorisé reste bloqué ouvert, souvent encrassé ou grippé.', 'Système de commande de l\'actionneur de papillon – Bloqué ouvert', tb);
  one('P2112', 'Le papillon motorisé reste bloqué fermé, souvent encrassé ou grippé.', 'Système de commande de l\'actionneur de papillon – Bloqué fermé', tb);
  one('P2118', 'Le moteur du papillon consomme un courant anormal.', 'Courant du moteur de l\'actionneur de papillon – Plage ou performance', tb);
  one('P2119', 'Le papillon ne se place pas comme demandé, souvent encrassé.', 'Corps de papillon de l\'actionneur – Plage ou performance', tb);
  const pedal = ['Pédale d\'accélérateur (capteur intégré)', 'Faisceau / connecteur'];
  series('P2120', 'c r l h i', 'Capteur / contacteur de position de pédale « D »', 'le capteur de position de la pédale d\'accélérateur (piste D)', pedal);
  series('P2125', 'c r l h i', 'Capteur / contacteur de position de pédale « E »', 'le capteur de position de la pédale d\'accélérateur (piste E)', pedal);
  series('P2130', 'c r l h i', 'Capteur / contacteur de position de pédale « F »', 'le capteur de position de la pédale d\'accélérateur (piste F)', pedal);
  one('P2135', 'Les deux capteurs de position du papillon ne donnent pas la même valeur. Le moteur passe souvent en mode dégradé.', 'Corrélation de tension des capteurs de position papillon / pédale « A » / « B »', ['Corps de papillon', 'Faisceau / connecteur']);
  one('P2138', 'Les deux capteurs de la pédale d\'accélérateur ne donnent pas la même valeur. Le moteur passe souvent en mode dégradé.', 'Corrélation de tension des capteurs de position de pédale « D » / « E »', pedal);
  one('P2141', 'La commande du volet d\'admission diesel a une tension trop basse.', 'Circuit de commande du papillon EGR – Signal bas', ['Volet d\'admission / papillon diesel', 'Faisceau / connecteur']);
  one('P2142', 'La commande du volet d\'admission diesel a une tension trop haute.', 'Circuit de commande du papillon EGR – Signal haut', ['Volet d\'admission / papillon diesel', 'Faisceau / connecteur']);
  one('P2146', 'L\'alimentation du groupe d\'injecteurs « A » est coupée.', 'Alimentation du groupe d\'injecteurs « A » – Circuit ouvert', ['Faisceau des injecteurs', 'Injecteurs', 'Calculateur moteur']);
  one('P2149', 'L\'alimentation du groupe d\'injecteurs « B » est coupée.', 'Alimentation du groupe d\'injecteurs « B » – Circuit ouvert', ['Faisceau des injecteurs', 'Injecteurs', 'Calculateur moteur']);
  one('P2177', 'Hors ralenti, le mélange est trop pauvre (banc 1) : souvent un débitmètre encrassé ou une pompe faible.', 'Système trop pauvre hors ralenti – banc 1', ['Débitmètre d\'air', 'Filtre à carburant / pompe', 'Prise d\'air à l\'admission (durites, joint)']);
  one('P2178', 'Hors ralenti, le mélange est trop riche (banc 1).', 'Système trop riche hors ralenti – banc 1', rich);
  one('P2179', 'Hors ralenti, le mélange est trop pauvre (banc 2).', 'Système trop pauvre hors ralenti – banc 2', ['Débitmètre d\'air', 'Filtre à carburant / pompe', 'Prise d\'air à l\'admission (durites, joint)']);
  one('P2180', 'Hors ralenti, le mélange est trop riche (banc 2).', 'Système trop riche hors ralenti – banc 2', rich);
  one('P2181', 'Le circuit de refroidissement ne fonctionne pas comme prévu : thermostat, niveau ou sonde à vérifier.', 'Performance du système de refroidissement', ['Thermostat', 'Liquide de refroidissement', 'Sonde de température d\'eau', 'Pompe à eau']);
  one('P2187', 'Au ralenti, le mélange est trop pauvre (banc 1) : souvent une prise d\'air.', 'Système trop pauvre au ralenti – banc 1', lean);
  one('P2188', 'Au ralenti, le mélange est trop riche (banc 1).', 'Système trop riche au ralenti – banc 1', rich);
  one('P2189', 'Au ralenti, le mélange est trop pauvre (banc 2) : souvent une prise d\'air.', 'Système trop pauvre au ralenti – banc 2', lean);
  one('P2190', 'Au ralenti, le mélange est trop riche (banc 2).', 'Système trop riche au ralenti – banc 2', rich);
  for (final (n, b, s, st) in [(2195, 1, 1, 'pauvre'), (2196, 1, 1, 'riche'), (2197, 2, 1, 'pauvre'), (2198, 2, 1, 'riche'), (2270, 1, 2, 'pauvre'), (2271, 1, 2, 'riche'), (2272, 2, 2, 'pauvre'), (2273, 2, 2, 'riche')]) {
    final p = s == 1 ? ['Sonde lambda amont', ...(st == 'pauvre' ? lean.where((e) => e != 'Sonde lambda amont') : rich.where((e) => e != 'Sonde lambda amont'))] : ['Sonde lambda aval', 'Joint / tube d\'échappement', 'Catalyseur'];
    one('P$n', 'La sonde lambda ${s == 1 ? 'avant' : 'arrière'} (${bank(b)}) reste bloquée sur « $st ».', 'Signal de sonde à oxygène bloqué $st – ${bank(b)}, sonde $s', p);
  }
  one('P2200', 'Le capteur d\'oxydes d\'azote (NOx) a un défaut électrique.', 'Circuit du capteur NOx – banc 1', ['Capteur NOx', 'Faisceau / connecteur']);
  series('P2227', 'r l h', 'Circuit de pression barométrique', 'le capteur de pression atmosphérique', ['Capteur de pression atmosphérique (souvent dans le calculateur)', 'Calculateur moteur']);
  one('P2237', 'Le circuit de commande de courant positif de la sonde lambda avant est ouvert.', 'Circuit de commande du courant positif de sonde à oxygène – banc 1 sonde 1 – Ouvert', ['Sonde lambda amont', 'Faisceau / connecteur de sonde']);
  one('P2243', 'La tension de référence de la sonde lambda avant est coupée.', 'Circuit de tension de référence de sonde à oxygène – banc 1 sonde 1 – Ouvert', ['Sonde lambda amont', 'Faisceau / connecteur de sonde']);
  one('P2251', 'Le circuit de masse virtuelle de la sonde lambda avant est ouvert.', 'Circuit de commande du courant négatif de sonde à oxygène – banc 1 sonde 1 – Ouvert', ['Sonde lambda amont', 'Faisceau / connecteur de sonde']);
  one('P2257', 'La commande d\'injection d\'air secondaire a une tension trop basse.', 'Circuit de commande du système d\'injection d\'air secondaire « A » – Signal bas', air2);
  one('P2258', 'La commande d\'injection d\'air secondaire a une tension trop haute.', 'Circuit de commande du système d\'injection d\'air secondaire « A » – Signal haut', air2);
  one('P2263', 'Le turbo ne donne pas la pression attendue : durite percée, électrovanne ou géométrie variable grippée.', 'Performance du système de suralimentation turbo / compresseur', ['Durite de turbo / échangeur (fuite)', 'Électrovanne de régulation de turbo', 'Actionneur de wastegate / géométrie variable', 'Turbo']);
  one('P2264', 'Le capteur de présence d\'eau dans le gazole a un défaut électrique.', 'Circuit du capteur d\'eau dans le carburant', ['Capteur d\'eau dans le filtre à gazole', 'Filtre à carburant']);
  one('P2269', 'Il y a de l\'eau dans le gazole : purge le filtre à gazole rapidement.', 'Présence d\'eau dans le carburant', ['Filtre à carburant', 'Purge du filtre à gazole']);
  one('P2279', 'Une prise d\'air a été détectée à l\'admission : durite fendue, collier desserré ou joint de collecteur.', 'Fuite du système d\'admission d\'air', ['Prise d\'air à l\'admission (durites, joint)', 'Joint de collecteur d\'admission', 'Reniflard / décanteur d\'huile']);
  one('P2293', 'Le second régulateur de pression de carburant ne régule pas correctement.', 'Régulateur de pression de carburant 2 – Performance', ['Régulateur de pression', 'Pompe haute pression']);
  one('P2299', 'Pédale de frein et pédale d\'accélérateur appuyées en même temps : le moteur réduit la puissance par sécurité. Vérifie le tapis et le contacteur de frein.', 'Incompatibilité pédale de frein / pédale d\'accélérateur', ['Contacteur de pédale de frein', 'Tapis de sol (coincé sous la pédale)']);
  const coils = 'ABCDEFGHIJKL';
  for (var i = 0; i < 12; i++) {
    final l = coils[i];
    final cyl = i + 1;
    final p = ['Bobine d\'allumage du cylindre $cyl', 'Connecteur de bobine', 'Bougie du cylindre $cyl'];
    one('P${2300 + 3 * i}', 'La commande de la bobine d\'allumage « $l » (cylindre $cyl en général) a une tension trop basse.', 'Circuit de commande primaire de la bobine d\'allumage « $l » – Signal bas', p);
    one('P${2301 + 3 * i}', 'La commande de la bobine d\'allumage « $l » (cylindre $cyl en général) a une tension trop haute.', 'Circuit de commande primaire de la bobine d\'allumage « $l » – Signal haut', p);
    one('P${2302 + 3 * i}', 'Le circuit haute tension de la bobine « $l » (cylindre $cyl en général) a un défaut : bobine ou bougie.', 'Circuit secondaire de la bobine d\'allumage « $l »', p);
  }
  const ldp = ['Pompe de détection de fuite (évaporation)', 'Bouchon de réservoir', 'Faisceau / connecteur'];
  series('P2400', 'o l h', 'Circuit de commande de la pompe de détection de fuite d\'évaporation', 'la pompe de détection de fuite du réservoir', ldp);
  one('P2404', 'Le retour de la pompe de détection de fuite donne des valeurs incohérentes.', 'Circuit de détection de la pompe de détection de fuite – Plage ou performance', ldp);
  one('P2413', 'Le système de recyclage des gaz d\'échappement (EGR) ne fonctionne pas comme prévu.', 'Performance du système de recirculation des gaz d\'échappement', egr);
  one('P2425', 'La commande de la vanne de refroidissement EGR est coupée.', 'Circuit de commande de la vanne de refroidissement EGR – Ouvert', ['Vanne by-pass du refroidisseur EGR', 'Faisceau / connecteur']);
  one('P2440', 'La vanne d\'air secondaire reste bloquée ouverte (banc 1).', 'Vanne de commutation d\'injection d\'air secondaire bloquée ouverte – banc 1', air2);
  one('P2444', 'La pompe à air secondaire reste en marche (banc 1).', 'Pompe d\'injection d\'air secondaire bloquée en marche – banc 1', air2);
  series('P2452', 'c r l h i', 'Capteur de pression du filtre à particules « A »', 'le capteur de pression différentielle du filtre à particules', ['Capteur de pression différentielle', 'Durites du capteur de pression', 'Filtre à particules (régénération)']);
  one('P2457', 'Le refroidisseur des gaz EGR ne refroidit pas assez : il est encrassé ou sa vanne est bloquée.', 'Performance du système de refroidissement de la recirculation des gaz d\'échappement', ['Refroidisseur EGR', 'Vanne by-pass du refroidisseur EGR']);
  one('P2458', 'La régénération du filtre à particules a duré trop longtemps. Fais un trajet sur voie rapide d\'au moins 20 minutes.', 'Durée de régénération du filtre à particules', dpf);
  one('P2459', 'Le filtre à particules se régénère trop souvent : trajets trop courts, capteur de pression ou injecteur à vérifier.', 'Fréquence de régénération du filtre à particules', ['Capteur de pression différentielle', 'Filtre à particules (régénération)', 'Injecteurs']);
  one('P2463', 'Le filtre à particules est trop chargé en suie. Une régénération forcée ou un nettoyage est nécessaire.', 'Accumulation de suie dans le filtre à particules', dpf);
  one('P242F', 'Le filtre à particules est encombré de cendres : il faut le nettoyer ou le remplacer.', 'Restriction du filtre à particules – Accumulation de cendres', ['Filtre à particules', 'Capteur de pression différentielle']);
  one('P244A', 'La pression mesurée aux bornes du filtre à particules est trop basse : durite débranchée ou filtre percé.', 'Pression différentielle du filtre à particules trop basse – banc 1', ['Durites du capteur de pression', 'Capteur de pression différentielle', 'Filtre à particules']);
  one('P244B', 'La pression mesurée aux bornes du filtre à particules est trop haute : filtre colmaté.', 'Pression différentielle du filtre à particules trop haute – banc 1', dpf);
  one('P2500', 'Le circuit du témoin de charge de l\'alternateur a une tension trop basse.', 'Circuit du témoin / borne « L » de l\'alternateur – Signal bas', ['Alternateur', 'Faisceau / connecteur']);
  one('P2501', 'Le circuit du témoin de charge de l\'alternateur a une tension trop haute.', 'Circuit du témoin / borne « L » de l\'alternateur – Signal haut', ['Alternateur', 'Faisceau / connecteur']);
  one('P2502', 'La batterie n\'est pas correctement chargée.', 'Tension du système de charge', ['Alternateur', 'Courroie d\'accessoires', 'Batterie']);
  one('P2503', 'La tension de charge est trop basse : alternateur ou courroie à vérifier.', 'Tension du système de charge – Basse', ['Alternateur', 'Courroie d\'accessoires', 'Cosses / masses']);
  one('P2504', 'La tension de charge est trop haute : régulateur d\'alternateur défaillant.', 'Tension du système de charge – Haute', ['Alternateur (régulateur)']);
  one('P2509', 'L\'alimentation du calculateur moteur se coupe par moments : cosses de batterie ou masses à vérifier.', 'Signal d\'alimentation du calculateur moteur – Intermittent', ['Cosses / masses', 'Batterie', 'Relais principal du calculateur']);
  one('P2531', 'Le signal « contact mis » du neiman a une tension trop basse.', 'Circuit de position marche du contacteur d\'allumage – Signal bas', ['Contacteur à clé / bouton de démarrage', 'Faisceau / connecteur']);
  one('P2534', 'Le signal « marche / démarrage » du contacteur d\'allumage a une tension trop basse.', 'Circuit marche / démarrage du contacteur d\'allumage – Signal bas', ['Contacteur à clé / bouton de démarrage', 'Faisceau / connecteur']);
  one('P2544', 'Une demande de réduction de couple venant d\'un autre calculateur (souvent la boîte) est incohérente.', 'Signal d\'entrée « A » de demande de gestion de couple', ['Calculateur de boîte', 'Faisceau du réseau CAN']);
  one('P2560', 'Le niveau de liquide de refroidissement est bas. Fais l\'appoint moteur froid et cherche une fuite.', 'Niveau de liquide de refroidissement bas', ['Liquide de refroidissement', 'Durites de refroidissement', 'Bouchon de vase d\'expansion']);
  series('P2562', 'c r l h', 'Capteur de position de la commande de suralimentation', 'le capteur de position de la géométrie variable du turbo', ['Actionneur de wastegate / géométrie variable', 'Turbo (géométrie grippée)', 'Faisceau / connecteur']);
  one('P2610', 'La minuterie interne du calculateur (moteur arrêté) ne fonctionne pas comme prévu.', 'Performance de la minuterie interne moteur arrêté du calculateur', ['Calculateur moteur', 'Batterie']);
  one('P2626', 'Le circuit de correction du courant de pompage de la sonde lambda avant est ouvert.', 'Circuit de correction du courant de pompage de sonde à oxygène – banc 1 sonde 1 – Ouvert', ['Sonde lambda amont', 'Faisceau / connecteur de sonde']);
  one('P2669', 'L\'alimentation « B » des actionneurs est coupée.', 'Tension d\'alimentation des actionneurs « B » – Circuit ouvert', ['Relais principal', 'Fusible', 'Faisceau / connecteur']);
  one('P2A00', 'La sonde lambda avant (banc 1) donne des valeurs incohérentes.', 'Circuit de sonde à oxygène – banc 1 sonde 1 – Plage ou performance', ['Sonde lambda amont', 'Prise d\'air à l\'admission (durites, joint)', 'Joint / tube d\'échappement']);
  one('P2A01', 'La sonde lambda arrière (banc 1) donne des valeurs incohérentes.', 'Circuit de sonde à oxygène – banc 1 sonde 2 – Plage ou performance', ['Sonde lambda aval', 'Joint / tube d\'échappement']);
  one('P2A03', 'La sonde lambda avant (banc 2) donne des valeurs incohérentes.', 'Circuit de sonde à oxygène – banc 2 sonde 1 – Plage ou performance', ['Sonde lambda amont', 'Prise d\'air à l\'admission (durites, joint)']);
  one('P2BAC', 'Les émissions d\'oxydes d\'azote sont trop élevées à cause du recyclage des gaz (EGR) désactivé. Un compte à rebours de démarrage peut s\'afficher.', 'Dépassement des NOx – EGR désactivée', ['Vanne EGR', 'Capteur NOx', 'Qualité de l\'AdBlue']);
  one('P2BAD', 'Les émissions d\'oxydes d\'azote sont trop élevées, sans cause identifiée. Un compte à rebours de démarrage peut s\'afficher.', 'Dépassement des NOx – cause inconnue', ['Qualité de l\'AdBlue', 'Injecteur d\'AdBlue', 'Capteur NOx', 'Catalyseur SCR']);

  // ===========================================================================
  // P0Axx : hybride
  // ===========================================================================
  const hv = ['Batterie haute tension (diagnostic spécialisé)', 'Ventilateur de batterie hybride'];
  one('P0A0F', 'Le moteur thermique n\'a pas démarré quand le système hybride l\'a demandé.', 'Échec du démarrage du moteur (hybride)', ['Batterie 12 V', 'Démarreur / générateur', 'Alimentation en carburant']);
  one('P0A7F', 'La batterie haute tension du système hybride s\'est dégradée. Ne touche à rien sur le circuit orange (haute tension).', 'Détérioration de la batterie hybride', hv);
  one('P0A80', 'Un ou plusieurs modules de la batterie hybride sont faibles : la batterie haute tension doit être remise en état. Ne touche pas au circuit orange.', 'Remplacer la batterie hybride', hv);
  one('P0A94', 'Le convertisseur qui recharge la batterie 12 V depuis la haute tension ne fonctionne pas comme prévu.', 'Performance du convertisseur DC/DC', ['Convertisseur DC/DC (diagnostic spécialisé)', 'Batterie 12 V']);
  one('P0AA6', 'Un défaut d\'isolement a été détecté sur le circuit haute tension. Danger : ne touche à rien et fais contrôler par un spécialiste.', 'Défaut d\'isolement de la tension de la batterie hybride', ['Diagnostic haute tension par un spécialiste']);

  // ===========================================================================
  // U0xxx : réseau
  // ===========================================================================
  const can = ['Faisceau du réseau CAN', 'Batterie (tension)', 'Calculateur concerné'];
  one('U0002', 'Le réseau CAN rapide ne fonctionne pas comme prévu (messages perdus).', 'Bus de communication CAN haute vitesse – Performance', can);
  for (final (n, wire, what) in [(3, '+', 'ouvert'), (4, '+', 'en court-circuit à la masse'), (5, '+', 'en court-circuit au plus'), (6, '-', 'ouvert'), (7, '-', 'en court-circuit à la masse'), (8, '-', 'en court-circuit au plus')]) {
    one('U000$n', 'Le fil CAN $wire du réseau rapide est $what.', 'Bus CAN haute vitesse ($wire) – ${_cap(what)}', can);
  }
  one('U0009', 'Les deux fils du réseau CAN rapide sont en court-circuit entre eux.', 'Bus CAN haute vitesse (+) et (-) en court-circuit', can);
  one('U0010', 'Le réseau CAN moyenne vitesse a un défaut.', 'Bus de communication CAN moyenne vitesse', can);
  one('U0019', 'Le réseau CAN basse vitesse (confort) a un défaut.', 'Bus de communication CAN basse vitesse', can);
  one('U0020', 'Le réseau CAN basse vitesse ne fonctionne pas comme prévu.', 'Bus de communication CAN basse vitesse – Performance', can);
  one('U0028', 'Le réseau de communication « A » du véhicule a un défaut.', 'Bus de communication du véhicule « A »', can);
  one('U0029', 'Le réseau de communication « A » du véhicule ne fonctionne pas comme prévu.', 'Bus de communication du véhicule « A » – Performance', can);
  one('U0074', 'Un calculateur a coupé sa connexion au second réseau de communication.', 'Bus de communication du module de commande « B » hors service', can);
  for (final (n, name) in [
    (102, 'le boîtier de transfert'), (103, 'le module de levier de vitesses'), (104, 'le module du régulateur de vitesse'),
    (105, 'le module de commande des injecteurs'), (106, 'le boîtier de préchauffage'), (107, 'le module du papillon motorisé'),
    (108, 'le module carburant alternatif (GPL / GNV)'), (109, 'le module de pompe à carburant'), (110, 'le module du moteur électrique « A »'),
    (111, 'le module de gestion de la batterie « A »'), (114, 'le module d\'embrayage de transmission intégrale'), (115, 'le calculateur moteur « B »'),
    (122, 'le module de contrôle de stabilité'), (123, 'le capteur de lacet'), (124, 'le capteur d\'accélération latérale'),
    (125, 'le capteur d\'accélération multi-axes'), (126, 'le capteur d\'angle de volant'), (128, 'le module de frein de parking'),
    (129, 'le module du système de freinage'), (131, 'le module de direction assistée'), (132, 'le module de correction d\'assiette'),
    (141, 'le boîtier de servitude « A »'), (156, 'le centre d\'information « A »'), (159, 'le module d\'aide au stationnement'),
    (167, 'le module d\'antidémarrage'), (168, 'le module de sécurité (alarme)'), (184, 'l\'autoradio'), (197, 'le module de téléphone'),
    (198, 'le module télématique'), (199, 'le module de porte « A »'), (200, 'le module de porte « B »'), (208, 'le module de siège « A »'),
    (212, 'le module de colonne de direction'), (214, 'le module de commande à distance'), (235, 'le radar de distance du régulateur'),
    (293, 'le calculateur de motorisation hybride'),
  ]) {
    one('U0$n', 'Le calculateur ($name) ne répond plus aux autres calculateurs.', 'Perte de communication avec ${name.replaceFirst(RegExp(r"^(le |la |l')"), '')}', can);
  }
  one('U0300', 'Les logiciels de deux calculateurs ne sont pas compatibles (souvent après un remplacement).', 'Incompatibilité logicielle d\'un module de commande interne', ['Codage / logiciel des calculateurs']);
  one('U0301', 'Le logiciel du calculateur moteur n\'est pas compatible avec le reste du véhicule.', 'Incompatibilité logicielle avec le calculateur moteur', ['Codage / logiciel des calculateurs']);
  one('U0302', 'Le logiciel du calculateur de boîte n\'est pas compatible avec le reste du véhicule.', 'Incompatibilité logicielle avec le calculateur de boîte', ['Codage / logiciel des calculateurs']);
  one('U0315', 'Le logiciel du calculateur d\'ABS n\'est pas compatible avec le reste du véhicule.', 'Incompatibilité logicielle avec le module ABS', ['Codage / logiciel des calculateurs']);
  for (final (n, name) in [(402, 'le calculateur de boîte'), (415, 'le module ABS'), (416, 'le module de contrôle de stabilité'), (422, 'le boîtier de servitude'), (423, 'le tableau de bord'), (428, 'le capteur d\'angle de volant'), (452, 'le calculateur d\'airbag')]) {
    one('U0$n', 'Les données reçues de $name sont incohérentes.', 'Données invalides reçues de ${name.replaceFirst(RegExp(r"^(le |la |l')"), '')}', ['Calculateur concerné', 'Faisceau du réseau CAN', 'Codage / logiciel des calculateurs']);
  }

  // ===========================================================================
  // C0xxx : châssis
  // ===========================================================================
  for (final (start, wheel) in [(35, 'avant gauche'), (40, 'avant droite'), (45, 'arrière gauche'), (50, 'arrière droite')]) {
    final p = ['Capteur ABS de roue $wheel', 'Cible ABS (couronne / roulement)', 'Faisceau du capteur ABS'];
    one('C00$start', 'Le capteur de vitesse de la roue $wheel a un défaut électrique. Les voyants ABS et ESP s\'allument.', 'Circuit du capteur de vitesse de roue $wheel', p);
    one('C00${start + 1}', 'Le capteur de vitesse de la roue $wheel donne des valeurs incohérentes : capteur sale, cible abîmée ou roulement usé.', 'Capteur de vitesse de roue $wheel – Plage ou performance', p);
  }
  one('C0110', 'Le moteur de la pompe du bloc ABS a un défaut.', 'Circuit du moteur de pompe ABS', ['Bloc ABS (pompe)', 'Fusible ABS', 'Masse du bloc ABS']);
  one('C0121', 'Le relais des électrovannes du bloc ABS a un défaut.', 'Circuit du relais des électrovannes ABS', ['Bloc ABS', 'Fusible ABS']);
  one('C0131', 'Le capteur de pression du système ABS / antipatinage a un défaut.', 'Circuit de pression du système ABS / antipatinage', ['Capteur de pression de freinage', 'Bloc ABS']);
  one('C0161', 'Le contacteur de frein vu par l\'ABS envoie un signal incohérent.', 'Circuit du contacteur de frein ABS / antipatinage', ['Contacteur de pédale de frein']);
  one('C0186', 'Le capteur d\'accélération latérale (ESP) a un défaut électrique.', 'Circuit du capteur d\'accélération latérale', ['Capteur d\'accélération / lacet', 'Faisceau / connecteur']);
  one('C0196', 'Le capteur de lacet (ESP) a un défaut électrique.', 'Circuit du capteur de lacet', ['Capteur d\'accélération / lacet', 'Faisceau / connecteur']);

  // ===========================================================================
  // B0xxx : airbags (codes génériques)
  // ===========================================================================
  const srs = ['Connecteurs d\'airbag (sous les sièges)', 'Ressort spiralé (contacteur tournant)', 'Module d\'airbag concerné'];
  one('B0001', 'La commande de l\'airbag frontal conducteur (étage 1) a un défaut. L\'airbag peut ne pas fonctionner : fais vérifier sans attendre.', 'Commande de déploiement frontal conducteur – étage 1', srs);
  one('B0002', 'La commande de l\'airbag frontal conducteur (étage 2) a un défaut. L\'airbag peut ne pas fonctionner.', 'Commande de déploiement frontal conducteur – étage 2', srs);
  one('B0010', 'La commande de l\'airbag frontal passager (étage 1) a un défaut. L\'airbag peut ne pas fonctionner.', 'Commande de déploiement frontal passager – étage 1', ['Module d\'airbag passager', 'Connecteurs d\'airbag (sous les sièges)']);
  one('B0011', 'La commande de l\'airbag frontal passager (étage 2) a un défaut. L\'airbag peut ne pas fonctionner.', 'Commande de déploiement frontal passager – étage 2', ['Module d\'airbag passager', 'Connecteurs d\'airbag (sous les sièges)']);
}

/// Pièces le plus souvent en cause pour une famille de codes, quand le code
/// précis est inconnu.
List<String> familyParts(String code) {
  if (code.length != 5) return const [];
  final s = code[0];
  final d1 = code[1];
  final d2 = code[2];
  if (s == 'U') return const ['Faisceau du réseau CAN', 'Batterie (tension)', 'Calculateur concerné'];
  if (s == 'C') return const ['Capteur ABS de roue', 'Bloc ABS', 'Faisceau / connecteur'];
  if (s == 'B') return const ['Connecteurs d\'airbag (sous les sièges)', 'Faisceau / connecteur', 'Batterie (tension)'];
  if (s != 'P') return const [];
  if (d1 == '1' || d1 == '3') {
    // Codes constructeur : on s'appuie quand même sur le groupe.
  }
  return switch (d2) {
    '0' || '1' || '2' => const ['Débitmètre d\'air', 'Prise d\'air à l\'admission (durites, joint)', 'Filtre à carburant / pompe', 'Faisceau / connecteur'],
    '3' => const ['Bougies d\'allumage', 'Bobines d\'allumage', 'Capteur de vilebrequin', 'Capteur d\'arbre à cames'],
    '4' => const ['Vanne EGR', 'Catalyseur', 'Électrovanne de purge canister', 'Sonde lambda aval'],
    '5' => const ['Capteur de vitesse véhicule', 'Corps de papillon (nettoyage)', 'Batterie', 'Contacteur de pédale de frein'],
    '6' => const ['Batterie', 'Cosses / masses', 'Calculateur moteur'],
    '7' || '8' || '9' => const ['Huile de boîte (niveau / vidange)', 'Électrovannes de boîte', 'Faisceau / connecteur de boîte'],
    'A' => const ['Batterie haute tension (diagnostic spécialisé)', 'Batterie 12 V'],
    _ => const ['Faisceau / connecteur'],
  };
}
