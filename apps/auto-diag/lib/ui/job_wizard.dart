import 'package:flutter/material.dart';

import '../app_state.dart';
import '../data/dtc_database.dart';
import '../data/job_catalog.dart';
import '../data/maintenance.dart';
import '../data/pricing.dart';
import 'job_dialog.dart';

/// Ce que l'assistant guidé renvoie : l'intervention, et l'adresse à qui
/// envoyer le compte rendu (null si on ne l'envoie pas).
class WizardOutcome {
  WizardOutcome(this.job, this.sendTo, this.pdf);
  final Job job;
  final String? sendTo;
  final bool pdf;
}

/// Ouvre l'assistant « Nouvelle intervention ».
/// [activeCodes] : codes défaut encore présents, proposés comme « réparation ».
Future<WizardOutcome?> showJobWizard(BuildContext context, AppState state, {List<String> activeCodes = const []}) async {
  final mailTo = await savedMailTo();
  if (!context.mounted) return null;
  return showDialog<WizardOutcome>(
    context: context,
    builder: (_) => _JobWizard(state: state, activeCodes: activeCodes, mailTo: mailTo),
  );
}

const _icons = <String, IconData>{
  'vidange': Icons.oil_barrel,
  'freins': Icons.album,
  'distribution': Icons.settings,
  'embrayage': Icons.sync,
  'pneus': Icons.tire_repair,
  'batterie': Icons.battery_charging_full,
  'clim': Icons.ac_unit,
  'suspension': Icons.height,
  'allumage': Icons.bolt,
  'echappement': Icons.air,
};

class _JobWizard extends StatefulWidget {
  const _JobWizard({required this.state, required this.activeCodes, required this.mailTo});
  final AppState state;
  final List<String> activeCodes;
  final String mailTo;

  @override
  State<_JobWizard> createState() => _JobWizardState();
}

class _JobWizardState extends State<_JobWizard> {
  JobCategory? _cat;
  String? _code;
  bool _free = false;

  /// Étape : 0 = choix du soin, 1..n = questions, n+1 = en même temps, n+2 = récap.
  int _step = 0;
  final Map<String, Set<String>> _answers = {};
  final Set<String> _also = {};

  late final TextEditingController _title, _parts, _km, _cost, _notes, _to;
  bool _done = true;
  bool _send = true;
  bool _pdf = true;

  @override
  void initState() {
    super.initState();
    final km = widget.state.vehicle.mileage;
    _title = TextEditingController();
    _parts = TextEditingController();
    _km = TextEditingController(text: km?.toString() ?? '');
    _cost = TextEditingController();
    _notes = TextEditingController();
    _to = TextEditingController(text: widget.mailTo);
  }

  @override
  void dispose() {
    for (final c in [_title, _parts, _km, _cost, _notes, _to]) {
      c.dispose();
    }
    super.dispose();
  }

  int get _nQuestions => _cat?.questions.length ?? 0;
  bool get _onAlso => _cat != null && _step == _nQuestions + 1;
  bool get _onSummary => _free || (_cat != null && _step == _nQuestions + 2);

  /// Catégorie construite à la volée pour réparer un code défaut.
  JobCategory _dtcCategory(String code) {
    final info = DtcDatabase.instance.lookup(code);
    return JobCategory('dtc', 'Réparation $code', [
      WizardQuestion('quoi', 'Qu\'as-tu changé ou réparé ? (dans l\'ordre de probabilité)', [
        for (final p in info.parts) WizardOption(p, parts: [p]),
      ]),
    ], alsoDo: const [
      WizardOption('Effacement des codes défaut', note: 'Codes défaut effacés après réparation.'),
      WizardOption('Nouvelle lecture des codes pour vérifier', note: 'Nouvelle lecture à faire après un trajet.'),
    ]);
  }

  void _pick(JobCategory c, {String? code}) {
    setState(() {
      _cat = c;
      _code = code;
      _step = 1;
      _answers.clear();
      _also.clear();
      for (final q in c.questions) {
        _answers[q.id] = {for (final o in q.options.where((o) => o.preselected)) o.label};
      }
    });
  }

  void _prefillSummary() {
    final r = buildWizardResult(_cat!, _answers, _also);
    _title.text = r.title;
    _parts.text = r.parts.join(', ');
    _notes.text = r.notes;
    final budget = budgetFor(r.parts, vehicle: widget.state.vehicle);
    final total = budget.items.fold<double>(0, (a, i) => a + (i.$2 == null ? 0 : (i.$2!.min + i.$2!.max) / 2));
    _cost.text = total == 0 ? '' : total.round().toString();
  }

