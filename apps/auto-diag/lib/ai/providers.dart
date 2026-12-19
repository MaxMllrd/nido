import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:shared_preferences/shared_preferences.dart';

import 'ollama_client.dart';

export 'ollama_client.dart' show ChatMessage, OllamaException;

/// Type de fournisseur d'IA.
enum ProviderKind {
  ollama('Ollama (sur ce PC)', 'http://127.0.0.1:11434', needsKey: false, local: true),
  lmStudio('LM Studio (sur ce PC)', 'http://127.0.0.1:1234/v1', needsKey: false, local: true),
  openai('OpenAI', 'https://api.openai.com/v1', needsKey: true),
  anthropic('Anthropic (Claude)', 'https://api.anthropic.com/v1', needsKey: true),
  mistral('Mistral AI', 'https://api.mistral.ai/v1', needsKey: true),
  gemini('Google Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai', needsKey: true),
  groq('Groq', 'https://api.groq.com/openai/v1', needsKey: true),
  openrouter('OpenRouter', 'https://openrouter.ai/api/v1', needsKey: true),
  custom('Autre (compatible OpenAI)', 'http://127.0.0.1:8080/v1', needsKey: false);

  const ProviderKind(this.label, this.defaultUrl, {required this.needsKey, this.local = false});
  final String label;
  final String defaultUrl;
  final bool needsKey;
  final bool local;
}

/// Réglages de l'IA, enregistrés sur le PC uniquement.
class AiSettings {
  AiSettings({this.kind = ProviderKind.ollama, String? baseUrl, this.apiKey = '', this.model = ''})
      : baseUrl = baseUrl ?? kind.defaultUrl;

  ProviderKind kind;
  String baseUrl;
  String apiKey;
  String model;

  static Future<AiSettings> load() async {
    final p = await SharedPreferences.getInstance();
    final kind = ProviderKind.values.firstWhere((k) => k.name == p.getString('ai.kind'), orElse: () => ProviderKind.ollama);
    return AiSettings(
      kind: kind,
      baseUrl: p.getString('ai.url.${kind.name}') ?? kind.defaultUrl,
      apiKey: p.getString('ai.key.${kind.name}') ?? '',
      model: p.getString('ai.model.${kind.name}') ?? '',
    );
  }

  /// Change de fournisseur en reprenant ses réglages déjà saisis.
  static Future<AiSettings> forKind(ProviderKind kind) async {
    final p = await SharedPreferences.getInstance();
    return AiSettings(
      kind: kind,
      baseUrl: p.getString('ai.url.${kind.name}') ?? kind.defaultUrl,
      apiKey: p.getString('ai.key.${kind.name}') ?? '',
      model: p.getString('ai.model.${kind.name}') ?? '',
    );
  }

  Future<void> save() async {
    final p = await SharedPreferences.getInstance();
    await p.setString('ai.kind', kind.name);
    await p.setString('ai.url.${kind.name}', baseUrl);
    await p.setString('ai.key.${kind.name}', apiKey);
    await p.setString('ai.model.${kind.name}', model);
  }

  AiClient client() => switch (kind) {
        ProviderKind.ollama => OllamaAdapter(OllamaClient(baseUrl: baseUrl)),
        ProviderKind.anthropic => AnthropicClient(baseUrl, apiKey),
        _ => OpenAiCompatibleClient(baseUrl, apiKey, kind.label),
      };
}

/// Interface commune à tous les fournisseurs.
abstract class AiClient {
  Future<List<String>> listModels();
  Stream<String> chat(String model, List<ChatMessage> messages);
}

class OllamaAdapter implements AiClient {
  OllamaAdapter(this.inner);
  final OllamaClient inner;
  @override
  Future<List<String>> listModels() => inner.listModels();
  @override
  Stream<String> chat(String model, List<ChatMessage> messages) => inner.chat(model, messages);
}

final HttpClient _http = HttpClient()..connectionTimeout = const Duration(seconds: 5);

Future<(int, String)> _get(Uri url, Map<String, String> headers) async {
  final req = await _http.getUrl(url);
  headers.forEach(req.headers.set);
  final res = await req.close().timeout(const Duration(seconds: 15));
  return (res.statusCode, await res.transform(utf8.decoder).join());
}

/// Lit un flux SSE (« data: … ») ligne par ligne.
Stream<String> _sseData(HttpClientResponse res) async* {
  await for (final line in res.transform(utf8.decoder).transform(const LineSplitter())) {
    if (line.startsWith('data:')) yield line.substring(5).trim();
  }
}

String _errorText(int status, String body) {
  try {
    final j = jsonDecode(body);
    final e = j is Map ? (j['error'] is Map ? j['error']['message'] : j['error'] ?? j['message']) : null;
    if (e != null) return 'Erreur $status : $e';
  } catch (_) {}
  if (status == 401 || status == 403) return 'Clé API refusée (erreur $status).';
  return 'Erreur $status : $body';
}

/// OpenAI, Mistral, Groq, OpenRouter, Gemini, LM Studio… (format OpenAI).
class OpenAiCompatibleClient implements AiClient {
  OpenAiCompatibleClient(this.baseUrl, this.apiKey, this.name);
  final String baseUrl;
  final String apiKey;
  final String name;

