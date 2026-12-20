/// Résultats des autotests embarqués (service 06, SAE J1979, réseau CAN).
///
/// Le calculateur garde le résultat de ses derniers autotests (catalyseur,
/// sondes lambda, ratés par cylindre, EGR…) avec les limites mini et maxi.
/// Une valeur proche d'une limite annonce souvent une panne avant le voyant.
library;

class MonitorTest {
  MonitorTest(this.mid, this.tid, this.unitId, this.rawValue, this.rawMin, this.rawMax);

  final int mid;
  final int tid;
  final int unitId;
  final int rawValue;
  final int rawMin;
  final int rawMax;

  _Unit get _u => _units[unitId] ?? const _Unit(1, '');
  bool get _signed => unitId >= 0x80;
  double _scale(int raw) {
    final v = _signed && raw >= 0x8000 ? raw - 0x10000 : raw;
    return v * _u.factor + _u.offset;
  }

  double get value => _scale(rawValue);
  double get min => _scale(rawMin);
  double get max => _scale(rawMax);
  String get unit => _u.unit;

  bool get passed => value >= min - 1e-9 && value <= max + 1e-9;

  /// Position dans la plage autorisée (0 = mini, 1 = maxi). Proche de 0 ou 1 :
  /// le composant est à la limite.
  double get position => max == min ? 0.5 : ((value - min) / (max - min));

  /// Limite basse réelle ? Un mini à 0 (ex. nombre de ratés) n'est pas une
  /// limite à craindre : être proche de 0 est une bonne nouvelle.
  bool get hasLowLimit => rawMin != 0;

  /// Limite haute réelle ? (un maxi au bout de l'échelle n'en est pas une).
  bool get hasHighLimit => rawMax != 0xFFFF && !(_signed && rawMax == 0x7FFF);

  /// Marge restante avant la limite à craindre la plus proche, en % de la plage.
  double get margin {
    if (!passed) return 0;
    final low = hasLowLimit ? position : 1.0;
    final high = hasHighLimit ? 1 - position : 1.0;
    return (low < high ? low : high) * 100;
  }

  String get monitorName => monitorNames(mid);
  String get testName => testNameFor(mid, tid);

  String fmt(double v) {
    final a = v.abs();
    final d = a == a.roundToDouble() || a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3;
    return '${v.toStringAsFixed(d)}${unit.isEmpty ? '' : ' $unit'}';
  }

  Map<String, dynamic> toJson() => {'m': mid, 't': tid, 'u': unitId, 'v': rawValue, 'n': rawMin, 'x': rawMax};
  factory MonitorTest.fromJson(Map<String, dynamic> j) =>
      MonitorTest(j['m'] as int, j['t'] as int, j['u'] as int, j['v'] as int, j['n'] as int, j['x'] as int);
}

class _Unit {
  const _Unit(this.factor, this.unit, {this.offset = 0});
  final double factor;
  final String unit;
  final double offset;
}

