import 'package:flutter/material.dart';

import '../app_state.dart';
import '../data/dtc_database.dart';
import '../data/history.dart';
import '../data/maintenance.dart';
import '../data/service_reset.dart';
import 'job_dialog.dart';
import 'job_wizard.dart';

extension on String {
  String ifEmpty(String other) => isEmpty ? other : this;
}

String _fmt(DateTime d) => '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';

/// « Travaux » : ce qu'il faut faire (codes défaut, entretien) et ce qui a été fait.
class MaintenancePage extends StatelessWidget {
  const MaintenancePage({super.key, required this.state});
  final AppState state;

  Future<void> _newJob(BuildContext context, Job job, {bool finishing = false}) async {
    final saved = await showJobDialog(context, state, job, finishing: finishing);
    if (saved == null) return;
    await state.saveJob(saved);
    if (saved.km != null && (state.vehicle.mileage == null || saved.km! > state.vehicle.mileage!)) {
      final v = state.vehicle
        ..mileage = saved.km
        ..mileageDate = DateTime.now();
      await state.saveVehicle(v);
    }
    if (saved.done && context.mounted) {
      final send = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Intervention terminée'),
          content: const Text('Veux-tu envoyer le récapitulatif par mail ?'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Plus tard')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Préparer le mail')),
          ],
        ),
      );
      if (send == true && context.mounted) await showJobEmailDialog(context, state, saved);
    }
  }

  /// Assistant guidé : choix du soin, questions, récapitulatif, envoi.
  Future<void> _wizard(BuildContext context, List<String> activeCodes) async {
    final r = await showJobWizard(context, state, activeCodes: activeCodes);
    if (r == null) return;
    await state.saveJob(r.job);
    final km = r.job.km;
    if (km != null && (state.vehicle.mileage == null || km > state.vehicle.mileage!)) {
      final v = state.vehicle
        ..mileage = km
        ..mileageDate = DateTime.now();
      await state.saveVehicle(v);
    }
    if (r.sendTo != null) await sendJobEmail(state, r.job, r.sendTo!, pdf: r.pdf);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final v = state.garage.selected;
    if (v == null) {
      return const Center(child: Text('Ajoute d\'abord un véhicule dans Mon garage.'));
    }
    final db = DtcDatabase.instance;
    final tracks = state.history.tracks
        .where((t) => t.vehicleKey == HistoryEntry.keyFor(v))
        .where((t) => t.state == TrackState.active || t.state == TrackState.returned)
        .toList();
    final plan = state.maintenance.planFor(v.id, moto: v.isMoto);
    final jobs = state.maintenance.jobsFor(v.id);
    final due = computeDue(v, plan, jobs);
    final planned = jobs.where((j) => !j.done).toList();
    final done = jobs.where((j) => j.done).toList();

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          Text('Travaux – ${v.label}', style: theme.textTheme.headlineSmall),
          const SizedBox(width: 16),
          OutlinedButton.icon(
            onPressed: () => showServiceReset(context, v.make),
            icon: const Icon(Icons.restart_alt),
            label: const Text('Remise à zéro de l\'entretien'),
          ),
          FilledButton.icon(
            onPressed: () => _wizard(context, [for (final t in tracks) t.code]),
            icon: const Icon(Icons.add),
            label: const Text('Nouvelle intervention'),
          ),
        ]),
        if (v.mileage == null)
          Card(
            color: theme.colorScheme.tertiaryContainer,
            child: const Padding(
              padding: EdgeInsets.all(12),
              child: Text('Renseigne le kilométrage actuel dans Mon garage pour calculer l\'entretien à faire.'),
            ),
          ),
        const SizedBox(height: 16),

        // --- Exigé par la voiture : codes défaut actifs ----------------------
        Text('Exigé par la voiture (codes défaut actifs)', style: theme.textTheme.titleMedium),
        const SizedBox(height: 4),
        if (tracks.isEmpty)
          const Text('Aucun code défaut actif à la dernière lecture.')
        else
          for (final t in tracks)
            Card(
              child: ListTile(
                leading: Icon(Icons.warning_amber, color: t.state == TrackState.returned ? Colors.red : Colors.orange),
                title: Text('${t.code} – ${db.lookup(t.code).phrase}'),
                subtitle: Text([
                  t.state.label,
                  if (db.lookup(t.code).parts.isNotEmpty) 'Pièces probables : ${db.lookup(t.code).parts.take(3).join(', ')}',
                ].join(' · ')),
                trailing: TextButton(
                  onPressed: () => _newJob(
                    context,
                    Job(vehicleId: v.id, title: 'Réparation ${t.code} – ${db.lookup(t.code).title}', dtcCodes: [t.code]),
                  ),
                  child: const Text('Planifier'),
                ),
              ),
            ),
        const SizedBox(height: 24),

        // --- Entretien périodique -------------------------------------------
        Row(children: [
          Expanded(child: Text('Entretien selon le kilométrage et l\'âge', style: theme.textTheme.titleMedium)),
          TextButton.icon(
            onPressed: () => _editPlan(context, plan),
            icon: const Icon(Icons.tune),
            label: const Text('Adapter le plan'),
          ),
        ]),
        Text(
          'Intervalles indicatifs : vérifie ceux du carnet d\'entretien de ton véhicule et adapte-les.',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: 4),
        Card(
          child: Column(children: [
            for (final d in due)
              ListTile(
                leading: Icon(Icons.circle, size: 12, color: switch (d.state) {
                  DueState.overdue => Colors.red,
                  DueState.soon => Colors.orange,
                  DueState.ok => Colors.green,
                  DueState.unknown => Colors.grey,
                }),
                title: Row(children: [
                  Expanded(child: Text(d.item.name)),
                  Text(d.state.label, style: theme.textTheme.labelMedium),
                ]),
                subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(dueSummary(d)),
                  if (d.progress != null) ...[
                    const SizedBox(height: 4),
                    LinearProgressIndicator(
                      value: d.progress!.clamp(0.0, 1.0),
                      color: d.progress! >= 1 ? Colors.red : (d.progress! >= 0.9 ? Colors.orange : Colors.green),
                    ),
                  ],
                  Text(
                    'Intervalle : ${[
                      if (d.item.intervalKm != null) 'tous les ${fmtKm(d.item.intervalKm!)} km',
                      if (d.item.intervalMonths != null) 'tous les ${d.item.intervalMonths} mois',
                    ].join(' ou ').ifEmpty('non défini')}',
                    style: theme.textTheme.bodySmall,
                  ),
                ]),
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  IconButton(
                    tooltip: 'Régler l\'intervalle',
                    icon: const Icon(Icons.tune),
                    onPressed: () => _editInterval(context, plan, d.item),
                  ),
                  TextButton(
                    onPressed: () => _newJob(
                      context,
                      Job(vehicleId: v.id, title: d.item.name, planItemIds: [d.item.id], partsReplaced: List.of(d.item.parts), km: v.mileage),
                      finishing: true,
                    ),
                    child: const Text('Fait'),
                  ),
                ]),
              ),
          ]),
        ),
        const SizedBox(height: 24),

        // --- Interventions ---------------------------------------------------
        if (planned.isNotEmpty) ...[
          Text('Interventions prévues', style: theme.textTheme.titleMedium),
          for (final j in planned) _JobTile(job: j, state: state, onFinish: () => _newJob(context, j, finishing: true)),
          const SizedBox(height: 24),
        ],
        Text('Interventions réalisées', style: theme.textTheme.titleMedium),
        if (done.isEmpty) const Text('Aucune intervention enregistrée.'),
        for (final j in done) _JobTile(job: j, state: state, onFinish: null),
      ],
    );
  }

  /// Réglage rapide de l'intervalle d'une seule opération.
  Future<void> _editInterval(BuildContext context, List<PlanItem> plan, PlanItem item) async {
    final km = TextEditingController(text: item.intervalKm?.toString() ?? '');
    final months = TextEditingController(text: item.intervalMonths?.toString() ?? '');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Intervalle – ${item.name}'),
        content: SizedBox(
          width: 420,
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(
              controller: km,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Tous les … km', helperText: 'Laisse vide pour ne pas suivre les km', border: OutlineInputBorder()),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: months,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Tous les … mois', helperText: 'Laisse vide pour ne pas suivre la durée', border: OutlineInputBorder()),
            ),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Annuler')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Enregistrer')),
        ],
      ),
    );
    if (ok == true) {
      final items = [for (final p in plan) PlanItem.fromJson(p.toJson())];
      final target = items.firstWhere((p) => p.id == item.id);
      target.intervalKm = int.tryParse(km.text.replaceAll(RegExp(r'\s'), ''));
      target.intervalMonths = int.tryParse(months.text.replaceAll(RegExp(r'\s'), ''));
      await state.savePlan(items);
    }
    km.dispose();
    months.dispose();
  }

  Future<void> _editPlan(BuildContext context, List<PlanItem> plan) async {
    final items = [for (final p in plan) PlanItem.fromJson(p.toJson())];
    final ctrls = {
      for (final p in items)
        p.id: (
          TextEditingController(text: p.intervalKm?.toString() ?? ''),
          TextEditingController(text: p.intervalMonths?.toString() ?? ''),
        ),
    };
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Adapter le plan d\'entretien'),
        content: SizedBox(
          width: 600,
          height: 480,
          child: ListView(children: [
            for (final p in items)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(children: [
                  Expanded(flex: 3, child: Text(p.name)),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: ctrls[p.id]!.$1,
                      decoration: const InputDecoration(labelText: 'tous les … km', isDense: true),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: ctrls[p.id]!.$2,
                      decoration: const InputDecoration(labelText: 'tous les … mois', isDense: true),
                    ),
                  ),
                ]),
              ),
          ]),
        ),
        actions: [
          TextButton(
            onPressed: () async {
              await state.savePlan(state.vehicle.isMoto ? defaultMotoPlan() : defaultPlan());
              if (ctx.mounted) Navigator.pop(ctx, false);
            },
            child: const Text('Valeurs par défaut'),
          ),
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Annuler')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Enregistrer')),
        ],
      ),
    );
    if (ok == true) {
      for (final p in items) {
        p.intervalKm = int.tryParse(ctrls[p.id]!.$1.text.replaceAll(' ', ''));
        p.intervalMonths = int.tryParse(ctrls[p.id]!.$2.text.replaceAll(' ', ''));
      }
      await state.savePlan(items);
    }
    for (final c in ctrls.values) {
      c.$1.dispose();
      c.$2.dispose();
    }
  }
}

