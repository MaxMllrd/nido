// Apparence du véhicule dessiné dans « Mon garage » : silhouette et couleur.

enum BodyStyle {
  citadine('Citadine'),
  compacte('Compacte'),
  berline('Berline'),
  breakStyle('Break'),
  suv('SUV'),
  monospace('Monospace / ludospace'),
  utilitaire('Utilitaire'),
  coupe('Coupé');

  const BodyStyle(this.label);
  final String label;

  static BodyStyle? byName(String n) {
    for (final b in values) {
      if (b.name == n) return b;
    }
    return null;
  }
}

const _byModel = <BodyStyle, List<String>>{
  BodyStyle.utilitaire: ['trafic', 'master', 'jumper', 'boxer', 'transporter', 'crafter', 'sprinter', 'ducato', 'vito', 'jumpy', 'expert', 'transit', 'movano', 'vivaro', 'daily', 'nv200', 'proace'],
  BodyStyle.breakStyle: ['break', ' sw', 'estate', 'combi', 'variant', 'touring', 'avant', 'tourer', 'st ', 'sportstourer', 'grandtour', 'sport tourer', 'kombi'],
  BodyStyle.monospace: ['alhambra', 'touran', 'scenic', 'scénic', 'espace', 'zafira', 'picasso', 'spacetourer', 'berlingo', 'kangoo', 'sharan', 'galaxy', 's-max', 'c-max', 'partner', 'rifter', 'caddy', 'meriva', 'roomster', 'modus', 'verso', 'c8', '807', 'altea', 'lodgy', 'dokker'],
  BodyStyle.suv: ['ateca', 'arona', 'tarraco', 'tiguan', 't-roc', 't-cross', 'touareg', 'kadjar', 'captur', 'koleos', 'austral', 'arkana', '2008', '3008', '5008', 'qashqai', 'juke', 'x-trail', 'duster', 'kuga', 'puma', 'ecosport', 'sportage', 'tucson', 'kona', 'karoq', 'kodiaq', 'kamiq', 'yeti', 'q2', 'q3', 'q5', 'q7', 'x1', 'x3', 'x5', 'gla', 'glc', 'ml', 'c5 aircross', 'c3 aircross', 'formentor', 'rav4', 'c-hr', 'mokka', 'grandland', 'crossland', 'cx-5', 'outlander', 'niro', 'sorento', 'santa fe', 'evoque', 'freelander', 'xc60', 'xc90', 'xc40'],
  BodyStyle.coupe: ['coupé', 'coupe', ' tt', 'scirocco', 'rcz', 'mx-5', 'z4', 'cla', 'gt86', 'brz', 'mustang', 'camaro', '911', 'cayman', 'boxster', 'a5', 'serie 4', 'série 4'],
  BodyStyle.berline: ['passat', 'a4', 'a6', 'a8', '508', '407', '607', 'laguna', 'talisman', 'superb', 'serie 3', 'série 3', 'serie 5', 'série 5', '3er', '5er', 'classe c', 'classe e', 'c-class', 'e-class', 'mondeo', 'toledo', 'exeo', 'insignia', 'vectra', 'jetta', 'arteon', 'c5', 'avensis', 'accord', 'mazda6', 'model 3', 's60', 'giulia', 'logan'],
  BodyStyle.compacte: ['leon', 'león', 'golf', 'megane', 'mégane', '308', '307', 'focus', 'astra', 'a3', 'octavia', 'c4', 'i30', 'auris', 'corolla', 'civic', 'ceed', 'serie 1', 'série 1', 'classe a', 'a-class', 'bora', 'scala', 'rapid', 'mazda3', 'tipo', 'giulietta', 'id.3', 'zoe', 'zoé', 'megane e-tech'],
  BodyStyle.citadine: ['ibiza', 'polo', 'clio', '208', '207', '206', '108', 'c1', 'c3', 'corsa', 'fiesta', 'ka', 'yaris', 'aygo', 'twingo', 'up', 'mii', 'citigo', 'fabia', 'a1', 'sandero', 'micra', 'i10', 'i20', 'picanto', 'rio', 'swift', 'panda', '500', 'mini', 'adam', 'fox', 'lupo', 'arosa', 'jazz', 'note', 'spring', 'ds3'],
};

/// Silhouette du véhicule : celle choisie, sinon devinée d'après le modèle.
BodyStyle bodyStyleFor(String chosen, String make, String model) {
  final c = BodyStyle.byName(chosen);
  if (c != null) return c;
  final m = ' ${model.toLowerCase()} ';
  for (final e in _byModel.entries) {
    if (e.value.any(m.contains)) return e.key;
  }
  return BodyStyle.compacte;
}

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