  void _next() {
    setState(() {
      _step++;
      if (_onSummary) _prefillSummary();
    });
  }

  void _back() {
    setState(() {
      if (_free) {
        _free = false;
        _step = 0;
      } else if (_step == 1) {
        _cat = null;
        _step = 0;
      } else {
        _step--;
      }
    });
  }

  List<String> _split(String s) => s.split(RegExp(r'[,;\n]')).map((e) => e.trim()).where((e) => e.isNotEmpty).toList();

  void _finish() {
    final r = _cat == null ? null : buildWizardResult(_cat!, _answers, _also);
    final job = Job(
      vehicleId: widget.state.vehicle.id,
      title: _title.text.trim().isEmpty ? 'Intervention' : _title.text.trim(),
      km: int.tryParse(_km.text.replaceAll(RegExp(r'[\s.]'), '')),
      done: _done,
      dtcCodes: _code == null ? const [] : [_code!],
      partsReplaced: _split(_parts.text),
      planItemIds: r?.planIds ?? const [],
      cost: double.tryParse(_cost.text.replaceAll(',', '.').replaceAll('€', '').trim()),
      notes: _notes.text.trim(),
    );
    final send = _done && _send && _to.text.trim().isNotEmpty;
    Navigator.pop(context, WizardOutcome(job, send ? _to.text.trim() : null, _pdf));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    Widget body;
    String title;
    if (_step == 0 && !_free) {
      title = 'Nouvelle intervention : qu\'est-ce que tu fais ?';
      body = _categories(theme);
    } else if (_onSummary) {
      title = 'Compte rendu';
      body = _summary(theme);
    } else if (_onAlso) {
      title = 'À faire en même temps ?';
      body = _optionList(_cat!.alsoDo, _also, multi: true, hint: 'Ce qui se fait souvent en même temps. Coche ce que tu fais aussi.');
    } else {
      final q = _cat!.questions[_step - 1];
      title = '${_cat!.label} : ${q.text}';
      final sel = _answers.putIfAbsent(q.id, () => {});
      body = _optionList(q.options, sel, multi: q.multi, hint: q.multi ? 'Plusieurs choix possibles.' : null, autoNext: !q.multi);
    }

    final canNext = _onAlso ||
        (_cat != null && !_onSummary && _step >= 1 && (_answers[_cat!.questions[_step - 1].id]?.isNotEmpty ?? false));

    return AlertDialog(
      title: Text(title),
      content: SizedBox(width: 760, height: _onSummary ? 640 : 520, child: body),
      actions: [
        if (_step > 0 || _free) TextButton(onPressed: _back, child: const Text('Retour')),
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Annuler')),
        if (_onSummary)
          FilledButton.icon(
            onPressed: _finish,
            icon: Icon(_done && _send ? Icons.send : Icons.check),
            label: Text(_done && _send && _to.text.trim().isNotEmpty ? 'Enregistrer et envoyer' : 'Enregistrer'),
          )
        else if (_step > 0)
          FilledButton(onPressed: canNext ? _next : null, child: const Text('Suivant')),
      ],
    );
  }

