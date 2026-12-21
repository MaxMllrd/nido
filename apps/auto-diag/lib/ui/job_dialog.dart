import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../data/job_report.dart';
import '../data/maintenance.dart';
import '../data/pdf_report.dart';

String _fmt(DateTime d) => '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';

List<String> _split(String s) => s.split(RegExp(r'[,;\n]')).map((e) => e.trim()).where((e) => e.isNotEmpty).toList();

/// Crée ou modifie une intervention. Renvoie l'intervention enregistrée, ou `null`.
Future<Job?> showJobDialog(BuildContext context, AppState state, Job job, {bool finishing = false}) {
  return showDialog<Job>(
    context: context,
    builder: (ctx) => _JobDialog(state: state, job: job, finishing: finishing),
  );
}

class _JobDialog extends StatefulWidget {
  const _JobDialog({required this.state, required this.job, required this.finishing});
  final AppState state;
  final Job job;
  final bool finishing;

  @override
  State<_JobDialog> createState() => _JobDialogState();
}

class _JobDialogState extends State<_JobDialog> {
  late final TextEditingController _title, _date, _km, _codes, _parts, _cost, _notes;
  late bool _done;
  late Set<String> _plan;

  @override
  void initState() {
    super.initState();
    final j = widget.job;
    _title = TextEditingController(text: j.title);
    _date = TextEditingController(text: _fmt(j.date));
    _km = TextEditingController(text: (j.km ?? widget.state.vehicle.mileage)?.toString() ?? '');
    _codes = TextEditingController(text: j.dtcCodes.join(', '));
    _parts = TextEditingController(text: j.partsReplaced.join(', '));
    _cost = TextEditingController(text: j.cost?.toStringAsFixed(2).replaceAll('.', ',') ?? '');
    _notes = TextEditingController(text: j.notes);
    _done = j.done || widget.finishing;
    _plan = {...j.planItemIds};
  }

  @override
  void dispose() {
    for (final c in [_title, _date, _km, _codes, _parts, _cost, _notes]) {
      c.dispose();
    }
    super.dispose();
  }

  void _save() {
    final j = widget.job
      ..title = _title.text.trim().isEmpty ? 'Intervention' : _title.text.trim()
      ..date = parseFrenchDate(_date.text) ?? widget.job.date
      ..km = int.tryParse(_km.text.replaceAll(RegExp(r'[\s.]'), ''))
      ..dtcCodes = _split(_codes.text).map((e) => e.toUpperCase()).toList()
      ..partsReplaced = _split(_parts.text)
      ..planItemIds = _plan.toList()
      ..cost = double.tryParse(_cost.text.replaceAll(',', '.').replaceAll('€', '').trim())
      ..notes = _notes.text.trim()
      ..done = _done;
    Navigator.pop(context, j);
  }

  InputDecoration _dec(String label, {String? hint, String? helper}) =>
      InputDecoration(labelText: label, hintText: hint, helperText: helper, border: const OutlineInputBorder());

  @override
  Widget build(BuildContext context) {
    final plan = widget.state.maintenance.planFor(widget.state.vehicle.id, moto: widget.state.vehicle.isMoto);
    return AlertDialog(
      title: Text(widget.finishing ? 'Terminer l\'intervention' : 'Intervention'),
      content: SizedBox(
        width: 640,
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: _title, decoration: _dec('Travaux', hint: 'Remplacement du turbo')),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(child: TextField(controller: _date, decoration: _dec('Date', hint: 'JJ/MM/AAAA'))),
              const SizedBox(width: 12),
              Expanded(child: TextField(controller: _km, decoration: _dec('Kilométrage'))),
              const SizedBox(width: 12),
              Expanded(child: TextField(controller: _cost, decoration: _dec('Coût (€)'))),
            ]),
            const SizedBox(height: 12),
            TextField(controller: _codes, decoration: _dec('Codes défaut concernés', hint: 'P0299, P0234')),
            const SizedBox(height: 12),
            TextField(
              controller: _parts,
              maxLines: 2,
              decoration: _dec('Pièces remplacées', hint: 'Turbo Garrett 54399880027, joint de turbo', helper: 'Sépare par des virgules. Ajoute la référence si tu l\'as.'),
            ),
            const SizedBox(height: 12),
            TextField(controller: _notes, maxLines: 3, decoration: _dec('Remarques', hint: 'Turbo grippé, géométrie variable bloquée')),
            const SizedBox(height: 12),
            ExpansionTile(
              title: Text('Entretien couvert (${_plan.length})'),
              subtitle: const Text('Coche ce que cette intervention remet à zéro dans le plan d\'entretien'),
              children: [
                Wrap(spacing: 8, runSpacing: 4, children: [
                  for (final p in plan)
                    FilterChip(
                      label: Text(p.name),
                      selected: _plan.contains(p.id),
                      onSelected: (s) => setState(() => s ? _plan.add(p.id) : _plan.remove(p.id)),
                    ),
                ]),
              ],
            ),
            SwitchListTile(
              value: _done,
              onChanged: (v) => setState(() => _done = v),
              title: const Text('Intervention terminée'),
            ),
          ]),
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Annuler')),
        FilledButton(onPressed: _save, child: Text(widget.finishing ? 'Terminer' : 'Enregistrer')),
      ],
    );
  }
}

