// Version en ligne (navigateur, iPhone, appli mère « Mes ateliers »).
//
// Un navigateur n'a pas accès aux ports série : seul le simulateur marche.
// Mais dans l'appli mère « Mes ateliers » sur ordinateur (dépôt dIAy, dossier
// appli-mere/), la page reçoit `window.__APPLI_MERE__.obd`, un pont natif vers
// les interfaces de diagnostic : ELM327 / STN en Bluetooth classique, USB,
// Wi‑Fi et Bluetooth BLE, câbles FORScan, et câbles KKL (ligne K). Le
// diagnostic marche alors comme dans le logiciel PC.
import 'dart:js_interop';
import 'dart:js_interop_unsafe';

import 'transport.dart';

class PortInfo {
  PortInfo(this.name, this.description, {required this.isBluetooth});
  final String name;
  final String description;
  final bool isBluetooth;

  String get label =>
      description.isEmpty || description == name ? name : '$name — $description';
}

const _msg = 'La version en ligne ne peut pas se brancher sur la voiture : '
    'ouvre Auto dIAg depuis l\'appli « Mes ateliers » sur ordinateur, ou fais le '
    'diagnostic depuis le logiciel du PC, il apparaîtra ici après la synchronisation.';

/// Le pont de l'appli mère, ou `null` dans un simple navigateur.
JSObject? get _obd {
  final mere = globalContext['__APPLI_MERE__'];
  if (mere.isUndefinedOrNull) return null;
  final obd = (mere as JSObject)['obd'];
  if (obd.isUndefinedOrNull) return null;
  return obd as JSObject;
}

/// Vrai quand la page tourne dans l'appli mère sur ordinateur.
bool get bridgeAvailable => _obd != null;

Future<JSAny?> _call(String method, List<JSAny?> args) async {
  final obd = _obd;
  if (obd == null) throw TransportException(_msg);
  try {
    return await obd.callMethodVarArgs<JSPromise<JSAny?>>(method.toJS, args).toDart;
  } catch (e) {
    // Le pont renvoie des messages d'erreur déjà rédigés en français.
    throw TransportException('$e'.replaceFirst(RegExp(r'^(Error|JavaScriptError): '), ''));
  }
}

String _str(JSObject o, String key) {
  final v = o[key];
  return v.isA<JSString>() ? (v as JSString).toDart : '';
}

List<PortInfo> _cache = const [];

/// Dernière liste connue (voir [listSerialPortsAsync]).
List<PortInfo> listSerialPorts() => _cache;

/// Interfaces vues par l'appli mère : ports série (Bluetooth classique, USB),
/// adresses Wi‑Fi habituelles et appareils Bluetooth BLE à proximité.
Future<List<PortInfo>> listSerialPortsAsync() async {
  if (!bridgeAvailable) return _cache = const [];
  final found = <PortInfo>[];
  Future<void> add(String method, List<JSAny?> args) async {
    try {
      final list = (await _call(method, args)) as JSArray<JSObject>;
      for (final o in list.toDart) {
        final description = _str(o, 'description');
        found.add(PortInfo(
          _str(o, 'adresse'),
          description,
          isBluetooth: _str(o, 'transport') == 'ble' || description.toLowerCase().contains('bluetooth'),
        ));
      }
    } on TransportException {
      // Bluetooth éteint, etc. : on garde le reste de la liste.
    }
  }

  await Future.wait([add('ports', []), add('chercherBle', [3.toJS])]);
  // Le port série d'abord, puis le BLE, puis les adresses Wi‑Fi.
  int rank(PortInfo p) => p.name.startsWith('wifi:') ? 2 : (p.name.startsWith('ble:') ? 1 : 0);
  found.sort((a, b) => rank(a).compareTo(rank(b)));
  return _cache = found;
}

/// Lien avec une interface à travers l'appli mère.
class _BridgeTransport implements Transport {
  _BridgeTransport(this.portName, this.mode, this.baudRate);
  final String portName;
  final String mode;
  final int baudRate;
  bool _open = false;

  @override
  bool get isOpen => _open;

  @override
  Future<void> open() async {
    final options = JSObject()..['mode'] = mode.toJS;
    if (baudRate > 0) options['vitesse'] = baudRate.toJS;
    await _call('ouvrir', [portName.toJS, options]);
    _open = true;
  }

  @override
  Future<String> send(String command, {Duration timeout = const Duration(seconds: 5)}) async {
    if (!_open) throw TransportException('Port non ouvert');
    final r = await _call('envoyer', [command.toJS, timeout.inMilliseconds.toJS]);
    // Même format que le port série du PC : lignes séparées par \r, sans l'invite.
    return (r as JSString).toDart.replaceAll('\n', '\r');
  }

  @override
  Future<void> close() async {
    if (!_open) return;
    _open = false;
    try {
      await _call('fermer', []);
    } on TransportException {
      // Déjà fermé.
    }
  }
}

/// ELM327 / STN (Bluetooth, USB, Wi‑Fi, BLE, câbles FORScan).
class SerialTransport extends _BridgeTransport {
  SerialTransport(String portName, {int baudRate = 38400}) : super(portName, 'elm', baudRate);
}

/// Câble KKL « VAG-COM 409.1 » : l'appli mère imite un ELM327 sur la ligne K.
class KklTransport extends _BridgeTransport {
  KklTransport(String portName) : super(portName, 'kkl', 0);
}
