import 'dart:async';
import 'dart:typed_data';

import 'package:flutter_libserialport/flutter_libserialport.dart';

import 'transport.dart';

/// Câble KKL (« VAG-COM 409.1 », puce FTDI ou CH340) : pilotage direct de la
/// ligne K (ISO 9141-2 et ISO 14230-4 KWP2000), sans puce ELM327.
///
/// Pour réutiliser tout le reste du logiciel, ce transport imite un ELM327 :
/// il répond aux commandes AT et renvoie les trames OBD au même format texte
/// (en-têtes affichés). Expérimental : ne fonctionne que sur les véhicules
/// dont la prise OBD utilise la ligne K (la plupart des voitures d'avant 2008).
class KklTransport implements Transport {
  KklTransport(this.portName);

  final String portName;

  SerialPort? _port;
  SerialPortReader? _reader;
  StreamSubscription<Uint8List>? _sub;

  /// Octets reçus avec leur heure d'arrivée (pour séparer les messages).
  final List<(int, int)> _rx = [];
  Completer<void>? _rxSignal;
  final Stopwatch _clock = Stopwatch()..start();

  /// '0' = pas encore initialisé, '3' = ISO 9141-2, '4' = KWP 5 bauds, '5' = KWP rapide.
  String _protocol = '0';
  Timer? _keepAlive;
  int _lastActivityMs = 0;
  Future<void> _lock = Future.value();

  @override
  bool get isOpen => _port?.isOpen ?? false;

  @override
  Future<void> open() async {
    final port = SerialPort(portName);
    if (!port.openReadWrite()) {
      final err = SerialPort.lastError;
      port.dispose();
      throw TransportException('Impossible d\'ouvrir $portName (${err?.message ?? 'erreur inconnue'}).');
    }
    final config = SerialPortConfig()
      ..baudRate = 10400
      ..bits = 8
      ..stopBits = 1
      ..parity = SerialPortParity.none
      ..setFlowControl(SerialPortFlowControl.none);
    port.config = config;
    config.dispose();
    _port = port;
    _reader = SerialPortReader(port);
    _sub = _reader!.stream.listen((data) {
      final t = _clock.elapsedMilliseconds;
      for (final b in data) {
        _rx.add((b, t));
      }
      _rxSignal?.complete();
      _rxSignal = null;
    });
  }

  @override
  Future<void> close() async {
    _keepAlive?.cancel();
    await _sub?.cancel();
    _reader?.close();
    _port?.close();
    _port?.dispose();
    _port = null;
    _protocol = '0';
  }

  // ---------------------------------------------------------------------------
  // Commandes « façon ELM327 »
  // ---------------------------------------------------------------------------

  @override
  Future<String> send(String command, {Duration timeout = const Duration(seconds: 5)}) {
    final c = command.trim().toUpperCase().replaceAll(' ', '');
    final result = _lock.then((_) => _handle(c));
    _lock = result.then((_) {}, onError: (_) {});
    return result;
  }

  Future<String> _handle(String c) async {
    if (c.startsWith('AT')) {
      switch (c) {
        case 'ATZ':
        case 'ATWS':
        case 'ATI':
          return 'KKL ligne K';
        case 'ATDPN':
          return _protocol;
        case 'ATRV':
          return '';
        case 'ATSP0':
          return 'OK';
        default:
          return 'OK';
      }
    }
    if (!RegExp(r'^([0-9A-F]{2})+$').hasMatch(c)) return '?';
    if (_protocol == '0') {
      final ok = await _initialize();
      if (!ok) return 'UNABLE TO CONNECT';
    }
    final data = [for (var i = 0; i < c.length; i += 2) int.parse(c.substring(i, i + 2), radix: 16)];
    final lines = await _request(data);
    return lines.isEmpty ? 'NO DATA' : lines.join('\r');
  }

  // ---------------------------------------------------------------------------
  // Initialisation de la ligne K
  // ---------------------------------------------------------------------------

  void _busyWait(int ms) {
    final sw = Stopwatch()..start();
    while (sw.elapsedMicroseconds < ms * 1000) {}
  }

  Future<bool> _initialize() async {
    if (await _fastInit()) {
      _protocol = '5';
    } else {
      final kb = await _slowInit();
      if (kb == null) return false;
      // Octets clés 08 08 ou 94 94 : ISO 9141-2, sinon KWP2000.
      _protocol = (kb == 0x08 || kb == 0x94) ? '3' : '4';
    }
    _lastActivityMs = _clock.elapsedMilliseconds;
    _keepAlive?.cancel();
    _keepAlive = Timer.periodic(const Duration(seconds: 1), (_) => _maybeKeepAlive());
    return true;
  }

  /// Init rapide KWP2000 : 25 ms bas, 25 ms haut, puis StartCommunication.
  Future<bool> _fastInit() async {
    final port = _port!;
    await Future<void>.delayed(const Duration(milliseconds: 350)); // ligne au repos (W5)
    _rx.clear();
    port.startBreak();
    _busyWait(25);
    port.endBreak();
    _busyWait(25);
    final req = _kwpFrame([0x81]);
    await _write(req);
    final resp = await _readMessages(firstTimeoutMs: 300);
    return resp.any((m) => m.length >= 4 && m.contains(0xC1));
  }

