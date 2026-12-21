import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../data/car_look.dart';

/// Dessin de profil d'une voiture, à la silhouette et à la couleur choisies.
class CarPicture extends StatelessWidget {
  const CarPicture({super.key, required this.style, required this.color, this.height = 160});
  final BodyStyle style;
  final Color color;
  final double height;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: height,
      child: AspectRatio(
        aspectRatio: 1 / 0.44,
        child: CustomPaint(painter: _CarPainter(style, color)),
      ),
    );
  }
}

class _Shape {
  const _Shape(this.outline, this.windows, this.pillarX, this.wheelX, this.wheelR, this.bottom);

  /// Contour du haut, de l'avant (x petit) vers l'arrière, en coordonnées
  /// relatives (largeur 1, hauteur 0,44).
  final List<Offset> outline;
  final List<Offset> windows;
  final List<double> pillarX;
  final List<double> wheelX;
  final double wheelR;

  /// Bas de caisse.
  final double bottom;
}

const _shapes = <BodyStyle, _Shape>{
  BodyStyle.citadine: _Shape(
    [Offset(0.04, 0.33), Offset(0.04, 0.24), Offset(0.12, 0.205), Offset(0.30, 0.18), Offset(0.43, 0.07), Offset(0.72, 0.06), Offset(0.88, 0.11), Offset(0.95, 0.19), Offset(0.96, 0.33)],
    [Offset(0.32, 0.18), Offset(0.44, 0.085), Offset(0.71, 0.077), Offset(0.85, 0.12), Offset(0.87, 0.18)],
    [0.60], [0.20, 0.79], 0.072, 0.335),
  BodyStyle.compacte: _Shape(
    [Offset(0.03, 0.33), Offset(0.03, 0.245), Offset(0.11, 0.21), Offset(0.31, 0.185), Offset(0.45, 0.075), Offset(0.74, 0.065), Offset(0.90, 0.12), Offset(0.96, 0.195), Offset(0.97, 0.33)],
    [Offset(0.33, 0.185), Offset(0.46, 0.09), Offset(0.73, 0.082), Offset(0.87, 0.13), Offset(0.89, 0.185)],
    [0.60], [0.19, 0.80], 0.073, 0.335),
  BodyStyle.berline: _Shape(
    [Offset(0.02, 0.33), Offset(0.02, 0.245), Offset(0.10, 0.215), Offset(0.30, 0.19), Offset(0.43, 0.085), Offset(0.66, 0.075), Offset(0.80, 0.17), Offset(0.96, 0.18), Offset(0.98, 0.33)],
    [Offset(0.32, 0.19), Offset(0.44, 0.1), Offset(0.65, 0.092), Offset(0.76, 0.18)],
    [0.56], [0.18, 0.80], 0.072, 0.335),
  BodyStyle.breakStyle: _Shape(
    [Offset(0.02, 0.33), Offset(0.02, 0.245), Offset(0.10, 0.215), Offset(0.30, 0.19), Offset(0.43, 0.08), Offset(0.92, 0.075), Offset(0.97, 0.15), Offset(0.98, 0.33)],
    [Offset(0.32, 0.19), Offset(0.44, 0.095), Offset(0.90, 0.09), Offset(0.94, 0.19)],
    [0.56, 0.76], [0.18, 0.80], 0.072, 0.335),
  BodyStyle.suv: _Shape(
    [Offset(0.03, 0.31), Offset(0.03, 0.20), Offset(0.11, 0.165), Offset(0.29, 0.145), Offset(0.42, 0.04), Offset(0.87, 0.035), Offset(0.95, 0.11), Offset(0.97, 0.31)],
    [Offset(0.31, 0.145), Offset(0.43, 0.055), Offset(0.86, 0.05), Offset(0.92, 0.12), Offset(0.93, 0.145)],
    [0.58, 0.76], [0.20, 0.80], 0.085, 0.315),
  BodyStyle.monospace: _Shape(
    [Offset(0.03, 0.33), Offset(0.03, 0.23), Offset(0.12, 0.195), Offset(0.22, 0.165), Offset(0.40, 0.035), Offset(0.90, 0.035), Offset(0.96, 0.11), Offset(0.97, 0.33)],
    [Offset(0.24, 0.165), Offset(0.41, 0.05), Offset(0.89, 0.05), Offset(0.94, 0.12), Offset(0.94, 0.17)],
    [0.52, 0.74], [0.19, 0.80], 0.075, 0.335),
  BodyStyle.utilitaire: _Shape(
    [Offset(0.02, 0.33), Offset(0.02, 0.22), Offset(0.10, 0.19), Offset(0.20, 0.16), Offset(0.31, 0.02), Offset(0.97, 0.02), Offset(0.98, 0.33)],
    [Offset(0.22, 0.16), Offset(0.32, 0.04), Offset(0.42, 0.04), Offset(0.42, 0.16)],
    [], [0.17, 0.80], 0.078, 0.335),
  BodyStyle.coupe: _Shape(
    [Offset(0.02, 0.335), Offset(0.02, 0.255), Offset(0.10, 0.225), Offset(0.34, 0.195), Offset(0.48, 0.095), Offset(0.64, 0.085), Offset(0.84, 0.155), Offset(0.96, 0.195), Offset(0.98, 0.335)],
    [Offset(0.36, 0.195), Offset(0.49, 0.11), Offset(0.63, 0.1), Offset(0.79, 0.175)],
    [], [0.19, 0.80], 0.072, 0.34),
};

