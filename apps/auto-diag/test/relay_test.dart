import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:auto_diag/ai/providers.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({'ai.kind': 'gemini', 'ai.key.gemini': 'cle-locale'});
    AiSettings.relayUrl = 'https://exemple.supabase.co/functions/v1/ia-relais';
    AiSettings.relayHeaders = const {'apikey': 'publishable'};
    AiSettings.portalToken = () async => 'jeton-session';
  });
  tearDown(() {
    AiSettings.portalKeyPreview = null;
    AiSettings.portalToken = null;
    AiSettings.relayUrl = '';
  });

  test('clé du portail : passe par le relais, la clé n\'arrive jamais sur l\'appareil', () async {
    AiSettings.portalKeyPreview = (f) async => f == 'gemini' ? 'wxyz' : null;
    final a = await AiSettings.load();
    expect(a.fromPortal, isTrue);
    expect(a.portalPreview, 'wxyz');
    final c = a.client() as OpenAiCompatibleClient;
    expect(c.baseUrl, 'https://exemple.supabase.co/functions/v1/ia-relais/gemini');
    expect(c.apiKey, isEmpty);
    expect(await c.relay!(), {'apikey': 'publishable', 'Authorization': 'Bearer jeton-session'});
    // L'adresse du fournisseur enregistrée sur l'appareil ne change pas.
    expect(a.baseUrl, ProviderKind.gemini.defaultUrl);
  });

  test('Anthropic par le relais : pas de x-api-key', () async {
    AiSettings.portalKeyPreview = (f) async => 'abcd';
    final a = await AiSettings.forKind(ProviderKind.anthropic);
    final c = a.client() as AnthropicClient;
    expect(c.baseUrl, endsWith('/ia-relais/anthropic'));
    expect(c.apiKey, isEmpty);
  });

  test('sans clé dans le portail : clé de l\'appareil, appel direct', () async {
    AiSettings.portalKeyPreview = (f) async => null;
    final a = await AiSettings.load();
    expect(a.fromPortal, isFalse);
    final c = a.client() as OpenAiCompatibleClient;
    expect(c.apiKey, 'cle-locale');
    expect(c.relay, isNull);
  });

  test('déconnecté : message clair au lieu d\'un appel sans jeton', () async {
    AiSettings.portalKeyPreview = (f) async => 'wxyz';
    AiSettings.portalToken = () async => null;
    final c = (await AiSettings.load()).client() as OpenAiCompatibleClient;
    expect(c.relay!(), throwsA(isA<OllamaException>()));
  });
}
