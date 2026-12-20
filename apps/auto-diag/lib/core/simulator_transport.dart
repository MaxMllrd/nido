import 'dart:math';

import 'transport.dart';

/// Faux ELM327 qui simule une voiture en CAN 11 bits avec quelques défauts.
/// Sert à essayer le logiciel sans voiture, et aux tests automatiques.
class SimulatorTransport implements Transport {
  SimulatorTransport({List<String>? stored, List<String>? pending, this.multiPid = true})
      : stored = stored ?? ['P0301', 'P0420', 'P0171'],
        pending = pending ?? ['P0133'];

  List<String> stored;
  List<String> pending;
  bool _open = false;

  /// Faux : imite une copie d'ELM327 qui ne répond qu'à la première valeur d'une requête groupée.
  final bool multiPid;
  bool _cleared = false;

  static const vin = 'VF1RFB00X56123456';

  /// Moteur déjà chaud au démarrage du simulateur (captures, démonstrations).
  static bool warmStart = false;

  // Test batterie simulé : interrogations rapides de ATRV = démarrage.
  DateTime? _lastRv;
  int _rvFast = 0;
  bool _engineRunning = false;

  String _atrv() {
    final now = DateTime.now();
    final fast = _lastRv != null && now.difference(_lastRv!) < const Duration(milliseconds: 400);
    _lastRv = now;
    _rvFast = fast ? _rvFast + 1 : 0;
    if (!_engineRunning) {
      if (_rvFast < 8) return '12.6V';
      if (_rvFast < 16) return '${(10.4 - (_rvFast % 3) * 0.2).toStringAsFixed(1)}V';
      _engineRunning = true;
    }
    return '${(14.1 - (_rvFast % 2) * 0.1).toStringAsFixed(1)}V';
  }

  // Calculateurs constructeur simulés (Seat récente) : en-tête choisi par ATSH.
  String _header = '7DF';
  final Map<String, List<List<int>>> _udsDtcs = {
    '7E1': [],
    '713': [[0x40, 0x35, 0x31, 0x09]], // C0035 pas de signal, actif
    '715': [[0x80, 0x81, 0x13, 0x08]], // B0081 coupure, mémorisé
    '714': [[0xC1, 0x21, 0x00, 0x08]], // U0121 mémorisé
    '710': [],
    '70E': [],
    '746': [],
  };
  static const _udsParts = {
    '7E1': '0CW300045', '713': '5Q0907379AF', '715': '5Q0959655BJ',
    '714': '5G0920740A', '710': '5Q0907530AE', '70E': '5Q0937084CJ', '746': '5Q0907044BJ',
  };

