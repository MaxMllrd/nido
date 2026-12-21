import 'storage.dart';
import 'vehicle.dart';

/// Une opération d'entretien périodique.
class PlanItem {
  PlanItem({
    required this.id,
    required this.name,
    this.intervalKm,
    this.intervalMonths,
    this.fuel = '',
    this.parts = const [],
  });

  final String id;
  String name;
  int? intervalKm;
  int? intervalMonths;

  /// '' = toutes énergies, sinon 'Essence' ou 'Diesel'.
  final String fuel;
  final List<String> parts;

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'intervalKm': intervalKm,
        'intervalMonths': intervalMonths,
        'fuel': fuel,
        'parts': parts,
      };

  factory PlanItem.fromJson(Map<String, dynamic> j) => PlanItem(
        id: j['id'] as String,
        name: j['name'] as String? ?? '',
        intervalKm: (j['intervalKm'] as num?)?.toInt(),
        intervalMonths: (j['intervalMonths'] as num?)?.toInt(),
        fuel: j['fuel'] as String? ?? '',
        parts: [for (final p in (j['parts'] as List? ?? const [])) '$p'],
      );
}

/// Plan d'entretien indicatif. Les intervalles réels dépendent du
/// constructeur et du moteur : à adapter selon le carnet d'entretien.
List<PlanItem> defaultPlan() => [
      PlanItem(id: 'vidange', name: 'Vidange huile moteur + filtre à huile', intervalKm: 15000, intervalMonths: 12, parts: ['Huile moteur', 'Filtre à huile', 'Joint de bouchon de vidange']),
      PlanItem(id: 'filtre_air', name: 'Filtre à air', intervalKm: 30000, intervalMonths: 24, parts: ['Filtre à air']),
      PlanItem(id: 'filtre_habitacle', name: 'Filtre d\'habitacle', intervalKm: 15000, intervalMonths: 12, parts: ['Filtre d\'habitacle']),
      PlanItem(id: 'filtre_gazole', name: 'Filtre à gazole', intervalKm: 40000, intervalMonths: 24, fuel: 'Diesel', parts: ['Filtre à gazole']),
      PlanItem(id: 'filtre_essence', name: 'Filtre à essence (si accessible)', intervalKm: 60000, intervalMonths: 48, fuel: 'Essence', parts: ['Filtre à essence']),
      PlanItem(id: 'bougies', name: 'Bougies d\'allumage', intervalKm: 60000, intervalMonths: 48, fuel: 'Essence', parts: ['Bougies d\'allumage']),
      PlanItem(id: 'distribution', name: 'Kit de distribution + pompe à eau', intervalKm: 120000, intervalMonths: 72, parts: ['Kit de distribution', 'Pompe à eau']),
      PlanItem(id: 'accessoires', name: 'Courroie d\'accessoires', intervalKm: 80000, intervalMonths: 60, parts: ['Courroie d\'accessoires', 'Galet tendeur']),
      PlanItem(id: 'liquide_frein', name: 'Purge du liquide de frein', intervalMonths: 24, parts: ['Liquide de frein DOT 4']),
      PlanItem(id: 'liquide_refroidissement', name: 'Liquide de refroidissement', intervalKm: 100000, intervalMonths: 48, parts: ['Liquide de refroidissement']),
      PlanItem(id: 'plaquettes', name: 'Contrôle plaquettes et disques', intervalKm: 20000, intervalMonths: 12, parts: ['Plaquettes de frein', 'Disques de frein']),
      PlanItem(id: 'pneus', name: 'Contrôle des pneus (usure, pression)', intervalKm: 10000, intervalMonths: 6, parts: ['Pneus']),
      PlanItem(id: 'boite', name: 'Vidange de boîte de vitesses', intervalKm: 60000, intervalMonths: 60, parts: ['Huile de boîte']),
      PlanItem(id: 'clim', name: 'Entretien climatisation', intervalMonths: 24, parts: ['Recharge de clim', 'Filtre d\'habitacle']),
      PlanItem(id: 'batterie', name: 'Contrôle de la batterie', intervalMonths: 12, parts: ['Batterie']),
      PlanItem(id: 'adblue', name: 'Plein d\'AdBlue (si équipé)', intervalKm: 10000, fuel: 'Diesel', parts: ['AdBlue']),
      PlanItem(id: 'ct', name: 'Contrôle technique', intervalMonths: 24),
    ];

