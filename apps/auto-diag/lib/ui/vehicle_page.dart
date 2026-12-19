import 'package:flutter/material.dart';

import '../app_state.dart';
import '../data/vehicle.dart';

/// Fiche « Mon véhicule » du véhicule sélectionné.
class VehicleForm extends StatefulWidget {
  const VehicleForm({super.key, required this.state, required this.vehicle});
  final AppState state;
  final Vehicle vehicle;

  @override
  State<VehicleForm> createState() => _VehicleFormState();
}

class _VehicleFormState extends State<VehicleForm> {
  late final Map<String, TextEditingController> _c;
  bool _readingVin = false;
  String? _message;
  late String _fuel;
  late String _gearbox;

  static const _fuels = ['', 'Essence', 'Diesel', 'Hybride essence', 'Hybride diesel', 'GPL', 'Électrique'];
  static const _gearboxes = ['', 'Manuelle', 'Automatique', 'Robotisée'];

  @override
  void initState() {
    super.initState();
    final v = widget.vehicle;
    _c = {
      'plate': TextEditingController(text: v.plate),
      'make': TextEditingController(text: v.make),
      'model': TextEditingController(text: v.model),
      'year': TextEditingController(text: v.year),
      'engine': TextEditingController(text: v.engine),
      'engineCode': TextEditingController(text: v.engineCode),
      'vin': TextEditingController(text: v.vin),
      'firstRegistration': TextEditingController(text: v.firstRegistration),
      'mileage': TextEditingController(text: v.mileage?.toString() ?? ''),
      'notes': TextEditingController(text: v.notes),
    };
    _fuel = _fuels.contains(v.fuel) ? v.fuel : '';
    _gearbox = _gearboxes.contains(v.gearbox) ? v.gearbox : '';
    _c['vin']!.addListener(() => setState(() {}));
  }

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
    if (info.valid && _c['make']!.text.isEmpty && info.make != null) {
      _c['make']!.text = info.make!.split(' (').first;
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

  Future<void> _save() async {
    final v = widget.vehicle;
    final plate = normalizePlate(_c['plate']!.text) ?? _c['plate']!.text.trim().toUpperCase();
    _c['plate']!.text = plate;
    final km = int.tryParse(_c['mileage']!.text.replaceAll(RegExp(r'[\s.]'), ''));
    if (km != v.mileage) v.mileageDate = km == null ? null : DateTime.now();
    v
      ..plate = plate
      ..make = _c['make']!.text.trim()
      ..model = _c['model']!.text.trim()
      ..year = _c['year']!.text.trim()
      ..engine = _c['engine']!.text.trim()
      ..engineCode = _c['engineCode']!.text.trim().toUpperCase()
      ..fuel = _fuel
      ..gearbox = _gearbox
      ..vin = _c['vin']!.text.trim().toUpperCase()
      ..firstRegistration = _c['firstRegistration']!.text.trim()
      ..mileage = km
      ..notes = _c['notes']!.text.trim();
    await widget.state.saveVehicle(v);
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Véhicule enregistré')));
    }
  }

  Future<void> _delete() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Supprimer ce véhicule ?'),
        content: Text('« ${widget.vehicle.label} » sera retiré du garage. Son historique de diagnostics est conservé.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Annuler')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Supprimer')),
        ],
      ),
    );
    if (ok == true) await widget.state.removeVehicle(widget.vehicle.id);
  }

  Widget _field(String key, String label, {String? hint, String? helper, int maxLines = 1, TextInputType? keyboard}) =>
      TextField(
        controller: _c[key],
        maxLines: maxLines,
        keyboardType: keyboard,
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
    final v = widget.vehicle;

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Row(children: [
          Expanded(child: Text('Mon véhicule', style: theme.textTheme.headlineSmall)),
          TextButton.icon(onPressed: _delete, icon: const Icon(Icons.delete_outline), label: const Text('Supprimer')),
        ]),
        const SizedBox(height: 16),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: _field('plate', 'Plaque', hint: 'AB-123-CD')),
          const SizedBox(width: 12),
          Expanded(
            child: _field('mileage', 'Kilométrage actuel', hint: '125000', keyboard: TextInputType.number,
                helper: v.mileageDate == null
                    ? 'Sert au calcul de l\'entretien'
                    : 'Relevé le ${v.mileageDate!.day}/${v.mileageDate!.month}/${v.mileageDate!.year}'),
          ),
        ]),
        const SizedBox(height: 16),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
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
        ]),
        if (vinInfo != null) ...[
          const SizedBox(height: 8),
          Text(
            vinInfo.valid
                ? [
                    'Constructeur : ${vinInfo.make ?? 'non reconnu'}',
                    if (vinInfo.country != null) 'origine : ${vinInfo.country}',
                    if (vinInfo.year != null) 'année-modèle probable : ${vinInfo.year}',
                  ].join(' · ')
                : (vinInfo.error ?? 'VIN non valide'),
            style: theme.textTheme.bodySmall?.copyWith(color: vinInfo.valid ? null : theme.colorScheme.error),
          ),
        ],
        if (_message != null) ...[const SizedBox(height: 8), Text(_message!)],
        const SizedBox(height: 16),
        Row(children: [
          Expanded(child: _field('make', 'Marque', hint: 'Renault')),
          const SizedBox(width: 12),
          Expanded(child: _field('model', 'Modèle', hint: 'Clio III')),
        ]),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(child: _field('engine', 'Motorisation', hint: '1.5 dCi 85')),
          const SizedBox(width: 12),
          Expanded(child: _field('engineCode', 'Code moteur', hint: 'K9K')),
          const SizedBox(width: 12),
          Expanded(child: _field('year', 'Année', hint: '2008')),
        ]),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(
            child: DropdownButtonFormField<String>(
              initialValue: _fuel,
              decoration: const InputDecoration(labelText: 'Énergie', border: OutlineInputBorder()),
              items: [for (final f in _fuels) DropdownMenuItem(value: f, child: Text(f.isEmpty ? '—' : f))],
              onChanged: (f) => setState(() => _fuel = f ?? ''),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: DropdownButtonFormField<String>(
              initialValue: _gearbox,
              decoration: const InputDecoration(labelText: 'Boîte de vitesses', border: OutlineInputBorder()),
              items: [for (final g in _gearboxes) DropdownMenuItem(value: g, child: Text(g.isEmpty ? '—' : g))],
              onChanged: (g) => setState(() => _gearbox = g ?? ''),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(child: _field('firstRegistration', '1re mise en circulation', hint: 'JJ/MM/AAAA')),
        ]),
        const SizedBox(height: 12),
        _field('notes', 'Notes (bruits, symptômes, historique connu…)', maxLines: 3),
        const SizedBox(height: 24),
        Align(
          alignment: Alignment.centerLeft,
          child: FilledButton.icon(onPressed: _save, icon: const Icon(Icons.save), label: const Text('Enregistrer')),
        ),
        const SizedBox(height: 8),
        Text(
          'La plaque, le VIN, la marque, le modèle, la motorisation, le code moteur, l\'énergie et l\'année '
          'sont repris dans les recherches de pièces, dans les mails et par l\'assistant IA.',
          style: theme.textTheme.bodySmall,
        ),
      ],
    );
  }
}
