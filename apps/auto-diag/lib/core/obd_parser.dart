/// Décodage des réponses texte d'un ELM327 (en-têtes activés : ATH1, espaces : ATS1).
library;

/// Famille de protocole OBD détectée par l'ELM327 (commande ATDPN).
enum ProtocolFamily { can11, can29, legacy }

ProtocolFamily protocolFamilyFromDpn(String dpn) {
  var p = dpn.trim().toUpperCase();
  if (p.startsWith('A')) p = p.substring(1);
  switch (p) {
    case '6':
    case '8':
    case 'B':
      return ProtocolFamily.can11;
    case '7':
    case '9':
    case 'C':
      return ProtocolFamily.can29;
    default:
      return ProtocolFamily.legacy;
  }
}

const protocolNames = {
  '1': 'SAE J1850 PWM (41,6 kbit/s)',
  '2': 'SAE J1850 VPW (10,4 kbit/s)',
  '3': 'ISO 9141-2 (5 bauds init)',
  '4': 'ISO 14230-4 KWP (5 bauds init)',
  '5': 'ISO 14230-4 KWP (init rapide)',
  '6': 'ISO 15765-4 CAN (11 bits, 500 kbit/s)',
  '7': 'ISO 15765-4 CAN (29 bits, 500 kbit/s)',
  '8': 'ISO 15765-4 CAN (11 bits, 250 kbit/s)',
  '9': 'ISO 15765-4 CAN (29 bits, 250 kbit/s)',
  'A': 'SAE J1939 CAN',
};

String protocolName(String dpn) {
  var p = dpn.trim().toUpperCase();
  if (p.startsWith('A') && p.length > 1) p = p.substring(1);
  return protocolNames[p] ?? 'Protocole $dpn';
}

/// Messages renvoyés par la commande, regroupés par calculateur (ECU).
///
/// Pour le CAN, chaque message est reconstitué (trames multiples assemblées).
/// Pour les anciens protocoles, chaque trame est un message (en-tête et
/// somme de contrôle retirés).
typedef EcuMessages = Map<String, List<List<int>>>;

/// Lignes d'état de l'ELM327 qui ne sont pas des données.
const _noise = [
  'SEARCHING',
  'BUS INIT',
  'OK',
  'STOPPED',
];

/// Erreurs signalées par l'ELM327.
const elmErrors = {
  'NO DATA': 'Aucune réponse du véhicule pour cette demande.',
  'UNABLE TO CONNECT':
      'Impossible de dialoguer avec le véhicule. Contact mis ? Câble bien branché ?',
  'CAN ERROR': 'Erreur sur le bus CAN. Vérifie le branchement.',
  'BUS ERROR': 'Erreur sur le bus de diagnostic.',
  'BUS BUSY': 'Bus de diagnostic occupé.',
  'FB ERROR': 'Erreur de bus (FB ERROR).',
  'DATA ERROR': 'Données reçues corrompues.',
  'BUFFER FULL': 'Mémoire de l\'adaptateur pleine.',
  '?': 'Commande non comprise par l\'adaptateur.',
  'ACT ALERT': 'Adaptateur en veille.',
  'LV RESET': 'Tension faible, l\'adaptateur a redémarré.',
};

class ObdException implements Exception {
  ObdException(this.message, {this.noData = false});
  final String message;
  final bool noData;
  @override
  String toString() => message;
}

List<String> _cleanLines(String raw) {
  return raw
      .replaceAll('\n', '\r')
      .split('\r')
      .map((l) => l.trim())
      .where((l) => l.isNotEmpty)
      .where((l) => !_noise.any((n) => l.toUpperCase().startsWith(n)))
      .toList();
}

/// Vérifie si la réponse est une erreur ELM327 et lève une exception le cas échéant.
void throwIfElmError(String raw) {
  final lines = _cleanLines(raw);
  if (lines.isEmpty) {
    throw ObdException('Réponse vide de l\'adaptateur.', noData: true);
  }
  for (final l in lines) {
    final u = l.toUpperCase().replaceAll('.', '').trim();
    for (final e in elmErrors.entries) {
      if (u == e.key || (e.key.length > 1 && u.contains(e.key))) {
        throw ObdException(e.value, noData: e.key == 'NO DATA');
      }
    }
  }
}

List<int>? _hexBytes(String line) {
  final parts = line.split(RegExp(r'\s+'));
  final out = <int>[];
  for (final p in parts) {
    if (p.isEmpty) continue;
    if (p.length == 3 && out.isEmpty) {
      // En-tête CAN 11 bits (ex. 7E8) : géré par l'appelant.
      return null;
    }
    if (p.length != 2) return null;
    final v = int.tryParse(p, radix: 16);
    if (v == null) return null;
    out.add(v);
  }
  return out;
}

/// Découpe la réponse brute en messages par calculateur.
EcuMessages parseResponse(String raw, ProtocolFamily family) {
  throwIfElmError(raw);
  final lines = _cleanLines(raw);
  switch (family) {
    case ProtocolFamily.can11:
    case ProtocolFamily.can29:
      return _parseCan(lines, family);
    case ProtocolFamily.legacy:
      return _parseLegacy(lines);
  }
}