class _CarPainter extends CustomPainter {
  _CarPainter(this.style, this.color);
  final BodyStyle style;
  final Color color;

  /// Chemin lissé passant près des points (coins arrondis).
  Path _smooth(List<Offset> pts, Size s, {double round = 0.35}) {
    Offset p(Offset o) => Offset(o.dx * s.width, o.dy * s.width);
    final path = Path()..moveTo(p(pts.first).dx, p(pts.first).dy);
    for (var i = 1; i < pts.length - 1; i++) {
      final a = p(pts[i - 1]), b = p(pts[i]), c = p(pts[i + 1]);
      final inPt = Offset.lerp(b, a, round)!;
      final outPt = Offset.lerp(b, c, round)!;
      path.lineTo(inPt.dx, inPt.dy);
      path.quadraticBezierTo(b.dx, b.dy, outPt.dx, outPt.dy);
    }
    path.lineTo(p(pts.last).dx, p(pts.last).dy);
    return path;
  }

  Color _shade(Color c, double amount) {
    final hsl = HSLColor.fromColor(c);
    return hsl.withLightness((hsl.lightness + amount).clamp(0.0, 1.0)).toColor();
  }

  @override
  void paint(Canvas canvas, Size size) {
    final sh = _shapes[style]!;
    final w = size.width;
    // Voiture tournée vers la droite.
    canvas.save();
    canvas.translate(w, 0);
    canvas.scale(-1, 1);

    final groundY = (sh.bottom + sh.wheelR * 0.55) * w;
    // Ombre au sol.
    canvas.drawOval(
      Rect.fromCenter(center: Offset(w * 0.5, groundY), width: w * 0.92, height: w * 0.035),
      Paint()
        ..color = Colors.black.withValues(alpha: 0.18)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 6),
    );

    // Carrosserie.
    final body = _smooth(sh.outline, size)
      ..lineTo(sh.outline.last.dx * w, sh.bottom * w)
      ..lineTo(sh.outline.first.dx * w, sh.bottom * w)
      ..close();
    final top = sh.outline.map((o) => o.dy).reduce((a, b) => a < b ? a : b) * w;
    canvas.drawPath(
      body,
      Paint()
        ..shader = ui.Gradient.linear(
          Offset(0, top),
          Offset(0, sh.bottom * w),
          [_shade(color, 0.12), color, _shade(color, -0.12)],
          [0.0, 0.55, 1.0],
        ),
    );
    final edge = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = w * 0.004
      ..color = _shade(color, -0.25);
    canvas.drawPath(body, edge);

    // Bas de caisse et pare-chocs.
    canvas.drawRect(
      Rect.fromLTRB(sh.outline.first.dx * w, (sh.bottom - 0.02) * w, sh.outline.last.dx * w, sh.bottom * w),
      Paint()..color = const Color(0xFF2A2C30).withValues(alpha: 0.55),
    );

