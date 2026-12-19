import 'package:flutter/material.dart';

/// Petite courbe d'historique.
class Sparkline extends StatelessWidget {
  const Sparkline({super.key, required this.data, required this.min, required this.max, this.color});
  final List<double> data;
  final double min;
  final double max;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return CustomPaint(
      painter: _SparkPainter(data, min, max, color ?? Theme.of(context).colorScheme.primary),
      size: Size.infinite,
    );
  }
}

class _SparkPainter extends CustomPainter {
  _SparkPainter(this.data, this.min, this.max, this.color);
  final List<double> data;
  final double min;
  final double max;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    if (data.length < 2) return;
    var lo = min;
    var hi = max;
    // Ajuste l'échelle si les valeurs sortent de la plage prévue.
    for (final v in data) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    final span = (hi - lo) == 0 ? 1 : hi - lo;
    final path = Path();
    final dx = size.width / (data.length - 1);
    for (var i = 0; i < data.length; i++) {
      final x = i * dx;
      final y = size.height - (data[i] - lo) / span * size.height;
      if (i == 0) {
        path.moveTo(x, y);
      } else {
        path.lineTo(x, y);
      }
    }
    final fill = Path.from(path)
      ..lineTo(size.width, size.height)
      ..lineTo(0, size.height)
      ..close();
    canvas.drawPath(fill, Paint()..color = color.withValues(alpha: 0.12));
    canvas.drawPath(
      path,
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2,
    );
  }

  @override
  bool shouldRepaint(covariant _SparkPainter old) => true;
}