/// Plan d'entretien indicatif d'une moto : vidanges plus rapprochées, chaîne,
/// jeu aux soupapes, fourche. À adapter selon le carnet d'entretien.
List<PlanItem> defaultMotoPlan() => [
      PlanItem(id: 'vidange', name: 'Vidange huile moteur + filtre à huile', intervalKm: 6000, intervalMonths: 12, parts: ['Huile moteur moto 4T', 'Filtre à huile', 'Joint de bouchon de vidange']),
      PlanItem(id: 'chaine', name: 'Nettoyage, graissage et tension de la chaîne', intervalKm: 1000, intervalMonths: 1, parts: ['Graisse chaîne', 'Nettoyant chaîne']),
      PlanItem(id: 'kit_chaine', name: 'Kit chaîne (chaîne, pignon, couronne)', intervalKm: 25000, intervalMonths: 60, parts: ['Kit chaîne']),
      PlanItem(id: 'filtre_air', name: 'Filtre à air', intervalKm: 12000, intervalMonths: 24, parts: ['Filtre à air']),
      PlanItem(id: 'bougies', name: 'Bougies d\'allumage', intervalKm: 12000, intervalMonths: 24, fuel: 'Essence', parts: ['Bougies d\'allumage']),
      PlanItem(id: 'soupapes', name: 'Contrôle du jeu aux soupapes', intervalKm: 24000, intervalMonths: 48, parts: ['Joint de couvre-culasse']),
      PlanItem(id: 'liquide_frein', name: 'Purge du liquide de frein (et d\'embrayage si hydraulique)', intervalMonths: 24, parts: ['Liquide de frein DOT 4']),
      PlanItem(id: 'liquide_refroidissement', name: 'Liquide de refroidissement (moteur à eau)', intervalKm: 24000, intervalMonths: 36, parts: ['Liquide de refroidissement']),
      PlanItem(id: 'plaquettes', name: 'Contrôle plaquettes et disques', intervalKm: 6000, intervalMonths: 12, parts: ['Plaquettes de frein', 'Disques de frein']),
      PlanItem(id: 'pneus', name: 'Contrôle des pneus (usure, pression)', intervalKm: 1000, intervalMonths: 1, parts: ['Pneus']),
      PlanItem(id: 'fourche', name: 'Vidange de fourche et joints spi', intervalKm: 30000, intervalMonths: 36, parts: ['Huile de fourche', 'Joints spi de fourche']),
      PlanItem(id: 'batterie', name: 'Contrôle de la batterie (chargeur d\'entretien l\'hiver)', intervalMonths: 12, parts: ['Batterie']),
      PlanItem(id: 'ct', name: 'Contrôle technique (1er à 5 ans, puis tous les 3 ans)', intervalMonths: 36),
    ];

/// Une intervention : prévue ou réalisée.
class Job {
  Job({
    String? id,
    required this.vehicleId,
    required this.title,
    DateTime? date,
    this.km,
    this.done = false,
    this.dtcCodes = const [],
    this.partsReplaced = const [],
    this.planItemIds = const [],
    this.cost,
    this.notes = '',
  })  : id = id ?? DateTime.now().microsecondsSinceEpoch.toRadixString(36),
        date = date ?? DateTime.now();

  final String id;
  final String vehicleId;
  String title;
  DateTime date;
  int? km;
  bool done;
  List<String> dtcCodes;
  List<String> partsReplaced;
  List<String> planItemIds;
  double? cost;
  String notes;

  Map<String, dynamic> toJson() => {
        'id': id,
        'vehicleId': vehicleId,
        'title': title,
        'date': date.toIso8601String(),
        'km': km,
        'done': done,
        'dtcCodes': dtcCodes,
        'partsReplaced': partsReplaced,
        'planItemIds': planItemIds,
        'cost': cost,
        'notes': notes,
      };

  factory Job.fromJson(Map<String, dynamic> j) => Job(
        id: j['id'] as String?,
        vehicleId: j['vehicleId'] as String? ?? '',
        title: j['title'] as String? ?? '',
        date: DateTime.tryParse(j['date'] as String? ?? '') ?? DateTime.now(),
        km: (j['km'] as num?)?.toInt(),
        done: j['done'] as bool? ?? false,
        dtcCodes: [for (final x in (j['dtcCodes'] as List? ?? const [])) '$x'],
        partsReplaced: [for (final x in (j['partsReplaced'] as List? ?? const [])) '$x'],
        planItemIds: [for (final x in (j['planItemIds'] as List? ?? const [])) '$x'],
        cost: (j['cost'] as num?)?.toDouble(),
        notes: j['notes'] as String? ?? '',
      );
}

