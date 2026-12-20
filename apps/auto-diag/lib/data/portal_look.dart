import 'package:flutter/material.dart';

import 'portal_look_io.dart' if (dart.library.js_interop) 'portal_look_web.dart' as impl;

/// Apparence choisie dans « Mes ateliers › Réglages » (thème clair / sombre et
/// couleur d'accent). En ligne, le portail la recopie dans le navigateur et le
/// kit commun (/ateliers/kit.js) prévient à chaque changement ; sur le PC, on
/// suit simplement le réglage du système.
class PortalLook {
  const PortalLook({this.mode = ThemeMode.system, this.accent});

  final ThemeMode mode;
  final Color? accent;

  /// Bleu d'origine d'Auto dIAg, si aucune couleur n'est choisie.
  static const fallbackSeed = Color(0xFF1565C0);
  Color get seed => accent ?? fallbackSeed;

  static final ValueNotifier<PortalLook> current = ValueNotifier(impl.readLook());

  /// À appeler une fois au démarrage : suit les changements faits ailleurs.
  static void watch() => impl.watchLook(() => current.value = impl.readLook());

  /// Vrai quand la barre « Mes ateliers » du site est affichée au-dessus de l'appli.
  static bool get hasPortalBar => impl.hasPortalBar();

  /// Page de connexion du portail, qui ramène ici ensuite.
  static void openPortalLogin() => impl.openPortalLogin();
}