class _IsoTpBuffer {
  _IsoTpBuffer(this.expected);
  final int expected;
  final data = <int>[];
}

EcuMessages _parseCan(List<String> lines, ProtocolFamily family) {
  final result = <String, List<List<int>>>{};
  final partial = <String, _IsoTpBuffer>{};
  for (final line in lines) {
    final parts = line.split(RegExp(r'\s+'));
    String header;
    List<String> rest;
    if (family == ProtocolFamily.can11) {
      if (parts.isEmpty || parts.first.length != 3) continue;
      header = parts.first.toUpperCase();
      rest = parts.sublist(1);
    } else {
      if (parts.length < 5) continue;
      header = parts.sublist(0, 4).join().toUpperCase();
      rest = parts.sublist(4);
    }
    final bytes = <int>[];
    var ok = true;
    for (final p in rest) {
      final v = p.length == 2 ? int.tryParse(p, radix: 16) : null;
      if (v == null) {
        ok = false;
        break;
      }
      bytes.add(v);
    }
    if (!ok || bytes.isEmpty) continue;
    final pci = bytes[0] >> 4;
    switch (pci) {
      case 0: // trame unique
        final len = bytes[0] & 0x0F;
        final payload = bytes.sublist(1, (1 + len).clamp(1, bytes.length));
        result.putIfAbsent(header, () => []).add(payload);
      case 1: // première trame
        if (bytes.length < 2) continue;
        final len = ((bytes[0] & 0x0F) << 8) | bytes[1];
        final buf = _IsoTpBuffer(len)..data.addAll(bytes.sublist(2));
        partial[header] = buf;
      case 2: // trame consécutive
        final buf = partial[header];
        if (buf == null) continue;
        buf.data.addAll(bytes.sublist(1));
        if (buf.data.length >= buf.expected) {
          result
              .putIfAbsent(header, () => [])
              .add(buf.data.sublist(0, buf.expected));
          partial.remove(header);
        }
      default:
        continue;
    }
  }
  // Messages incomplets : on garde ce qui a été reçu.
  for (final e in partial.entries) {
    result.putIfAbsent(e.key, () => []).add(e.value.data);
  }
  return result;
}

EcuMessages _parseLegacy(List<String> lines) {
  final result = <String, List<List<int>>>{};
  for (final line in lines) {
    final bytes = _hexBytes(line);
    if (bytes == null || bytes.length < 5) continue;
    // 3 octets d'en-tête (priorité, cible, source), données, somme de contrôle.
    final source = bytes[2].toRadixString(16).padLeft(2, '0').toUpperCase();
    final data = bytes.sublist(3, bytes.length - 1);
    result.putIfAbsent(source, () => []).add(data);
  }
  return result;
}

/// Nom lisible d'un calculateur à partir de son adresse.
String ecuName(String header) {
  final h = header.toUpperCase();
  const can11 = {
    '7E8': 'Moteur',
    '7E9': 'Boîte de vitesses',
    '7EA': 'Calculateur 3',
    '7EB': 'Calculateur 4',
    '7EC': 'Hybride / batterie',
    '7ED': 'Calculateur 6',
    '7EE': 'Calculateur 7',
    '7EF': 'Calculateur 8',
  };
  if (can11.containsKey(h)) return '${can11[h]} ($h)';
  if (h.length == 8) {
    final src = h.substring(6);
    if (src == '10') return 'Moteur ($h)';
    if (src == '18') return 'Boîte de vitesses ($h)';
    return 'Calculateur $src ($h)';
  }
  if (h == '10') return 'Moteur ($h)';
  if (h == '18') return 'Boîte de vitesses ($h)';
  return 'Calculateur $h';
}

/// Convertit deux octets en code défaut (ex. 0x01 0x33 → P0133).
String decodeDtc(int a, int b) {
  const letters = ['P', 'C', 'B', 'U'];
  final letter = letters[a >> 6];
  final d1 = (a >> 4) & 0x03;
  final d2 = a & 0x0F;
  final rest = b.toRadixString(16).padLeft(2, '0');
  return '$letter$d1${d2.toRadixString(16)}$rest'.toUpperCase();
}

/// Extrait les codes défaut d'une réponse aux services 03, 07 ou 0A.
///
/// [responseSid] vaut 0x43, 0x47 ou 0x4A.
Map<String, List<String>> extractDtcs(
    EcuMessages messages, int responseSid, ProtocolFamily family) {
  final out = <String, List<String>>{};
  messages.forEach((ecu, msgs) {
    final codes = <String>[];
    for (final m in msgs) {
      if (m.isEmpty || m[0] != responseSid) continue;
      List<int> body;
      if (family == ProtocolFamily.legacy) {
        body = m.sublist(1);
      } else {
        if (m.length < 2) continue;
        final count = m[1];
        body = m.sublist(2);
        if (body.length > count * 2) body = body.sublist(0, count * 2);
      }
      for (var i = 0; i + 1 < body.length; i += 2) {
        if (body[i] == 0 && body[i + 1] == 0) continue;
        final code = decodeDtc(body[i], body[i + 1]);
        if (!codes.contains(code)) codes.add(code);
      }
    }
    out[ecu] = codes;
  });
  return out;
}