enum DueState {
  overdue('En retard'),
  soon('Bientôt'),
  ok('À jour'),
  unknown('À renseigner');

  const DueState(this.label);
  final String label;
}

/// Échéance d'une opération du plan pour un véhicule.
class DueItem {
  DueItem(this.item, this.state, {this.dueKm, this.dueDate, this.lastDone, this.lastKm, this.currentKm, this.today});
  final PlanItem item;
  final DueState state;
  final int? dueKm;
  final DateTime? dueDate;
  final DateTime? lastDone;
  final int? lastKm;
  final int? currentKm;
  final DateTime? today;

  /// Km parcourus depuis la dernière fois (ex. 5 000 si faite à 150 000 et
  /// qu'on est à 155 000).
  int? get kmSince => lastKm != null && currentKm != null && currentKm! >= lastKm! ? currentKm! - lastKm! : null;

  /// Km restants avant l'échéance (négatif = dépassée).
  int? get kmLeft => dueKm != null && currentKm != null ? dueKm! - currentKm! : null;

  /// Mois écoulés depuis la dernière fois.
  int? get monthsSince {
    if (lastDone == null) return null;
    final t = today ?? DateTime.now();
    final m = (t.year - lastDone!.year) * 12 + t.month - lastDone!.month - (t.day < lastDone!.day ? 1 : 0);
    return m < 0 ? 0 : m;
  }

  /// Part de l'intervalle déjà consommée (0 = juste fait, 1 = à faire).
  double? get progress {
    final parts = <double>[];
    if (kmSince != null && item.intervalKm != null && item.intervalKm! > 0) parts.add(kmSince! / item.intervalKm!);
    if (monthsSince != null && item.intervalMonths != null && item.intervalMonths! > 0) parts.add(monthsSince! / item.intervalMonths!);
    if (parts.isEmpty) return null;
    return parts.reduce((a, b) => a > b ? a : b);
  }
}

/// « 155000 » → « 155 000 ».
String fmtKm(int km) {
  final neg = km < 0;
  final s = km.abs().toString();
  final b = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) b.write('\u202f');
    b.write(s[i]);
  }
  return '${neg ? '-' : ''}$b';
}

/// Phrase lisible pour une échéance : « Faite il y a 5 000 km (à 150 000 km,
/// le 12/03/2025) · prochaine dans 10 000 km ».
String dueSummary(DueItem d) {
  String date(DateTime x) => '${x.day.toString().padLeft(2, '0')}/${x.month.toString().padLeft(2, '0')}/${x.year}';
  final out = <String>[];
  if (d.lastDone == null) {
    out.add('Jamais enregistrée : clique sur « Fait » pour indiquer quand elle a été faite');
  } else {
    final since = [
      if (d.kmSince != null) 'il y a ${fmtKm(d.kmSince!)} km',
      if (d.monthsSince != null) d.monthsSince! < 1 ? 'ce mois-ci' : 'il y a ${d.monthsSince} mois',
    ];
    final where = [
      if (d.lastKm != null) 'à ${fmtKm(d.lastKm!)} km',
      'le ${date(d.lastDone!)}',
    ];
    out.add('Faite ${since.isEmpty ? '' : '${since.join(', ')} '}(${where.join(', ')})');
  }
  final next = <String>[];
  if (d.kmLeft != null) {
    next.add(d.kmLeft! < 0 ? 'dépassée de ${fmtKm(-d.kmLeft!)} km' : 'prochaine dans ${fmtKm(d.kmLeft!)} km (à ${fmtKm(d.dueKm!)} km)');
  } else if (d.dueKm != null) {
    next.add('prochaine à ${fmtKm(d.dueKm!)} km');
  }
  if (d.dueDate != null) {
    final passed = d.dueDate!.isBefore(d.today ?? DateTime.now());
    next.add(passed ? 'échéance du ${date(d.dueDate!)} passée' : 'avant le ${date(d.dueDate!)}');
  }
  if (next.isNotEmpty) out.add(next.join(' ou '));
  return out.join(' · ');
}

DateTime? parseFrenchDate(String s) {
  final m = RegExp(r'^(\d{1,2})/(\d{1,2})/(\d{4})$').firstMatch(s.trim());
  if (m != null) return DateTime(int.parse(m[3]!), int.parse(m[2]!), int.parse(m[1]!));
  final y = int.tryParse(s.trim());
  if (y != null && y > 1950 && y < 2100) return DateTime(y);
  return null;
}

