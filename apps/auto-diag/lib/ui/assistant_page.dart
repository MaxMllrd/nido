import 'package:flutter/material.dart';

import '../ai/assistant_context.dart';
import '../ai/providers.dart';
import '../app_state.dart';
import '../data/history.dart';
import '../data/maintenance.dart';

/// Assistant IA : discussion avec un mécanicien virtuel qui connaît le
/// véhicule sélectionné, ses codes, son historique et son entretien.
class AssistantPage extends StatefulWidget {
  const AssistantPage({super.key, required this.state});
  final AppState state;

  @override
  State<AssistantPage> createState() => _AssistantPageState();
}

class _AssistantPageState extends State<AssistantPage> {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  bool _sending = false;
  String? _error;
  List<String> _models = [];
  bool _loadingModels = false;

  AppState get s => widget.state;

  @override
  void initState() {
    super.initState();
    if (s.assistantDraft != null) {
      _input.text = s.assistantDraft!;
      s.assistantDraft = null;
    }
    _loadModels();
  }

  @override
  void dispose() {
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _loadModels() async {
    setState(() {
      _loadingModels = true;
      _error = null;
    });
    try {
      final m = await s.ai.client().listModels();
      if (!mounted) return;
      setState(() => _models = m);
      if (s.ai.model.isEmpty && m.isNotEmpty) {
        s.ai.model = m.first;
        await s.saveAi(s.ai);
      }
    } catch (e) {
      if (mounted) setState(() => _error = '$e');
    } finally {
      if (mounted) setState(() => _loadingModels = false);
    }
  }

  String _systemPrompt(Map<int, double> live) {
    final v = s.garage.selected;
    return buildSystemPrompt(
      vehicle: v,
      scan: s.scan,
      tracks: v == null ? const [] : s.history.tracks.where((t) => t.vehicleKey == HistoryEntry.keyFor(v)).toList(),
      due: v == null ? const [] : computeDue(v, s.maintenance.planFor(v.id, moto: v.isMoto), s.maintenance.jobsFor(v.id)),
      jobs: v == null ? const [] : s.maintenance.jobsFor(v.id),
      liveValues: live,
      liveHistory: s.live.running ? s.live.history : s.healthHistory,
      monitorTests: s.monitorTests,
    );
  }

  Future<void> _send() async {
    final text = _input.text.trim();
    if (text.isEmpty || _sending) return;
    if (s.ai.model.isEmpty) {
      setState(() => _error = 'Choisis d\'abord un modèle d\'IA (Paramètres > Intelligence artificielle).');
      return;
    }
    _input.clear();
    final answer = ChatMessage('assistant', '');
    setState(() {
      s.chat.add(ChatMessage('user', text));
      s.chat.add(answer);
      _sending = true;
      _error = null;
    });
    try {
      // Les infos du véhicule sont recalculées à chaque question : changer
      // de véhicule dans la barre du haut est pris en compte tout de suite.
      // Valeurs du moment, lues juste avant d'envoyer la question.
      final live = await s.snapshotForAi();
      final messages = [
        ChatMessage('system', _systemPrompt(live)),
        for (final m in s.chat.where((m) => m != answer))
          m.role == 'user' ? ChatMessage('user', groundedQuestion(m.content, s.vehicle)) : m,
      ];
      await for (final chunk in s.ai.client().chat(s.ai.model, messages)) {
        if (!mounted) return;
        setState(() => answer.content += chunk);
        _scrollDown();
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = '$e';
          if (answer.content.isEmpty) s.chat.remove(answer);
        });
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  void _scrollDown() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) _scroll.jumpTo(_scroll.position.maxScrollExtent);
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final v = s.garage.selected;
    final suggestions = [
      if (s.scan != null && s.scan!.dtcs.isNotEmpty)
        'Explique-moi les codes défaut de ma dernière lecture et par quoi commencer.',
      'Quel entretien dois-je prévoir prochainement ?',
      'Quelles sont les pannes connues de ce moteur ?',
      'Mon moteur broute à froid, qu\'est-ce que ça peut être ?',
    ];

    final chat = Column(children: [
      Expanded(
        child: s.chat.isEmpty
            ? ListView(padding: const EdgeInsets.all(24), children: [
                Text('Pose ta question au mécanicien virtuel', style: theme.textTheme.headlineSmall),
                const SizedBox(height: 8),
                Text(
                  v == null
                      ? 'Ajoute ton véhicule dans Mon garage pour des réponses adaptées.'
                      : 'Il connaît ta ${v.label}, tes codes défaut, ton historique et ton entretien.',
                  style: theme.textTheme.bodyLarge,
                ),
                const SizedBox(height: 24),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final q in suggestions)
                    ActionChip(label: Text(q), onPressed: () => setState(() => _input.text = q)),
                ]),
              ])
            : ListView.builder(
                controller: _scroll,
                padding: const EdgeInsets.all(24),
                itemCount: s.chat.length,
                itemBuilder: (context, i) {
                  final m = s.chat[i];
                  final mine = m.role == 'user';
                  return Align(
                    alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
                    child: Container(
                      constraints: const BoxConstraints(maxWidth: 760),
                      margin: const EdgeInsets.only(bottom: 12),
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: mine ? theme.colorScheme.primaryContainer : theme.colorScheme.surfaceContainerHighest,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: SelectableText(
                        m.content.isEmpty ? '…' : m.content,
                        style: theme.textTheme.bodyLarge?.copyWith(height: 1.4),
                      ),
                    ),
                  );
                },
              ),
      ),
      if (_error != null)
        Container(
          width: double.infinity,
          color: theme.colorScheme.errorContainer,
          padding: const EdgeInsets.all(12),
          child: Text(_error!),
        ),
      Padding(
        padding: const EdgeInsets.all(16),
        child: Row(children: [
          Expanded(
            child: TextField(
              controller: _input,
              minLines: 1,
              maxLines: 5,
              onSubmitted: (_) => _send(),
              decoration: const InputDecoration(
                hintText: 'Ex. : J\'ai le code P0299, que dois-je vérifier ?',
                border: OutlineInputBorder(),
              ),
            ),
          ),
          const SizedBox(width: 12),
          FilledButton.icon(
            onPressed: _sending ? null : _send,
            icon: _sending
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.send),
            label: const Text('Envoyer'),
          ),
        ]),
      ),
    ]);

    final side = ListView(padding: const EdgeInsets.all(20), children: [
      Text('Intelligence artificielle', style: theme.textTheme.titleMedium),
      const SizedBox(height: 8),
      Text(s.ai.kind.label, style: theme.textTheme.bodyLarge),
      const SizedBox(height: 8),
      if (_loadingModels)
        const LinearProgressIndicator()
      else if (_models.isNotEmpty)
        DropdownButtonFormField<String>(
          initialValue: _models.contains(s.ai.model) ? s.ai.model : null,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Modèle', border: OutlineInputBorder(), isDense: true),
          items: [for (final m in _models) DropdownMenuItem(value: m, child: Text(m, overflow: TextOverflow.ellipsis))],
          onChanged: (m) {
            if (m == null) return;
            s.ai.model = m;
            s.saveAi(s.ai);
          },
        ),
      TextButton.icon(onPressed: _loadModels, icon: const Icon(Icons.refresh), label: const Text('Revérifier')),
      Text('Pour changer d\'IA ou saisir une clé API : Paramètres > Intelligence artificielle.',
          style: theme.textTheme.bodySmall),
      const Divider(height: 32),
      Text('Ce que l\'assistant sait', style: theme.textTheme.titleMedium),
      const SizedBox(height: 8),
      Text(v == null ? 'Aucun véhicule sélectionné.' : v.detailsText, style: theme.textTheme.bodyMedium),
      if (s.scan != null) ...[
        const SizedBox(height: 8),
        Text('Dernière lecture : ${s.scan!.dtcs.isEmpty ? 'aucun code' : s.scan!.dtcs.map((d) => d.code).join(', ')}'),
      ],
      const SizedBox(height: 8),
      Text(
          s.conn == ConnState.connected
              ? '+ les valeurs du moteur, lues à chaque question et comparées aux normales, les autotests, l\'historique des codes et l\'entretien.'
              : '+ l\'historique des codes et l\'entretien. Connecte-toi pour qu\'il lise aussi les valeurs du moteur en direct.',
          style: theme.textTheme.bodySmall),
      const Divider(height: 32),
      OutlinedButton.icon(
        onPressed: s.chat.isEmpty || _sending ? null : () => setState(s.chat.clear),
        icon: const Icon(Icons.delete_sweep),
        label: const Text('Nouvelle conversation'),
      ),
      const SizedBox(height: 12),
      Text(
        s.ai.kind.local
            ? 'L\'IA tourne sur ton PC : rien n\'est envoyé sur Internet.'
            : 'Tes questions et les infos du véhicule sont envoyées à ${s.ai.kind.label}.',
        style: theme.textTheme.bodySmall,
      ),
      Text('L\'IA peut se tromper : vérifie avant de remplacer une pièce coûteuse.', style: theme.textTheme.bodySmall),
    ]);

    return LayoutBuilder(builder: (context, c) {
      if (c.maxWidth < 900) return chat;
      return Row(children: [
        Expanded(child: chat),
        const VerticalDivider(width: 1),
        SizedBox(width: 340, child: side),
      ]);
    });
  }
}
