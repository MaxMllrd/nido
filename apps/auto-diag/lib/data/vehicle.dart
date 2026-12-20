import 'dart:convert';

/// Un véhicule du garage.
class Vehicle {
  Vehicle({
    String? id,
    this.make = '',
    this.model = '',
    this.year = '',
    this.engine = '',
    this.fuel = '',
    this.vin = '',
    this.plate = '',
    this.gearbox = '',
    this.engineCode = '',
    this.firstRegistration = '',
    this.mileage,
    this.mileageDate,
    this.notes = '',
    this.bodyStyle = '',
    this.color,
    this.showPhoto = false,
    this.kind = '',
  }) : id = id ?? DateTime.now().microsecondsSinceEpoch.toRadixString(36);

  final String id;
  String make;
  String model;
  String year;
  String engine;
  String fuel;
  String vin;
  String plate;
  String gearbox;

  /// Code moteur (ex. K9K, DV6), utile pour les pièces.
  String engineCode;

  /// Date de 1re mise en circulation (carte grise, case B), au format JJ/MM/AAAA.
  String firstRegistration;

  /// Kilométrage relevé et date du relevé.
  int? mileage;
  DateTime? mileageDate;
  String notes;

  /// Silhouette choisie ('' = deviner d'après le modèle).
  String bodyStyle;

  /// Couleur de carrosserie (ARGB), null = gris par défaut.
  int? color;

  /// Afficher la photo du modèle plutôt que le dessin.
  bool showPhoto;

  /// Type de véhicule : '' (voiture, valeur par défaut des anciennes fiches) ou 'moto'.
  String kind;

  bool get isMoto => kind == 'moto';

  bool get isEmpty => make.isEmpty && model.isEmpty && vin.isEmpty && plate.isEmpty;

  String get label {
    final parts = [make, model, engine, year].where((s) => s.isNotEmpty).join(' ');
    if (parts.isNotEmpty) return parts;
    if (plate.isNotEmpty) return plate;
    return vin.isEmpty ? 'Nouveau véhicule' : 'VIN $vin';
  }

  /// Toutes les informations utiles, une par ligne (mail, IA, rapports).
  List<(String, String)> get details => [
        ('Type', isMoto ? 'Moto' : ''),
        ('Marque', make),
        ('Modèle', model),
        ('Motorisation', engine),
        ('Code moteur', engineCode),
        ('Énergie', fuel),
        ('Boîte de vitesses', gearbox),
        ('Année', year),
        ('1re mise en circulation', firstRegistration),
        ('Plaque', plate),
        ('VIN', vin),
        ('Kilométrage', mileage == null ? '' : '$mileage km'),
      ].where((e) => e.$2.isNotEmpty).toList();

  String get detailsText => details.map((e) => '${e.$1} : ${e.$2}').join('\n');

  /// Texte court pour les recherches de pièces : marque, modèle, motorisation,
  /// code moteur, énergie et année.
  String get searchText =>
      [if (isMoto) 'moto', make, model, engine, engineCode, fuel, year].where((s) => s.isNotEmpty).join(' ');

  Vehicle copy() => Vehicle.fromJson(toJson());

  Map<String, dynamic> toJson() => {
        'id': id,
        'make': make,
        'model': model,
        'year': year,
        'engine': engine,
        'fuel': fuel,
        'vin': vin,
        'plate': plate,
        'gearbox': gearbox,
        'engineCode': engineCode,
        'firstRegistration': firstRegistration,
        'mileage': mileage,
        'mileageDate': mileageDate?.toIso8601String(),
        'notes': notes,
        'bodyStyle': bodyStyle,
        'color': color,
        'showPhoto': showPhoto,
        'kind': kind,
      };

