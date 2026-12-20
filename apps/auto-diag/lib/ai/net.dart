import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

export 'package:http/http.dart' show ClientException;

/// Accès réseau des assistants IA, identique sur le PC et dans le navigateur.
final http.Client _client = http.Client();

/// GET : code HTTP et corps de la réponse.
Future<(int, String)> httpGet(Uri url, Map<String, String> headers,
    {Duration timeout = const Duration(seconds: 15)}) async {
  final res = await _client.get(url, headers: headers).timeout(timeout);
  return (res.statusCode, utf8.decode(res.bodyBytes, allowMalformed: true));
}

/// Réponse lue ligne par ligne (flux SSE ou JSON par ligne).
class LineResponse {
  LineResponse(this.statusCode, this._stream);
  final int statusCode;
  final Stream<List<int>> _stream;

  Stream<String> get lines => _stream.transform(utf8.decoder).transform(const LineSplitter());
  Future<String> body() => _stream.transform(utf8.decoder).join();
}

/// POST JSON dont la réponse arrive petit à petit.
Future<LineResponse> httpPostStream(Uri url, Map<String, String> headers, Object body,
    {Duration connectTimeout = const Duration(seconds: 30)}) async {
  final req = http.Request('POST', url)
    ..headers.addAll({'Content-Type': 'application/json', ...headers})
    ..body = jsonEncode(body);
  final res = await _client.send(req).timeout(connectTimeout);
  return LineResponse(res.statusCode, res.stream);
}
