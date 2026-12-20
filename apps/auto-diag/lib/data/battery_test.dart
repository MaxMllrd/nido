/// Test batterie et alternateur à partir de la tension lue par l'adaptateur.
library;

import 'health.dart';

class BatteryVerdict {
  BatteryVerdict(this.title, this.value, this.normal, this.level, this.advice);
  final String title;
  final String value;
  final String normal;
  final HealthLevel level;
  final String advice;
}

String _v(double v) => '${v.toStringAsFixed(2).replaceAll('.', ',')} V';

/// Charge approximative d'une batterie au plomb au repos.
int restChargePercent(double v) {
  const table = [(12.7, 100), (12.5, 80), (12.4, 70), (12.2, 50), (12.0, 25), (11.8, 10)];
  for (final (volt, pct) in table) {
    if (v >= volt) return pct;
  }
  return 0;
}

List<BatteryVerdict> evaluateBattery({double? rest, double? crankMin, double? running, double? loaded}) {
  final out = <BatteryVerdict>[];
  if (rest != null) {
    final pct = restChargePercent(rest);
    out.add(BatteryVerdict(
      'Batterie au repos',
      '${_v(rest)} (environ $pct %)',
      '12,5 à 12,8 V',
      rest >= 12.4 ? HealthLevel.ok : rest >= 12.2 ? HealthLevel.warn : HealthLevel.alert,
      rest >= 12.4
          ? 'Batterie bien chargée. Juste après un trajet, la tension peut paraître un peu haute.'
          : rest >= 12.2
              ? 'Batterie à moitié chargée : roule ou recharge-la, puis refais le test.'
              : 'Batterie déchargée : recharge-la avant de conclure. Si elle se vide encore, cherche une consommation à l\'arrêt.',
    ));
  }
  if (crankMin != null) {
    out.add(BatteryVerdict(
      'Pendant le démarrage',
      'minimum ${_v(crankMin)}',
      'plus de 10 V',
      crankMin >= 10.0 ? HealthLevel.ok : crankMin >= 9.6 ? HealthLevel.warn : HealthLevel.alert,
      crankMin >= 10.0
          ? 'La batterie encaisse bien le démarrage.'
          : crankMin >= 9.6
              ? 'Batterie fatiguée : elle risque de lâcher par temps froid.'
              : 'Batterie faible (ou démarreur qui force) : prévois son remplacement.',
    ));
  }
  if (running != null) {
    out.add(BatteryVerdict(
      'Charge au ralenti',
      _v(running),
      '13,5 à 14,8 V',
      running < 13.0 || running > 15.0 ? HealthLevel.alert : running < 13.5 ? HealthLevel.warn : HealthLevel.ok,
      running < 13.5
          ? 'Charge trop faible : courroie qui patine, alternateur ou régulateur.'
          : running > 15.0
              ? 'Surcharge : régulateur d\'alternateur défaillant, la batterie va souffrir.'
              : 'L\'alternateur charge correctement.',
    ));
  }
  if (loaded != null) {
    out.add(BatteryVerdict(
      'Charge avec consommateurs',
      _v(loaded),
      'plus de 13,2 V',
      loaded >= 13.2 ? HealthLevel.ok : loaded >= 12.8 ? HealthLevel.warn : HealthLevel.alert,
      loaded >= 13.2
          ? 'L\'alternateur tient la charge.'
          : 'L\'alternateur n\'arrive pas à suivre : alternateur fatigué, courroie ou masse à vérifier.',
    ));
  }
  return out;
}

/// Lit « 12.6V » → 12.6.
double? parseVolt(String s) => double.tryParse(RegExp(r'\d+[.,]\d+').firstMatch(s)?.group(0)?.replaceAll(',', '.') ?? '');
