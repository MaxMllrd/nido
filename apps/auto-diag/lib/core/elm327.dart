import 'obd_parser.dart';
import 'transport.dart';

/// Un code défaut lu dans un calculateur.
class DtcReading {
  DtcReading(this.code, this.ecu, this.status);
  final String code;
  final String ecu;
  final DtcStatus status;
}

enum DtcStatus {
  stored('Enregistré'),
  pending('En attente'),
  permanent('Permanent');

  const DtcStatus(this.label);
  final String label;
}

class ScanResult {
  ScanResult(this.dtcs, this.mil, this.warnings);
  final List<DtcReading> dtcs;
  final MilStatus? mil;
  final List<String> warnings;
}

/// Pilote d'un adaptateur ELM327 (ou compatible) au-dessus d'un [Transport].
class Elm327 {
  Elm327(this.transport, {this.log});

  final Transport transport;
  final void Function(String line)? log;

  String version = '';
  String protocolCode = '';
  ProtocolFamily family = ProtocolFamily.can11;

  String get protocolLabel => protocolName(protocolCode);

  Future<String> _cmd(String c, {Duration timeout = const Duration(seconds: 5)}) async {
    log?.call('→ $c');
    final r = await transport.send(c, timeout: timeout);
    log?.call('← ${r.replaceAll('\r', ' | ').trim()}');
    return r;
  }

  /// Initialise l'adaptateur et cherche le protocole du véhicule.
  Future<void> initialize() async {
    final reset = await _cmd('ATZ', timeout: const Duration(seconds: 4));
    final m = RegExp(r'ELM327\s*v?[\d.]+', caseSensitive: false).firstMatch(reset);
    version = m?.group(0) ?? reset.trim();
    for (final c in ['ATE0', 'ATL0', 'ATS1', 'ATH1', 'ATAT1', 'ATSP0']) {
      await _cmd(c);
    }
    // La première demande déclenche la recherche automatique du protocole.
    final probe = await _cmd('0100', timeout: const Duration(seconds: 15));
    throwIfElmError(probe);
    protocolCode = (await _cmd('ATDPN')).trim();
    family = protocolFamilyFromDpn(protocolCode);
  }

  /// Tension de la batterie lue par l'adaptateur (ex. « 12.4V »).
  Future<String> batteryVoltage() async => (await _cmd('ATRV')).trim();

  Future<EcuMessages?> _request(String c, {Duration timeout = const Duration(seconds: 8)}) async {
    final raw = await _cmd(c, timeout: timeout);
    try {
      return parseResponse(raw, family);
    } on ObdException catch (e) {
      if (e.noData) return null;
      rethrow;
    }
  }

  Future<MilStatus?> readMilStatus() async {
    final msgs = await _request('0101');
    return msgs == null ? null : extractMilStatus(msgs);
  }

  Future<List<DtcReading>> _readMode(String mode, int sid, DtcStatus status) async {
    final msgs = await _request(mode);
    if (msgs == null) return [];
    final byEcu = extractDtcs(msgs, sid, family);
    return [
      for (final e in byEcu.entries)
        for (final code in e.value) DtcReading(code, ecuName(e.key), status),
    ];
  }

  /// Lit les codes enregistrés, en attente et permanents.
  Future<ScanResult> scan() async {
    final warnings = <String>[];
    MilStatus? mil;
    try {
      mil = await readMilStatus();
    } on ObdException catch (e) {
      warnings.add('État du voyant : ${e.message}');
    }
    final all = <DtcReading>[];
    for (final (mode, sid, status) in [
      ('03', 0x43, DtcStatus.stored),
      ('07', 0x47, DtcStatus.pending),
      ('0A', 0x4A, DtcStatus.permanent),
    ]) {
      try {
        all.addAll(await _readMode(mode, sid, status));
      } on ObdException catch (e) {
        warnings.add('${status.label} : ${e.message}');
      }
    }
    return ScanResult(all, mil, warnings);
  }

  /// Efface les codes défaut et éteint le voyant (service 04).
  /// Les codes permanents ne s'effacent pas : ils disparaissent seuls
  /// une fois la réparation confirmée par le calculateur.
  Future<void> clearDtcs() async {
    final raw = await _cmd('04', timeout: const Duration(seconds: 10));
    final msgs = parseResponse(raw, family);
    final ok = msgs.values.any((l) => l.any((m) => m.isNotEmpty && m[0] == 0x44));
    if (!ok) {
      final refused = msgs.values
          .any((l) => l.any((m) => m.length >= 3 && m[0] == 0x7F && m[1] == 0x04));
      throw ObdException(refused
          ? 'Le véhicule a refusé l\'effacement (moteur tournant ? mets juste le contact).'
          : 'Réponse inattendue à l\'effacement.');
    }
  }

  /// Lit le numéro de châssis (VIN) dans le calculateur moteur, si disponible.
  Future<String?> readVin() async {
    final msgs = await _request('0902', timeout: const Duration(seconds: 10));
    return msgs == null ? null : extractVin(msgs, family);
  }

  Future<void> close() => transport.close();
}
