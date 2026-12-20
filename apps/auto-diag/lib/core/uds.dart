/// Diagnostic constructeur par UDS (ISO 14229) sur CAN 11 bits, pour les
/// calculateurs autres que le moteur (ABS, airbag, boîte…).
///
/// Premier groupe : VAG (Seat, VW, Skoda, Audi) sur plateforme récente (MQB et
/// après, environ 2012 et plus). Les anciennes Seat en TP2.0 / KWP ne sont pas
/// joignables avec un ELM327.
library;

class UdsModule {
  const UdsModule(this.address, this.name, this.tx, this.rx, {this.sensitive = false});

  /// Adresse VAG (« 03 » = ABS…), affichée comme dans les outils VAG.
  final String address;
  final String name;
  final int tx;
  final int rx;

  /// Calculateur de sécurité (airbag) : mise en garde avant effacement.
  final bool sensitive;

  String get txHex => tx.toRadixString(16).toUpperCase();
  String get rxHex => rx.toRadixString(16).toUpperCase();
}

/// Calculateurs VAG courants et leurs identifiants CAN de diagnostic.
const vagModules = <UdsModule>[
  UdsModule('01', 'Moteur', 0x7E0, 0x7E8),
  UdsModule('02', 'Boîte de vitesses', 0x7E1, 0x7E9),
  UdsModule('03', 'ABS / ESP (freins)', 0x713, 0x77D),
  UdsModule('08', 'Climatisation', 0x746, 0x7B0),
  UdsModule('09', 'Électronique centrale (habitacle)', 0x70E, 0x778),
  UdsModule('15', 'Airbag', 0x715, 0x77F, sensitive: true),
  UdsModule('16', 'Électronique de colonne de direction', 0x70C, 0x776),
  UdsModule('17', 'Tableau de bord', 0x714, 0x77E),
  UdsModule('19', 'Passerelle (gateway)', 0x710, 0x77A),
  UdsModule('44', 'Direction assistée', 0x712, 0x77C),
];

/// Calculateurs Ford sur le réseau CAN rapide (prise OBD broches 6 et 14).
/// Sur beaucoup de Ford, le tableau de bord et le boîtier habitacle sont sur
/// le réseau CAN lent (broches 3 et 11) : il faut alors un câble avec
/// commutateur (type « ELM327 modifié » ou OBDLink) pour les joindre.
const fordModules = <UdsModule>[
  UdsModule('PCM', 'Moteur', 0x7E0, 0x7E8),
  UdsModule('TCM', 'Boîte de vitesses', 0x7E1, 0x7E9),
  UdsModule('ABS', 'ABS / ESP (freins)', 0x760, 0x768),
  UdsModule('RCM', 'Airbag', 0x737, 0x73F, sensitive: true),
  UdsModule('PSCM', 'Direction assistée', 0x730, 0x738),
  UdsModule('IPC', 'Tableau de bord', 0x720, 0x728),
  UdsModule('BCM', 'Boîtier habitacle', 0x726, 0x72E),
  UdsModule('HVAC', 'Climatisation', 0x733, 0x73B),
  UdsModule('APIM', 'Multimédia (SYNC)', 0x7D0, 0x7D8),
  UdsModule('PAM', 'Aide au stationnement', 0x736, 0x73E),
  UdsModule('GWM', 'Passerelle', 0x716, 0x71E),
];

/// Marques prises en charge pour le diagnostic de tous les calculateurs.
List<UdsModule>? modulesForMake(String make) {
  final m = make.toLowerCase().trim();
  const vag = ['seat', 'cupra', 'volkswagen', 'vw', 'skoda', 'škoda', 'audi'];
  if (vag.any(m.startsWith)) return vagModules;
  if (m.startsWith('ford')) return fordModules;
  return null;
}

/// Marques prises en charge, pour l'affichage.
const supportedMakesText = 'Seat, Cupra, Volkswagen, Skoda, Audi (environ 2012 et après) et Ford (environ 2008 et après, réseau CAN rapide)';

/// Code défaut constructeur (3 octets UDS + octet d'état).
class UdsDtc {
  UdsDtc(this.b1, this.b2, this.ftb, this.status);
  final int b1, b2, ftb, status;

  String get base {
    const letters = 'PCBU';
    final l = letters[b1 >> 6];
    final d1 = (b1 >> 4) & 0x03;
    final rest = ((b1 & 0x0F) << 8 | b2).toRadixString(16).toUpperCase().padLeft(3, '0');
    return '$l$d1$rest';
  }

  /// Code complet à la façon VAG : « C003531 ».
  String get code => '$base${ftb.toRadixString(16).toUpperCase().padLeft(2, '0')}';

