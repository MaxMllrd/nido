import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';

import '../app_state.dart';
import '../data/car_look.dart';
import '../data/car_photo.dart';
import '../data/catalog.dart';
import '../data/vehicle.dart';
import 'vehicle_docs_card.dart';
import 'vehicle_photo.dart';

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
  PhotoSource? _photoSource;
  String? _photoMsg;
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
    for (final f in _focus.values) {
      f.dispose();
    }
    super.dispose();
  }

  void _applyVin(String vin) {
    _c['vin']!.text = vin;
    final info = decodeVin(vin);
    if (info.valid && _c['make']!.text.isEmpty && info.make != null) {
      _c['make']!.text = info.make!.split(' (').first;
    }
    // Constructeur de motos reconnu dans le VIN : on passe la fiche en « Moto ».
    if (info.valid && info.make != null && (info.make!.contains('moto') || isMotoOnlyMake(info.make!.split(' (').first))) {
      _setKind('moto');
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

  /// Voiture ou moto : enregistré tout de suite (change le dessin, le plan
  /// d'entretien et les conseils d'achat).
  Future<void> _setKind(String kind) async {
    final v = widget.vehicle;
    if (v.kind == kind) return;
    v.kind = kind;
    await widget.state.saveVehicle(v);
    if (mounted) setState(() {});
  }

  Future<void> _save() async {
    final v = widget.vehicle;
    if (!v.isMoto && isMotoOnlyMake(_c['make']!.text)) v.kind = 'moto';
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

  final Map<String, FocusNode> _focus = {};

  /// Champ avec suggestions (catalogue des marques et modèles), saisie libre.
  Widget _autoField(String key, String label, String hint, Iterable<String> Function(String) options) {
    final focus = _focus.putIfAbsent(key, FocusNode.new);
    return RawAutocomplete<String>(
      textEditingController: _c[key],
      focusNode: focus,
      optionsBuilder: (v) => options(v.text).take(40),
      onSelected: (v) => setState(() {}),
      fieldViewBuilder: (context, controller, focusNode, onSubmit) => TextField(
        controller: controller,
        focusNode: focusNode,
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(labelText: label, hintText: hint, suffixIcon: const Icon(Icons.arrow_drop_down)),
      ),
      optionsViewBuilder: (context, onSelected, opts) => Align(
        alignment: Alignment.topLeft,
        child: Material(
          elevation: 4,
          borderRadius: BorderRadius.circular(8),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 320, maxWidth: 420),
            child: ListView(
              padding: EdgeInsets.zero,
              shrinkWrap: true,
              children: [for (final o in opts) ListTile(dense: true, title: Text(o), onTap: () => onSelected(o))],
            ),
          ),
        ),
      ),
    );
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
        ),
      );

  /// En-tête : grande photo du véhicule avec son nom, et la couleur.
  Widget _hero(ThemeData theme, Vehicle v, bool narrow) {
    final title = [v.make, v.model].where((e) => e.isNotEmpty).join(' ');
    final facts = [
      if (v.year.isNotEmpty) v.year,
      if (v.plate.isNotEmpty) v.plate,
      if (v.mileage != null) '${_thousands(v.mileage!)} km',
      if (v.fuel.isNotEmpty) v.fuel,
    ];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SizedBox(
        height: narrow ? 200 : 280,
        child: Stack(fit: StackFit.expand, children: [
          VehiclePhoto(
            vehicle: v,
            radius: 24,
            download: true,
            iconAlignment: const Alignment(0, -0.45),
            onLoaded: (src) {
              if (mounted && src != _photoSource) setState(() => _photoSource = src);
            },
          ),
          // Voile sombre en bas pour lire le texte sur la photo.
          IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(24),
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  stops: const [0.45, 1],
                  colors: [Colors.transparent, Colors.black.withValues(alpha: 0.65)],
                ),
              ),
            ),
          ),
          Positioned(
            left: 20,
            right: 20,
            bottom: 16,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(
                title.isEmpty ? (v.isMoto ? 'Ma moto' : 'Ma voiture') : title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: (narrow ? theme.textTheme.headlineSmall : theme.textTheme.headlineMedium)
                    ?.copyWith(color: Colors.white, fontWeight: FontWeight.w700),
              ),
              if (facts.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Wrap(spacing: 6, runSpacing: 6, children: [for (final f in facts) _GlassChip(f)]),
                ),
            ]),
          ),
          Positioned(
            top: 12,
            right: 12,
            child: Wrap(spacing: 8, children: [
              if (_photoSource == PhotoSource.mine)
                _GlassButton(icon: Icons.restart_alt, label: narrow ? null : 'Photo du modèle', tooltip: 'Revenir à la photo du modèle', onTap: _removeOwnPhoto),
              _GlassButton(
                icon: Icons.add_a_photo_outlined,
                label: narrow ? null : (_photoSource == PhotoSource.mine ? 'Changer ma photo' : 'Ma photo'),
                tooltip: 'Mettre ta propre photo du véhicule',
                onTap: _pickPhoto,
              ),
            ]),
          ),
        ]),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(4, 8, 4, 0),
        child: Text(
          switch (_photoSource) {
            PhotoSource.mine => widget.state.sync.signedIn
                ? 'Ta photo, rangée dans tes Documents Nido : elle suit ton compte sur tous tes appareils.'
                : 'Ta photo, gardée sur cet appareil. Connecte-toi à Nido pour la retrouver sur tes autres appareils.',
            PhotoSource.model => 'Photo du modèle (Wikipédia, licence libre) : la couleur et les finitions peuvent différer. Mets ta propre photo avec « Ma photo ».',
            null => v.make.isEmpty || v.model.isEmpty
                ? 'Pas encore de photo : renseigne la marque et le modèle, ou mets ta propre photo avec « Ma photo ».'
                : 'Pas de photo trouvée pour ce modèle pour l\'instant (il faut internet) : mets ta propre photo avec « Ma photo ».',
          },
          style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
        ),
      ),
      if (_photoMsg != null)
        Padding(
          padding: const EdgeInsets.fromLTRB(4, 4, 4, 0),
          child: Text(_photoMsg!, style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.error)),
        ),
      const SizedBox(height: 16),
      Row(children: [
        Text('Couleur', style: theme.textTheme.titleSmall),
        const SizedBox(width: 8),
        Text(colorName(v.color), style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
      ]),
      const SizedBox(height: 8),
      Wrap(spacing: 10, runSpacing: 10, children: [
        for (final (name, argb) in carColors)
          Tooltip(
            message: name,
            child: InkWell(
              customBorder: const CircleBorder(),
              onTap: () async {
                v.color = argb;
                await widget.state.saveVehicle(v);
                if (mounted) setState(() {});
              },
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 150),
                width: 28,
                height: 28,
                decoration: BoxDecoration(
                  color: Color(argb),
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: (v.color ?? defaultCarColor) == argb ? theme.colorScheme.primary : theme.colorScheme.outlineVariant,
                    width: (v.color ?? defaultCarColor) == argb ? 3 : 1,
                  ),
                ),
              ),
            ),
          ),
      ]),
    ]);
  }

  static String _thousands(int n) => n.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => '\u202f');

  Future<void> _pickPhoto() async {
    final f = await openFile(acceptedTypeGroups: const [
      XTypeGroup(label: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'], mimeTypes: ['image/jpeg', 'image/png', 'image/webp'], uniformTypeIdentifiers: ['public.image']),
    ]);
    if (f == null) return;
    final err = await CarPhotos().saveOwn(widget.vehicle, await f.readAsBytes(), fileName: f.name);
    if (mounted) setState(() => _photoMsg = err);
  }

  Future<void> _removeOwnPhoto() async {
    await CarPhotos().removeOwn(widget.vehicle);
    if (mounted) setState(() => _photoMsg = null);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final vinText = _c['vin']!.text;
    final vinInfo = vinText.isEmpty ? null : decodeVin(vinText);
    final connected = widget.state.conn == ConnState.connected;
    final v = widget.vehicle;

    return LayoutBuilder(builder: (context, box) {
    final narrow = box.maxWidth < 640;
    return ListView(
      padding: EdgeInsets.all(narrow ? 16 : 28),
      children: [
        Row(children: [
          Expanded(child: Text('Mon véhicule', style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700))),
          if (narrow)
            IconButton(tooltip: 'Supprimer ce véhicule', onPressed: _delete, icon: const Icon(Icons.delete_outline))
          else
            TextButton.icon(onPressed: _delete, icon: const Icon(Icons.delete_outline), label: const Text('Supprimer')),
        ]),
        const SizedBox(height: 12),
        _hero(theme, v, narrow),
        const SizedBox(height: 16),
        VehicleDocsCard(key: ValueKey('docs-${v.id}-${widget.state.sync.signedIn}'), state: widget.state, vehicle: v),
        const SizedBox(height: 20),
        SegmentedButton<String>(
          showSelectedIcon: false,
          segments: const [
            ButtonSegment(value: '', icon: Icon(Icons.directions_car_outlined), label: Text('Voiture')),
            ButtonSegment(value: 'moto', icon: Icon(Icons.two_wheeler), label: Text('Moto ou scooter')),
          ],
          selected: {v.isMoto ? 'moto' : ''},
          onSelectionChanged: (sel) => _setKind(sel.first),
        ),
        const SizedBox(height: 20),
        _fields(narrow, [
          _field('plate', 'Plaque', hint: 'AB-123-CD'),
          _field('mileage', 'Kilométrage actuel', hint: '125000', keyboard: TextInputType.number,
                helper: v.mileageDate == null
                    ? 'Sert au calcul de l\'entretien'
                    : 'Relevé le ${v.mileageDate!.day}/${v.mileageDate!.month}/${v.mileageDate!.year}'),
        ]),
        const SizedBox(height: 16),
        Flex(direction: narrow ? Axis.vertical : Axis.horizontal, crossAxisAlignment: narrow ? CrossAxisAlignment.stretch : CrossAxisAlignment.start, children: [
          if (narrow) _field('vin', 'VIN (17 caractères)', helper: 'Carte grise, case E')
          else Expanded(child: _field('vin', 'VIN (17 caractères)', helper: 'Carte grise, case E')),
          const SizedBox(width: 8, height: 8),
          Padding(
            padding: EdgeInsets.only(top: narrow ? 0 : 8),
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
        _fields(narrow, [
          _autoField('make', 'Marque', v.isMoto ? 'Yamaha' : 'Renault', (q) => matchMakes(q, moto: v.isMoto)),
          _autoField('model', 'Modèle', v.isMoto ? 'MT-07' : 'Clio III', (q) {
              final models = modelsFor(_c['make']!.text, moto: v.isMoto);
              final t = q.toLowerCase().trim();
              return t.isEmpty ? models : models.where((m) => m.toLowerCase().contains(t));
            }),
        ]),
        const SizedBox(height: 12),
        _fields(narrow, [
          _field('engine', 'Motorisation', hint: v.isMoto ? '689 cm³ 73 ch' : '1.5 dCi 85'),
          _field('engineCode', 'Code moteur', hint: v.isMoto ? 'CP2' : 'K9K'),
          _field('year', 'Année', hint: '2008'),
        ]),
        const SizedBox(height: 12),
        _fields(narrow, [
          DropdownButtonFormField<String>(
              initialValue: _fuel,
              decoration: const InputDecoration(labelText: 'Énergie'),
              items: [for (final f in _fuels) DropdownMenuItem(value: f, child: Text(f.isEmpty ? '—' : f))],
              onChanged: (f) => setState(() => _fuel = f ?? ''),
            ),
          DropdownButtonFormField<String>(
              initialValue: _gearbox,
              decoration: const InputDecoration(labelText: 'Boîte de vitesses'),
              items: [for (final g in _gearboxes) DropdownMenuItem(value: g, child: Text(g.isEmpty ? '—' : g))],
              onChanged: (g) => setState(() => _gearbox = g ?? ''),
            ),
          _field('firstRegistration', '1re mise en circulation', hint: 'JJ/MM/AAAA'),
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
    });
  }

  /// Champs côte à côte sur grand écran, les uns sous les autres sur téléphone.
  Widget _fields(bool narrow, List<Widget> children) => narrow
      ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          for (var i = 0; i < children.length; i++) ...[if (i > 0) const SizedBox(height: 12), children[i]],
        ])
      : Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          for (var i = 0; i < children.length; i++) ...[if (i > 0) const SizedBox(width: 12), Expanded(child: children[i])],
        ]);
}

/// Pastille translucide posée sur la photo.
class _GlassChip extends StatelessWidget {
  const _GlassChip(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.18),
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: Colors.white.withValues(alpha: 0.3)),
        ),
        child: Text(text, style: const TextStyle(color: Colors.white, fontSize: 12.5, fontWeight: FontWeight.w500)),
      );
}

/// Bouton translucide posé sur la photo.
class _GlassButton extends StatelessWidget {
  const _GlassButton({required this.icon, required this.tooltip, required this.onTap, this.label});
  final IconData icon;
  final String? label;
  final String tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Tooltip(
        message: tooltip,
        child: Material(
          color: Colors.black.withValues(alpha: 0.35),
          shape: const StadiumBorder(),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: label == null ? 10 : 14, vertical: 8),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(icon, size: 18, color: Colors.white),
                if (label != null) ...[
                  const SizedBox(width: 6),
                  Text(label!, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600)),
                ],
              ]),
            ),
          ),
        ),
      );
}
