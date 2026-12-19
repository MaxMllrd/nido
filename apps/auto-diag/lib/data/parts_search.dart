import 'vehicle.dart';

/// Construit des liens de recherche de pièces pour le véhicule choisi.
///
/// Pas de catalogue sous licence (TecDoc) pour l'instant : on ouvre une
/// recherche déjà remplie chez des vendeurs en ligne. La compatibilité
/// finale se vérifie sur leur site avec la plaque ou le VIN.
class PartsSearch {
  static String _vehicleText(Vehicle v) =>
      [v.make, v.model, v.engine, v.year].where((s) => s.isNotEmpty).join(' ');

  static Uri google(String part, Vehicle v) => Uri.https('www.google.com', '/search', {
        'q': '$part ${_vehicleText(v)}'.trim(),
      });

  static Uri oscaro(String part, Vehicle v) => Uri.https('www.oscaro.com', '/fr/search', {
        'q': '$part ${_vehicleText(v)}'.trim(),
      });

  static Uri autodoc(String part, Vehicle v) => Uri.https('www.auto-doc.fr', '/search', {
        'keyword': '$part ${_vehicleText(v)}'.trim(),
      });

  /// Liens proposés à l'utilisateur, dans l'ordre d'affichage.
  static Map<String, Uri> links(String part, Vehicle v) => {
        'Oscaro': oscaro(part, v),
        'Autodoc': autodoc(part, v),
        'Google': google(part, v),
      };
}
