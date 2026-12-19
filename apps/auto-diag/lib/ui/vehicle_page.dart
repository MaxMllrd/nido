import 'package:flutter/material.dart';

import '../app_state.dart';
import '../data/vehicle.dart';

class VehiclePage extends StatefulWidget {
  const VehiclePage({super.key, required this.state});
  final AppState state;

  @override
  State<VehiclePage> createState() => _VehiclePageState();
}

class _VehiclePageState extends State<VehiclePage> {
  late final Map<String, TextEditingController> _c;
  bool _readingVin = false;
  String? _message;

  static const _fuels = ['', 'Essence', 'Diesel', 'Hybride', 'GPL', 'Électrique'];

  @override
  void initState() {
    super.initState();
    final v = widget.state.vehicle;
    _c = {
      'plate': TextEditingController(text: v.plate),
      'make': TextEditingController(text: v.make),
      'model': TextEditingController(text: v.model),
      'year': TextEditingController(text: v.year),
      'engine': TextEditingController(text: v.engine),
      'vin': TextEditingController(text: v.vin),
    };
    _fuel = v.fuel;
    for (final c in _c.values) {
      c.addListener(() => setState(() {}));
    }
  }

  String _fuel = '';

  @override
  void dispose() {
    for (final c in _c.values) {
      c.dispose();
    }
    super.dispose();
  }

  void _applyVin(String vin) {
    _c['vin']!.text = vin;
    final info = decodeVin(vin);
    if (info.valid) {
      if (_c['make']!.text.isEmpty && info.make != null) {
        _c['make']!.text = info.make!.split(' (').first;
      }
    }
  }

  Future<void> _readVin() async {
    setState(() {
      _readingVin = true;
      _message = null;
    });
    final vin = await widget.state.readVinFromCar();
    setState(() {
      _readingVin = false;
      if (vin != null) {
        _applyVin(vin);
        _message = 'VIN lu dans la voiture : $vin';
      } else {
        _message = 'Ce véhicule ne transmet pas son VIN par la prise OBD. '
            'Il est sur la carte grise (case E) et sous le pare-brise.';
      }
    });
  }

  void _save() {
    final plate = normalizePlate(_c['plate']!.text) ?? _c['plate']!.text.trim().toUpperCase();
    _c['plate']!.text = plate;
    widget.state.saveVehicle(Vehicle(
      plate: plate,
      make: _c['make']!.text.trim(),
      model: _c['model']!.text.trim(),
      year: _c['year']!.text.trim(),
      engine: _c['engine']!.text.trim(),
      fuel: _fuel,
      vin: _c['vin']!.text.trim().toUpperCase(),
    ));
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Véhicule enregistré')));
  }

  Widget _field(String key, String label, {String? hint, String? helper}) => TextField(
        controller: _c[key],
        decoration: InputDecoration(
          labelText: label,
          hintText: hint,
          helperText: helper,
          border: const OutlineInputBorder(),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final vinText = _c['vin']!.text;
    final vinInfo = vinText.isEmpty ? null : decodeVin(vinText);
    final connected = widget.state.conn == ConnState.connected;

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Text('Plaque d\'immatriculation', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        _field('plate', 'Plaque', hint: 'AB-123-CD',
            helper: 'Pour l\'instant la plaque sert de repère et pour vérifier les pièces chez le vendeur. '
                'La recherche automatique par plaque demande un service payant (désactivée).'),
        const SizedBox(height: 24),
        Text('Numéro de châssis (VIN)', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: _field('vin', 'VIN (17 caractères)', helper: 'Carte grise, case E')),
            const SizedBox(width: 8),
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: FilledButton.tonalIcon(
                onPressed: connected && !_readingVin ? _readVin : null,
                icon: _readingVin
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.download),
                label: const Text('Lire dans la voiture'),
              ),
            ),
          ],
        ),
        if (vinInfo != null) ...[
          const SizedBox(height: 8),
          Card(
            color: vinInfo.valid ? null : theme.colorScheme.errorContainer,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: vinInfo.valid
                  ? Text([
                      'Constructeur : ${vinInfo.make ?? 'non reconnu'}',
                      if (vinInfo.country != null) 'Origine : ${vinInfo.country}',
                      if (vinInfo.year != null) 'Année-modèle probable : ${vinInfo.year}',
                    ].join('\n'))
                  : Text(vinInfo.error ?? 'VIN non valide'),
            ),
          ),
        ],
        if (_message != null) ...[
          const SizedBox(height: 8),
          Text(_message!),
        ],
        const SizedBox(height: 24),
        Text('Description', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        Row(children: [
          Expanded(child: _field('make', 'Marque', hint: 'Renault')),
          const SizedBox(width: 12),
          Expanded(child: _field('model', 'Modèle', hint: 'Clio III')),
        ]),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(child: _field('engine', 'Motorisation', hint: '1.5 dCi 85')),
          const SizedBox(width: 12),
          Expanded(child: _field('year', 'Année', hint: '2008')),
          const SizedBox(width: 12),
          Expanded(
            child: DropdownButtonFormField<String>(
              initialValue: _fuel,
              decoration: const InputDecoration(labelText: 'Énergie', border: OutlineInputBorder()),
              items: [for (final f in _fuels) DropdownMenuItem(value: f, child: Text(f.isEmpty ? '—' : f))],
              onChanged: (f) => setState(() => _fuel = f ?? ''),
            ),
          ),
        ]),
        const SizedBox(height: 24),
        Align(
          alignment: Alignment.centerLeft,
          child: FilledButton.icon(onPressed: _save, icon: const Icon(Icons.save), label: const Text('Enregistrer')),
        ),
      ],
    );
  }
}