DateTime _addMonths(DateTime d, int months) => DateTime(d.year, d.month + months, d.day);

/// Calcule les échéances. Sans entretien enregistré, on part de la mise en
/// circulation (0 km). [now] est passé pour les tests.
List<DueItem> computeDue(Vehicle v, List<PlanItem> plan, List<Job> jobs, {DateTime? now}) {
  final today = now ?? DateTime.now();
  final origin = parseFrenchDate(v.firstRegistration) ?? parseFrenchDate(v.year);
  final out = <DueItem>[];
  for (final item in plan) {
    if (item.fuel.isNotEmpty && v.fuel.isNotEmpty && !v.fuel.startsWith(item.fuel)) continue;
    final done = jobs
        .where((j) => j.vehicleId == v.id && j.done && j.planItemIds.contains(item.id))
        .toList()
      ..sort((a, b) => b.date.compareTo(a.date));
    final last = done.isEmpty ? null : done.first;
    final baseKm = last?.km ?? (last == null ? 0 : null);
    final baseDate = last?.date ?? origin;
    final dueKm = item.intervalKm != null && baseKm != null ? baseKm + item.intervalKm! : null;
    final dueDate = item.intervalMonths != null && baseDate != null ? _addMonths(baseDate, item.intervalMonths!) : null;

    var state = DueState.unknown;
    final states = <DueState>[];
    if (dueKm != null && v.mileage != null) {
      final left = dueKm - v.mileage!;
      // « Bientôt » : 1 500 km, ou un cinquième de l'intervalle s'il est court (chaîne de moto).
      final soonKm = item.intervalKm! < 7500 ? item.intervalKm! ~/ 5 : 1500;
      states.add(left < 0 ? DueState.overdue : (left <= soonKm ? DueState.soon : DueState.ok));
    }
    if (dueDate != null) {
      final left = dueDate.difference(today).inDays;
      final soonDays = item.intervalMonths! < 6 ? item.intervalMonths! * 6 : 31;
      states.add(left < 0 ? DueState.overdue : (left <= soonDays ? DueState.soon : DueState.ok));
    }
    if (states.contains(DueState.overdue)) {
      state = DueState.overdue;
    } else if (states.contains(DueState.soon)) {
      state = DueState.soon;
    } else if (states.isNotEmpty) {
      state = DueState.ok;
    }
    out.add(DueItem(item, state, dueKm: dueKm, dueDate: dueDate, lastDone: last?.date, lastKm: last?.km, currentKm: v.mileage, today: today));
  }
  const order = [DueState.overdue, DueState.soon, DueState.unknown, DueState.ok];
  out.sort((a, b) => order.indexOf(a.state).compareTo(order.indexOf(b.state)));
  return out;
}

/// Plans personnalisés par véhicule et interventions, dans maintenance.json.
class MaintenanceStore {
  static const fileName = 'maintenance.json';

  final Map<String, List<PlanItem>> plans = {};
  List<Job> jobs = [];

  List<PlanItem> planFor(String vehicleId, {bool moto = false}) => plans[vehicleId] ?? (moto ? defaultMotoPlan() : defaultPlan());

  List<Job> jobsFor(String vehicleId) =>
      jobs.where((j) => j.vehicleId == vehicleId).toList()..sort((a, b) => b.date.compareTo(a.date));

  Future<void> load() async {
    final data = await AppStorage.readJson(fileName);
    if (data is! Map) return;
    plans.clear();
    final p = data['plans'] as Map? ?? const {};
    p.forEach((k, v) {
      plans['$k'] = [for (final x in v as List) PlanItem.fromJson(x as Map<String, dynamic>)];
    });
    jobs = [for (final x in (data['jobs'] as List? ?? const [])) Job.fromJson(x as Map<String, dynamic>)];
  }

  Future<void> save() async {
    try {
      await AppStorage.writeJson(fileName, {
        'plans': {for (final e in plans.entries) e.key: [for (final i in e.value) i.toJson()]},
        'jobs': [for (final j in jobs) j.toJson()],
      });
    } catch (_) {}
  }

  Future<void> savePlan(String vehicleId, List<PlanItem> plan) async {
    plans[vehicleId] = plan;
    await save();
  }

  Future<void> upsertJob(Job j) async {
    final i = jobs.indexWhere((x) => x.id == j.id);
    if (i >= 0) {
      jobs[i] = j;
    } else {
      jobs.add(j);
    }
    await save();
  }

  Future<void> removeJob(String id) async {
    jobs.removeWhere((j) => j.id == id);
    await save();
  }
}
