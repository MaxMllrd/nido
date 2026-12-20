import 'dart:io';

import 'package:auto_diag/data/history.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

HistoryEntry _e(DateTime d, List<String> codes, {bool cleared = false, String status = 'Enregistré'}) => HistoryEntry(
      date: d,
      vehicleKey: 'VIN:X',
      vehicleLabel: 'Renault Clio',
      vin: 'X',
      codes: [for (final c in codes) [c, status, 'Moteur (7E8)']],
      milOn: codes.isNotEmpty && !cleared,
      cleared: cleared,
      kmSinceClear: 120,
    );

void main() {
  final d1 = DateTime(2026, 12, 1, 10);
  final d2 = DateTime(2026, 12, 2, 10);
  final d3 = DateTime(2026, 12, 3, 10);
  final d4 = DateTime(2026, 12, 10, 10);

  test('suivi : effacé, revenu, disparu tout seul, toujours présent', () {
    final entries = [
      _e(d1, ['P0301', 'P0420', 'P0171']),
      _e(d2, ['P0301', 'P0420', 'P0171'], cleared: true),
      _e(d3, ['P0301', 'P0133']),
      _e(d4, ['P0301']),
    ];
    final tracks = {for (final t in buildCodeTracks(entries)) t.code: t};

    expect(tracks['P0301']!.state, TrackState.returned);
    expect(tracks['P0301']!.timesSeen, 3);
    expect(tracks['P0301']!.clearedOn, [d2]);
    expect(tracks['P0301']!.firstSeen, d1);
    expect(tracks['P0301']!.lastSeen, d4);

    expect(tracks['P0420']!.state, TrackState.cleared);
    expect(tracks['P0420']!.timesReturned, 0);

    expect(tracks['P0133']!.state, TrackState.gone); // vu le 3, absent le 10 sans effacement
    expect(tracks['P0133']!.clearedOn, isEmpty);
  });

  test('suivi : effacement en dernier', () {
    final tracks = buildCodeTracks([_e(d1, ['P0301']), _e(d2, ['P0301'], cleared: true)]);
    expect(tracks.single.state, TrackState.cleared);
  });

  test('suivi : état en attente puis enregistré', () {
    final tracks = buildCodeTracks([
      _e(d1, ['P0301'], status: 'En attente'),
      _e(d2, ['P0301'], status: 'Enregistré'),
    ]);
    expect(tracks.single.statuses, {'En attente', 'Enregistré'});
    expect(tracks.single.lastStatus, 'Enregistré');
    expect(tracks.single.state, TrackState.active);
  });

  test('CSV lisibles dans Excel', () {
    final entries = [_e(d1, ['P0301']), _e(d2, ['P0301'], cleared: true)];
    final csv = historyCsv(entries);
    expect(csv.startsWith('\uFEFF'), isTrue);
    expect(csv, contains('Effacement (codes présents avant)'));
    expect(csv, contains('P0301;Enregistré;Moteur (7E8)'));
    final suivi = tracksCsv(buildCodeTracks(entries));
    expect(suivi, contains('P0301;Effacé;Enregistré'));
    expect(suivi, contains('02/12/2026 10:00'));
  });

  test('fichiers écrits sur disque et relus', () async {
    SharedPreferences.setMockInitialValues({});
    final dir = await Directory.systemTemp.createTemp('autodiag');
    final store = HistoryStore(directoryOverride: dir);
    await store.add(_e(d1, ['P0301']));
    await store.add(_e(d2, ['P0301'], cleared: true));
    expect(store.lastSaveError, isNull);
    expect(File('${dir.path}/${HistoryStore.jsonName}').existsSync(), isTrue);
    expect(File('${dir.path}/${HistoryStore.csvName}').existsSync(), isTrue);
    expect(File('${dir.path}/${HistoryStore.tracksName}').readAsStringSync(), contains('P0301'));

    final reloaded = HistoryStore(directoryOverride: dir);
    await reloaded.load();
    expect(reloaded.entries.length, 2);
    expect(reloaded.entries.first.cleared, isTrue);
    expect(reloaded.entries.first.kmSinceClear, 120);
    await dir.delete(recursive: true);
  });
}