/// Prépare et ouvre le mail récapitulatif d'une intervention.
Future<void> showJobEmailDialog(BuildContext context, AppState state, Job job) async {
  final prefs = await SharedPreferences.getInstance();
  final mail = buildJobEmail(job, state.vehicle,
      history: state.history.entries, plan: state.maintenance.planFor(state.vehicle.id, moto: state.vehicle.isMoto));
  if (!context.mounted) return;
  final to = TextEditingController(text: prefs.getString('mailTo') ?? '');
  var attachPdf = true;
  await showDialog<void>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setLocal) => AlertDialog(
        title: const Text('Envoyer le récapitulatif par mail'),
        content: SizedBox(
          width: 640,
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            TextField(
              controller: to,
              decoration: const InputDecoration(
                labelText: 'Destinataire',
                hintText: 'adresse@exemple.fr',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            Text('Objet : ${mail.subject}', style: Theme.of(ctx).textTheme.titleSmall),
            const SizedBox(height: 8),
            Container(
              height: 280,
              width: double.infinity,
              padding: const EdgeInsets.all(8),
              color: Theme.of(ctx).colorScheme.surfaceContainerHighest,
              child: SingleChildScrollView(child: SelectableText(mail.body)),
            ),
            CheckboxListTile(
              value: attachPdf,
              onChanged: (v) => setLocal(() => attachPdf = v ?? true),
              title: const Text('Créer aussi le PDF et ouvrir son dossier'),
              subtitle: const Text('Une messagerie ne permet pas de joindre un fichier automatiquement : glisse-le dans le mail.'),
              contentPadding: EdgeInsets.zero,
            ),
          ]),
        ),
        actions: [
          TextButton(
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: '${mail.subject}\n\n${mail.body}'));
              if (ctx.mounted) {
                ScaffoldMessenger.of(ctx).showSnackBar(const SnackBar(content: Text('Texte copié')));
              }
            },
            child: const Text('Copier le texte'),
          ),
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Fermer')),
          FilledButton.icon(
            onPressed: () async {
              await sendJobEmail(state, job, to.text, pdf: attachPdf);
              if (ctx.mounted) Navigator.pop(ctx);
            },
            icon: const Icon(Icons.send),
            label: const Text('Ouvrir dans ma messagerie'),
          ),
        ],
      ),
    ),
  );
  to.dispose();
}

/// Envoie directement le récapitulatif : enregistre le destinataire, crée le
/// PDF si demandé (et ouvre son dossier), puis ouvre la messagerie.
Future<void> sendJobEmail(AppState state, Job job, String to, {bool pdf = true}) async {
  final prefs = await SharedPreferences.getInstance();
  await prefs.setString('mailTo', to.trim());
  final mail = buildJobEmail(job, state.vehicle,
      history: state.history.entries, plan: state.maintenance.planFor(state.vehicle.id, moto: state.vehicle.isMoto));
  if (pdf) {
    final path = await savePdf(await buildJobPdf(mail), 'intervention');
    if (path.isNotEmpty) await launchUrl(Uri.file(File(path).parent.path));
  }
  await launchUrl(mail.mailto(to.trim()));
}

/// Dernière adresse utilisée pour les comptes rendus.
Future<String> savedMailTo() async => (await SharedPreferences.getInstance()).getString('mailTo') ?? '';
