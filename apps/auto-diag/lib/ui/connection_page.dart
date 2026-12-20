import 'package:flutter/material.dart';

import '../app_state.dart';
import '../core/cable_type.dart';
import 'adapter_guide.dart';

class ConnectionPage extends StatelessWidget {
  const ConnectionPage({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final s = state;
    final connected = s.conn == ConnState.connected;
    final connecting = s.conn == ConnState.connecting;
    final theme = Theme.of(context);
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Row(children: [
          Expanded(child: Text('1. Type de câble', style: theme.textTheme.titleMedium)),
          TextButton.icon(
            onPressed: () => showAdapterGuide(context),
            icon: const Icon(Icons.help_outline),
            label: const Text('Quel adaptateur choisir ?'),
          ),
        ]),
        const SizedBox(height: 8),
        DropdownButtonFormField<CableType>(
          initialValue: s.cable,
          isExpanded: true,
          decoration: const InputDecoration(border: OutlineInputBorder()),
          items: [
            for (final c in CableType.values)
              DropdownMenuItem(
                value: c,
                child: Text(c.supported ? c.label : '${c.label} (non pris en charge)'),
              ),
          ],
          onChanged: connected || connecting ? null : (c) => s.setCable(c!),
        ),
        const SizedBox(height: 8),
        Card(
          color: s.cable.supported ? null : theme.colorScheme.errorContainer,
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
              children: [
                Icon(s.cable.supported ? Icons.info_outline : Icons.block),
                const SizedBox(width: 12),
                Expanded(child: Text(s.cable.help)),
              ],
            ),
          ),
        ),
        if (s.cable.usesSerialPort) ...[
          const SizedBox(height: 24),
          Text('2. Port COM', style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  key: ValueKey(s.ports.map((p) => p.name).join(',')),
                  initialValue: s.portName,
                  isExpanded: true,
                  decoration: const InputDecoration(border: OutlineInputBorder()),
                  hint: const Text('Aucun port trouvé'),
                  items: [
                    for (final p in s.ports)
                      DropdownMenuItem(
                        value: p.name,
                        child: Row(children: [
                          Icon(p.isBluetooth ? Icons.bluetooth : Icons.usb, size: 18),
                          const SizedBox(width: 8),
                          Expanded(child: Text(p.label, overflow: TextOverflow.ellipsis)),
                        ]),
                      ),
                  ],
                  onChanged: connected || connecting ? null : s.setPort,
                ),
              ),
              const SizedBox(width: 8),
              IconButton.outlined(
                tooltip: 'Actualiser la liste',
                onPressed: connected || connecting ? null : s.refreshPorts,
                icon: const Icon(Icons.refresh),
              ),
            ],
          ),
        ],
        if (s.cable.usesSerialPort && s.cable != CableType.kklVag) ...[
          const SizedBox(height: 16),
          Text('Vitesse', style: theme.textTheme.titleSmall),
          const SizedBox(height: 8),
          DropdownButtonFormField<int>(
            initialValue: s.baud,
            decoration: const InputDecoration(border: OutlineInputBorder()),
            items: [
              const DropdownMenuItem(value: 0, child: Text('Automatique (recommandé)')),
              for (final b in autoBaudRates) DropdownMenuItem(value: b, child: Text('$b bauds')),
            ],
            onChanged: connected || connecting ? null : (b) => s.setBaud(b!),
          ),
        ],
        const SizedBox(height: 24),
        Text('${s.cable.usesSerialPort ? 3 : 2}. Connexion', style: theme.textTheme.titleMedium),
        const SizedBox(height: 4),
        const Text('Branche l\'adaptateur sur la prise OBD (souvent sous le volant) et mets le contact.'),
        const SizedBox(height: 12),
        Row(
          children: [
            if (!connected)
              FilledButton.icon(
                onPressed: connecting || !s.cable.supported ? null : s.connect,
                icon: connecting
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.power),
                label: Text(connecting ? 'Connexion en cours…' : 'Se connecter'),
              )
            else
              OutlinedButton.icon(
                onPressed: s.disconnect,
                icon: const Icon(Icons.power_off),
                label: const Text('Se déconnecter'),
              ),
          ],
        ),
        if (connected && s.elm != null) ...[
          const SizedBox(height: 16),
          Card(
            child: ListTile(
              leading: const Icon(Icons.check_circle, color: Colors.green),
              title: Text('Adaptateur : ${s.elm!.version}'),
              subtitle: Text('Protocole du véhicule : ${s.elm!.protocolLabel}'
                  '${s.battery.isNotEmpty ? '\nBatterie : ${s.battery}' : ''}'),
            ),
          ),
        ],
        if (s.error != null) ...[
          const SizedBox(height: 16),
          Card(
            color: theme.colorScheme.errorContainer,
            child: Padding(padding: const EdgeInsets.all(12), child: Text(s.error!)),
          ),
        ],
        const SizedBox(height: 24),
        ExpansionTile(
          title: const Text('Journal des échanges (pour le dépannage)'),
          children: [
            Container(
              height: 240,
              width: double.infinity,
              color: theme.colorScheme.surfaceContainerHighest,
              padding: const EdgeInsets.all(8),
              child: SingleChildScrollView(
                reverse: true,
                child: SelectableText(
                  s.log.join('\n'),
                  style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }
}
