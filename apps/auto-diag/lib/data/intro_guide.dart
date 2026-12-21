// Onglet « Introduction » : ce qu'il faut acheter pour commencer, selon le
// type de véhicule, la marque, le modèle et l'année, et une série de petits
// tutos. Tout est calculé ici, sans réseau ni service payant.
//
// Les liens Amazon sont des recherches ciblées : le logiciel ne peut pas
// vérifier lui-même les badges « Choix d'Amazon » ni les notes, qui changent
// tous les jours. L'écran demande de choisir un produit qui a ce badge et au
// moins 4 étoiles.

/// Recherche Amazon.fr déjà remplie.
Uri amazonQuery(String query) => Uri.https('www.amazon.fr', '/s', {'k': query});

/// Peut-on lire le véhicule avec un adaptateur ELM327 ?
enum ObdSupport {
  yes('Compatible'),
  partial('Compatible en partie'),
  no('Non compatible'),
  unknown('À préciser');

  const ObdSupport(this.label);
  final String label;
}

enum BuyPriority {
  essential('Indispensable'),
  useful('Très utile'),
  comfort('Pour aller plus loin');

  const BuyPriority(this.label);
  final String label;
}

/// Un achat conseillé.
class BuyItem {
  const BuyItem({
    required this.title,
    required this.why,
    required this.priority,
    required this.price,
    required this.query,
    this.tip,
  });

  final String title;
  final String why;
  final BuyPriority priority;

  /// Fourchette de prix indicative, en texte (« 20 à 35 € »).
  final String price;

  /// Mots de la recherche Amazon.
  final String query;

  /// Ce qu'il faut vérifier dans l'annonce.
  final String? tip;

  Uri get amazon => amazonQuery(query);
}

/// Conseils pour un véhicule donné.
class IntroAdvice {
  const IntroAdvice({required this.support, required this.verdict, required this.details, required this.items});
  final ObdSupport support;
  final String verdict;
  final List<String> details;
  final List<BuyItem> items;

  List<BuyItem> byPriority(BuyPriority p) => items.where((i) => i.priority == p).toList();
}

/// Année sur 4 chiffres trouvée dans le texte (« 2008 », « 03/2012 »…).
int? parseYear(String s) {
  final m = RegExp(r'(19[5-9]\d|20\d\d)').firstMatch(s);
  return m == null ? null : int.parse(m[1]!);
}

String _fold(String s) => s
    .toLowerCase()
    .trim()
    .replaceAll('š', 's')
    .replaceAll('ë', 'e')
    .replaceAll('é', 'e')
    .replaceAll('è', 'e');

bool _isOneOf(String make, List<String> makes) {
  final m = _fold(make);
  if (m.isEmpty) return false;
  return makes.any((x) => m == x || m.startsWith('$x ') || m.startsWith('$x-'));
}

const _vag = ['volkswagen', 'vw', 'audi', 'seat', 'skoda', 'cupra', 'porsche'];
const _psaRenault = ['peugeot', 'citroen', 'renault', 'dacia', 'ds'];
const _fca = ['fiat', 'jeep', 'alfa romeo', 'abarth', 'lancia', 'chrysler', 'dodge'];

/// Prise de diagnostic des motos, par marque. Les formes changent selon les
/// années : on donne la plus courante et on renvoie au manuel.
const motoConnectors = <String, (String, String)>{
  'honda': ('prise 4 broches (environ 2010 à 2019), puis 6 broches sur les modèles récents', 'Honda 4 broches 6 broches'),
  'yamaha': ('prise 3 broches sur les anciens modèles, 4 broches sur les récents', 'Yamaha 3 broches 4 broches'),
  'kawasaki': ('prise 4 broches, puis 6 broches sur les modèles récents', 'Kawasaki 6 broches'),
  'suzuki': ('prise 6 broches (SDS)', 'Suzuki 6 broches'),
  'ktm': ('prise 6 broches', 'KTM 6 broches'),
  'husqvarna': ('prise 6 broches (même famille que KTM)', 'KTM Husqvarna 6 broches'),
  'gasgas': ('prise 6 broches (même famille que KTM)', 'KTM 6 broches'),
  'ducati': ('prise 4 broches (DDS)', 'Ducati 4 broches'),
  'harley-davidson': ('prise Deutsch 4 broches sur les anciens modèles, 6 broches sur les récents', 'Harley Davidson 6 broches'),
  'bmw motorrad': ('prise ronde 10 broches sur beaucoup de modèles', 'BMW moto 10 broches'),
  'triumph': ('prise propre à la marque, sous la selle', 'Triumph'),
  'aprilia': ('prise propre au groupe Piaggio, sous la selle', 'Aprilia Piaggio'),
  'piaggio': ('prise propre au groupe Piaggio, sous la selle', 'Piaggio'),
  'vespa': ('prise propre au groupe Piaggio, sous la selle', 'Piaggio Vespa'),
  'moto guzzi': ('prise propre au groupe Piaggio, sous la selle', 'Piaggio Moto Guzzi'),
};

