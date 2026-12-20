// Version en ligne (navigateur, iPhone) : pas d'accès aux ports série.
// Seul le simulateur peut être utilisé ; le vrai diagnostic se fait sur le PC.
import 'transport.dart';

class PortInfo {
  PortInfo(this.name, this.description, {required this.isBluetooth});
  final String name;
  final String description;
  final bool isBluetooth;

  String get label =>
      description.isEmpty || description == name ? name : '$name — $description';
}

List<PortInfo> listSerialPorts() => const [];

const _msg = 'La version en ligne ne peut pas se brancher sur la voiture : '
    'fais le diagnostic depuis le logiciel du PC, il apparaîtra ici après la synchronisation.';

class _Unavailable implements Transport {
  @override
  bool get isOpen => false;
  @override
  Future<void> open() async => throw TransportException(_msg);
  @override
  Future<String> send(String command, {Duration timeout = const Duration(seconds: 5)}) async =>
      throw TransportException(_msg);
  @override
  Future<void> close() async {}
}

class SerialTransport extends _Unavailable {
  SerialTransport(this.portName, {this.baudRate = 38400});
  final String portName;
  final int baudRate;
}

class KklTransport extends _Unavailable {
  KklTransport(this.portName);
  final String portName;
}