  factory Vehicle.fromJson(Map<String, dynamic> j) => Vehicle(
        id: j['id'] as String?,
        make: j['make'] as String? ?? '',
        model: j['model'] as String? ?? '',
        year: j['year'] as String? ?? '',
        engine: j['engine'] as String? ?? '',
        fuel: j['fuel'] as String? ?? '',
        vin: j['vin'] as String? ?? '',
        plate: j['plate'] as String? ?? '',
        gearbox: j['gearbox'] as String? ?? '',
        engineCode: j['engineCode'] as String? ?? '',
        firstRegistration: j['firstRegistration'] as String? ?? '',
        mileage: (j['mileage'] as num?)?.toInt(),
        mileageDate: j['mileageDate'] == null ? null : DateTime.tryParse(j['mileageDate'] as String),
        notes: j['notes'] as String? ?? '',
        bodyStyle: j['bodyStyle'] as String? ?? '',
        color: (j['color'] as num?)?.toInt(),
        showPhoto: j['showPhoto'] as bool? ?? false,
        kind: j['kind'] as String? ?? '',
      );

  String encode() => jsonEncode(toJson());
  static Vehicle decode(String s) => Vehicle.fromJson(jsonDecode(s) as Map<String, dynamic>);
}

/// Ce qu'on peut déduire d'un VIN sans service en ligne.
class VinInfo {
  VinInfo({required this.valid, this.make, this.country, this.year, this.error, this.checkDigitOk});
  final bool valid;
  final String? make;
  final String? country;
  final String? year;
  final String? error;

  /// Chiffre de contrôle (position 9). Obligatoire en Amérique du Nord,
  /// souvent absent sur les voitures européennes : simple information.
  final bool? checkDigitOk;
}

