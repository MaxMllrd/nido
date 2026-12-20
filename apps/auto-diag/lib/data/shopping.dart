/// Liste d'achat : les pièces à commander pour résoudre des codes défaut.
library;

import 'dtc_database.dart';
import 'pricing.dart';
import 'troubleshoot.dart';
import 'vehicle.dart';

class ShoppingItem {
  ShoppingItem(this.part, this.codes, this.estimate, this.level);
  final String part;

  /// Codes défaut que cette pièce peut résoudre.
  final List<String> codes;
  final PriceEstimate? estimate;
  final int level;
}

/// Sélection par défaut pour un code : la première pièce « par où commencer ».
Set<String> defaultPartsFor(String code, {Vehicle? vehicle}) {
  final parts = DtcDatabase.instance.lookup(code).parts;
  if (parts.isEmpty) return {};
  return {smartOrder(parts, vehicle: vehicle).first.part};
}

/// Regroupe les pièces cochées (une pièce commune à plusieurs codes n'apparaît
/// qu'une fois).
List<ShoppingItem> buildShoppingList(Map<String, Set<String>> selection, {Vehicle? vehicle}) {
  final byPart = <String, List<String>>{};
  for (final e in selection.entries) {
    for (final p in e.value) {
      byPart.putIfAbsent(p, () => []).add(e.key);
    }
  }
  return [
    for (final e in byPart.entries)
      ShoppingItem(e.key, e.value, estimatePart(e.key, vehicle: vehicle), penibilityFor(e.key, vehicle: vehicle).$1),
  ];
}

/// Total estimé (min, max) des pièces de la liste.
(double, double) shoppingTotal(List<ShoppingItem> items) {
  var min = 0.0, max = 0.0;
  for (final i in items) {
    min += i.estimate?.min ?? 0;
    max += i.estimate?.max ?? 0;
  }
  return (min, max);
}

/// Texte de la liste, à copier ou à garder.
String shoppingText(List<ShoppingItem> items, Vehicle v) {
  final b = StringBuffer('Liste de pièces – ${v.label}\n');
  if (v.vin.isNotEmpty) b.writeln('VIN : ${v.vin}');
  b.writeln();
  for (final i in items) {
    final price = i.estimate == null ? '' : ' (${range(i.estimate!.min, i.estimate!.max)})';
    b.writeln('- ${i.part}$price – pour ${i.codes.join(', ')}');
  }
  final (min, max) = shoppingTotal(items);
  if (max > 0) b.writeln('\nTotal estimé : ${range(min, max)}');
  return b.toString();
}
