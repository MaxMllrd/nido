import 'package:web/web.dart' as web;

/// Session de connexion partagée avec la page d'accueil et dIAy (même site,
/// même clé que supabase-js) : on se connecte une seule fois pour les deux ateliers.
const _key = 'diay.auth';

String? readSharedSession() => web.window.localStorage.getItem(_key);

void writeSharedSession(String? json) =>
    json == null ? web.window.localStorage.removeItem(_key) : web.window.localStorage.setItem(_key, json);