  /// Init 5 bauds : envoie l'adresse 0x33 bit par bit (200 ms par bit).
  /// Renvoie le second octet clé, ou `null` en cas d'échec.
  Future<int?> _slowInit() async {
    final port = _port!;
    await Future<void>.delayed(const Duration(milliseconds: 2600)); // ligne au repos
    _rx.clear();
    const address = 0x33;
    // Bit de départ (bas), 8 bits de données (poids faible en premier), bit d'arrêt (haut).
    final bits = [0, for (var i = 0; i < 8; i++) (address >> i) & 1, 1];
    for (final bit in bits) {
      if (bit == 0) {
        port.startBreak();
      } else {
        port.endBreak();
      }
      await Future<void>.delayed(const Duration(milliseconds: 200));
    }
    port.endBreak();
    _rx.clear();
    final sync = await _readBytes(3, timeoutMs: 600);
    if (sync.length < 3 || sync[0] != 0x55) return null;
    final kb2 = sync[2];
    await Future<void>.delayed(const Duration(milliseconds: 30)); // W4
    await _write([~kb2 & 0xFF]);
    final ack = await _readBytes(1, timeoutMs: 200);
    if (ack.isEmpty || ack[0] != (~address & 0xFF)) return null;
    await Future<void>.delayed(const Duration(milliseconds: 60));
    return kb2;
  }

  void _maybeKeepAlive() {
    if (_protocol == '0' || _port == null) return;
    if (_clock.elapsedMilliseconds - _lastActivityMs < 2500) return;
    // Sans échange pendant 5 s, le calculateur coupe la session.
    send('0100').ignore();
  }

  // ---------------------------------------------------------------------------
  // Échanges
  // ---------------------------------------------------------------------------

  List<int> _kwpFrame(List<int> data) {
    final frame = [0xC0 | data.length, 0x33, 0xF1, ...data];
    return [...frame, frame.fold<int>(0, (a, b) => a + b) & 0xFF];
  }

  List<int> _isoFrame(List<int> data) {
    final frame = [0x68, 0x6A, 0xF1, ...data];
    return [...frame, frame.fold<int>(0, (a, b) => a + b) & 0xFF];
  }

  Future<void> _write(List<int> bytes) async {
    final port = _port!;
    for (final b in bytes) {
      port.write(Uint8List.fromList([b]));
      _busyWait(6); // P4 : délai entre octets du testeur
    }
    // La ligne K renvoie l'écho de ce qu'on envoie : on l'enlève.
    await _readBytes(bytes.length, timeoutMs: 100);
  }

  Future<List<int>> _readBytes(int n, {required int timeoutMs}) async {
    final deadline = _clock.elapsedMilliseconds + timeoutMs;
    while (_rx.length < n) {
      final left = deadline - _clock.elapsedMilliseconds;
      if (left <= 0) break;
      _rxSignal = Completer<void>();
      await _rxSignal!.future.timeout(Duration(milliseconds: left), onTimeout: () {});
    }
    final count = n < _rx.length ? n : _rx.length;
    final out = [for (final e in _rx.take(count)) e.$1];
    _rx.removeRange(0, count);
    return out;
  }

  /// Lit les réponses jusqu'à ce que la ligne reste silencieuse, puis les
  /// découpe en messages (longueur pour KWP, silence pour ISO 9141).
  Future<List<List<int>>> _readMessages({int firstTimeoutMs = 1000, int idleMs = 60}) async {
    final start = _clock.elapsedMilliseconds;
    var lastCount = -1;
    var lastChange = start;
    while (true) {
      final now = _clock.elapsedMilliseconds;
      if (_rx.length != lastCount) {
        lastCount = _rx.length;
        lastChange = now;
      }
      if (_rx.isEmpty && now - start > firstTimeoutMs) break;
      if (_rx.isNotEmpty && now - lastChange > idleMs) break;
      _rxSignal = Completer<void>();
      await _rxSignal!.future.timeout(const Duration(milliseconds: 10), onTimeout: () {});
    }
    final bytes = List.of(_rx);
    _rx.clear();
    final messages = <List<int>>[];
    var i = 0;
    while (i < bytes.length) {
      final f = bytes[i].$1;
      int len;
      if (_protocol != '3' && f & 0x80 != 0) {
        // KWP : longueur dans l'octet de format, ou octet de longueur séparé.
        final l = f & 0x3F;
        len = l == 0 ? (i + 3 < bytes.length ? 4 + bytes[i + 3].$1 + 1 : bytes.length - i) : 3 + l + 1;
      } else {
        // ISO 9141 : on coupe au premier silence de plus de 15 ms.
        var j = i + 1;
        while (j < bytes.length && bytes[j].$2 - bytes[j - 1].$2 < 15) {
          j++;
        }
        len = j - i;
      }
      final end = (i + len).clamp(0, bytes.length);
      messages.add([for (final e in bytes.sublist(i, end)) e.$1]);
      i = end;
    }
    return messages;
  }

  Future<List<String>> _request(List<int> data) async {
    final frame = _protocol == '3' ? _isoFrame(data) : _kwpFrame(data);
    _rx.clear();
    await _write(frame);
    var messages = await _readMessages();
    // 7F xx 78 : réponse en attente, on attend la suite.
    var guard = 0;
    while (guard++ < 10 &&
        messages.isNotEmpty &&
        messages.every((m) => m.length >= 6 && m[m.length - 4] == 0x7F && m[m.length - 2] == 0x78)) {
      messages = await _readMessages(firstTimeoutMs: 5000);
    }
    _lastActivityMs = _clock.elapsedMilliseconds;
    return [
      for (final m in messages)
        if (m.length >= 5) _format(m),
    ];
  }

  /// Met le message au format texte d'un ELM327 avec en-têtes (3 octets d'en-tête).
  String _format(List<int> m) {
    var msg = m;
    if (_protocol != '3' && (m[0] & 0x3F) == 0 && m.length > 4) {
      // Retire l'octet de longueur séparé pour garder un en-tête de 3 octets.
      msg = [m[0], m[1], m[2], ...m.sublist(4)];
    }
    return msg.map((b) => b.toRadixString(16).padLeft(2, '0').toUpperCase()).join(' ');
  }
}