/// Identifiants d'unité et d'échelle (les plus courants).
const _units = <int, _Unit>{
  0x01: _Unit(1, ''), 0x02: _Unit(0.1, ''), 0x03: _Unit(0.01, ''), 0x04: _Unit(0.001, ''),
  0x05: _Unit(0.0000305, ''), 0x06: _Unit(0.000305, ''), 0x07: _Unit(0.25, 'tr/min'),
  0x08: _Unit(0.01, 'km/h'), 0x09: _Unit(1, 'km/h'), 0x0A: _Unit(0.000122, 'V'),
  0x0B: _Unit(0.001, 'V'), 0x0C: _Unit(0.01, 'V'), 0x0D: _Unit(0.00390625, 'mA'),
  0x0E: _Unit(0.001, 'A'), 0x0F: _Unit(0.01, 'A'), 0x10: _Unit(1, 'ms'), 0x11: _Unit(100, 'ms'),
  0x12: _Unit(1, 's'), 0x13: _Unit(1, 'mΩ'), 0x14: _Unit(1, 'Ω'), 0x15: _Unit(1, 'kΩ'),
  0x16: _Unit(0.1, '°C', offset: -40), 0x17: _Unit(0.01, 'kPa'), 0x18: _Unit(0.0117, 'kPa'),
  0x19: _Unit(0.079, 'kPa'), 0x1A: _Unit(1, 'kPa'), 0x1B: _Unit(10, 'kPa'), 0x1C: _Unit(0.01, '°'),
  0x1D: _Unit(0.5, '°'), 0x1E: _Unit(0.0000305, 'λ'), 0x1F: _Unit(0.05, 'A/F'), 0x20: _Unit(0.0039062, ''),
  0x21: _Unit(0.001, 'Hz'), 0x22: _Unit(1, 'Hz'), 0x23: _Unit(1, 'kHz'), 0x24: _Unit(1, ''),
  0x25: _Unit(1, 'km'), 0x26: _Unit(0.1, 'mV/ms'), 0x27: _Unit(0.01, 'g/s'), 0x28: _Unit(1, 'g/s'),
  0x29: _Unit(0.25, 'Pa/s'), 0x2A: _Unit(0.001, 'kg/h'), 0x2B: _Unit(1, ''), 0x2C: _Unit(0.01, 'g/cyl'),
  0x2D: _Unit(0.01, 'mg/coup'), 0x2E: _Unit(1, ''), 0x2F: _Unit(0.01, '%'), 0x30: _Unit(0.001526, '%'),
  0x31: _Unit(0.001, 'L'), 0x33: _Unit(0.00024414, 'λ'), 0x34: _Unit(1, 'min'), 0x35: _Unit(10, 'ms'),
  0x36: _Unit(0.01, 'g'), 0x37: _Unit(0.1, 'g'), 0x38: _Unit(1, 'g'), 0x39: _Unit(0.01, '%', offset: -327.68),
  0x3A: _Unit(0.001, 'g'), 0x3B: _Unit(0.0001, 'g'), 0x3C: _Unit(0.1, 'µs'), 0x3D: _Unit(0.01, 'mA'),
  0x3F: _Unit(0.01, 'L'), 0x40: _Unit(1, 'ppm'), 0x41: _Unit(0.01, 'µA'),
  0x81: _Unit(1, ''), 0x82: _Unit(0.1, ''), 0x83: _Unit(0.01, ''), 0x84: _Unit(0.001, ''),
  0x85: _Unit(0.0000305, ''), 0x86: _Unit(0.000305, ''), 0x8A: _Unit(0.000122, 'V'),
  0x8B: _Unit(0.001, 'V'), 0x8C: _Unit(0.01, 'V'), 0x8D: _Unit(0.00390625, 'mA'), 0x8E: _Unit(0.001, 'A'),
  0x90: _Unit(1, 'ms'), 0x96: _Unit(0.1, '°C'), 0x9C: _Unit(0.01, '°'), 0x9D: _Unit(0.5, '°'),
  0xA8: _Unit(1, 'g/s'), 0xA9: _Unit(0.25, 'Pa/s'), 0xAF: _Unit(0.01, '%'), 0xB0: _Unit(0.003052, '%'),
  0xB1: _Unit(2, 'mV/s'), 0xFC: _Unit(0.01, 'kPa'), 0xFD: _Unit(0.001, 'kPa'), 0xFE: _Unit(0.25, 'Pa'),
};