(String, String)? motoConnectorFor(String make) {
  final m = _fold(make);
  if (m.isEmpty) return null;
  for (final e in motoConnectors.entries) {
    if (m == e.key || m.startsWith(e.key) || (m == 'bmw' && e.key == 'bmw motorrad') || (m == 'harley' && e.key == 'harley-davidson')) {
      return e.value;
    }
  }
  return null;
}

// Achats communs.
const _elmBluetooth = BuyItem(
  title: 'Adaptateur OBD2 ELM327 Bluetooth « classique »',
  why: 'Il se branche sur la prise de diagnostic et parle à dIAg sans fil : lire et effacer les codes, valeurs en direct.',
  priority: BuyPriority.essential,
  price: '20 à 35 €',
  query: 'adaptateur OBD2 ELM327 Bluetooth 3.0',
  tip: 'Sur PC Windows, prends une version Bluetooth 3.0 ou « classique » : les versions BLE seules ne créent pas de port COM. Fuis les modèles à 5 €.',
);
const _elmUsb = BuyItem(
  title: 'Ou : câble OBD2 ELM327 USB (puce FTDI)',
  why: 'La version filaire : aucune coupure possible, idéale avec un PC portable dans le véhicule.',
  priority: BuyPriority.essential,
  price: '15 à 30 €',
  query: 'câble OBD2 ELM327 USB FTDI',
  tip: 'Cherche « FTDI » et « PIC18F25K80 » dans l\'annonce.',
);
const _multimeter = BuyItem(
  title: 'Multimètre numérique',
  why: 'Tester la batterie, la charge de l\'alternateur, un fusible ou un capteur : le premier outil du diagnostic.',
  priority: BuyPriority.useful,
  price: '15 à 30 €',
  query: 'multimètre numérique automobile',
);
const _gloves = BuyItem(
  title: 'Gants nitrile et lampe frontale',
  why: 'Les mains propres et les deux mains libres pour voir sous le tableau de bord ou sous la selle.',
  priority: BuyPriority.useful,
  price: '10 à 25 €',
  query: 'gants nitrile mécanique lampe frontale LED',
);
const _gauge = BuyItem(
  title: 'Manomètre de pression des pneus',
  why: 'Des pneus bien gonflés : moins d\'usure, moins de consommation et un meilleur freinage.',
  priority: BuyPriority.useful,
  price: '10 à 20 €',
  query: 'manomètre pression pneus numérique',
);

/// Conseils d'achat et compatibilité pour le véhicule saisi.
IntroAdvice adviceFor({required bool moto, String make = '', String model = '', String year = '', String fuel = ''}) =>
    moto ? _motoAdvice(make, model, parseYear(year)) : _carAdvice(make, model, parseYear(year), fuel);

