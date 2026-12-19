import 'dart:async';

/// Lien brut avec un adaptateur (port série USB, port COM Bluetooth, simulateur…).
///
/// L'adaptateur reçoit des commandes texte terminées par `\r` et répond
/// par du texte terminé par l'invite `>`.
abstract class Transport {
  /// Ouvre la connexion.
  Future<void> open();

  /// Envoie une commande (sans le `\r`, ajouté ici) et renvoie la réponse
  /// brute jusqu'à l'invite `>` (invite exclue).
  Future<String> send(String command, {Duration timeout});

  /// Ferme la connexion.
  Future<void> close();

  bool get isOpen;
}

class TransportException implements Exception {
  TransportException(this.message);
  final String message;
  @override
  String toString() => message;
}
