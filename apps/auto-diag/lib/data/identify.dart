/// Remplissage automatique de la fiche véhicule à partir de ce que la
/// voiture renvoie à la connexion (VIN, compteur, carburant, nom du moteur…).
///
/// Règle : on ne remplace jamais ce que l'utilisateur a saisi, sauf le
/// kilométrage, mis à jour quand la voiture donne une valeur plus grande.
library;

import 'vehicle.dart';

/// Ce que la voiture a renvoyé (null = pas disponible sur ce véhicule).
class CarIdentity {
  CarIdentity({this.vin, this.odometerKm, this.fuelCode, this.engineName, this.gearboxName, this.calibration});
  final String? vin;
  final int? odometerKm;

  /// PID 01 51 (type de carburant).
  final int? fuelCode;

  /// Nom du système moteur (VAG : « R4 1,4l TSI »).
  final String? engineName;

  /// Nom de la boîte (VAG : « DQ200-7F »).
  final String? gearboxName;
  final String? calibration;
}

String? fuelLabel(int? code) => switch (code) {
      1 => 'Essence',
      4 => 'Diesel',
      5 => 'GPL',
      8 => 'Électrique',
      0x13 => 'Hybride diesel',
      0x10 || 0x11 || 0x14 || 0x15 => 'Hybride essence',
      _ => null,
    };

/// Codes modèle VAG (positions 7 et 8 du VIN), les plus courants.
const _vagModels = {
  'Seat': {'1P': 'Leon II', '5F': 'Leon III', 'KL': 'Leon IV', '6J': 'Ibiza IV', '6F': 'Ibiza V', '6L': 'Ibiza III'},
  'Volkswagen': {'1K': 'Golf V', '5K': 'Golf VI', 'AU': 'Golf VII', '5G': 'Golf VII', 'CD': 'Golf VIII', '6R': 'Polo V', 'AW': 'Polo VI', '3C': 'Passat', '3G': 'Passat', '5N': 'Tiguan', 'AD': 'Tiguan II', '7H': 'Transporter T5', 'SG': 'Transporter T6'},
  'Skoda': {'1Z': 'Octavia II', '5E': 'Octavia III', 'NX': 'Octavia IV', '5J': 'Fabia II', 'NJ': 'Fabia III', '3T': 'Superb II', '3V': 'Superb III'},
  'Audi': {'8P': 'A3 (8P)', '8V': 'A3 (8V)', '8Y': 'A3 (8Y)', '8K': 'A4 (B8)', '8W': 'A4 (B9)', '4G': 'A6 (C7)'},
};

/// Modèle déduit du VIN (VAG seulement pour l'instant).
String? modelFromVin(String vin, String make) {
  if (vin.length != 17) return null;
  final key = _vagModels.keys.firstWhere((k) => make.toLowerCase().startsWith(k.toLowerCase()), orElse: () => '');
  return key.isEmpty ? null : _vagModels[key]![vin.substring(6, 8)];
}

/// « R4 1,4l TSI » → « 1.4 TSI ».
String? engineFromName(String? name) {
  if (name == null) return null;
  final m = RegExp(r'(\d)[.,](\d)\s*l?\s*([A-Za-z]{2,5})?').firstMatch(name);
  if (m == null) return name.trim().isEmpty ? null : name.trim();
  final type = m.group(3);
  return '${m.group(1)}.${m.group(2)}${type == null ? '' : ' $type'}';
}

/// Nombre de cylindres dans le nom du système moteur (« R4 » → 4).
int? cylindersFromName(String? name) {
  final m = RegExp(r'\b[RVW](\d{1,2})\b').firstMatch(name ?? '');
  return m == null ? null : int.parse(m.group(1)!);
}

String? gearboxFromName(String? name) {
  final n = (name ?? '').toUpperCase();
  if (n.isEmpty) return null;
  if (n.contains('DQ') || n.contains('DSG') || n.contains('DL')) return 'Robotisée';
  if (n.contains('AQ') || n.contains('09G') || n.contains('AL') || n.contains('AT')) return 'Automatique';
  if (n.contains('MQ') || n.contains('MT')) return 'Manuelle';
  return null;
}

/// Applique l'identité à la fiche. Renvoie la liste de ce qui a changé.
List<String> applyIdentity(Vehicle v, CarIdentity id, {DateTime? now}) {
  final changes = <String>[];
  final vin = id.vin?.trim().toUpperCase();
  if (vin != null && vin.length == 17 && v.vin.isEmpty) {
    v.vin = vin;
    changes.add('VIN');
  }
  final info = v.vin.length == 17 ? decodeVin(v.vin) : null;
  if (info != null && info.valid) {
    if (v.make.isEmpty && info.make != null) {
      v.make = info.make!.split(' (').first;
      changes.add('marque');
    }
    final year = _pickYear(info.year);
    if (v.year.isEmpty && year != null) {
      v.year = year;
      changes.add('année');
    }
    if (v.model.isEmpty) {
      final model = modelFromVin(v.vin, v.make);
      if (model != null) {
        v.model = model;
        changes.add('modèle');
      }
    }
  }
  final fuel = fuelLabel(id.fuelCode);
  if (fuel != null && v.fuel.isEmpty) {
    v.fuel = fuel;
    changes.add('énergie');
  }
  final engine = engineFromName(id.engineName);
  if (engine != null && v.engine.isEmpty) {
    v.engine = engine;
    changes.add('motorisation');
  }
  final gearbox = gearboxFromName(id.gearboxName);
  if (gearbox != null && v.gearbox.isEmpty) {
    v.gearbox = gearbox;
    changes.add('boîte');
  }
  final km = id.odometerKm;
  if (km != null && km > 0 && (v.mileage == null || km >= v.mileage!)) {
    if (v.mileage != km) changes.add('kilométrage');
    v.mileage = km;
    v.mileageDate = now ?? DateTime.now();
  }
  return changes;
}

/// « 1986 ou 2016 » → « 2016 » (une voiture avec prise OBD date d'après 1996).
String? _pickYear(String? s) {
  if (s == null) return null;
  final years = RegExp(r'\d{4}').allMatches(s).map((m) => int.parse(m.group(0)!)).where((y) => y >= 1996).toList();
  return years.isEmpty ? null : '${years.last}';
}
