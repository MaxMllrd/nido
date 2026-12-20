import 'package:auto_diag/data/cloud_sync.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('fusion à la première connexion : rien n\'est perdu', () {
    final g = CloudSync.mergeDocs('garage.json', {
      'selected': 'a',
      'vehicles': [{'id': 'a', 'make': 'Seat'}],
    }, {
      'selected': 'b',
      'vehicles': [{'id': 'a', 'make': 'Seat (PC)'}, {'id': 'b', 'make': 'Ford'}],
    }) as Map;
    expect(g['selected'], 'a');
    expect([for (final v in g['vehicles'] as List) v['id']], ['a', 'b']);

    final h = CloudSync.mergeDocs('historique.json', [
      {'date': '2026-12-19T10:00:00', 'vehicleKey': 'V'},
    ], [
      {'date': '2026-12-19T10:00:00', 'vehicleKey': 'V'},
      {'date': '2026-12-20T10:00:00', 'vehicleKey': 'V'},
    ]) as List;
    expect(h.length, 2);
    expect(h.first['date'], '2026-12-20T10:00:00');

    final m = CloudSync.mergeDocs('maintenance.json', {
      'plans': {'a': []},
      'jobs': [{'id': '1'}],
    }, {
      'plans': {'b': []},
      'jobs': [{'id': '2'}],
    }) as Map;
    expect((m['plans'] as Map).keys.toSet(), {'a', 'b'});
    expect((m['jobs'] as List).length, 2);
  });
}
