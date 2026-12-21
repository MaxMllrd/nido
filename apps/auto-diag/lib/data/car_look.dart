// Couleur du véhicule (fond de la vignette quand il n'a pas encore de photo).

/// Teintes de carrosserie courantes.
const carColors = <(String, int)>[
  ('Blanc', 0xFFF4F4F2),
  ('Gris argent', 0xFFB8BCC2),
  ('Gris foncé', 0xFF55595F),
  ('Noir', 0xFF1E1F22),
  ('Bleu', 0xFF2E64C8),
  ('Bleu foncé', 0xFF1C2E5A),
  ('Bleu ciel', 0xFF7EB6E6),
  ('Rouge', 0xFFC8202A),
  ('Bordeaux', 0xFF6E1A2A),
  ('Orange', 0xFFE8742A),
  ('Jaune', 0xFFF2C81E),
  ('Vert', 0xFF2F7D4A),
  ('Vert kaki', 0xFF6B7451),
  ('Beige', 0xFFCDBB98),
  ('Marron', 0xFF6A4A33),
];

const defaultCarColor = 0xFFB8BCC2;

String colorName(int? argb) {
  for (final (n, c) in carColors) {
    if (c == argb) return n;
  }
  return argb == null ? 'Gris argent' : 'Personnalisée';
}
