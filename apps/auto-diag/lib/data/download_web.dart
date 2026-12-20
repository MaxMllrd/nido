import 'dart:js_interop';
import 'dart:typed_data';

import 'package:web/web.dart' as web;

/// Version en ligne : propose le fichier au téléchargement (ou l'ouvre sur iPhone).
void downloadBytes(List<int> bytes, String fileName, String mime) {
  final blob = web.Blob([Uint8List.fromList(bytes).toJS].toJS, web.BlobPropertyBag(type: mime));
  final url = web.URL.createObjectURL(blob);
  final a = web.HTMLAnchorElement()
    ..href = url
    ..download = fileName;
  web.document.body?.append(a);
  a.click();
  a.remove();
  Future<void>.delayed(const Duration(seconds: 30), () => web.URL.revokeObjectURL(url));
}
