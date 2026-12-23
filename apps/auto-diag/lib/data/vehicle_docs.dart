// Documents du véhicule (carte grise, factures, contrôles techniques…) et sa
// photo, rangés dans le service Documents de Nido (Nido Core) :
// fichiers dans le bucket privé « documents » (dossier du propriétaire),
// fiches dans core_documents, toutes les écritures par les fonctions
// core_document_* du serveur (supabase/migrations/20261220214258_core_documents.sql).
//
// Le véhicule n'a pas de ligne à lui sur le serveur (le garage est un
// document JSON) : une fiche est rattachée à un véhicule par l'étiquette
// « vehicule:<id> », avec le module « autodiag ». Aucune migration n'est
// nécessaire. Les documents apparaissent aussi dans Nido › Documents.

import 'dart:math';
import 'dart:typed_data';

import 'package:supabase/supabase.dart';

import 'vehicle.dart';

/// Genres de documents proposés (étiquette, libellé).
const docKinds = <(String, String)>[
  ('carte-grise', 'Carte grise'),
  ('facture', 'Facture'),
  ('controle-technique', 'Contrôle technique'),
  ('assurance', 'Assurance'),
  ('entretien', 'Carnet d\'entretien'),
  ('notice', 'Notice'),
  ('autre', 'Autre'),
];

String docKindLabel(String tag) {
  for (final (t, l) in docKinds) {
    if (t == tag) return l;
  }
  return 'Document';
}

/// Étiquette de la photo du véhicule (une seule par véhicule, avec versions).
const photoTag = 'photo-vehicule';

String vehicleTag(Vehicle v) => 'vehicule:${v.id}';

/// Une fiche de core_documents vue par Auto dIAg.
class VehicleDoc {
  VehicleDoc({
    required this.id,
    required this.title,
    required this.tags,
    required this.path,
    required this.mime,
    required this.size,
    required this.version,
    required this.modified,
  });

  factory VehicleDoc.fromRow(Map<String, dynamic> r) => VehicleDoc(
        id: r['id'] as String,
        title: r['titre'] as String? ?? '',
        tags: [for (final t in (r['tags'] as List? ?? const [])) t as String],
        path: r['chemin'] as String,
        mime: r['mime'] as String? ?? 'application/octet-stream',
        size: (r['taille'] as num?)?.toInt() ?? 0,
        version: (r['version'] as num?)?.toInt() ?? 1,
        modified: DateTime.tryParse(r['modifie_le'] as String? ?? '')?.toLocal() ?? DateTime.now(),
      );

  final String id;
  final String title;
  final List<String> tags;
  final String path;
  final String mime;
  final int size;
  final int version;
  final DateTime modified;

  /// Genre (carte grise, facture…), d'après les étiquettes.
  String get kind {
    for (final (t, _) in docKinds) {
      if (tags.contains(t)) return t;
    }
    return 'autre';
  }

  bool get isImage => mime.startsWith('image/');
  bool get isPdf => mime == 'application/pdf';
}

/// Type d'un fichier d'après son extension (le serveur relit le vrai type).
String mimeFor(String fileName) {
  final ext = fileName.split('.').last.toLowerCase();
  return switch (ext) {
    'pdf' => 'application/pdf',
    'jpg' || 'jpeg' => 'image/jpeg',
    'png' => 'image/png',
    'webp' => 'image/webp',
    'heic' => 'image/heic',
    'gif' => 'image/gif',
    'txt' => 'text/plain',
    _ => 'application/octet-stream',
  };
}

String _ext(String mime) => switch (mime) {
      'application/pdf' => 'pdf',
      'image/jpeg' => 'jpg',
      'image/png' => 'png',
      'image/webp' => 'webp',
      'image/heic' => 'heic',
      'image/gif' => 'gif',
      'text/plain' => 'txt',
      _ => 'bin',
    };