class _JobTile extends StatelessWidget {
  const _JobTile({required this.job, required this.state, required this.onFinish});
  final Job job;
  final AppState state;
  final VoidCallback? onFinish;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ListTile(
        leading: Icon(job.done ? Icons.check_circle : Icons.build_circle, color: job.done ? Colors.green : Colors.blue),
        title: Text(job.title),
        subtitle: Text([
          _fmt(job.date),
          if (job.km != null) '${job.km} km',
          if (job.dtcCodes.isNotEmpty) job.dtcCodes.join(', '),
          if (job.partsReplaced.isNotEmpty) 'Pièces : ${job.partsReplaced.join(', ')}',
          if (job.cost != null) '${job.cost!.toStringAsFixed(2).replaceAll('.', ',')} €',
        ].join(' · ')),
        trailing: Wrap(spacing: 4, children: [
          if (onFinish != null) FilledButton.tonal(onPressed: onFinish, child: const Text('Terminer')),
          if (job.done)
            IconButton(
              tooltip: 'Envoyer le récap par mail',
              onPressed: () => showJobEmailDialog(context, state, job),
              icon: const Icon(Icons.email_outlined),
            ),
          IconButton(
            tooltip: 'Modifier',
            onPressed: () async {
              final saved = await showJobDialog(context, state, job);
              if (saved != null) await state.saveJob(saved);
            },
            icon: const Icon(Icons.edit_outlined),
          ),
          IconButton(
            tooltip: 'Supprimer',
            onPressed: () => state.removeJob(job.id),
            icon: const Icon(Icons.delete_outline),
          ),
        ]),
      ),
    );
  }
}


/// Explique comment remettre à zéro l'indicateur d'entretien du tableau de bord.
Future<void> showServiceReset(BuildContext context, String make) {
  final steps = serviceResetSteps(make);
  return showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text('Remise à zéro de l\'indicateur d\'entretien'),
      content: SizedBox(
        width: 560,
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(make.isEmpty ? 'Méthode générale :' : 'Méthode pour ${make[0].toUpperCase()}${make.substring(1)} :'),
          const SizedBox(height: 8),
          for (final (i, st) in steps.indexed)
            Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('${i + 1}. $st')),
          const SizedBox(height: 4),
          Text(
            'La remise à zéro directement depuis le logiciel n\'est pas encore disponible : elle dépend du tableau de bord et doit d\'abord être vérifiée sur une vraie voiture. '
            'Pense aussi à cliquer sur « Fait » à côté de la vidange dans la liste, pour que le suivi reparte de zéro.',
            style: Theme.of(ctx).textTheme.bodySmall,
          ),
        ]),
      ),
      actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Fermer'))],
    ),
  );
}