    // Vitres.
    final win = _smooth(sh.windows, size, round: 0.25)..close();
    canvas.drawPath(
      win,
      Paint()
        ..shader = ui.Gradient.linear(
          Offset(0, top),
          Offset(0, sh.windows.last.dy * w),
          [const Color(0xFF9FB4C8), const Color(0xFF3A4654)],
        ),
    );
    final pillar = Paint()
      ..color = const Color(0xFF26292E)
      ..strokeWidth = w * 0.012;
    canvas.save();
    canvas.clipPath(win);
    for (final x in sh.pillarX) {
      canvas.drawLine(Offset(x * w, top), Offset(x * w, sh.windows.last.dy * w + w * 0.01), pillar);
    }
    canvas.restore();
    canvas.drawPath(win, Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = w * 0.006
      ..color = const Color(0xFF26292E));

    // Portières et poignées.
    final seam = Paint()
      ..color = _shade(color, -0.22)
      ..strokeWidth = w * 0.0025;
    final doorTop = sh.windows.last.dy * w + w * 0.008;
    for (final x in sh.pillarX) {
      canvas.drawLine(Offset(x * w, doorTop), Offset(x * w + w * 0.01, (sh.bottom - 0.025) * w), seam);
    }
    final firstDoor = sh.windows.first.dx;
    canvas.drawLine(Offset(firstDoor * w, doorTop), Offset(firstDoor * w - w * 0.005, (sh.bottom - 0.025) * w), seam);
    final handle = Paint()..color = _shade(color, -0.3);
    final handles = [...sh.pillarX.map((x) => x - 0.06), if (sh.pillarX.isEmpty) firstDoor + 0.12];
    for (final x in handles) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromLTWH(x * w, doorTop + w * 0.02, w * 0.035, w * 0.008), Radius.circular(w * 0.004)),
        handle,
      );
    }
    // Ligne de caisse.
    canvas.drawLine(Offset(sh.outline.first.dx * w + w * 0.02, doorTop + w * 0.045), Offset(sh.outline.last.dx * w - w * 0.02, doorTop + w * 0.04),
        Paint()
          ..color = _shade(color, 0.18).withValues(alpha: 0.6)
          ..strokeWidth = w * 0.003);

    // Phares (avant = gauche avant la symétrie) et feux arrière.
    final front = sh.outline[1];
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(front.dx * w, front.dy * w + w * 0.004, w * 0.055, w * 0.022), Radius.circular(w * 0.008)),
      Paint()..color = const Color(0xFFF7F3D9),
    );
    final rear = sh.outline[sh.outline.length - 2];
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(rear.dx * w - w * 0.03, rear.dy * w + w * 0.01, w * 0.03, w * 0.03), Radius.circular(w * 0.006)),
      Paint()..color = const Color(0xFFC0161E),
    );

    // Roues.
    for (final x in sh.wheelX) {
      final c = Offset(x * w, sh.bottom * w);
      final r = sh.wheelR * w;
      canvas.drawCircle(c, r * 1.16, Paint()..color = const Color(0xFF141518));
      canvas.drawCircle(c, r, Paint()..color = const Color(0xFF222326));
      canvas.drawCircle(
        c,
        r * 0.62,
        Paint()
          ..shader = ui.Gradient.radial(c, r * 0.62, [const Color(0xFFE2E4E8), const Color(0xFF8C9096)]),
      );
      final spoke = Paint()
        ..color = const Color(0xFF6E7278)
        ..strokeWidth = r * 0.12;
      for (var i = 0; i < 5; i++) {
        final a = i * 2 * 3.14159265 / 5;
        canvas.drawLine(c, c + Offset.fromDirection(a, r * 0.55), spoke);
      }
      canvas.drawCircle(c, r * 0.14, Paint()..color = const Color(0xFF55595F));
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_CarPainter old) => old.style != style || old.color != color;
}

/// Dessin de profil d'une moto, à la couleur choisie (réservoir et carénage).
class MotoPicture extends StatelessWidget {
  const MotoPicture({super.key, required this.color, this.height = 160});
  final Color color;
  final double height;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: height,
      child: AspectRatio(
        aspectRatio: 1 / 0.6,
        child: CustomPaint(painter: _MotoPainter(color)),
      ),
    );
  }
}

class _MotoPainter extends CustomPainter {
  _MotoPainter(this.color);
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    Offset p(double x, double y) => Offset(x * w, y * w);
    final r = 0.15 * w;
    final front = p(0.80, 0.42);
    final rear = p(0.20, 0.42);

