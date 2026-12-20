import 'dart:async';
import 'dart:convert';
import 'dart:io';

/// Un message de la conversation avec l'assistant.
class ChatMessage {
  ChatMessage(this.role, this.content);
  final String role; // system, user, assistant
  String content;

  Map<String, String> toJson() => {'role': role, 'content': content};
}

class OllamaException implements Exception {
  OllamaException(this.message);
  final String message;
  @override
  String toString() => message;
}

/// Client pour Ollama, qui fait tourner un modèle d'IA en local sur le PC
/// (gratuit, rien n'est envoyé sur Internet).
class OllamaClient {
  OllamaClient({this.baseUrl = 'http://127.0.0.1:11434'});

  final String baseUrl;
  final HttpClient _http = HttpClient()..connectionTimeout = const Duration(seconds: 3);

  /// Modèles installés dans Ollama, ou exception si Ollama ne tourne pas.
  Future<List<String>> listModels() async {
    try {
      final req = await _http.getUrl(Uri.parse('$baseUrl/api/tags'));
      final res = await req.close().timeout(const Duration(seconds: 5));
      final body = await res.transform(utf8.decoder).join();
      if (res.statusCode != 200) throw OllamaException('Ollama a répondu ${res.statusCode}.');
      final data = jsonDecode(body) as Map<String, dynamic>;
      return [for (final m in (data['models'] as List? ?? const [])) (m as Map)['name'] as String];
    } on SocketException {
      throw OllamaException('Ollama n\'est pas lancé sur ce PC.');
    } on TimeoutException {
      throw OllamaException('Ollama ne répond pas.');
    }
  }

  /// Envoie la conversation et renvoie la réponse morceau par morceau.
  Stream<String> chat(String model, List<ChatMessage> messages) async* {
    final HttpClientResponse res;
    try {
      final req = await _http.postUrl(Uri.parse('$baseUrl/api/chat'));
      req.headers.contentType = ContentType.json;
      req.add(utf8.encode(jsonEncode({
        'model': model,
        'stream': true,
        'messages': [for (final m in messages) m.toJson()],
        // Contexte de 8 192 jetons : avec la valeur par défaut d'Ollama (2 048),
        // la fiche du véhicule et des codes serait coupée.
        'options': {'temperature': 0.2, 'num_ctx': 8192},
      })));
      res = await req.close();
    } on SocketException {
      throw OllamaException('Ollama n\'est pas lancé sur ce PC.');
    }
    if (res.statusCode != 200) {
      final body = await res.transform(utf8.decoder).join();
      throw OllamaException('Erreur Ollama (${res.statusCode}) : $body');
    }
    await for (final line in res.transform(utf8.decoder).transform(const LineSplitter())) {
      if (line.trim().isEmpty) continue;
      final data = jsonDecode(line) as Map<String, dynamic>;
      if (data['error'] != null) throw OllamaException('${data['error']}');
      final content = (data['message'] as Map?)?['content'] as String?;
      if (content != null && content.isNotEmpty) yield content;
      if (data['done'] == true) break;
    }
  }
}