  Map<String, String> get _headers => {if (apiKey.isNotEmpty) 'Authorization': 'Bearer $apiKey'};

  @override
  Future<List<String>> listModels() async {
    try {
      final (status, body) = await _get(Uri.parse('$baseUrl/models'), _headers);
      if (status != 200) throw OllamaException(_errorText(status, body));
      final data = jsonDecode(body) as Map<String, dynamic>;
      final list = [for (final m in (data['data'] as List? ?? const [])) '${(m as Map)['id']}'];
      list.sort();
      return list;
    } on SocketException {
      throw OllamaException('$name ne répond pas à l\'adresse $baseUrl.');
    } on TimeoutException {
      throw OllamaException('$name ne répond pas.');
    }
  }

  @override
  Stream<String> chat(String model, List<ChatMessage> messages) async* {
    final HttpClientResponse res;
    try {
      final req = await _http.postUrl(Uri.parse('$baseUrl/chat/completions'));
      req.headers.contentType = ContentType.json;
      _headers.forEach(req.headers.set);
      req.add(utf8.encode(jsonEncode({
        'model': model,
        'stream': true,
        'messages': [for (final m in messages) m.toJson()],
      })));
      res = await req.close();
    } on SocketException {
      throw OllamaException('$name ne répond pas à l\'adresse $baseUrl.');
    }
    if (res.statusCode != 200) {
      throw OllamaException(_errorText(res.statusCode, await res.transform(utf8.decoder).join()));
    }
    await for (final data in _sseData(res)) {
      if (data == '[DONE]') break;
      final j = jsonDecode(data) as Map<String, dynamic>;
      final choices = j['choices'] as List?;
      if (choices == null || choices.isEmpty) continue;
      final content = ((choices.first as Map)['delta'] as Map?)?['content'];
      if (content is String && content.isNotEmpty) yield content;
    }
  }
}

/// API Claude d'Anthropic (Messages API en HTTP direct, pas de SDK Dart officiel).
class AnthropicClient implements AiClient {
  AnthropicClient(this.baseUrl, this.apiKey);
  final String baseUrl;
  final String apiKey;

  static const apiVersion = '2026-10-21';

  /// Modèles qui acceptent le repli automatique côté serveur en cas de refus.
  static const _fallbackModels = {'claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5'};

  Map<String, String> get _headers => {'x-api-key': apiKey, 'anthropic-version': apiVersion};

  @override
  Future<List<String>> listModels() async {
    if (apiKey.isEmpty) throw OllamaException('Saisis ta clé API Anthropic.');
    try {
      final (status, body) = await _get(Uri.parse('$baseUrl/models?limit=100'), _headers);
      if (status != 200) throw OllamaException(_errorText(status, body));
      final data = jsonDecode(body) as Map<String, dynamic>;
      return [for (final m in (data['data'] as List? ?? const [])) '${(m as Map)['id']}'];
    } on SocketException {
      throw OllamaException('Impossible de joindre l\'API Anthropic.');
    }
  }

  @override
  Stream<String> chat(String model, List<ChatMessage> messages) async* {
    final system = messages.where((m) => m.role == 'system').map((m) => m.content).join('\n\n');
    final convo = messages.where((m) => m.role != 'system').toList();
    final useFallback = _fallbackModels.contains(model);
    final HttpClientResponse res;
    try {
      final req = await _http.postUrl(Uri.parse('$baseUrl/messages'));
      req.headers.contentType = ContentType.json;
      _headers.forEach(req.headers.set);
      if (useFallback) req.headers.set('anthropic-beta', 'server-side-fallback-2026-07-01');
      req.add(utf8.encode(jsonEncode({
        'model': model,
        'max_tokens': 16000,
        'stream': true,
        if (system.isNotEmpty) 'system': system,
        'messages': [for (final m in convo) m.toJson()],
        if (useFallback) 'fallbacks': 'default',
      })));
      res = await req.close();
    } on SocketException {
      throw OllamaException('Impossible de joindre l\'API Anthropic.');
    }
    if (res.statusCode != 200) {
      throw OllamaException(_errorText(res.statusCode, await res.transform(utf8.decoder).join()));
    }
    await for (final data in _sseData(res)) {
      final j = jsonDecode(data) as Map<String, dynamic>;
      switch (j['type']) {
        case 'content_block_delta':
          final delta = j['delta'] as Map?;
          if (delta?['type'] == 'text_delta') yield '${delta!['text']}';
        case 'message_delta':
          if ((j['delta'] as Map?)?['stop_reason'] == 'refusal') {
            yield '\n\n(Le modèle a refusé de répondre à cette demande.)';
          }
        case 'error':
          throw OllamaException('${(j['error'] as Map?)?['message'] ?? data}');
        case 'message_stop':
          return;
      }
    }
  }
}

/// IA locales trouvées sur le PC (Ollama, LM Studio), avec leurs modèles.
Future<Map<ProviderKind, List<String>>> detectLocalAi() async {
  final out = <ProviderKind, List<String>>{};
  for (final k in [ProviderKind.ollama, ProviderKind.lmStudio]) {
    try {
      final models = await AiSettings(kind: k).client().listModels();
      out[k] = models;
    } catch (_) {}
  }
  return out;
}
