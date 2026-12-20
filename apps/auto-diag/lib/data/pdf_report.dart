import 'dart:io';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:path_provider/path_provider.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import 'download_io.dart' if (dart.library.js_interop) 'download_web.dart';
import 'dtc_database.dart';
import 'history.dart';

String formatDate(DateTime d) {
  String two(int n) => n.toString().padLeft(2, '0');
  return '${two(d.day)}/${two(d.month)}/${d.year} à ${two(d.hour)}h${two(d.minute)}';
}

/// Les polices PDF standard ne couvrent que le jeu Latin-1 étendu (WinAnsi) :
/// on remplace les quelques caractères hors de ce jeu.
String _safe(String s) => s
    .replaceAll('’', "'")
    .replaceAll('≈', '~')
    .replaceAll(RegExp('[\u2013\u2014]'), '-')
    .replaceAll('•', '-')
    .replaceAll('…', '...')
    .replaceAll(RegExp(r'[^\u0000-\u00FF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u2013\u2014\u2018-\u201E\u2022\u2026\u20AC]'), '');

/// Construit un rapport PDF pour un ou plusieurs diagnostics et renvoie le chemin du fichier.
Future<String> exportPdf(List<HistoryEntry> entries, {String? title}) async {
  final bytes = await buildPdf(entries, title: title);
  if (kIsWeb) return savePdf(bytes, 'rapport');
  final dir = await getApplicationDocumentsDirectory();
  final folder = Directory('${dir.path}${Platform.pathSeparator}AutoDiag');
  await folder.create(recursive: true);
  final now = DateTime.now();
  String two(int n) => n.toString().padLeft(2, '0');
  final file = File('${folder.path}${Platform.pathSeparator}rapport_${now.year}-${two(now.month)}-${two(now.day)}_${two(now.hour)}h${two(now.minute)}m${two(now.second)}.pdf');
  await file.writeAsBytes(bytes);
  return file.path;
}

/// Construit le contenu du rapport PDF.
Future<List<int>> buildPdf(List<HistoryEntry> entries, {String? title}) async {
  final db = DtcDatabase.instance;
  final doc = pw.Document(title: 'Rapport de diagnostic', author: 'Auto dIAg');
  final base = pw.Font.helvetica();
  final bold = pw.Font.helveticaBold();
  final theme = pw.ThemeData.withFont(base: base, bold: bold);

  doc.addPage(pw.MultiPage(
    theme: theme,
    pageFormat: PdfPageFormat.a4,
    margin: const pw.EdgeInsets.all(36),
    header: (ctx) => pw.Container(
      alignment: pw.Alignment.centerRight,
      child: pw.Text('Auto dIAg – Rapport de diagnostic', style: const pw.TextStyle(fontSize: 9, color: PdfColors.grey)),
    ),
    footer: (ctx) => pw.Container(
      alignment: pw.Alignment.centerRight,
      child: pw.Text('Page ${ctx.pageNumber} / ${ctx.pagesCount}', style: const pw.TextStyle(fontSize: 9, color: PdfColors.grey)),
    ),
    build: (ctx) => [
      pw.Text(_safe(title ?? 'Rapport de diagnostic'), style: pw.TextStyle(fontSize: 20, fontWeight: pw.FontWeight.bold)),
      pw.SizedBox(height: 12),
      if (buildCodeTracks(entries).isNotEmpty) ...[
        pw.Text('Suivi des codes', style: pw.TextStyle(fontSize: 14, fontWeight: pw.FontWeight.bold)),
        pw.SizedBox(height: 4),
        pw.TableHelper.fromTextArray(
          headers: ['Code', 'Situation', 'Dernier état', 'Vu la 1re fois', 'Vu la dernière fois', 'Lectures', 'Effacé le', 'Revenu'],
          data: [
            for (final t in buildCodeTracks(entries))
              [
                t.code,
                _safe(t.state.label),
                _safe(t.lastStatus),
                t.firstSeen == null ? '' : formatDate(t.firstSeen!),
                t.lastSeen == null ? '' : formatDate(t.lastSeen!),
                '${t.timesSeen}',
                t.clearedOn.isEmpty ? 'Non' : t.clearedOn.map(formatDate).join('\n'),
                t.timesReturned == 0 ? 'Non' : '${t.timesReturned} fois',
              ],
          ],
          cellStyle: const pw.TextStyle(fontSize: 8),
          headerStyle: pw.TextStyle(fontSize: 8, fontWeight: pw.FontWeight.bold),
        ),
        pw.SizedBox(height: 16),
        pw.Text('Détail des diagnostics', style: pw.TextStyle(fontSize: 14, fontWeight: pw.FontWeight.bold)),
        pw.SizedBox(height: 8),
      ],
      for (final e in entries) ...[
        pw.Container(
          padding: const pw.EdgeInsets.all(8),
          color: PdfColors.blue50,
          child: pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
            pw.Text(_safe('${e.cleared ? 'Effacement des codes' : 'Diagnostic'} du ${formatDate(e.date)}'),
                style: pw.TextStyle(fontWeight: pw.FontWeight.bold)),
            pw.Text(_safe('Véhicule : ${e.vehicleLabel}${e.vin.isNotEmpty ? ' – VIN ${e.vin}' : ''}')),
            pw.Text('Voyant moteur : ${e.milOn ? 'allumé' : 'éteint'}'),
            if (e.kmWithMil != null || e.kmSinceClear != null || (e.battery ?? '').isNotEmpty)
              pw.Text(_safe([
                if (e.kmWithMil != null) 'Km voyant allumé : ${e.kmWithMil}',
                if (e.kmSinceClear != null) 'Km depuis le dernier effacement : ${e.kmSinceClear}',
                if ((e.battery ?? '').isNotEmpty) 'Batterie : ${e.battery}',
              ].join(' · '))),
            if (e.cleared) pw.Text('Codes présents au moment de l\'effacement :'),
          ]),
        ),
        pw.SizedBox(height: 8),
        if (e.codes.isEmpty) pw.Text('Aucun code défaut.'),
        for (final c in e.codes) ...[
          pw.Text(_safe(db.lookup(c[0]).phrase), style: pw.TextStyle(fontWeight: pw.FontWeight.bold)),
          pw.Text(_safe('${c[0]} – ${db.lookup(c[0]).title}')),
          pw.Text(_safe('${c[1]} · ${c.length > 2 ? c[2] : ''}'), style: const pw.TextStyle(fontSize: 9, color: PdfColors.grey700)),
          if (db.lookup(c[0]).parts.isNotEmpty)
            pw.Text(_safe('Pièces à vérifier : ${db.lookup(c[0]).parts.join(', ')}'), style: const pw.TextStyle(fontSize: 10)),
          pw.SizedBox(height: 6),
        ],
        if (e.freezeFrame.isNotEmpty) ...[
          pw.SizedBox(height: 4),
          pw.Text(_safe('Données figées${e.freezeDtc != null ? ' (au moment du défaut ${e.freezeDtc})' : ''}'),
              style: pw.TextStyle(fontWeight: pw.FontWeight.bold)),
          pw.TableHelper.fromTextArray(
            headers: ['Paramètre', 'Valeur'],
            data: [for (final f in e.freezeFrame.entries) [_safe(f.key), _safe(f.value)]],
            cellStyle: const pw.TextStyle(fontSize: 9),
            headerStyle: pw.TextStyle(fontSize: 9, fontWeight: pw.FontWeight.bold),
          ),
        ],
        if (e.incompleteMonitors.isNotEmpty) ...[
          pw.SizedBox(height: 4),
          pw.Text(_safe('Tests antipollution non terminés : ${e.incompleteMonitors.join(', ')}')),
        ],
        pw.SizedBox(height: 16),
      ],
    ],
  ));

  return doc.save();
}