IntroAdvice _carAdvice(String make, String model, int? year, String fuel) {
  final f = fuel.toLowerCase();
  final diesel = f.contains('diesel');
  final electric = f.contains('électrique') || f.contains('electrique');
  final vag = _isOneOf(make, _vag);
  final vehicle = [make, model].where((s) => s.isNotEmpty).join(' ');

  final ObdSupport support;
  final String verdict;
  final details = <String>[];
  final items = <BuyItem>[];

  if (year == null) {
    support = ObdSupport.unknown;
    verdict = 'Indique l\'année pour savoir si ton véhicule a une prise OBD2.';
    details.add('En Europe, les voitures essence d\'après 2001 et les diesels d\'après 2004 ont tous une prise OBD2 lisible par dIAg.');
    items.addAll([_elmBluetooth, _elmUsb]);
  } else if (year >= (diesel ? 2004 : 2001)) {
    support = ObdSupport.yes;
    verdict = '${vehicle.isEmpty ? 'Ta voiture' : vehicle} ($year) a une prise OBD2 : un adaptateur ELM327 suffit.';
    details.add('La prise trapézoïdale à 16 broches est sous le volant, près du boîtier de fusibles ou derrière un cache.');
    if (electric) {
      details.add('Voiture électrique : la prise existe, mais les données standard sont limitées (pas de moteur thermique). '
          'Les codes défaut restent lisibles.');
    }
    if (_isOneOf(make, _fca) && year >= 2018) {
      details.add('Fiat, Jeep, Alfa Romeo d\'après 2018 : une passerelle de sécurité peut bloquer l\'effacement des codes. '
          'La lecture fonctionne.');
    }
    items.addAll([_elmBluetooth, _elmUsb]);
    if (vag) {
      items.add(const BuyItem(
        title: 'OBDLink EX (câble USB, puce STN)',
        why: 'Plus rapide et plus fiable qu\'un ELM327 : recommandé pour le codage des options du groupe Volkswagen dans dIAg.',
        priority: BuyPriority.comfort,
        price: '60 à 80 €',
        query: 'OBDLink EX USB',
      ));
    } else {
      items.add(const BuyItem(
        title: 'OBDLink MX+ (Bluetooth, puce STN)',
        why: 'Le haut de gamme sans fil : plus rapide pour les valeurs en direct et compatible avec plus de calculateurs.',
        priority: BuyPriority.comfort,
        price: '100 à 140 €',
        query: 'OBDLink MX+',
      ));
    }
  } else if (vag) {
    support = ObdSupport.partial;
    verdict = 'Volkswagen, Audi, Seat ou Škoda d\'avant ${diesel ? 2004 : 2001} : lecture possible avec un câble KKL (mode expérimental).';
    details.add('Cherche d\'abord une prise OBD2 16 broches : beaucoup de modèles de la fin des années 90 en ont déjà une.');
    details.add('Sinon, la prise ronde 2x2 sous le capot ou près du levier de vitesses demande un adaptateur.');
    items.add(const BuyItem(
      title: 'Câble KKL 409.1 USB + adaptateur VAG 2x2',
      why: 'Permet à dIAg de lire les codes moteur sur les anciennes VAG.',
      priority: BuyPriority.essential,
      price: '15 à 25 €',
      query: 'câble KKL 409.1 USB adaptateur VAG 2x2',
    ));
  } else if (_isOneOf(make, _psaRenault)) {
    support = year >= 1996 ? ObdSupport.partial : ObdSupport.no;
    verdict = year >= 1996
        ? 'Avant ${diesel ? 2004 : 2001}, certaines ${make.isEmpty ? 'voitures' : make} ont déjà une prise OBD2, d\'autres une prise de la marque.'
        : 'Les ${make.isEmpty ? 'voitures' : make} de cette époque ont une prise propre à la marque : dIAg ne pourra pas les lire.';
    details.add('Cherche une prise trapézoïdale à 16 broches. Si tu trouves une prise ronde ou à 30 broches (Peugeot, Citroën) '
        'ou à 12 broches (Renault), un adaptateur ne suffit pas : il faut un outil de la marque.');
    if (year >= 1996) items.add(_elmBluetooth);
  } else {
    support = ObdSupport.partial;
    verdict = 'Avant ${diesel ? 2004 : 2001}, tout dépend du modèle : cherche une prise OBD2 à 16 broches.';
    details.add('Si elle est là, un adaptateur ELM327 lira au moins les codes moteur. Sinon, il faut un outil de la marque.');
    items.add(_elmBluetooth);
  }

  items.addAll([
    _multimeter,
    const BuyItem(
      title: 'Coffret de douilles et clés (1/4" et 1/2")',
      why: 'La base pour démonter un capteur, une bougie ou une batterie.',
      priority: BuyPriority.useful,
      price: '40 à 90 €',
      query: 'coffret douilles cliquet 1/4 1/2 mécanique',
    ),
    const BuyItem(
      title: 'Clé dynamométrique 1/2" (40 à 210 Nm)',
      why: 'Serrer les roues et les pièces au bon couple, ni trop ni trop peu.',
      priority: BuyPriority.useful,
      price: '30 à 60 €',
      query: 'clé dynamométrique 1/2 40-210 Nm',
    ),
    const BuyItem(
      title: 'Cric rouleur et paire de chandelles',
      why: 'Lever la voiture en sécurité : on ne travaille jamais sous une voiture tenue par le seul cric.',
      priority: BuyPriority.useful,
      price: '60 à 120 €',
      query: 'cric rouleur 2 tonnes chandelles',
    ),
    _gloves,
    _gauge,
    const BuyItem(
      title: 'Testeur de batterie ou chargeur intelligent',
      why: 'Une batterie faible cause de faux codes défaut : savoir la tester et la recharger évite des achats inutiles.',
      priority: BuyPriority.comfort,
      price: '30 à 70 €',
      query: 'chargeur batterie voiture intelligent 12V',
    ),
    const BuyItem(
      title: 'Bac de vidange et clé à filtre à huile',
      why: 'Pour faire sa vidange soi-même.',
      priority: BuyPriority.comfort,
      price: '20 à 35 €',
      query: 'bac vidange huile clé filtre à huile',
    ),
  ]);
  return IntroAdvice(support: support, verdict: verdict, details: details, items: items);
}