/// Extrait le VIN d'une réponse au service 09 PID 02.
String? extractVin(EcuMessages messages, ProtocolFamily family) {
  for (final msgs in messages.values) {
    final bytes = <int>[];
    if (family == ProtocolFamily.legacy) {
      final frames = msgs
          .where((m) => m.length >= 3 && m[0] == 0x49 && m[1] == 0x02)
          .toList()
        ..sort((a, b) => a[2].compareTo(b[2]));
      for (final f in frames) {
        bytes.addAll(f.sublist(3));
      }
    } else {
      for (final m in msgs) {
        if (m.length >= 3 && m[0] == 0x49 && m[1] == 0x02) {
          bytes.addAll(m.sublist(3));
        }
      }
    }
    final vin = String.fromCharCodes(
            bytes.where((b) => b >= 0x30 && b <= 0x5A)) // chiffres et majuscules
        .trim();
    if (vin.length >= 17) return vin.substring(vin.length - 17);
  }
  return null;
}

/// État d'un test antipollution embarqué (moniteur de disponibilité).
class ReadinessMonitor {
  ReadinessMonitor(this.name, {required this.complete});
  final String name;
  final bool complete;
}

/// État du voyant moteur, nombre de défauts et tests antipollution
/// (service 01 PID 01).
class MilStatus {
  MilStatus(this.milOn, this.dtcCount, {this.diesel = false, this.monitors = const []});
  final bool milOn;
  final int dtcCount;
  final bool diesel;

  /// Tests supportés par le véhicule, terminés ou non.
  final List<ReadinessMonitor> monitors;

  List<ReadinessMonitor> get incomplete => monitors.where((m) => !m.complete).toList();

  /// Prêt pour le contrôle technique : voyant éteint et tous les tests faits
  /// (une tolérance d'un test non terminé existe dans certains pays).
  bool get readyForInspection => !milOn && incomplete.isEmpty;
}

const _sparkMonitors = [
  'Catalyseur', 'Catalyseur chauffé', 'Système d\'évaporation (vapeurs d\'essence)',
  'Air secondaire', 'Climatisation (réfrigérant)', 'Sondes lambda',
  'Chauffage des sondes lambda', 'Vanne EGR / distribution variable',
];
const _dieselMonitors = [
  'Catalyseur NMHC', 'Réduction des NOx / SCR (AdBlue)', '', 'Pression de suralimentation',
  '', 'Capteurs de gaz d\'échappement', 'Filtre à particules', 'Vanne EGR / distribution variable',
];
const _continuousMonitors = ['Ratés d\'allumage', 'Système de carburant', 'Composants'];

/// Décode les octets A, B, C, D de la réponse 41 01.
MilStatus decodeMilBytes(int a, int b, int c, int d) {
  final diesel = b & 0x08 != 0;
  final monitors = <ReadinessMonitor>[];
  for (var i = 0; i < 3; i++) {
    if (b & (1 << i) != 0) {
      monitors.add(ReadinessMonitor(_continuousMonitors[i], complete: b & (1 << (i + 4)) == 0));
    }
  }
  final names = diesel ? _dieselMonitors : _sparkMonitors;
  for (var i = 0; i < 8; i++) {
    if (names[i].isEmpty) continue;
    if (c & (1 << i) != 0) {
      monitors.add(ReadinessMonitor(names[i], complete: d & (1 << i) == 0));
    }
  }
  return MilStatus(a & 0x80 != 0, a & 0x7F, diesel: diesel, monitors: monitors);
}

MilStatus? extractMilStatus(EcuMessages messages) {
  MilStatus? best;
  var total = 0;
  var mil = false;
  for (final msgs in messages.values) {
    for (final m in msgs) {
      if (m.length >= 6 && m[0] == 0x41 && m[1] == 0x01) {
        final st = decodeMilBytes(m[2], m[3], m[4], m[5]);
        total += st.dtcCount;
        mil = mil || st.milOn;
        if (best == null || st.monitors.length > best.monitors.length) best = st;
      } else if (m.length >= 3 && m[0] == 0x41 && m[1] == 0x01) {
        total += m[2] & 0x7F;
        mil = mil || m[2] & 0x80 != 0;
        best ??= MilStatus(false, 0);
      }
    }
  }
  if (best == null) return null;
  return MilStatus(mil, total, diesel: best.diesel, monitors: best.monitors);
}

/// Convertit une réponse au service 02 (données figées) en réponse 01,
/// pour réutiliser les formules : 42 PID TRAME données → 41 PID données.
List<int>? freezeFrameToMode01(List<int> m) {
  if (m.length < 4 || m[0] != 0x42) return null;
  return [0x41, m[1], ...m.sublist(3)];
}