/// PDF simple : un titre et un texte (récapitulatif d'intervention).
Future<List<int>> buildTextPdf(String title, String body) async {
  final doc = pw.Document(title: title, author: 'Auto dIAg');
  final theme = pw.ThemeData.withFont(base: pw.Font.helvetica(), bold: pw.Font.helveticaBold());
  doc.addPage(pw.MultiPage(
    theme: theme,
    pageFormat: PdfPageFormat.a4,
    margin: const pw.EdgeInsets.all(36),
    build: (ctx) => [
      pw.Text(_safe(title), style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold)),
      pw.SizedBox(height: 12),
      for (final line in body.split('\n'))
        pw.Text(_safe(line),
            style: line.isNotEmpty && !line.contains(':') && line == line.toUpperCase() && line.trim().length > 3
                ? pw.TextStyle(fontWeight: pw.FontWeight.bold)
                : null),
    ],
  ));
  return doc.save();
}

/// Enregistre des octets PDF dans Documents\AutoDiag et renvoie le chemin.
/// Dans la version en ligne, le PDF est téléchargé et le chemin renvoyé est vide.
Future<String> savePdf(List<int> bytes, String prefix) async {
  if (kIsWeb) {
    final now = DateTime.now();
    String two(int n) => n.toString().padLeft(2, '0');
    downloadBytes(bytes, '${prefix}_${now.year}-${two(now.month)}-${two(now.day)}.pdf', 'application/pdf');
    return '';
  }
  final dir = await getApplicationDocumentsDirectory();
  final folder = Directory('${dir.path}${Platform.pathSeparator}AutoDiag');
  await folder.create(recursive: true);
  final now = DateTime.now();
  String two(int n) => n.toString().padLeft(2, '0');
  final file = File('${folder.path}${Platform.pathSeparator}${prefix}_${now.year}-${two(now.month)}-${two(now.day)}_${two(now.hour)}h${two(now.minute)}m${two(now.second)}.pdf');
  await file.writeAsBytes(bytes);
  return file.path;
}