/// Nom de fichier aléatoire (le titre lisible est dans la fiche).
String _randomName(String mime) {
  final r = Random.secure();
  final hex = List.generate(16, (_) => r.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
  return '$hex.${_ext(mime)}';
}

/// Erreur rédigée en français pour l'écran.
class DocsException implements Exception {
  DocsException(this.message);
  final String message;
  @override
  String toString() => message;
}

/// Accès aux Documents de Nido pour un compte connecté.
/// Ce dont la photo a besoin côté serveur (remplacé par un faux dans les tests).
abstract class PhotoCloud {
  Future<VehicleDoc?> photo(Vehicle v);
  Future<VehicleDoc?> putPhoto(Vehicle v, Uint8List bytes, String mime);
  Future<Uint8List> download(VehicleDoc d);
  Future<void> trash(VehicleDoc d);
}

class VehicleDocs implements PhotoCloud {
  VehicleDocs(this._client, this._userId);
  final SupabaseClient _client;
  final String _userId;

  static const bucket = 'documents';
  static const maxBytes = 20 * 1024 * 1024; // limite du bucket

  static const _columns = 'id, titre, tags, chemin, mime, taille, version, modifie_le';

  /// Documents du véhicule (hors photo), les plus récents d'abord.
  Future<List<VehicleDoc>> list(Vehicle v) async {
    final rows = await _client
        .from('core_documents')
        .select(_columns)
        .eq('proprietaire', _userId)
        .eq('module', 'autodiag')
        .contains('tags', [vehicleTag(v)])
        .isFilter('supprime_le', null)
        .order('modifie_le', ascending: false);
    return [
      for (final r in rows)
        if (!((r['tags'] as List?)?.contains(photoTag) ?? false)) VehicleDoc.fromRow(r),
    ];
  }

  /// Fiche de la photo du véhicule, ou null.
  @override
  Future<VehicleDoc?> photo(Vehicle v) async {
    final rows = await _client
        .from('core_documents')
        .select(_columns)
        .eq('proprietaire', _userId)
        .eq('module', 'autodiag')
        .contains('tags', [vehicleTag(v), photoTag])
        .isFilter('supprime_le', null)
        .order('modifie_le', ascending: false)
        .limit(1);
    return rows.isEmpty ? null : VehicleDoc.fromRow(rows.first);
  }

  Future<String> _upload(Uint8List bytes, String mime) async {
    if (bytes.length > maxBytes) {
      throw DocsException('Fichier trop lourd (${(bytes.length / 1048576).toStringAsFixed(1)} Mo) : 20 Mo au plus.');
    }
    final path = '$_userId/${_randomName(mime)}';
    try {
      await _client.storage.from(bucket).uploadBinary(path, bytes, fileOptions: FileOptions(contentType: mime));
    } on StorageException catch (e) {
      throw DocsException('Dépôt du fichier impossible : ${e.message}');
    }
    return path;
  }

  Future<void> _forget(String path) async {
    try {
      await _client.storage.from(bucket).remove([path]); // fichier orphelin
    } catch (_) {}
  }

  static String _folder(Vehicle v) {
    final label = [v.make, v.model].where((e) => e.isNotEmpty).join(' ');
    final name = label.isEmpty ? 'Auto dIAg' : 'Auto dIAg – $label';
    return name.length > 100 ? name.substring(0, 100) : name;
  }

  /// Range un document du véhicule. Renvoie sa fiche.
  Future<VehicleDoc> add(Vehicle v, {required Uint8List bytes, required String fileName, required String kind, required String title}) async {
    final mime = mimeFor(fileName);
    final path = await _upload(bytes, mime);
    try {
      final t = title.trim().isEmpty ? docKindLabel(kind) : title.trim();
      await _client.rpc('core_document_ajouter', params: {
        'p_chemin': path,
        'p_titre': t.length > 200 ? t.substring(0, 200) : t,
        'p_module': 'autodiag',
        'p_dossier': _folder(v),
        'p_tags': [vehicleTag(v), 'autodiag', kind],
      });
    } on PostgrestException catch (e) {
      await _forget(path);
      throw DocsException('Rangement impossible : ${e.message}');
    }
    final docs = await list(v);
    return docs.firstWhere((d) => d.path == path, orElse: () => docs.first);
  }

  /// Dépose la photo du véhicule (nouvelle version si elle existe déjà).
  @override
  Future<VehicleDoc?> putPhoto(Vehicle v, Uint8List bytes, String mime) async {
    final path = await _upload(bytes, mime);
    try {
      final existing = await photo(v);
      if (existing != null) {
        await _client.rpc('core_document_nouvelle_version', params: {'p_document': existing.id, 'p_chemin': path});
      } else {
        final label = [v.make, v.model].where((e) => e.isNotEmpty).join(' ');
        await _client.rpc('core_document_ajouter', params: {
          'p_chemin': path,
          'p_titre': label.isEmpty ? 'Photo du véhicule' : 'Photo – $label',
          'p_module': 'autodiag',
          'p_dossier': _folder(v),
          'p_tags': [vehicleTag(v), 'autodiag', photoTag],
        });
      }
    } on PostgrestException catch (e) {
      await _forget(path);
      throw DocsException('Envoi de la photo impossible : ${e.message}');
    }
    return photo(v);
  }

  @override
  Future<Uint8List> download(VehicleDoc d) async {
    try {
      return await _client.storage.from(bucket).download(d.path);
    } on StorageException catch (e) {
      throw DocsException('Téléchargement impossible : ${e.message}');
    }
  }

  /// Lien temporaire (5 minutes) pour ouvrir le fichier.
  Future<Uri> link(VehicleDoc d) async {
    try {
      return Uri.parse(await _client.storage.from(bucket).createSignedUrl(d.path, 300));
    } on StorageException catch (e) {
      throw DocsException('Ouverture impossible : ${e.message}');
    }
  }

  Future<void> rename(VehicleDoc d, String title) async {
    try {
      await _client.rpc('core_document_modifier', params: {'p_document': d.id, 'p_titre': title});
    } on PostgrestException catch (e) {
      throw DocsException('Modification impossible : ${e.message}');
    }
  }

  /// Met le document à la corbeille de Nido (récupérable 30 jours).
  @override
  Future<void> trash(VehicleDoc d) async {
    try {
      await _client.rpc('core_document_corbeille', params: {'p_document': d.id});
    } on PostgrestException catch (e) {
      throw DocsException('Suppression impossible : ${e.message}');
    }
  }
}