  final Map<String, List<int>> _codings = {
    '714': [0x00, 0x1C, 0x04, 0x0F, 0x00, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x20, 0x00, 0x00, 0x00],
    '746': [0x10, 0x14, 0x00, 0x00, 0x30, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
    '70E': [0x2A, 0x00, 0x98, 0x00, 0x40, 0x81, 0x00, 0x00, 0x03, 0x00],
    '710': [0x01, 0x07, 0x00, 0x43, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
  };

  String? _udsReply(String c) {
    if (_header == '7DF' || _header == '7E0') return null;
    final dtcs = _udsDtcs[_header];
    if (dtcs == null) return 'NO DATA';
    final rx = (int.parse(_header, radix: 16) + (_header.startsWith('7E') ? 8 : 0x6A)).toRadixString(16).toUpperCase();
    String send(List<int> p) => _canFrames(p, header: rx);
    if (c == '22F187') return send([0x62, 0xF1, 0x87, ..._udsParts[_header]!.codeUnits]);
    if (c == '22F189') return send([0x62, 0xF1, 0x89, ...'0412'.codeUnits]);
    if (c == '22F191') return send([0x62, 0xF1, 0x91, ...'H07'.codeUnits]);
    if (c == '22F197') return send([0x62, 0xF1, 0x97, ...'SIMULATEUR'.codeUnits]);
    if (c == '220600') {
      final cod = _codings[_header];
      return cod == null ? send([0x7F, 0x22, 0x31]) : send([0x62, 0x06, 0x00, ...cod]);
    }
    if (c.startsWith('2E0600')) {
      final cod = _codings[_header];
      final bytes = [for (var i = 6; i + 1 < c.length; i += 2) int.parse(c.substring(i, i + 2), radix: 16)];
      if (cod == null) return send([0x7F, 0x2E, 0x31]);
      if (bytes.length != cod.length) return send([0x7F, 0x2E, 0x13]);
      _codings[_header] = bytes;
      return send([0x6E, 0x06, 0x00]);
    }
    if (c.startsWith('1906') && c.length == 12) {
      final d = [for (var i = 4; i < 10; i += 2) int.parse(c.substring(i, i + 2), radix: 16)];
      return send([0x59, 0x06, ...d, 0x09, 0x01, 0x05, 0x02, 0x00]);
    }
    if (c.startsWith('1904') && c.length == 12) {
      final d = [for (var i = 4; i < 10; i += 2) int.parse(c.substring(i, i + 2), radix: 16)];
      return send([0x59, 0x04, ...d, 0x09, 0x01, 0x01, 0x20, 0x02, 0x01, 0xE2, 0x40]); // 123 456 km
    }
    if (c.startsWith('22')) return send([0x7F, 0x22, 0x31]);
    if (c == '1902FF') return send([0x59, 0x02, 0xFF, for (final d in dtcs) ...d]);
    if (c == '1003') return send([0x50, 0x03, 0x00, 0x32, 0x01, 0xF4]);
    if (c == '14FFFFFF') {
      // Le capteur de roue ABS est toujours en panne : il revient tout de suite.
      dtcs.removeWhere((d) => d[3] & 0x01 == 0);
      return send([0x54]);
    }
    if (c == '3E00') return send([0x7E, 0x00]);
    return send([0x7F, int.parse(c.substring(0, 2), radix: 16), 0x11]);
  }

  String _mode06(int mid) {
    switch (mid) {
      case 0x00:
        return _canFrames([0x46, 0x00, 0x80, 0x00, 0x00, 0x01]); // MID 01 + suite
      case 0x20:
        return _canFrames([0x46, 0x20, 0x80, 0x00, 0x00, 0x01]); // MID 21
      case 0x40:
      case 0x60:
      case 0x80:
        return _canFrames([0x46, mid, 0x00, 0x00, 0x00, 0x01]);
      case 0xA0:
        return _canFrames([0x46, 0xA0, 0x70, 0x00, 0x00, 0x00]); // MID A2, A3, A4
      case 0x01: // sonde amont : seuils et temps de bascule
        return _canFrames([
          0x46, 0x01, 0x01, 0x0B, 0x01, 0xC2, 0x00, 0x00, 0x02, 0x58,
          0x01, 0x05, 0x10, 0x00, 0x5A, 0x00, 0x00, 0x00, 0x96,
        ]);
      case 0x21: // catalyseur : rapport sonde aval / amont, proche de la limite
        return _canFrames([0x46, 0x21, 0x80, 0x20, 0x00, 0x9E, 0x00, 0x00, 0x00, 0xB3]);
      case 0xA2: // ratés cylindre 1 : au-dessus de la limite
        return _canFrames([
          0x46, 0xA2, 0x0B, 0x24, 0x00, 0x30, 0x00, 0x00, 0x00, 0x20,
          0xA2, 0x0C, 0x24, 0x00, 0x15, 0x00, 0x00, 0x00, 0x20,
        ]);
      case 0xA3:
      case 0xA4:
        return _canFrames([0x46, mid, 0x0B, 0x24, 0x00, 0x02, 0x00, 0x00, 0x00, 0x20]);
      default:
        return 'NO DATA';
    }
  }

  @override
  bool get isOpen => _open;

  @override
  Future<void> open() async => _open = true;

  @override
  Future<void> close() async => _open = false;

  static String _hex(int v) => v.toRadixString(16).padLeft(2, '0').toUpperCase();

  static List<int> _encode(String code) {
    const letters = 'PCBU';
    final a = (letters.indexOf(code[0]) << 6) |
        (int.parse(code[1]) << 4) |
        int.parse(code[2], radix: 16);
    final b = int.parse(code.substring(3), radix: 16);
    return [a, b];
  }

  /// Construit les trames ISO-TP (CAN 11 bits) d'une réponse du calculateur 7E8.
  static String _canFrames(List<int> payload, {String header = '7E8'}) {
    String frame(List<int> b) {
      final padded = [...b, ...List.filled(8 - b.length, 0x00)];
      return '$header ${padded.map(_hex).join(' ')}';
    }

    if (payload.length <= 7) {
      return frame([payload.length, ...payload]);
    }
    final lines = <String>[];
    lines.add(frame([0x10 | (payload.length >> 8), payload.length & 0xFF, ...payload.sublist(0, 6)]));
    var seq = 1;
    for (var i = 6; i < payload.length; i += 7) {
      final end = (i + 7).clamp(0, payload.length);
      lines.add(frame([0x20 | (seq & 0x0F), ...payload.sublist(i, end)]));
      seq++;
    }
    return lines.join('\r');
  }

  String _dtcResponse(int sid, List<String> codes) {
    final body = <int>[sid, codes.length];
    for (final c in codes) {
      body.addAll(_encode(c));
    }
    return _canFrames(body);
  }

  final DateTime _start = DateTime.now();

  /// PIDs simulés (voir pids.dart).
  static const simulatedPids = [
    0x04, 0x05, 0x06, 0x07, 0x0B, 0x0C, 0x0D, 0x0E, 0x0F, 0x10, 0x11,
    0x14, 0x15, 0x1F, 0x21, 0x2F, 0x31, 0x33, 0x42, 0x46, 0x49, 0x5C, 0xA6,
  ];

  List<int> _bitmap(int base) {
    final bytes = [0, 0, 0, 0];
    for (final p in [...simulatedPids, 0x20, 0x40, 0x60, 0x80, 0xA0]) {
      final i = p - base - 1;
      if (i >= 0 && i < 32) bytes[i ~/ 8] |= 0x80 >> (i % 8);
    }
    return bytes;
  }

  /// Valeurs brutes d'un PID pour une voiture qui roule en ville.
  List<int>? _pidBytes(int pid) {
    final t = DateTime.now().difference(_start).inMilliseconds / 1000.0;
    // Cycle de 32 s : arrêt, forte accélération, décélération.
    final ct = t % 32;
    final double speed;
    double cycle; // 0 = au repos, 1 = pied au plancher
    if (ct < 4) {
      speed = 0;
      cycle = 0;
    } else if (ct < 16) {
      speed = 150 * (1 - exp(-(ct - 4) / 7));
      cycle = 1;
    } else {
      final top = 150 * (1 - exp(-12 / 7));
      speed = max(0, top * (1 - (ct - 16) / 14));
      cycle = 0.1;
    }
    final rpm = speed == 0 ? 800 + 30 * sin(t * 3) : 1300 + ((speed % 35) / 35) * 3000 * (0.4 + 0.6 * cycle);
    final warm = warmStart ? 1.0 : min(1.0, t / 120);
    int b(double v) => v.round().clamp(0, 255);
    List<int> w(double v) {
      final x = v.round().clamp(0, 65535);
      return [x >> 8, x & 0xFF];
    }

    switch (pid) {
      case 0x00:
      case 0x20:
      case 0x40:
      case 0x60:
      case 0x80:
      case 0xA0:
        return _bitmap(pid);
      case 0x04: return [b((20 + 60 * cycle) * 2.55)];
      case 0x05: return [b(40 + 20 + 70 * warm)];
      case 0x06: return [b(128 + 6 * sin(t * 2))];
      case 0x07: return [b(128 + 4)];
      case 0x0B: return [b(100 + 80 * cycle)];
      case 0x0C: return w(rpm * 4);
      case 0x0D: return [b(speed)];
      case 0x0E: return [b((10 + 15 * cycle + 64) * 2)];
      case 0x0F: return [b(40 + 18)];
      case 0x10: return w((3 + 40 * cycle) * 100);
      case 0x11: return [b((15 + 60 * cycle) * 2.55)];
      case 0x14: return [b((0.45 + 0.4 * sin(t * 5)) * 200), 0xFF];
      case 0x15: return [b(0.7 * 200), 0xFF];
      case 0x1F: return w(t);
      case 0x21: return w(0);
      case 0x2F: return [b(62 * 2.55)];
      case 0x31: return w(1342);
      case 0x33: return [101];
      case 0x42: return w((14.1 + 0.1 * sin(t)) * 1000);
      case 0x46: return [b(40 + 8)];
      case 0x49: return [b((15 + 60 * cycle) * 2.55)];
      case 0x5C: return [b(40 + 20 + 80 * warm)];
      case 0xA6: return [0x00, 0x0D, 0x5F, 0xA3]; // 87 645,1 km
      default: return null;
    }
  }

  /// Données figées : moteur chaud, 2 900 tr/min, 87 km/h au moment du raté.
  String _mode02(int pid) {
    if (pid == 0x02) {
      final code = stored.isEmpty ? const [0, 0] : _encode(stored.first);
      return _canFrames([0x42, 0x02, 0x00, ...code]);
    }
    if (stored.isEmpty) return 'NO DATA';
    const frozen = {
      0x04: [0x99], 0x05: [0x7F], 0x06: [0x88], 0x07: [0x84], 0x0B: [0x9B],
      0x0C: [0x2D, 0x50], 0x0D: [0x57], 0x0E: [0xA0], 0x0F: [0x3A],
      0x10: [0x0C, 0x80], 0x11: [0x66], 0x42: [0x36, 0xB0],
    };
    final b = frozen[pid];
    return b == null ? 'NO DATA' : _canFrames([0x42, pid, 0x00, ...b]);
  }

  String _mode01(String pidsHex) {
    final payload = <int>[0x41];
    for (var i = 0; i + 1 < pidsHex.length; i += 2) {
      final pid = int.tryParse(pidsHex.substring(i, i + 2), radix: 16);
      if (pid == null) continue;
      if (pid == 0x51) {
        payload.addAll([0x51, 0x04]); // diesel
        continue;
      }
      if (pid == 0x01) {
        final n = stored.length;
        payload.addAll([0x01, (n > 0 ? 0x80 : 0) | n, 0x07, 0xE5, _cleared ? 0xA1 : 0x00]);
        continue;
      }
      final bytes = _pidBytes(pid);
      if (bytes == null) continue;
      payload..add(pid)..addAll(bytes);
      if (!multiPid) break;
    }
    return payload.length == 1 ? 'NO DATA' : _canFrames(payload);
  }

  @override
  Future<String> send(String command, {Duration timeout = const Duration(seconds: 5)}) async {
    await Future<void>.delayed(const Duration(milliseconds: 40));
    final c = command.trim().toUpperCase();
    String r;
    if (c.startsWith('ATSH')) {
      _header = c.substring(4);
      return 'OK\r\r';
    }
    if (!c.startsWith('AT')) {
      final u = _udsReply(c);
      if (u != null) return '$u\r\r';
    }
    switch (c) {
      case 'ATZ':
        r = '\r\rELM327 v1.5';
      case 'ATDPN':
        r = 'A6';
      case 'ATRV':
        r = _atrv();
      case '03':
        r = _dtcResponse(0x43, stored);
      case '07':
        r = _dtcResponse(0x47, pending);
      case '0A':
        r = _dtcResponse(0x4A, const []);
      case '04':
        stored = [];
        pending = [];
        _cleared = true;
        r = _canFrames([0x44]);
      case '0902':
        r = _canFrames([0x49, 0x02, 0x01, ...vin.codeUnits]);
      default:
        if (c.startsWith('AT')) {
          r = 'OK';
        } else if (c.startsWith('06') && c.length == 4) {
          r = _mode06(int.parse(c.substring(2), radix: 16));
        } else if (c.startsWith('02') && c.length == 6) {
          r = _mode02(int.parse(c.substring(2, 4), radix: 16));
        } else if (c.startsWith('01') && c.length >= 4 && c.length.isEven) {
          r = _mode01(c.substring(2));
        } else {
          r = 'NO DATA';
        }
    }
    return '$r\r\r';
  }
}
