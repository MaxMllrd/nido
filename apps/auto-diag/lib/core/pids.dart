/// Paramètres moteur lisibles en direct (service 01, SAE J1979).
class PidDef {
  const PidDef(this.pid, this.name, this.unit, this.bytes, this.formula,
      {required this.min, required this.max, this.decimals = 0, this.short});

  final int pid;
  final String name;
  final String? short;
  final String unit;
  final int bytes;
  final double Function(List<int> d) formula;
  final double min;
  final double max;
  final int decimals;

  String get label => short ?? name;
  String get hex => pid.toRadixString(16).padLeft(2, '0').toUpperCase();

  String format(double v) => '${v.toStringAsFixed(decimals)} $unit'.trim();
}

double _pct(List<int> d) => d[0] * 100 / 255;
double _temp(List<int> d) => d[0] - 40.0;
double _trim(List<int> d) => (d[0] - 128) * 100 / 128;
double _word(List<int> d) => (d[0] * 256 + d[1]).toDouble();

const List<PidDef> pidDefs = [
  PidDef(0x0C, 'Régime moteur', 'tr/min', 2, _rpm, min: 0, max: 7000, short: 'Régime'),
  PidDef(0x0D, 'Vitesse du véhicule', 'km/h', 1, _speed, min: 0, max: 220, short: 'Vitesse'),
  PidDef(0x05, 'Température du liquide de refroidissement', '°C', 1, _temp, min: -40, max: 130, short: 'Temp. eau'),
  PidDef(0x04, 'Charge moteur calculée', '%', 1, _pct, min: 0, max: 100, short: 'Charge'),
  PidDef(0x11, 'Position du papillon', '%', 1, _pct, min: 0, max: 100, short: 'Papillon'),
  PidDef(0x49, 'Position de la pédale d\'accélérateur', '%', 1, _pct, min: 0, max: 100, short: 'Pédale'),
  PidDef(0x0B, 'Pression absolue d\'admission (turbo)', 'kPa', 1, _byte, min: 0, max: 255, short: 'Pression admission'),
  PidDef(0x33, 'Pression atmosphérique', 'kPa', 1, _byte, min: 70, max: 110, short: 'Pression atmo.'),
  PidDef(0x10, 'Débit d\'air (débitmètre)', 'g/s', 2, _maf, min: 0, max: 200, decimals: 1, short: 'Débit d\'air'),
  PidDef(0x0F, 'Température de l\'air d\'admission', '°C', 1, _temp, min: -40, max: 80, short: 'Temp. air'),
  PidDef(0x46, 'Température extérieure', '°C', 1, _temp, min: -40, max: 60, short: 'Temp. ext.'),
  PidDef(0x5C, 'Température d\'huile moteur', '°C', 1, _temp, min: -40, max: 150, short: 'Temp. huile'),
  PidDef(0x0E, 'Avance à l\'allumage', '°', 1, _advance, min: -20, max: 60, decimals: 1, short: 'Avance'),
  PidDef(0x06, 'Correction de mélange court terme (banc 1)', '%', 1, _trim, min: -25, max: 25, decimals: 1, short: 'Correction CT B1'),
  PidDef(0x07, 'Correction de mélange long terme (banc 1)', '%', 1, _trim, min: -25, max: 25, decimals: 1, short: 'Correction LT B1'),
  PidDef(0x08, 'Correction de mélange court terme (banc 2)', '%', 1, _trim, min: -25, max: 25, decimals: 1, short: 'Correction CT B2'),
  PidDef(0x09, 'Correction de mélange long terme (banc 2)', '%', 1, _trim, min: -25, max: 25, decimals: 1, short: 'Correction LT B2'),
  PidDef(0x14, 'Tension sonde lambda amont (banc 1)', 'V', 2, _o2, min: 0, max: 1.275, decimals: 3, short: 'Lambda amont'),
  PidDef(0x15, 'Tension sonde lambda aval (banc 1)', 'V', 2, _o2, min: 0, max: 1.275, decimals: 3, short: 'Lambda aval'),
  PidDef(0x23, 'Pression de la rampe d\'injection', 'bar', 2, _railBar, min: 0, max: 2000, short: 'Pression rampe'),
  PidDef(0x0A, 'Pression de carburant', 'kPa', 1, _fuelPressure, min: 0, max: 765, short: 'Pression carburant'),
  PidDef(0x2C, 'EGR commandée', '%', 1, _pct, min: 0, max: 100, short: 'EGR'),
  PidDef(0x2F, 'Niveau de carburant', '%', 1, _pct, min: 0, max: 100, short: 'Carburant'),
  PidDef(0x5E, 'Consommation instantanée', 'L/h', 2, _fuelRate, min: 0, max: 30, decimals: 1, short: 'Conso.'),
  PidDef(0x42, 'Tension du calculateur', 'V', 2, _volt, min: 10, max: 16, decimals: 2, short: 'Tension'),
  PidDef(0x1F, 'Temps depuis le démarrage', 's', 2, _word, min: 0, max: 65535, short: 'Temps moteur'),
  PidDef(0x21, 'Distance parcourue voyant allumé', 'km', 2, _word, min: 0, max: 65535, short: 'Km voyant allumé'),
  PidDef(0x31, 'Distance depuis l\'effacement des codes', 'km', 2, _word, min: 0, max: 65535, short: 'Km depuis effacement'),
  PidDef(0xA6, 'Compteur kilométrique', 'km', 4, _odometer, min: 0, max: 999999, decimals: 1, short: 'Compteur'),
];

