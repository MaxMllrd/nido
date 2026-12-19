import 'transport.dart';

/// Faux ELM327 qui simule une voiture en CAN 11 bits avec quelques défauts.
/// Sert à essayer le logiciel sans voiture, et aux tests automatiques.
class SimulatorTransport implements Transport {
  SimulatorTransport({List<String>? stored, List<String>? pending})
      : stored = stored ?? ['P0301', 'P0420', 'P0171'],
        pending = pending ?? ['P0133'];

  List<String> stored;
  List<String> pending;
  bool _open = false;

  static const vin = 'VF1RFB00X56123456';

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

  @override
  Future<String> send(String command, {Duration timeout = const Duration(seconds: 5)}) async {
    await Future<void>.delayed(const Duration(milliseconds: 60));
    final c = command.trim().toUpperCase();
    String r;
    switch (c) {
      case 'ATZ':
        r = '\r\rELM327 v1.5';
      case 'ATDPN':
        r = 'A6';
      case 'ATRV':
        r = '12.6V';
      case '0100':
        r = _canFrames([0x41, 0x00, 0xBE, 0x3F, 0xA8, 0x13]);
      case '0101':
        final n = stored.length;
        r = _canFrames([0x41, 0x01, (n > 0 ? 0x80 : 0) | n, 0x07, 0xE5, 0x00]);
      case '03':
        r = _dtcResponse(0x43, stored);
      case '07':
        r = _dtcResponse(0x47, pending);
      case '0A':
        r = _dtcResponse(0x4A, const []);
      case '04':
        stored = [];
        pending = [];
        r = _canFrames([0x44]);
      case '0902':
        r = _canFrames([0x49, 0x02, 0x01, ...vin.codeUnits]);
      default:
        r = c.startsWith('AT') ? 'OK' : 'NO DATA';
    }
    return '$r\r\r';
  }
}