  bool get active => status & 0x01 != 0;
  bool get confirmed => status & 0x08 != 0;
  bool get pending => status & 0x04 != 0;
  bool get warningLamp => status & 0x80 != 0;

  String get statusLabel => active
      ? 'Actif'
      : confirmed
          ? 'Mémorisé (plus présent)'
          : pending
              ? 'Intermittent'
              : 'Inactif';

  String get faultType => ftbName(ftb);
}

/// Type de défaut (octet « failure type », ISO 15031-6).
String ftbName(int ftb) => const {
      0x00: 'sans précision',
      0x01: 'défaut électrique',
      0x02: 'défaut de signal',
      0x04: 'défaut interne du système',
      0x07: 'défaut mécanique',
      0x08: 'défaut de message sur le réseau',
      0x09: 'défaut du composant',
      0x11: 'court-circuit à la masse',
      0x12: 'court-circuit au plus',
      0x13: 'circuit ouvert (coupure)',
      0x14: 'court-circuit à la masse ou coupure',
      0x15: 'court-circuit au plus ou coupure',
      0x16: 'tension trop basse',
      0x17: 'tension trop haute',
      0x1C: 'tension hors plage',
      0x1D: 'courant hors plage',
      0x21: 'signal trop faible',
      0x22: 'signal trop fort',
      0x23: 'signal bloqué bas',
      0x24: 'signal bloqué haut',
      0x29: 'signal invalide',
      0x2F: 'signal instable',
      0x31: 'pas de signal',
      0x41: 'erreur de somme de contrôle',
      0x42: 'défaut mémoire',
      0x44: 'défaut de mémoire de données',
      0x49: 'défaut électronique interne',
      0x4B: 'surchauffe',
      0x51: 'non programmé',
      0x52: 'non activé',
      0x54: 'calibrage manquant',
      0x55: 'non configuré (codage)',
      0x62: 'comparaison de signaux incohérente',
      0x64: 'signal non plausible',
      0x71: 'actionneur bloqué',
      0x81: 'données reçues invalides',
      0x82: 'compteur de messages incorrect',
      0x83: 'protection de message incorrecte',
      0x86: 'signal invalide reçu',
      0x87: 'message manquant',
      0x88: 'réseau coupé (bus off)',
      0x92: 'fonctionnement incorrect',
      0x96: 'défaut interne du composant',
      0x98: 'composant trop chaud',
    }[ftb] ??
    'type ${ftb.toRadixString(16).toUpperCase().padLeft(2, '0')}';

/// Décode une réponse « 59 02 masque [DTC DTC DTC état]… ».
List<UdsDtc> parseUdsDtcs(List<int> m) {
  final out = <UdsDtc>[];
  if (m.length < 3 || m[0] != 0x59 || m[1] != 0x02) return out;
  for (var i = 3; i + 4 <= m.length; i += 4) {
    if (m[i] == 0 && m[i + 1] == 0 && m[i + 2] == 0) continue;
    out.add(UdsDtc(m[i], m[i + 1], m[i + 2], m[i + 3]));
  }
  return out;
}

/// Résultat d'un calculateur lors du scan.
class ModuleScan {
  ModuleScan(this.module, {this.present = false, this.partNumber, this.dtcs = const [], this.error});
  final UdsModule module;
  final bool present;
  final String? partNumber;
  final List<UdsDtc> dtcs;
  final String? error;
}

/// Libellés des codes constructeur les plus courants (la liste grandira).
const udsCodeNames = <String, String>{
  'C0031': 'Capteur de vitesse de roue avant gauche',
  'C0034': 'Capteur de vitesse de roue avant droite',
  'C0035': 'Capteur de vitesse de roue avant gauche',
  'C0040': 'Capteur de vitesse de roue avant droite',
  'C0045': 'Capteur de vitesse de roue arrière gauche',
  'C0050': 'Capteur de vitesse de roue arrière droite',
  'C0060': 'Électrovanne ABS',
  'C0110': 'Pompe ABS',
  'C0121': 'Relais d\'électrovannes ABS',
  'C0131': 'Capteur de pression de freinage',
  'C0161': 'Contacteur de feux stop',
  'C0196': 'Capteur de lacet (ESP)',
  'C0455': 'Capteur d\'angle de braquage',
  'B0001': 'Airbag conducteur (allumeur 1)',
  'B0002': 'Airbag conducteur (allumeur 2)',
  'B0010': 'Airbag passager (allumeur 1)',
  'B0020': 'Airbag latéral gauche',
  'B0028': 'Airbag latéral droit',
  'B0050': 'Capteur de ceinture conducteur',
  'B0052': 'Capteur de ceinture passager',
  'B0081': 'Détection d\'occupation du siège passager',
  'B1000': 'Défaut interne du calculateur',
  'B1001': 'Données de collision enregistrées',
  'U0001': 'Réseau CAN moteur',
  'U0100': 'Pas de communication avec le calculateur moteur',
  'U0101': 'Pas de communication avec la boîte de vitesses',
  'U0121': 'Pas de communication avec l\'ABS',
  'U0140': 'Pas de communication avec l\'électronique centrale',
  'U0151': 'Pas de communication avec l\'airbag',
  'U0155': 'Pas de communication avec le tableau de bord',
  'U0164': 'Pas de communication avec la climatisation',
  'U0415': 'Données invalides reçues de l\'ABS',
};

