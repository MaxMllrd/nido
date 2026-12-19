import '../core/elm327.dart';
import '../core/mode06.dart';
import '../core/pids.dart';
import '../data/health.dart';
import '../data/dtc_database.dart';
import '../data/history.dart';
import '../data/maintenance.dart';
import '../data/vehicle.dart';

/// Construit les instructions de l'assistant avec tout ce qu'on sait du
/// véhicule sélectionné : fiche, codes lus, données figées, historique,
/// entretien et valeurs en direct.
String buildSystemPrompt({
  required Vehicle? vehicle,
  ScanResult? scan,
  List<CodeTrack> tracks = const [],
  List<DueItem> due = const [],
  List<Job> jobs = const [],
  Map<int, double> liveValues = const {},
  Map<int, List<double>> liveHistory = const {},
  List<MonitorTest> monitorTests = const [],
}) {
  final db = DtcDatabase.instance;
  final b = StringBuffer()
    ..writeln('Tu es un mécanicien automobile expert et pédagogue. Tu réponds toujours en français, '
        'simplement, comme à un particulier bricoleur. Tu connais les codes défaut OBD-II (P, C, B, U), '
        'leurs causes fréquentes selon les marques, les pannes connues de chaque moteur, et l\'entretien. '
        'Pour un code défaut : explique ce qu\'il signifie, les causes de la plus probable à la moins probable '
        'pour CE véhicule, puis un second ordre « par où commencer » qui tient compte aussi de la pénibilité '
        '(accès, risque de casse, outillage : par exemple les bougies de préchauffage grippées) et du prix, '
        'si on peut rouler ou non, et les pièces à prévoir. Si tu n\'es pas sûr, dis-le. '
        'Rappelle les règles de sécurité quand c\'est utile (freins, airbag, carburant, haute tension). '
        'Ne propose jamais de supprimer ou contourner un système antipollution (FAP, EGR, AdBlue), '
        'c\'est interdit sur route.');
  b.writeln();
  if (vehicle == null || vehicle.isEmpty) {
    b.writeln('Véhicule : non renseigné. Demande la marque, le modèle et la motorisation si c\'est utile.');
  } else {
    b.writeln('VÉHICULE CONCERNÉ');
    b.writeln(vehicle.detailsText);
    if (vehicle.notes.trim().isNotEmpty) b.writeln('Notes du propriétaire : ${vehicle.notes.trim()}');
  }
  if (scan != null) {
    b.writeln();
    b.writeln('DERNIÈRE LECTURE DES CODES');
    if (scan.mil != null) b.writeln('Voyant moteur : ${scan.mil!.milOn ? 'allumé' : 'éteint'}');
    if (scan.dtcs.isEmpty) b.writeln('Aucun code défaut.');
    for (final d in scan.dtcs) {
      final info = db.lookup(d.code);
      b.writeln('- ${d.code} (${d.status.label}, ${d.ecu}) : ${info.title}');
    }
    final ff = scan.freezeFrame;
    if (ff != null && ff.values.isNotEmpty) {
      b.writeln('Données figées${ff.dtc != null ? ' du ${ff.dtc}' : ''} : '
          '${ff.values.entries.where((e) => pidById[e.key] != null).map((e) => '${pidById[e.key]!.label} ${pidById[e.key]!.format(e.value)}').join(', ')}');
    }
    if (scan.kmSinceClear != null) b.writeln('Km depuis le dernier effacement : ${scan.kmSinceClear}');
  }
  if (tracks.isNotEmpty) {
    b.writeln();
    b.writeln('HISTORIQUE DES CODES DE CE VÉHICULE');
    for (final t in tracks.take(15)) {
      b.writeln('- ${t.code} : ${t.state.label}, vu ${t.timesSeen} fois'
          '${t.clearedOn.isNotEmpty ? ', effacé ${t.clearedOn.length} fois' : ''}'
          '${t.timesReturned > 0 ? ', revenu ${t.timesReturned} fois après effacement' : ''}');
    }
  }
  final late = due.where((d) => d.state == DueState.overdue || d.state == DueState.soon).toList();
  if (late.isNotEmpty) {
    b.writeln();
    b.writeln('ENTRETIEN À PRÉVOIR');
    for (final d in late) {
      b.writeln('- ${d.item.name} (${d.state.label})');
    }
  }
  final doneJobs = jobs.where((j) => j.done).take(10).toList();
  if (doneJobs.isNotEmpty) {
    b.writeln();
    b.writeln('INTERVENTIONS DÉJÀ FAITES');
    for (final j in doneJobs) {
      b.writeln('- ${j.date.day}/${j.date.month}/${j.date.year}${j.km != null ? ' à ${j.km} km' : ''} : ${j.title}'
          '${j.partsReplaced.isNotEmpty ? ' (pièces : ${j.partsReplaced.join(', ')})' : ''}');
    }
  }
  if (liveValues.isNotEmpty) {
    b.writeln();
    b.writeln('VALEURS EN DIRECT (mesurées au moment de la question)');
    b.writeln(liveValues.entries
        .where((e) => pidById[e.key] != null)
        .map((e) => '${pidById[e.key]!.label} ${pidById[e.key]!.format(e.value)}')
        .join(', '));
    if (vehicle != null) {
      final checks = evaluateLive(liveValues, vehicle, history: liveHistory);
      if (checks.isNotEmpty) {
        b.writeln();
        b.writeln('COMPARAISON AUX VALEURS NORMALES (repères généraux)');
        b.writeln(healthSummaryText(checks));
      }
    }
    b.writeln('Quand la question porte sur un symptôme (broute, fume, consomme, manque de puissance…), '
        'appuie-toi sur ces valeurs : cite celles qui sont anormales ou normales et ce qu\'elles indiquent. '
        'Si une mesure moteur chaud ou en roulant serait plus parlante, dis-le.');
  }
  if (monitorTests.isNotEmpty) {
    b.writeln();
    b.writeln('AUTOTESTS EMBARQUÉS (service 06)');
    for (final t in monitorTests) {
      b.writeln('- ${t.monitorName}, ${t.testName} : ${t.fmt(t.value)} (limites ${t.fmt(t.min)} à ${t.fmt(t.max)}) '
          '${!t.passed ? 'HORS LIMITE' : t.margin < 15 ? 'proche de la limite' : 'correct'}');
    }
  }
  return b.toString();
}
