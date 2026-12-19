import 'dtc_database.dart';
import 'history.dart';
import 'maintenance.dart';
import 'pdf_report.dart';
import 'vehicle.dart';

/// Contenu du mail récapitulatif d'une intervention.
class JobEmail {
  JobEmail(this.subject, this.body);
  final String subject;
  final String body;

  /// Lien mailto qui ouvre la messagerie avec le mail prérempli.
  Uri mailto(String to) => Uri.parse(
      'mailto:${Uri.encodeComponent(to.trim())}?subject=${Uri.encodeComponent(subject)}&body=${Uri.encodeComponent(body)}');
}

String _d(DateTime d) {
  String two(int n) => n.toString().padLeft(2, '0');
  return '${two(d.day)}/${two(d.month)}/${d.year}';
}

JobEmail buildJobEmail(Job job, Vehicle v, {List<HistoryEntry> history = const [], List<PlanItem> plan = const []}) {
  final db = DtcDatabase.instance;
  final b = StringBuffer();
  b.writeln('Bonjour,');
  b.writeln();
  b.writeln('Voici le récapitulatif de l\'intervention réalisée le ${_d(job.date)}${job.km != null ? ' à ${job.km} km' : ''}.');
  b.writeln();
  b.writeln('INTERVENTION');
  b.writeln(job.title);
  if (job.dtcCodes.isNotEmpty) {
    b.writeln();
    b.writeln('CODES DÉFAUT CONCERNÉS');
    for (final c in job.dtcCodes) {
      final info = db.lookup(c);
      b.writeln('- $c : ${info.title}');
      b.writeln('  ${info.phrase}');
      // Données figées enregistrées pour ce code, si on les a.
      for (final e in history) {
        if (e.vehicleKey == HistoryEntry.keyFor(v) && e.freezeDtc == c && e.freezeFrame.isNotEmpty) {
          b.writeln('  Données au moment du défaut (${_d(e.date)}) : '
              '${e.freezeFrame.entries.map((f) => '${f.key} ${f.value}').join(', ')}');
          break;
        }
      }
    }
  }
  final planNames = [
    for (final id in job.planItemIds)
      for (final p in plan)
        if (p.id == id) p.name,
  ];
  if (planNames.isNotEmpty) {
    b.writeln();
    b.writeln('ENTRETIEN EFFECTUÉ');
    for (final n in planNames) {
      b.writeln('- $n');
    }
  }
  if (job.partsReplaced.isNotEmpty) {
    b.writeln();
    b.writeln('PIÈCES REMPLACÉES');
    for (final p in job.partsReplaced) {
      b.writeln('- $p');
    }
  }
  if (job.cost != null) {
    b.writeln();
    b.writeln('Coût : ${job.cost!.toStringAsFixed(2).replaceAll('.', ',')} €');
  }
  if (job.notes.trim().isNotEmpty) {
    b.writeln();
    b.writeln('REMARQUES');
    b.writeln(job.notes.trim());
  }
  b.writeln();
  b.writeln('VÉHICULE');
  b.writeln(v.detailsText);
  b.writeln();
  b.writeln('Généré par Auto dIAg.');
  final subject = 'Intervention ${v.label}${v.plate.isNotEmpty ? ' (${v.plate})' : ''} – ${job.title} – ${_d(job.date)}';
  return JobEmail(subject, b.toString());
}

/// Construit le PDF d'une intervention (même contenu que le mail).
Future<List<int>> buildJobPdf(JobEmail mail) => buildTextPdf(mail.subject, mail.body);
