import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_libserialport/flutter_libserialport.dart';

import 'transport.dart';

/// Un port série disponible sur le PC (USB ou Bluetooth appairé).
class PortInfo {
  PortInfo(this.name, this.description, {required this.isBluetooth});
  final String name;
  final String description;
  final bool isBluetooth;

  String get label =>
      description.isEmpty || description == name ? name : '$name — $description';
}

/// Faux dans le logiciel PC : le pont de l'appli mère ne sert qu'à la version en ligne.
bool get bridgeAvailable => false;

/// Comme [listSerialPorts] (la version en ligne, elle, doit attendre l'appli mère).
Future<List<PortInfo>> listSerialPortsAsync() async => listSerialPorts();

/// Liste les ports série du PC. Sous Windows, un ELM327 Bluetooth appairé
/// apparaît comme un port COM, exactement comme un câble USB.
List<PortInfo> listSerialPorts() {
  final ports = <PortInfo>[];
  for (final name in SerialPort.availablePorts) {
    final port = SerialPort(name);
    try {
      final desc = port.description ?? '';
      final bt = port.transport == SerialPortTransport.bluetooth ||
          desc.toLowerCase().contains('bluetooth');
      ports.add(PortInfo(name, desc, isBluetooth: bt));
    } catch (_) {
      ports.add(PortInfo(name, '', isBluetooth: false));
    } finally {
      port.dispose();
    }
  }
  return ports;
}

/// Connexion par port série (câble USB ou Bluetooth vu comme port COM).
class SerialTransport implements Transport {
  SerialTransport(this.portName, {this.baudRate = 38400});

  final String portName;
  final int baudRate;

  SerialPort? _port;
  SerialPortReader? _reader;
  StreamSubscription<Uint8List>? _sub;
  final _buffer = StringBuffer();
  Completer<String>? _pending;

  @override
  bool get isOpen => _port?.isOpen ?? false;

  @override
  Future<void> open() async {
    final port = SerialPort(portName);
    if (!port.openReadWrite()) {
      final err = SerialPort.lastError;
      port.dispose();
      throw TransportException(
          'Impossible d\'ouvrir $portName (${err?.message ?? 'erreur inconnue'}). '
          'Vérifie que le port n\'est pas utilisé par un autre logiciel.');
    }
    final config = SerialPortConfig()
      ..baudRate = baudRate
      ..bits = 8
      ..stopBits = 1
      ..parity = SerialPortParity.none
      ..setFlowControl(SerialPortFlowControl.none);
    port.config = config;
    config.dispose();
    _port = port;
    _reader = SerialPortReader(port);
    _sub = _reader!.stream.listen(_onData, onError: (Object e) {
      _pending?.completeError(TransportException('Erreur de lecture : $e'));
      _pending = null;
    });
  }

  void _onData(Uint8List data) {
    _buffer.write(latin1.decode(data, allowInvalid: true));
    final text = _buffer.toString();
    final idx = text.indexOf('>');
    if (idx >= 0 && _pending != null) {
      _buffer.clear();
      _buffer.write(text.substring(idx + 1));
      final c = _pending!;
      _pending = null;
      c.complete(text.substring(0, idx));
    }
  }

  @override
  Future<String> send(String command,
      {Duration timeout = const Duration(seconds: 5)}) async {
    final port = _port;
    if (port == null || !port.isOpen) {
      throw TransportException('Port non ouvert');
    }
    _buffer.clear();
    final completer = Completer<String>();
    _pending = completer;
    port.write(Uint8List.fromList(latin1.encode('$command\r')));
    try {
      return await completer.future.timeout(timeout);
    } on TimeoutException {
      _pending = null;
      throw TransportException(
          'Pas de réponse de l\'adaptateur à « $command » (vitesse ou type de câble incorrect ?)');
    }
  }

  @override
  Future<void> close() async {
    await _sub?.cancel();
    _reader?.close();
    _port?.close();
    _port?.dispose();
    _sub = null;
    _reader = null;
    _port = null;
  }
}
