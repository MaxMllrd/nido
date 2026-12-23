import 'dart:async';

import 'package:flutter/material.dart';

import '../data/car_photo.dart';
import '../data/vehicle.dart';

/// Photo du véhicule (la sienne, sinon celle du modèle). Sans photo : un
/// fond dégradé à la couleur du véhicule avec une grande icône, jamais un
/// dessin.
class VehiclePhoto extends StatefulWidget {
  const VehiclePhoto({
    super.key,
    required this.vehicle,
    this.height,
    this.width,
    this.radius = 16,
    this.download = false,
    this.onLoaded,
    this.iconAlignment = Alignment.center,
  });

  /// Place de l'icône quand il n'y a pas de photo (plus haut sous un titre).
  final Alignment iconAlignment;

  final Vehicle vehicle;
  final double? height;
  final double? width;
  final double radius;

  /// Va chercher la photo du modèle sur internet si elle n'est pas encore là.
  final bool download;

  /// Prévient quand on sait quelle photo est affichée (null = aucune).
  final ValueChanged<PhotoSource?>? onLoaded;

  @override
  State<VehiclePhoto> createState() => _VehiclePhotoState();
}

class _VehiclePhotoState extends State<VehiclePhoto> {
  VehiclePhotoData? _photo;
  bool _loading = false;
  String _key = '';
  int _gen = 0; // chaque relecture annule les précédentes encore en cours

  String get _vehicleKey => '${widget.vehicle.id}|${widget.vehicle.make}|${widget.vehicle.model}';

  @override
  void initState() {
    super.initState();
    CarPhotos.revision.addListener(_reload);
    _reload();
  }

  @override
  void didUpdateWidget(covariant VehiclePhoto old) {
    super.didUpdateWidget(old);
    if (_vehicleKey != _key) _reload();
  }

  @override
  void dispose() {
    CarPhotos.revision.removeListener(_reload);
    super.dispose();
  }

  Future<void> _reload() async {
    _key = _vehicleKey;
    final gen = ++_gen;
    final photos = CarPhotos();
    // Connecté : vérifie en fond la photo rangée dans les Documents de Nido
    // (si elle change, [CarPhotos.revision] relance cet affichage).
    unawaited(photos.syncOwn(widget.vehicle));
    var p = await photos.stored(widget.vehicle);
    if (!mounted || gen != _gen) return;
    setState(() => _photo = p);
    if (p == null && widget.download && widget.vehicle.make.isNotEmpty && widget.vehicle.model.isNotEmpty) {
      setState(() => _loading = true);
      p = await photos.load(widget.vehicle);
      if (!mounted || gen != _gen) return;
      setState(() {
        _photo = p;
        _loading = false;
      });
    }
    widget.onLoaded?.call(p?.source);
  }

  @override
  Widget build(BuildContext context) {
    final p = _photo;
    final child = p != null
        ? Image.memory(
            p.bytes,
            key: ValueKey(p.bytes.length ^ p.source.index),
            fit: BoxFit.cover,
            gaplessPlayback: true,
            errorBuilder: (_, _, _) => _Placeholder(vehicle: widget.vehicle, alignment: widget.iconAlignment),
          )
        : _Placeholder(vehicle: widget.vehicle, loading: _loading, alignment: widget.iconAlignment);
    return ClipRRect(
      borderRadius: BorderRadius.circular(widget.radius),
      child: SizedBox(
        height: widget.height,
        width: widget.width,
        child: AnimatedSwitcher(
          duration: const Duration(milliseconds: 250),
          layoutBuilder: (current, previous) => Stack(fit: StackFit.expand, children: [...previous, ?current]),
          child: child,
        ),
      ),
    );
  }
}

class _Placeholder extends StatelessWidget {
  const _Placeholder({required this.vehicle, this.loading = false, this.alignment = Alignment.center});
  final Vehicle vehicle;
  final Alignment alignment;
  final bool loading;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final base = vehicle.color != null ? Color(vehicle.color!) : theme.colorScheme.primary;
    final hsl = HSLColor.fromColor(base);
    final light = hsl.withLightness((hsl.lightness + 0.25).clamp(0.0, 0.85)).toColor();
    final dark = hsl.withLightness((hsl.lightness - 0.2).clamp(0.12, 1.0)).toColor();
    return LayoutBuilder(builder: (context, c) {
      final size = (c.maxHeight.isFinite ? c.maxHeight : 120) * 0.5;
      return DecoratedBox(
        decoration: BoxDecoration(
          gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [light, dark]),
        ),
        child: Align(
          alignment: alignment,
          child: loading
              ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
              : Icon(
                  vehicle.isMoto ? Icons.two_wheeler_rounded : Icons.directions_car_filled_rounded,
                  size: size.clamp(16.0, 96.0),
                  color: Colors.white.withValues(alpha: 0.9),
                ),
        ),
      );
    });
  }
}