String monitorNames(int mid) {
  if (mid >= 0x01 && mid <= 0x10) {
    final i = mid - 1;
    return 'Sonde lambda banc ${i ~/ 4 + 1} sonde ${i % 4 + 1}${i % 4 == 0 ? ' (amont)' : i % 4 == 1 ? ' (aval)' : ''}';
  }
  if (mid >= 0x41 && mid <= 0x50) {
    final i = mid - 0x41;
    return 'Chauffage sonde lambda banc ${i ~/ 4 + 1} sonde ${i % 4 + 1}';
  }
  if (mid >= 0xA2 && mid <= 0xAD) return 'Ratés d\'allumage cylindre ${mid - 0xA1}';
  return switch (mid) {
    0x21 => 'Catalyseur banc 1',
    0x22 => 'Catalyseur banc 2',
    0x31 => 'EGR / distribution variable banc 1',
    0x32 => 'EGR / distribution variable banc 2',
    0x35 => 'Distribution variable banc 1',
    0x36 => 'Distribution variable banc 2',
    0x39 => 'Fuite EVAP (bouchon ouvert)',
    0x3A => 'Fuite EVAP 2 mm',
    0x3B => 'Fuite EVAP 1 mm',
    0x3C => 'Fuite EVAP 0,5 mm',
    0x3D => 'Débit de purge EVAP',
    0x61 => 'Catalyseur chauffé banc 1',
    0x71 => 'Air secondaire',
    0x81 => 'Système de carburant banc 1',
    0x82 => 'Système de carburant banc 2',
    0x85 => 'Pression de suralimentation banc 1',
    0x86 => 'Pression de suralimentation banc 2',
    0x90 => 'Piège à NOx banc 1',
    0x98 => 'Catalyseur NOx / SCR banc 1',
    0xA1 => 'Ratés d\'allumage (général)',
    0xB0 => 'Filtre à particules banc 1',
    0xB1 => 'Filtre à particules banc 2',
    _ => 'Moniteur ${mid.toRadixString(16).toUpperCase().padLeft(2, '0')}',
  };
}

String testNameFor(int mid, int tid) {
  if (mid >= 0xA1 && mid <= 0xAD) {
    return switch (tid) {
      0x0B => 'Ratés en moyenne (10 derniers trajets)',
      0x0C => 'Ratés au dernier trajet',
      _ => 'Test ${tid.toRadixString(16).toUpperCase()}',
    };
  }
  if (mid >= 0x01 && mid <= 0x10) {
    const o2 = {
      0x01: 'Seuil riche vers pauvre', 0x02: 'Seuil pauvre vers riche', 0x03: 'Tension basse de bascule',
      0x04: 'Tension haute de bascule', 0x05: 'Temps de bascule riche vers pauvre', 0x06: 'Temps de bascule pauvre vers riche',
      0x07: 'Tension mini', 0x08: 'Tension maxi', 0x09: 'Temps entre bascules', 0x0A: 'Période',
    };
    if (o2[tid] != null) return o2[tid]!;
  }
  return tid >= 0x80 ? 'Test constructeur ${tid.toRadixString(16).toUpperCase()}' : 'Test ${tid.toRadixString(16).toUpperCase()}';
}

/// MIDs supportés à partir des réponses 0600, 0620… ([base] → 4 octets).
Set<int> decodeSupportedMids(Map<int, List<int>> bitmaps) {
  final out = <int>{};
  bitmaps.forEach((base, b) {
    for (var i = 0; i < 32; i++) {
      if (b[i ~/ 8] & (0x80 >> (i % 8)) != 0) {
        final mid = base + i + 1;
        if (mid % 0x20 != 0) out.add(mid);
      }
    }
  });
  return out;
}

/// Décode une réponse « 46 MID TID UASID V V MIN MIN MAX MAX [MID TID …] ».
List<MonitorTest> parseMode06(List<int> m) {
  final out = <MonitorTest>[];
  if (m.isEmpty || m[0] != 0x46) return out;
  for (var i = 1; i + 9 <= m.length; i += 9) {
    out.add(MonitorTest(m[i], m[i + 1], m[i + 2], m[i + 3] << 8 | m[i + 4], m[i + 5] << 8 | m[i + 6], m[i + 7] << 8 | m[i + 8]));
  }
  return out;
}