    // Ombre au sol.
    canvas.drawOval(
      Rect.fromCenter(center: p(0.5, 0.575), width: 0.92 * w, height: 0.03 * w),
      Paint()..color = Colors.black.withValues(alpha: 0.15),
    );

    // Bras oscillant et cadre.
    final frame = Paint()
      ..color = const Color(0xFF3A3D42)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 0.022 * w
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    canvas.drawLine(rear, p(0.45, 0.36), frame);
    canvas.drawPath(
      Path()
        ..moveTo(0.45 * w, 0.36 * w)
        ..lineTo(0.66 * w, 0.17 * w)
        ..moveTo(0.45 * w, 0.36 * w)
        ..lineTo(0.38 * w, 0.20 * w),
      frame,
    );

    // Fourche.
    canvas.drawLine(p(0.66, 0.15), front, Paint()
      ..color = const Color(0xFF8A8F96)
      ..strokeWidth = 0.025 * w
      ..strokeCap = StrokeCap.round);

    // Moteur.
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(0.40 * w, 0.26 * w, 0.17 * w, 0.13 * w), Radius.circular(0.02 * w)),
      Paint()..color = const Color(0xFF55595F),
    );

    // Échappement.
    canvas.drawPath(
      Path()
        ..moveTo(0.48 * w, 0.38 * w)
        ..quadraticBezierTo(0.35 * w, 0.43 * w, 0.22 * w, 0.32 * w),
      Paint()
        ..color = const Color(0xFFB8BCC2)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 0.028 * w
        ..strokeCap = StrokeCap.round,
    );

    // Réservoir, selle et coque arrière.
    final body = Path()
      ..moveTo(0.36 * w, 0.20 * w)
      ..quadraticBezierTo(0.46 * w, 0.11 * w, 0.62 * w, 0.14 * w)
      ..lineTo(0.64 * w, 0.20 * w)
      ..quadraticBezierTo(0.52 * w, 0.27 * w, 0.40 * w, 0.24 * w)
      ..close();
    canvas.drawPath(body, Paint()..color = color);
    canvas.drawPath(body, Paint()
      ..color = _shade(color, -0.35)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 0.004 * w);
    final tail = Path()
      ..moveTo(0.37 * w, 0.20 * w)
      ..lineTo(0.14 * w, 0.15 * w)
      ..lineTo(0.17 * w, 0.20 * w)
      ..lineTo(0.38 * w, 0.25 * w)
      ..close();
    canvas.drawPath(tail, Paint()..color = _shade(color, -0.1));
    // Selle.
    canvas.drawPath(
      Path()
        ..moveTo(0.38 * w, 0.195 * w)
        ..quadraticBezierTo(0.30 * w, 0.16 * w, 0.20 * w, 0.155 * w),
      Paint()
        ..color = const Color(0xFF1E1F22)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 0.03 * w
        ..strokeCap = StrokeCap.round,
    );

    // Guidon et phare.
    canvas.drawLine(p(0.66, 0.15), p(0.60, 0.09), Paint()
      ..color = const Color(0xFF1E1F22)
      ..strokeWidth = 0.016 * w
      ..strokeCap = StrokeCap.round);
    canvas.drawCircle(p(0.70, 0.17), 0.03 * w, Paint()..color = const Color(0xFFF7F3D9));
    // Garde-boue avant.
    canvas.drawArc(Rect.fromCircle(center: front, radius: r * 1.12), -2.6, 1.5, false, Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 0.014 * w);

    // Roues.
    for (final c in [rear, front]) {
      canvas.drawCircle(c, r, Paint()..color = const Color(0xFF141518));
      canvas.drawCircle(c, r * 0.72, Paint()..color = const Color(0xFF3A3D42));
      canvas.drawCircle(c, r * 0.60, Paint()..color = const Color(0xFFB8BCC2));
      canvas.drawCircle(c, r * 0.18, Paint()..color = const Color(0xFF55595F));
    }
  }

  @override
  bool shouldRepaint(_MotoPainter old) => old.color != color;
}

Color _shade(Color c, double amount) {
  final hsl = HSLColor.fromColor(c);
  return hsl.withLightness((hsl.lightness + amount).clamp(0.0, 1.0)).toColor();
}