/// Codes constructeur (WMI, 3 premiers caractères du VIN) les plus courants en France.
const _wmi = {
  'VF1': 'Renault', 'VF2': 'Renault', 'VF6': 'Renault (camions)', 'VF8': 'Matra',
  'VF3': 'Peugeot', 'VF7': 'Citroën', 'VR3': 'Peugeot', 'VR7': 'Citroën', 'VR1': 'DS',
  'VXK': 'Opel (Stellantis)', 'VYF': 'Opel (Stellantis)', 'UU1': 'Dacia', 'UU6': 'Dacia',
  'VSS': 'Seat', 'VS6': 'Ford (Espagne)', 'VSK': 'Nissan (Espagne)',
  'WVW': 'Volkswagen', 'WV1': 'Volkswagen Utilitaires', 'WV2': 'Volkswagen Utilitaires',
  'WAU': 'Audi', 'WUA': 'Audi Sport', 'TRU': 'Audi (Hongrie)', 'TMB': 'Škoda',
  'WBA': 'BMW', 'WBS': 'BMW M', 'WBY': 'BMW i', 'WMW': 'Mini',
  'WDB': 'Mercedes-Benz', 'WDD': 'Mercedes-Benz', 'W1K': 'Mercedes-Benz', 'WDC': 'Mercedes-Benz SUV',
  'W1N': 'Mercedes-Benz SUV', 'WDF': 'Mercedes-Benz Utilitaires', 'W1V': 'Mercedes-Benz Utilitaires',
  'WME': 'Smart', 'WP0': 'Porsche', 'WP1': 'Porsche SUV',
  'W0L': 'Opel', 'W0V': 'Opel', 'WF0': 'Ford (Allemagne)', 'WF1': 'Ford (Allemagne)',
  'ZFA': 'Fiat', 'ZFF': 'Ferrari', 'ZAR': 'Alfa Romeo', 'ZLA': 'Lancia', 'ZAC': 'Jeep / Fiat',
  'ZHW': 'Lamborghini', 'ZAM': 'Maserati',
  'SAL': 'Land Rover', 'SAJ': 'Jaguar', 'SCC': 'Lotus', 'SJN': 'Nissan (Royaume-Uni)',
  'SHH': 'Honda (Royaume-Uni)', 'SB1': 'Toyota (Royaume-Uni)', 'TMA': 'Hyundai (Tchéquie)',
  'YV1': 'Volvo', 'YV4': 'Volvo SUV', 'YS3': 'Saab',
  'JTD': 'Toyota', 'JT1': 'Toyota', 'JTE': 'Toyota', 'JTM': 'Toyota SUV', 'VNK': 'Toyota (France)',
  'NMT': 'Toyota (Turquie)', 'JHM': 'Honda', 'JN1': 'Nissan', 'JMZ': 'Mazda', 'JS2': 'Suzuki',
  'JSA': 'Suzuki', 'JMB': 'Mitsubishi', 'JF1': 'Subaru', 'JLS': 'Lexus',
  'KMH': 'Hyundai', 'KNA': 'Kia', 'KNE': 'Kia', 'U5Y': 'Kia (Slovaquie)', 'NLH': 'Hyundai (Turquie)',
  'TSM': 'Suzuki (Hongrie)', 'LRW': 'Tesla (Chine)', '5YJ': 'Tesla', 'XP7': 'Tesla (Allemagne)',
  'LSJ': 'MG (SAIC)', 'LGX': 'BYD',
  // Compléments
  'SFA': 'Ford (Royaume-Uni)', 'NM0': 'Ford (Turquie)', 'MAJ': 'Ford (Inde)', 'LVS': 'Ford (Chine)',
  '1FA': 'Ford (États-Unis)', '1FM': 'Ford (États-Unis)', '1FT': 'Ford (États-Unis)', '2FM': 'Ford (Canada)', '3FA': 'Ford (Mexique)',
  'SHS': 'Honda (Royaume-Uni)', 'JHL': 'Honda', 'JHG': 'Honda', '1HG': 'Honda (États-Unis)', '19X': 'Honda (États-Unis)',
  'NLA': 'Honda (Turquie)', 'MRH': 'Honda (Thaïlande)', '8AD': 'Peugeot (Argentine)', 'VS7': 'Citroën (Espagne)',
  'VSX': 'Opel (Espagne)', 'KNM': 'Renault (Corée)', 'X7L': 'Renault (Russie)', 'NM4': 'Fiat (Turquie)',
  'MAL': 'Hyundai (Inde)', 'MA3': 'Suzuki (Inde)', 'LFV': 'Volkswagen (Chine)', 'LSV': 'Volkswagen (Chine)',
  'LBV': 'BMW (Chine)', 'L6T': 'Geely', 'LVV': 'Chery', 'LDC': 'Dongfeng / PSA (Chine)', 'ZCF': 'Iveco',
  'WMA': 'MAN', 'VF9': 'Bugatti', 'SCA': 'Rolls-Royce', 'SCB': 'Bentley', 'SAR': 'Rover', 'SDB': 'Peugeot (Royaume-Uni)',
  'VLU': 'Scania', 'YS2': 'Scania', 'XLR': 'DAF', 'NMA': 'Mitsubishi (Pays-Bas)', 'VNV': 'Nissan (France)',
  'MMB': 'Mitsubishi (Thaïlande)', 'MNT': 'Nissan (Thaïlande)', 'JMA': 'Mitsubishi', 'JN8': 'Nissan SUV',
  'JTH': 'Lexus', 'JTN': 'Toyota', 'JTK': 'Toyota', 'KMF': 'Hyundai Utilitaires', 'KPT': 'SsangYong',
  'UU3': 'Dacia', 'VG5': 'MBK / Yamaha', 'ZDM': 'Ducati', 'ZDC': 'Honda (Italie)',
  // Motos
  'JYA': 'Yamaha (motos)', 'JH2': 'Honda (motos)', 'JKA': 'Kawasaki (motos)', 'JKB': 'Kawasaki (motos)',
  'JS1': 'Suzuki (motos)', 'WB1': 'BMW Motorrad', 'VBK': 'KTM',
  'SMT': 'Triumph', '1HD': 'Harley-Davidson', '5HD': 'Harley-Davidson', 'ZAP': 'Piaggio / Vespa',
  'ZD4': 'Aprilia', 'ZCG': 'MV Agusta', 'ZGU': 'Moto Guzzi', 'ZBN': 'Benelli',
  'MLH': 'Honda (motos, Thaïlande)', 'ME4': 'Honda (motos, Inde)', 'MD2': 'Bajaj / KTM (Inde)',
  'ME3': 'Royal Enfield', '56K': 'Indian Motorcycle', 'RFB': 'Kymco', 'RFG': 'SYM',
};

