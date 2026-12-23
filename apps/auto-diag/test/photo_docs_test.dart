import 'dart:io';
import 'dart:typed_data';

import 'package:auto_diag/data/car_photo.dart';
import 'package:auto_diag/data/storage.dart';
import 'package:auto_diag/data/vehicle.dart';
import 'package:auto_diag/data/vehicle_docs.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Faux serveur : une photo par véhicule, avec versions.
class FakeCloud implements PhotoCloud {
  VehicleDoc? doc;
  Uint8List? bytes;
  int uploads = 0;
  int trashed = 0;
  bool offline = false;

  void _check() {
    if (offline) throw const SocketException('hors ligne');
  }

  @override
  Future<VehicleDoc?> photo(Vehicle v) async {
    _check();
    return doc;
  }

  @override
  Future<VehicleDoc?> putPhoto(Vehicle v, Uint8List b, String mime) async {
    _check();
    uploads++;
    bytes = b;
    doc = VehicleDoc(
      id: doc?.id ?? 'doc1',
      title: 'Photo',
      tags: [vehicleTag(v), photoTag],
      path: 'u/${uploads}.jpg',
      mime: mime,
      size: b.length,
      version: (doc?.version ?? 0) + 1,
      modified: DateTime.now(),
    );
    return doc;
  }

  @override
  Future<Uint8List> download(VehicleDoc d) async {
    _check();
    return bytes!;
  }

  @override
  Future<void> trash(VehicleDoc d) async {
    _check();
    trashed++;
    doc = null;
    bytes = null;
  }
}

Uint8List img(int fill) => Uint8List.fromList(List.filled(2000, fill));

void main() {
  late FakeCloud cloud;
  final v = Vehicle(id: 'v1', make: 'Peugeot', model: '308');

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    AppStorage.override = await Directory.systemTemp.createTemp('autodiag_photo');
    cloud = FakeCloud();
    CarPhotos.cloud = () => cloud;
    CarPhotos.resetChecks();
  });

  tearDown(() => CarPhotos.cloud = null);

  test('ma photo part dans les Documents de Nido', () async {
    expect(await CarPhotos().saveOwn(v, img(1), fileName: 'ma.png'), isNull);
    expect(cloud.uploads, 1);
    expect(cloud.doc!.mime, 'image/png');
    expect((await CarPhotos().stored(v))!.source, PhotoSource.mine);
    // Déjà à jour : pas de nouveau téléchargement ni d'envoi.
    expect(await CarPhotos().syncOwn(v, force: true), isFalse);
    expect(cloud.uploads, 1);
  });

  test('une photo changée sur un autre appareil arrive ici', () async {
    await CarPhotos().saveOwn(v, img(1));
    // Autre appareil : nouvelle version sur le serveur.
    await cloud.putPhoto(v, img(2), 'image/jpeg');
    expect(await CarPhotos().syncOwn(v, force: true), isTrue);
    expect((await CarPhotos().stored(v))!.bytes.first, 2);
  });

  test('un nouvel appareil récupère la photo du serveur', () async {
    await cloud.putPhoto(v, img(3), 'image/jpeg');
    expect(await CarPhotos().stored(v), isNull);
    expect(await CarPhotos().syncOwn(v, force: true), isTrue);
    expect((await CarPhotos().stored(v))!.bytes.first, 3);
  });

  test('retirée sur un autre appareil : retirée ici aussi', () async {
    await CarPhotos().saveOwn(v, img(1));
    cloud.doc = null;
    expect(await CarPhotos().syncOwn(v, force: true), isTrue);
    expect(await CarPhotos().stored(v), isNull);
  });

  test('hors ligne : la photo attend puis part au retour du réseau', () async {
    cloud.offline = true;
    expect(await CarPhotos().saveOwn(v, img(4)), contains('plus tard'));
    expect((await CarPhotos().stored(v))!.source, PhotoSource.mine);
    cloud.offline = false;
    await CarPhotos().syncOwn(v, force: true);
    expect(cloud.uploads, 1);
    expect(cloud.bytes!.first, 4);
  });

  test('retour à la photo du modèle hors ligne : terminé au retour du réseau', () async {
    await CarPhotos().saveOwn(v, img(1));
    cloud.offline = true;
    await CarPhotos().removeOwn(v);
    expect(cloud.doc, isNotNull);
    cloud.offline = false;
    await CarPhotos().syncOwn(v, force: true);
    expect(cloud.trashed, 1);
    expect(await CarPhotos().stored(v), isNull);
  });

  test('pas connecté : tout reste sur l\'appareil', () async {
    CarPhotos.cloud = () => null;
    expect(await CarPhotos().saveOwn(v, img(5)), isNull);
    expect(await CarPhotos().syncOwn(v, force: true), isFalse);
    expect(cloud.uploads, 0);
  });

  test('genres et types de documents', () {
    expect(mimeFor('carte-grise.PDF'), 'application/pdf');
    expect(mimeFor('photo.jpeg'), 'image/jpeg');
    expect(docKindLabel('controle-technique'), 'Contrôle technique');
    final d = VehicleDoc.fromRow({
      'id': 'x', 'titre': 'CT 2026', 'tags': ['vehicule:v1', 'autodiag', 'controle-technique'],
      'chemin': 'u/a.pdf', 'mime': 'application/pdf', 'taille': 1234, 'version': 1, 'modifie_le': '2026-12-23T01:00:00Z',
    });
    expect(d.kind, 'controle-technique');
    expect(d.isPdf, isTrue);
  });
}
