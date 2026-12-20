import 'mode06.dart';
import 'uds.dart';
import 'obd_parser.dart';
import 'pids.dart';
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

/// Valeurs enregistrées par le calculateur au moment d'un défaut.
class FreezeFrame {
  FreezeFrame(this.dtc, this.values);
  final String? dtc;
  final Map<int, double> values;
}

class ScanResult {
  ScanResult(this.dtcs, this.mil, this.warnings,
      {this.freezeFrame, this.kmWithMil, this.kmSinceClear, this.battery, this.odometer});
  final List<DtcReading> dtcs;
  final MilStatus? mil;
  final List<String> warnings;
  final FreezeFrame? freezeFrame;

  /// Distance parcourue voyant allumé (PID 21), si disponible.
  final int? kmWithMil;

  /// Distance depuis le dernier effacement des codes (PID 31), si disponible.
  final int? kmSinceClear;

  /// Tension batterie lue par l'adaptateur.
  final String? battery;

  /// Compteur kilométrique (PID A6, véhicules récents seulement).
  final int? odometer;
}

/// PIDs demandés dans les données figées.
const freezeFramePids = [0x04, 0x05, 0x06, 0x07, 0x0B, 0x0C, 0x0D, 0x0F, 0x10, 0x11, 0x0E, 0x42];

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
    FreezeFrame? ff;
    if (all.isNotEmpty) {
      try {
        ff = await readFreezeFrame();
      } on ObdException catch (e) {
        warnings.add('Données figées : ${e.message}');
      } on TransportException catch (e) {
        warnings.add('Données figées : ${e.message}');
      }
    }
    int? kmMil, kmClear, odo;
    String? battery;
    try {
      final km = await readPids(const [0x21]);
      kmMil = km[0x21]?.round();
      final km2 = await readPids(const [0x31]);
      kmClear = km2[0x31]?.round();
    } catch (_) {}
    try {
      final o = await readPids(const [0xA6]);
      odo = o[0xA6]?.round();
    } catch (_) {}
    try {
      battery = await batteryVoltage();
    } catch (_) {}
    return ScanResult(all, mil, warnings,
        freezeFrame: ff, kmWithMil: kmMil, kmSinceClear: kmClear, battery: battery, odometer: odo);
  }

  /// Lit les données figées (trame 0) : valeurs du moteur au moment du défaut.
  Future<FreezeFrame?> readFreezeFrame() async {
    String? dtc;
    final head = await _request('020200');
    if (head == null) return null;
    for (final m in _engineMessages(head)) {
      if (m.length >= 5 && m[0] == 0x42 && m[1] == 0x02) {
        if (m[3] == 0 && m[4] == 0) return null; // aucune donnée figée
        dtc = decodeDtc(m[3], m[4]);
      }
    }
    final values = <int, double>{};
    for (final pid in freezeFramePids) {
      final hex = pid.toRadixString(16).padLeft(2, '0').toUpperCase();
      final msgs = await _request('02${hex}00', timeout: const Duration(seconds: 3));
      if (msgs == null) continue;
      for (final m in _engineMessages(msgs)) {
        final conv = freezeFrameToMode01(m);
        if (conv != null) values.addAll(decodeMode01(conv));
      }
    }
    return FreezeFrame(dtc, values);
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

  /// Type de carburant (PID 01 51), ou null si non fourni.
  Future<int?> readFuelType() async {
    try {
      final msgs = await _request('0151');
      if (msgs == null) return null;
      for (final m in _engineMessages(msgs)) {
        if (m.length >= 3 && m[0] == 0x41 && m[1] == 0x51) return m[2];
      }
    } on ObdException {
      return null;
    }
    return null;
  }

  /// Lit un identifiant UDS (service 22) d'un calculateur en texte, ou null.
  Future<String?> readUdsText(UdsModule m, String did) async {
    try {
      await _target(m);
      final r = await _uds(m, '22$did');
      if (r == null || r[0] != 0x62 || r.length <= 3) return null;
      final t = _ascii(r.sublist(3));
      return t.isEmpty ? null : t;
    } on ObdException {
      return null;
    }
  }

  /// Liste des paramètres en direct que le moteur sait fournir.
  Future<Set<int>> supportedPids() async {
    final bitmaps = <int, List<int>>{};
    for (var base = 0x00; base <= 0xC0; base += 0x20) {
      final hex = base.toRadixString(16).padLeft(2, '0').toUpperCase();
      final msgs = await _request('01$hex');
      if (msgs == null) break;
      final m = _engineMessages(msgs).firstWhere(
          (m) => m.length >= 6 && m[0] == 0x41 && m[1] == base,
          orElse: () => const []);
      if (m.isEmpty) break;
      bitmaps[base] = m.sublist(2, 6);
      // Le dernier bit indique si la plage suivante existe.
      if (m[5] & 0x01 == 0) break;
    }
    return decodeSupportedPids(bitmaps);
  }

  /// Messages du calculateur moteur en priorité (7E8 / 10), sinon tous.
  /// Autotests embarqués (service 06). Réservé au réseau CAN : renvoie une
  /// liste vide sur les protocoles plus anciens.
  Future<List<MonitorTest>> readMonitorTests() async {
    if (family != ProtocolFamily.can11 && family != ProtocolFamily.can29) return [];
    final bitmaps = <int, List<int>>{};
    for (var base = 0x00; base <= 0xE0; base += 0x20) {
      final hex = base.toRadixString(16).padLeft(2, '0').toUpperCase();
      final msgs = await _request('06$hex');
      if (msgs == null) break;
      final m = _engineMessages(msgs).firstWhere((m) => m.length >= 6 && m[0] == 0x46 && m[1] == base, orElse: () => const []);
      if (m.isEmpty) break;
      bitmaps[base] = m.sublist(2, 6);
      if (m[5] & 0x01 == 0) break;
    }
    final out = <MonitorTest>[];
    for (final mid in decodeSupportedMids(bitmaps).toList()..sort()) {
      final hex = mid.toRadixString(16).padLeft(2, '0').toUpperCase();
      try {
        final msgs = await _request('06$hex');
        if (msgs == null) continue;
        for (final m in _engineMessages(msgs)) {
          out.addAll(parseMode06(m));
        }
      } on ObdException {
        continue;
      }
    }
    return out;
  }

  // ---------------------------------------------------------------------
  // Diagnostic constructeur (UDS sur CAN 11 bits)
  // ---------------------------------------------------------------------

  bool get canUds => family == ProtocolFamily.can11;

  Future<void> _target(UdsModule m) async {
    for (final c in ['ATSH${m.txHex}', 'ATCRA${m.rxHex}', 'ATFCSH${m.txHex}', 'ATFCSD300000', 'ATFCSM1', 'ATSTFF']) {
      final r = await _cmd(c);
      if (r.contains('?')) {
        throw ObdException('L\'adaptateur refuse la commande $c : c\'est probablement une copie d\'ELM327 trop limitée pour les autres calculateurs.');
      }
    }
  }

  /// Revient au dialogue OBD standard avec le moteur.
  Future<void> restoreObd() async {
    for (final c in ['ATCRA', 'ATFCSM0', 'ATSH7DF', 'ATST32']) {
      await _cmd(c);
    }
  }

  /// Envoie une requête UDS et renvoie la réponse du calculateur visé
  /// (null s'il ne répond pas). Gère « réponse en attente » (7F xx 78).
  Future<List<int>?> _uds(UdsModule m, String req) async {
    for (var attempt = 0; attempt < 3; attempt++) {
      final msgs = await _request(req, timeout: const Duration(seconds: 4));
      if (msgs == null) return null;
      final list = msgs[m.rxHex] ?? [for (final l in msgs.values) ...l];
      final resp = list.lastWhere((x) => x.isNotEmpty, orElse: () => const []);
      if (resp.length >= 3 && resp[0] == 0x7F && resp[2] == 0x78) {
        await Future<void>.delayed(const Duration(milliseconds: 300));
        continue;
      }
      return resp.isEmpty ? null : resp;
    }
    return null;
  }

  static String _ascii(List<int> b) => String.fromCharCodes(b.where((c) => c >= 0x20 && c < 0x7F)).trim();

  /// Interroge un calculateur : présence, référence, codes défaut.
  Future<ModuleScan> scanModule(UdsModule m) async {
    try {
      await _target(m);
      final id = await _uds(m, '22F187');
      if (id == null) return ModuleScan(m);
      final part = id[0] == 0x62 && id.length > 3 ? _ascii(id.sublist(3)) : null;
      final r = await _uds(m, '1902FF');
      if (r == null) return ModuleScan(m, present: true, partNumber: part, error: 'Pas de réponse à la lecture des codes.');
      if (r[0] == 0x7F) {
        return ModuleScan(m, present: true, partNumber: part, error: 'Lecture refusée par le calculateur (code ${r.length > 2 ? r[2].toRadixString(16) : '?'}).');
      }
      return ModuleScan(m, present: true, partNumber: part, dtcs: parseUdsDtcs(r));
    } on ObdException catch (e) {
      if (e.noData) return ModuleScan(m);
      rethrow;
    }
  }

  /// Fiche du calculateur : références et codage.
  Future<ModuleIdentity?> readIdentity(UdsModule m) async {
    try {
      await _target(m);
      Future<String?> text(String did) async {
        final r = await _uds(m, '22$did');
        if (r == null || r[0] != 0x62 || r.length <= 3) return null;
        final t = _ascii(r.sublist(3));
        return t.isEmpty ? null : t;
      }

      final part = await text('F187');
      if (part == null) return null;
      final coding = await _uds(m, '220600');
      return ModuleIdentity(
        m,
        partNumber: part,
        software: await text('F189'),
        hardware: await text('F191'),
        name: await text('F197'),
        coding: coding != null && coding[0] == 0x62 && coding.length > 3 ? coding.sublist(3) : null,
      );
    } on ObdException catch (e) {
      if (e.noData) return null;
      rethrow;
    }
  }

  /// Écrit le codage long d'un calculateur puis le relit pour vérifier.
  Future<CodingResult> writeCoding(UdsModule m, List<int> coding) async {
    await _target(m);
    final s = await _uds(m, '1003');
    if (s == null) return CodingResult.fail('Le calculateur ne répond pas.');
    final r = await _uds(m, '2E0600${hexOf(coding)}');
    if (r == null) return CodingResult.fail('Le calculateur n\'a pas répondu à l\'écriture.');
    if (r[0] == 0x7F) return CodingResult.fail('Écriture refusée : ${nrcText(r.length > 2 ? r[2] : 0)}.');
    if (r[0] != 0x6E) return CodingResult.fail('Réponse inattendue : ${hexOf(r)}.');
    final back = await _uds(m, '220600');
    final now = back != null && back[0] == 0x62 && back.length > 3 ? back.sublist(3) : null;
    if (now == null || hexOf(now) != hexOf(coding)) {
      return CodingResult.fail('Le calculateur a accepté l\'écriture mais relit ${now == null ? 'rien' : hexOf(now)} : vérifie le codage.');
    }
    return CodingResult.ok(now);
  }

  /// Nombre d'apparitions et kilométrage d'un code constructeur.
  Future<DtcDetails> readDtcDetails(UdsModule m, UdsDtc d) async {
    try {
      await _target(m);
      final dtc = hexOf([d.b1, d.b2, d.ftb]);
      final ext = await _uds(m, '1906${dtc}FF');
      final snap = await _uds(m, '1904${dtc}FF');
      if ((ext == null || ext[0] == 0x7F) && (snap == null || snap[0] == 0x7F)) {
        return DtcDetails(error: 'Ce calculateur ne donne pas de détails pour ce code.');
      }
      return DtcDetails(
        occurrences: ext == null ? null : parseOccurrences(ext),
        mileageKm: snap == null ? null : parseSnapshotMileage(snap),
        extendedRaw: ext == null || ext[0] == 0x7F ? '' : hexOf(ext),
        snapshotRaw: snap == null || snap[0] == 0x7F ? '' : hexOf(snap),
      );
    } on ObdException catch (e) {
      return DtcDetails(error: e.message);
    }
  }

  /// Lit une valeur brute d'un calculateur (identifiant de donnée sur 4 caractères).
  Future<({List<int>? data, String? error})> readDid(UdsModule m, String did) async {
    try {
      await _target(m);
      final r = await _uds(m, '22$did');
      if (r == null) return (data: null, error: 'Pas de réponse.');
      if (r[0] == 0x7F) return (data: null, error: nrcText(r.length > 2 ? r[2] : 0));
      return (data: r.length > 3 ? r.sublist(3) : <int>[], error: null);
    } on ObdException catch (e) {
      return (data: null, error: e.message);
    }
  }

  /// Efface les codes d'un calculateur. Renvoie un message d'erreur, ou null.
  Future<String?> clearModule(UdsModule m) async {
    await _target(m);
    var r = await _uds(m, '14FFFFFF');
    if (r != null && r[0] == 0x7F) {
      // Certains calculateurs exigent la session étendue.
      await _uds(m, '1003');
      r = await _uds(m, '14FFFFFF');
    }
    if (r == null) return 'Le calculateur n\'a pas répondu.';
    if (r[0] == 0x54) return null;
    if (r[0] == 0x7F && r.length > 2 && r[2] == 0x22) {
      return 'Effacement refusé : conditions non remplies (moteur tournant, défaut toujours présent ou données de collision).';
    }
    return 'Effacement refusé (réponse ${r.map((b) => b.toRadixString(16).padLeft(2, '0')).join(' ')}).';
  }

  List<List<int>> _engineMessages(EcuMessages msgs) {
    for (final k in ['7E8', '18DAF110', '10']) {
      if (msgs.containsKey(k)) return msgs[k]!;
    }
    return [for (final l in msgs.values) ...l];
  }

  /// Faux sur les adaptateurs (souvent des copies) qui ne gèrent pas les
  /// requêtes à plusieurs valeurs : on repasse alors à une valeur par requête.
  bool multiPidOk = true;

  /// Taille maximale d'un groupe de PIDs par requête : jusqu'à 6 en CAN,
  /// un seul sur les anciens protocoles.
  int get maxPidsPerRequest => family == ProtocolFamily.legacy || !multiPidOk ? 1 : 6;

  Future<Map<int, double>> _readGroup(List<int> group) async {
    final out = <int, double>{};
    final cmd = '01${group.map((p) => p.toRadixString(16).padLeft(2, '0').toUpperCase()).join()}';
    final raw = await transport.send(cmd, timeout: const Duration(seconds: 3));
    try {
      final msgs = parseResponse(raw, family);
      for (final m in _engineMessages(msgs)) {
        out.addAll(decodeMode01(m));
      }
    } on ObdException catch (e) {
      // « ? » : l'adaptateur ne comprend pas la requête groupée.
      if (!e.noData && group.length == 1) rethrow;
    }
    return out;
  }

  /// Lit plusieurs paramètres en direct, regroupés pour aller plus vite.
  /// Fonctionne sans journal pour ne pas ralentir la boucle.
  Future<Map<int, double>> readPids(List<int> pids) async {
    final out = <int, double>{};
    final n = maxPidsPerRequest;
    for (var i = 0; i < pids.length; i += n) {
      final group = pids.sublist(i, (i + n).clamp(0, pids.length));
      final got = await _readGroup(group);
      out.addAll(got);
      final missing = group.where((p) => !got.containsKey(p)).toList();
      if (group.length > 1 && missing.isNotEmpty) {
        // Vérifie une par une : si elles répondent seules, le groupage ne marche pas.
        var recovered = 0;
        for (final p in missing) {
          final single = await _readGroup([p]);
          if (single.isNotEmpty) recovered++;
          out.addAll(single);
        }
        if (recovered > 0) {
          multiPidOk = false;
          log?.call('— Requêtes groupées non gérées par l\'adaptateur : passage en mode une valeur à la fois');
        }
      }
    }
    return out;
  }

  Future<void> close() => transport.close();
}