/// Pays d'origine d'après le premier caractère.
String? _country(String c) {
  if ('ABCDEFGH'.contains(c)) return 'Afrique';
  if ('JKLMNPR'.contains(c)) return 'Asie';
  if ('STUVWXYZ'.contains(c)) return 'Europe';
  if ('12345'.contains(c)) return 'Amérique du Nord';
  if ('67'.contains(c)) return 'Océanie';
  if ('89'.contains(c)) return 'Amérique du Sud';
  return null;
}

/// Année-modèle (10e caractère). Le code se répète tous les 30 ans :
/// on renvoie les deux possibilités les plus récentes.
String? _modelYear(String c) {
  const codes = 'ABCDEFGHJKLMNPRSTVWXY123456789';
  final i = codes.indexOf(c);
  if (i < 0) return null;
  final y1 = 1980 + i;
  final y2 = y1 + 30;
  return y2 <= DateTime.now().year + 1 ? '$y1 ou $y2' : '$y1';
}

bool _checkDigit(String vin) {
  const map = {
    'A': 1, 'B': 2, 'C': 3, 'D': 4, 'E': 5, 'F': 6, 'G': 7, 'H': 8,
    'J': 1, 'K': 2, 'L': 3, 'M': 4, 'N': 5, 'P': 7, 'R': 9,
    'S': 2, 'T': 3, 'U': 4, 'V': 5, 'W': 6, 'X': 7, 'Y': 8, 'Z': 9,
  };
  const weights = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
  var sum = 0;
  for (var i = 0; i < 17; i++) {
    final ch = vin[i];
    final v = int.tryParse(ch) ?? map[ch] ?? 0;
    sum += v * weights[i];
  }
  final r = sum % 11;
  final expected = r == 10 ? 'X' : '$r';
  return vin[8] == expected;
}

VinInfo decodeVin(String raw) {
  final vin = raw.trim().toUpperCase().replaceAll(RegExp(r'[\s-]'), '');
  if (vin.length != 17) {
    return VinInfo(valid: false, error: 'Un VIN fait 17 caractères (ici ${vin.length}).');
  }
  if (RegExp(r'[IOQ]').hasMatch(vin)) {
    return VinInfo(valid: false, error: 'Un VIN ne contient jamais les lettres I, O ou Q.');
  }
  if (!RegExp(r'^[A-HJ-NPR-Z0-9]{17}$').hasMatch(vin)) {
    return VinInfo(valid: false, error: 'Caractères non valides dans le VIN.');
  }
  final wmi = vin.substring(0, 3);
  final make = _wmi[wmi] ?? _wmi['${wmi.substring(0, 2)}${wmi[2]}'];
  return VinInfo(
    valid: true,
    make: make,
    country: _country(vin[0]),
    year: _modelYear(vin[9]),
    checkDigitOk: _checkDigit(vin),
  );
}

/// Nettoie une plaque française (AB-123-CD ou ancien format 123 ABC 45).
String? normalizePlate(String raw) {
  final p = raw.toUpperCase().replaceAll(RegExp(r'[^A-Z0-9]'), '');
  final siv = RegExp(r'^([A-Z]{2})(\d{3})([A-Z]{2})$').firstMatch(p);
  if (siv != null) return '${siv[1]}-${siv[2]}-${siv[3]}';
  final fni = RegExp(r'^(\d{1,4})([A-Z]{1,3})(\d{2}|2A|2B|97\d)$').firstMatch(p);
  if (fni != null) return '${fni[1]} ${fni[2]} ${fni[3]}';
  return null;
}