IntroAdvice _motoAdvice(String make, String model, int? year) {
  final vehicle = [make, model].where((s) => s.isNotEmpty).join(' ');
  final connector = motoConnectorFor(make);
  final details = <String>[];
  final items = <BuyItem>[];
  final ObdSupport support;
  final String verdict;

  final cable = BuyItem(
    title: 'Câble adaptateur moto vers OBD2 16 broches${make.isEmpty ? '' : ' pour $make'}',
    why: 'Les motos n\'ont pas la prise des voitures : ce câble relie la prise de ta moto à l\'adaptateur ELM327.',
    priority: BuyPriority.essential,
    price: '10 à 25 €',
    query: 'câble adaptateur OBD2 moto ${connector?.$2 ?? make}'.trim(),
    tip: connector == null
        ? 'Regarde sous la selle la forme de la prise et compte les broches avant de commander.'
        : 'Ta marque : ${connector.$1}. Vérifie sous la selle avant de commander.',
  );

  if (year == null) {
    support = ObdSupport.unknown;
    verdict = 'Indique l\'année : la prise de diagnostic des motos dépend surtout de la norme Euro 4 (2016) et Euro 5 (2021).';
    items.addAll([cable, _elmBluetooth]);
  } else if (year >= 2021) {
    support = ObdSupport.yes;
    verdict = '${vehicle.isEmpty ? 'Ta moto' : vehicle} ($year) est Euro 5 : elle a un diagnostic embarqué lisible avec un adaptateur ELM327 et le bon câble.';
    details.add('Les codes défaut moteur et les valeurs principales (régime, température, papillon) sont lisibles.');
    items.addAll([cable, _elmBluetooth]);
  } else if (year >= 2016) {
    support = ObdSupport.partial;
    verdict = '${vehicle.isEmpty ? 'Ta moto' : vehicle} ($year) est probablement Euro 4 : diagnostic embarqué simplifié, lisible en partie.';
    details.add('Selon la marque, dIAg lira les codes moteur, parfois peu de valeurs en direct. Lis les avis pour ton modèle avant d\'acheter.');
    items.addAll([cable, _elmBluetooth]);
  } else {
    support = ObdSupport.no;
    verdict = 'Avant 2016, la plupart des motos parlent un langage propre à la marque : dIAg ne pourra probablement pas les lire.';
    details.add('Certaines motos à injection affichent leurs codes par clignotement du voyant (procédure dans le manuel d\'atelier). '
        'Les outils et l\'entretien ci-dessous restent utiles.');
  }
  if (connector != null) details.add('Prise de diagnostic $make : ${connector.$1}, le plus souvent sous la selle.');

  items.addAll([
    const BuyItem(
      title: 'Chargeur d\'entretien de batterie moto',
      why: 'Les batteries de moto se vident vite à l\'arrêt : un chargeur branché l\'hiver double leur durée de vie.',
      priority: BuyPriority.useful,
      price: '25 à 50 €',
      query: 'chargeur maintien batterie moto',
    ),
    const BuyItem(
      title: 'Kit d\'entretien de chaîne (nettoyant + graisse)',
      why: 'Une chaîne propre et graissée tous les 500 à 1 000 km dure deux fois plus longtemps. Inutile sur un scooter ou une transmission par cardan.',
      priority: BuyPriority.useful,
      price: '15 à 30 €',
      query: 'kit entretien chaîne moto nettoyant graisse',
    ),
    const BuyItem(
      title: 'Béquille d\'atelier arrière',
      why: 'Lever la roue arrière pour graisser la chaîne, la tendre ou vérifier un roulement (si ta moto n\'a pas de béquille centrale).',
      priority: BuyPriority.useful,
      price: '35 à 70 €',
      query: 'béquille atelier moto arrière',
      tip: 'Vérifie le type de support : diabolos ou fourche sous le bras oscillant.',
    ),
    const BuyItem(
      title: 'Clé dynamométrique 3/8" (10 à 60 Nm)',
      why: 'Sur une moto, beaucoup de vis sont petites et serrées faible : bougies, étriers, carters.',
      priority: BuyPriority.useful,
      price: '30 à 60 €',
      query: 'clé dynamométrique 3/8 10-60 Nm',
    ),
    _multimeter,
    _gauge,
    _gloves,
    const BuyItem(
      title: 'Coffret de douilles et embouts (1/4" et 3/8")',
      why: 'Les tailles les plus utilisées sur une moto, avec embouts Torx et six-pans.',
      priority: BuyPriority.comfort,
      price: '30 à 70 €',
      query: 'coffret douilles 1/4 3/8 embouts torx moto',
    ),
  ]);
  return IntroAdvice(support: support, verdict: verdict, details: details, items: items);
}

