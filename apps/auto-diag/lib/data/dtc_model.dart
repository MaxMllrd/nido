/// Description d'un code défaut en français.
class DtcInfo {
  const DtcInfo({
    required this.code,
    required this.phrase,
    required this.title,
    this.parts = const [],
    this.exact = true,
  });

  /// Code (ex. P0301).
  final String code;

  /// Phrase en langage courant qui explique le problème.
  final String phrase;

  /// Intitulé officiel du code, traduit en français.
  final String title;

  /// Pièces le plus souvent en cause, de la plus probable à la moins probable.
  final List<String> parts;

  /// `false` si le code n'est pas dans la base et que la description est
  /// déduite de sa famille (description approximative).
  final bool exact;
}
