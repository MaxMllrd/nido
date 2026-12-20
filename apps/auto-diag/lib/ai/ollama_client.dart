import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart' show kIsWeb;

import 'net.dart';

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

  static String get _notRunning => kIsWeb
      ? 'Ollama ne marche que sur le PC. Ici, choisis une IA avec clé API dans Paramètres > Intelligence artificielle.'
      : 'Ollama n\'est pas lancé sur ce PC.';

  /// Modèles installés dans Ollama, ou exception si Ollama ne tourne pas.
  Future<List<String>> listModels() async {
    try {
      final (status, body) = await httpGet(Uri.parse('$baseUrl/api/tags'), const {}, timeout: const Duration(seconds: 5));
      if (status != 200) throw OllamaException('Ollama a répondu $status.');
      final data = jsonDecode(body) as Map<String, dynamic>;
      return [for (final m in (data['models'] as List? ?? const [])) (m as Map)['name'] as String];
    } on ClientException {
      throw OllamaException(_notRunning);
    } on TimeoutException {
      throw OllamaException('Ollama ne répond pas.');
    }
  }

  /// Envoie la conversation et renvoie la réponse morceau par morceau.
  Stream<String> chat(String model, List<ChatMessage> messages) async* {
    final LineResponse res;
    try {
      res = await httpPostStream(Uri.parse('$baseUrl/api/chat'), const {}, {
        'model': model,
        'stream': true,
        'messages': [for (final m in messages) m.toJson()],
        // Contexte de 8 192 jetons : avec la valeur par défaut d'Ollama (2 048),
        // la fiche du véhicule et des codes serait coupée.
        'options': {'temperature': 0.2, 'num_ctx': 8192},
      });
    } on ClientException {
      throw OllamaException(_notRunning);
    }
    if (res.statusCode != 200) {
      final body = await res.body();
      throw OllamaException('Erreur Ollama (${res.statusCode}) : $body');
    }
    await for (final line in res.lines) {
      if (line.trim().isEmpty) continue;
      final data = jsonDecode(line) as Map<String, dynamic>;
      if (data['error'] != null) throw OllamaException('${data['error']}');
      final content = (data['message'] as Map?)?['content'] as String?;
      if (content != null && content.isNotEmpty) yield content;
      if (data['done'] == true) break;
    }
  }
}