/// Un petit tuto, en quelques étapes.
class Tuto {
  const Tuto({required this.title, required this.minutes, required this.steps, this.moto, this.warning, this.tools = const []});
  final String title;
  final int minutes;
  final List<String> steps;

  /// null = pour tous, true = motos seulement, false = voitures seulement.
  final bool? moto;
  final String? warning;
  final List<String> tools;
}

const tutos = <Tuto>[
  Tuto(
    title: 'Trouver la prise de diagnostic',
    minutes: 2,
    moto: false,
    steps: [
      'Contact coupé, regarde sous le volant, côté genoux : la prise est trapézoïdale, avec 16 broches sur deux rangées.',
      'Pas là ? Cherche derrière un petit cache près du boîtier de fusibles, sous le cendrier ou dans la console centrale.',
      'Toujours rien ? Le manuel du véhicule indique son emplacement (cherche « prise de diagnostic » ou « OBD »).',
    ],
  ),
  Tuto(
    title: 'Trouver la prise de diagnostic d\'une moto',
    minutes: 5,
    moto: true,
    steps: [
      'Béquille posée, contact coupé, retire la selle (souvent avec la clé de contact, sous la serrure arrière).',
      'Cherche un petit connecteur capuchonné, souvent rouge, blanc ou noir, près de la batterie ou du boîtier de fusibles.',
      'Compte les broches et note la forme : c\'est ce qu\'il faut pour commander le bon câble adaptateur.',
      'Sur certains modèles, elle est derrière un flanc de carénage : le manuel indique où.',
    ],
  ),
  Tuto(
    title: 'Brancher l\'adaptateur et connecter dIAg',
    minutes: 5,
    tools: ['Adaptateur ELM327'],
    steps: [
      'Branche l\'adaptateur sur la prise (avec le câble adaptateur pour une moto), puis mets le contact sans démarrer.',
      'Bluetooth : dans Windows, Paramètres > Bluetooth > Ajouter un appareil, choisis « OBDII » (code 1234 ou 0000).',
      'USB : branche le câble au PC, Windows installe le pilote tout seul.',
      'Dans dIAg, Paramètres > Câble et connexion : choisis le port, puis « Se connecter » dans la barre du haut.',
    ],
  ),
  Tuto(
    title: 'Lire un code défaut et le comprendre',
    minutes: 3,
    steps: [
      'Connecté, ouvre Diagnostic puis « Lire les codes ».',
      'La lettre dit où est le défaut : P = moteur et boîte, C = châssis (ABS), B = carrosserie (airbags, confort), U = réseau entre calculateurs.',
      'dIAg affiche une phrase simple, puis les pièces à vérifier de la plus probable à la moins probable : commence par la première.',
      'Note le code avant toute réparation : l\'historique le garde pour toi.',
    ],
  ),
  Tuto(
    title: 'Effacer un code : quand et comment',
    minutes: 2,
    steps: [
      'Efface seulement après la réparation, ou pour vérifier si le défaut revient.',
      'Diagnostic > « Effacer les codes », moteur coupé, contact mis.',
      'Roule 20 à 30 minutes, puis relis les codes : s\'il revient, la cause est toujours là.',
    ],
    warning: 'Effacer remet à zéro les tests antipollution : ne le fais pas juste avant le contrôle technique.',
  ),
  Tuto(
    title: 'Tester la batterie au multimètre',
    minutes: 5,
    tools: ['Multimètre'],
    steps: [
      'Règle le multimètre sur 20 V continu (V⎓). Pointe rouge sur le + de la batterie, noire sur le −.',
      'Moteur arrêté depuis quelques heures : 12,6 V = pleine, 12,4 V = à recharger, moins de 12,2 V = faible.',
      'Moteur tournant : entre 13,8 et 14,7 V, l\'alternateur charge bien.',
      'Pendant le démarrage, la tension ne doit pas tomber sous 9,6 V.',
    ],
  ),
  Tuto(
    title: 'Vérifier le niveau d\'huile',
    minutes: 3,
    moto: false,
    steps: [
      'Voiture à plat, moteur froid ou arrêté depuis 10 minutes.',
      'Sors la jauge, essuie-la, remets-la à fond, ressors-la.',
      'Le niveau doit être entre les repères mini et maxi. Complète par petites quantités avec l\'huile du carnet d\'entretien.',
    ],
  ),
  Tuto(
    title: 'Vérifier le niveau d\'huile d\'une moto',
    minutes: 3,
    moto: true,
    steps: [
      'Moto bien droite (pas sur la béquille latérale), moteur chaud puis arrêté depuis 2 à 3 minutes.',
      'Lis le niveau dans le hublot sur le carter, ou avec la jauge du bouchon selon le modèle (voir le manuel).',
      'Complète avec une huile moto 4 temps (norme JASO MA ou MA2 pour l\'embrayage en bain d\'huile).',
    ],
  ),
  Tuto(
    title: 'Contrôler la pression des pneus',
    minutes: 5,
    tools: ['Manomètre'],
    steps: [
      'Contrôle à froid, avant de rouler ou après moins de 3 km.',
      'Les bonnes pressions sont sur l\'étiquette de la portière conducteur ou de la trappe à carburant (voiture), sur le bras oscillant ou dans le manuel (moto).',
      'Ajoute 0,2 à 0,3 bar si tu roules chargé ou en duo.',
    ],
  ),
  Tuto(
    title: 'Graisser et tendre la chaîne',
    minutes: 15,
    moto: true,
    tools: ['Béquille d\'atelier', 'Kit d\'entretien de chaîne'],
    steps: [
      'Roue arrière levée, nettoie la chaîne avec le nettoyant et une brosse, puis essuie.',
      'Graisse l\'intérieur de la chaîne en faisant tourner la roue à la main, moteur coupé.',
      'Mesure le jeu au milieu du brin du bas : la valeur du manuel est souvent entre 25 et 35 mm.',
      'Pour régler : desserre l\'axe de roue, tourne les tendeurs du même nombre de tours de chaque côté, resserre au couple.',
    ],
    warning: 'Jamais les doigts près de la couronne quand la roue tourne.',
  ),
  Tuto(
    title: 'Lever la voiture en sécurité',
    minutes: 10,
    moto: false,
    tools: ['Cric rouleur', 'Chandelles'],
    steps: [
      'Sol dur et plat, frein à main serré, une vitesse engagée, cales derrière les roues qui restent au sol.',
      'Place le cric sous le point de levage prévu (repère sur le bas de caisse ou dans le manuel).',
      'Lève, glisse une chandelle sous un point solide, puis redescends doucement le cric sur la chandelle.',
    ],
    warning: 'Ne jamais passer sous une voiture tenue par le seul cric.',
  ),
  Tuto(
    title: 'Préparer l\'hiver d\'une moto',
    minutes: 20,
    moto: true,
    tools: ['Chargeur d\'entretien'],
    steps: [
      'Fais le plein (le réservoir plein rouille moins) et roule quelques kilomètres.',
      'Nettoie la moto et graisse la chaîne.',
      'Branche le chargeur d\'entretien sur la batterie, ou démonte-la et garde-la au sec.',
      'Gonfle les pneus un peu au-dessus de la normale et, si possible, mets la moto sur béquille.',
    ],
  ),
];

/// Tutos utiles pour une voiture ou une moto.
List<Tuto> tutosFor({required bool moto}) => [for (final t in tutos) if (t.moto == null || t.moto == moto) t];