double _rpm(List<int> d) => (d[0] * 256 + d[1]) / 4;
double _speed(List<int> d) => d[0].toDouble();
double _byte(List<int> d) => d[0].toDouble();
double _maf(List<int> d) => (d[0] * 256 + d[1]) / 100;
double _advance(List<int> d) => d[0] / 2 - 64;
double _o2(List<int> d) => d[0] / 200;
double _railBar(List<int> d) => (d[0] * 256 + d[1]) * 10 / 100; // kPa ×10 → bar
double _fuelPressure(List<int> d) => d[0] * 3.0;
double _fuelRate(List<int> d) => (d[0] * 256 + d[1]) / 20;
double _volt(List<int> d) => (d[0] * 256 + d[1]) / 1000;
double _odometer(List<int> d) => ((d[0] << 24) | (d[1] << 16) | (d[2] << 8) | d[3]) / 10;

final Map<int, PidDef> pidById = {for (final p in pidDefs) p.pid: p};

/// Valeurs par défaut affichées à la première ouverture.
const defaultLivePids = [0x0C, 0x0D, 0x05, 0x04, 0x0B, 0x10];

/// Décode la liste des PIDs supportés à partir des réponses 0100, 0120, 0140…
/// [bitmaps] associe le PID de base (0x00, 0x20…) à ses 4 octets.
Set<int> decodeSupportedPids(Map<int, List<int>> bitmaps) {
  final out = <int>{};
  bitmaps.forEach((base, bytes) {
    for (var i = 0; i < 32 && i ~/ 8 < bytes.length; i++) {
      if (bytes[i ~/ 8] & (0x80 >> (i % 8)) != 0) out.add(base + i + 1);
    }
  });
  return out;
}

/// Décode une réponse au service 01 pouvant contenir plusieurs PIDs
/// (ex. 41 0C 1A F8 0D 32). Les PIDs inconnus arrêtent le décodage.
Map<int, double> decodeMode01(List<int> msg) {
  final out = <int, double>{};
  if (msg.isEmpty || msg[0] != 0x41) return out;
  var i = 1;
  while (i < msg.length) {
    final def = pidById[msg[i]];
    if (def == null || i + 1 + def.bytes > msg.length) break;
    out[def.pid] = def.formula(msg.sublist(i + 1, i + 1 + def.bytes));
    i += 1 + def.bytes;
  }
  return out;
}