/// Fiche d'un calculateur : références et codage (DID 0600 chez VAG).
class ModuleIdentity {
  ModuleIdentity(this.module, {this.partNumber, this.software, this.hardware, this.name, this.coding});
  final UdsModule module;
  final String? partNumber;
  final String? software;
  final String? hardware;
  final String? name;

  /// Codage long (octets), null si le calculateur n'en donne pas.
  final List<int>? coding;

  String get codingHex => coding == null ? '' : hexOf(coding!);

  Map<String, dynamic> toJson() => {
        'address': module.address,
        'partNumber': partNumber,
        'software': software,
        'hardware': hardware,
        'name': name,
        'coding': codingHex,
      };
}

String hexOf(List<int> b) => b.map((x) => x.toRadixString(16).padLeft(2, '0').toUpperCase()).join();

List<int> bytesOf(String hex) {
  final h = hex.replaceAll(RegExp(r'\s'), '');
  return [for (var i = 0; i + 1 < h.length; i += 2) int.parse(h.substring(i, i + 2), radix: 16)];
}

/// Explication d'un refus UDS (code de réponse négative).
String nrcText(int nrc) => switch (nrc) {
      0x11 => 'fonction non prise en charge par ce calculateur',
      0x12 => 'sous-fonction non prise en charge',
      0x13 => 'longueur de message incorrecte',
      0x22 => 'conditions non remplies (contact mis, moteur arrêté, vitesse nulle…)',
      0x24 => 'séquence de commandes incorrecte',
      0x31 => 'valeur hors plage pour ce calculateur',
      0x33 => 'accès refusé : ce calculateur demande un code de connexion (login)',
      0x35 => 'code de connexion incorrect',
      0x36 => 'trop d\'essais de connexion, attends quelques minutes',
      0x72 => 'échec d\'écriture dans la mémoire du calculateur',
      0x7E || 0x7F => 'fonction non disponible dans la session actuelle',
      _ => 'refus (code ${nrc.toRadixString(16).padLeft(2, '0').toUpperCase()})',
    };

/// Détails d'un code défaut constructeur (services 19 04 et 19 06).
class DtcDetails {
  DtcDetails({this.occurrences, this.mileageKm, this.extendedRaw = '', this.snapshotRaw = '', this.error});

  /// Nombre d'apparitions, si le calculateur le donne.
  final int? occurrences;

  /// Kilométrage au moment du défaut, si le calculateur le donne.
  final int? mileageKm;
  final String extendedRaw;
  final String snapshotRaw;
  final String? error;
}

/// Lecture des données étendues (19 06) : enregistrement 01 = compteur
/// d'apparitions sur la plupart des calculateurs (à confirmer sur voiture).
int? parseOccurrences(List<int> r) {
  // 59 06 DTC(3) état puis [n° enregistrement, données…]
  if (r.length < 8 || r[0] != 0x59 || r[1] != 0x06) return null;
  for (var i = 6; i + 1 < r.length; i += 2) {
    if (r[i] == 0x01) return r[i + 1];
  }
  return null;
}

/// Lecture des données figées (19 04) : on cherche l'identifiant 2002
/// (kilométrage chez VAG, 3 octets, à confirmer sur voiture).
int? parseSnapshotMileage(List<int> r) {
  if (r.length < 8 || r[0] != 0x59 || r[1] != 0x04) return null;
  for (var i = 6; i + 4 < r.length; i++) {
    if (r[i] == 0x20 && r[i + 1] == 0x02) {
      return (r[i + 2] << 16) | (r[i + 3] << 8) | r[i + 4];
    }
  }
  return null;
}

/// Résultat d'une écriture de codage.
class CodingResult {
  CodingResult.ok(this.coding) : error = null;
  CodingResult.fail(this.error) : coding = null;
  final List<int>? coding;
  final String? error;
  bool get ok => error == null;
}