  Widget _categories(ThemeData theme) {
    final db = DtcDatabase.instance;
    return ListView(children: [
      Text('Soins courants', style: theme.textTheme.titleMedium),
      const SizedBox(height: 8),
      GridView.count(
        crossAxisCount: 3,
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        childAspectRatio: 3.2,
        mainAxisSpacing: 8,
        crossAxisSpacing: 8,
        children: [
          for (final c in jobCatalog)
            OutlinedButton.icon(
              onPressed: () => _pick(c),
              icon: Icon(_icons[c.id] ?? Icons.build),
              label: Text(c.label, textAlign: TextAlign.center),
            ),
          OutlinedButton.icon(
            onPressed: () => setState(() {
              _free = true;
              _cat = null;
              _code = null;
              _title.clear();
              _parts.clear();
              _cost.clear();
              _notes.clear();
            }),
            icon: const Icon(Icons.edit_note),
            label: const Text('Autre (saisie libre)'),
          ),
        ],
      ),
      if (widget.activeCodes.isNotEmpty) ...[
        const SizedBox(height: 24),
        Text('Réparer un code défaut', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        for (final c in widget.activeCodes)
          Card(
            child: ListTile(
              leading: const Icon(Icons.warning_amber, color: Colors.orange),
              title: Text('$c – ${db.lookup(c).title}'),
              subtitle: Text(db.lookup(c).phrase),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => _pick(_dtcCategory(c), code: c),
            ),
          ),
      ],
    ]);
  }

  Widget _optionList(List<WizardOption> options, Set<String> sel, {required bool multi, String? hint, bool autoNext = false}) {
    final theme = Theme.of(context);
    return ListView(children: [
      if (hint != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(hint, style: theme.textTheme.bodyMedium)),
      if (options.isEmpty) const Text('Pas de suggestion : passe à l\'étape suivante, tu pourras tout écrire au récapitulatif.'),
      for (final o in options)
        Card(
          child: multi
              ? CheckboxListTile(
                  value: sel.contains(o.label),
                  onChanged: (v) => setState(() => v == true ? sel.add(o.label) : sel.remove(o.label)),
                  title: Text(o.label, style: theme.textTheme.titleSmall),
                  subtitle: _partsLine(o),
                )
              : ListTile(
                  leading: Icon(sel.contains(o.label) ? Icons.radio_button_checked : Icons.radio_button_unchecked),
                  title: Text(o.label, style: theme.textTheme.titleSmall),
                  subtitle: o.note == null ? null : Text(o.note!),
                  onTap: () {
                    setState(() => sel
                      ..clear()
                      ..add(o.label));
                    if (autoNext) _next();
                  },
                ),
        ),
    ]);
  }

  Widget? _partsLine(WizardOption o) {
    if (o.parts.isEmpty) return null;
    final v = widget.state.vehicle;
    final prices = [
      for (final p in o.parts)
        if (estimatePart(p.replaceAll('{e}', ''), vehicle: v) case final e?) range(e.min, e.max),
    ];
    final names = o.parts.map((p) => p.replaceAll('{e}', '')).join(', ');
    return Text(prices.isEmpty ? names : '$names · ${prices.join(' + ')}');
  }

  Widget _summary(ThemeData theme) {
    final budget = budgetFor(_split(_parts.text), vehicle: widget.state.vehicle);
    final priced = budget.items.where((i) => i.$2 != null).toList();
    InputDecoration dec(String l, {String? hint}) => InputDecoration(labelText: l, hintText: hint, border: const OutlineInputBorder());
    return ListView(padding: const EdgeInsets.only(top: 8), children: [
      TextField(controller: _title, decoration: dec('Travaux')),
      const SizedBox(height: 12),
      TextField(
        controller: _parts,
        maxLines: 2,
        onChanged: (_) => setState(() {}),
        decoration: dec('Pièces remplacées', hint: 'Sépare par des virgules, ajoute la référence si tu l\'as'),
      ),
      if (priced.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text(
            'Estimation pièces : ${[for (final i in priced) '${i.$1} ${range(i.$2!.min, i.$2!.max)}'].join(' · ')}',
            style: theme.textTheme.bodySmall,
          ),
        ),
      const SizedBox(height: 12),
      Row(children: [
        Expanded(child: TextField(controller: _km, decoration: dec('Kilométrage'))),
        const SizedBox(width: 12),
        Expanded(child: TextField(controller: _cost, decoration: dec('Coût réel (€)', hint: 'Pré-rempli avec l\'estimation'))),
      ]),
      const SizedBox(height: 12),
      TextField(controller: _notes, maxLines: 3, decoration: dec('Remarques', hint: 'Ex. : turbo grippé, géométrie variable bloquée')),
      const SizedBox(height: 8),
      SegmentedButton<bool>(
        segments: const [
          ButtonSegment(value: true, icon: Icon(Icons.check_circle), label: Text('C\'est fait')),
          ButtonSegment(value: false, icon: Icon(Icons.schedule), label: Text('À faire plus tard')),
        ],
        selected: {_done},
        onSelectionChanged: (s) => setState(() => _done = s.first),
      ),
      if (_done) ...[
        const SizedBox(height: 12),
        SwitchListTile(
          value: _send,
          onChanged: (v) => setState(() => _send = v),
          title: const Text('Envoyer le compte rendu par mail'),
          subtitle: const Text('Code défaut, pièces, coût, kilométrage et toutes les données du véhicule.'),
          contentPadding: EdgeInsets.zero,
        ),
        if (_send) ...[
          TextField(
            controller: _to,
            onChanged: (_) => setState(() {}),
            decoration: dec('Destinataire', hint: 'adresse@exemple.fr'),
          ),
          CheckboxListTile(
            value: _pdf,
            onChanged: (v) => setState(() => _pdf = v ?? true),
            title: const Text('Créer aussi le PDF (à glisser dans le mail)'),
            contentPadding: EdgeInsets.zero,
          ),
        ],
      ],
    ]);
  }
}
