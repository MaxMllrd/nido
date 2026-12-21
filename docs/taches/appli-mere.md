# Appli mère (Windows, Mac, Linux)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

_(rien)_

## Backlog

- **Installeurs signés** (risque S7 de Nido Core) : signature Windows et Mac pour éviter les alertes « éditeur inconnu ». À étudier : solution gratuite possible ou non.
- **Mises à jour automatiques** de l'appli mère (module updater de Tauri, absent pour l'instant) : l'appli se met à jour seule depuis les Releases GitHub.
- **Premier vrai build 0.3** : aucun installeur Nido n'a encore été publié dans les Releases de Nido-LM/nido (les minutes GitHub Actions étaient épuisées). Le dépôt est maintenant public et les workflows tournent de nouveau (vérifié le 21/12) : à lancer depuis Actions › « Appli mère « Nido » » › Run workflow.
- **Android** (en pause) : APK avec clé de signature fixe (secrets `ANDROID_KEYSTORE` à créer) ; le dongle OBD n'y marche pas encore (module natif à écrire).
- **Écran d'ouverture aux couleurs actuelles** : l'écran « Ouverture… / Pas de connexion » est encore marron alors que le portail est violet.

## Terminé

- Slogan d'accueil « Nido, tout ton monde bien au chaud » : en ligne le 21/12 (mise en prod groupée, PR 35).
- Appli mère 0.3 cloisonnée : chaque page n'a que ses droits (accueil, Auto dIAg, reste du site), fichiers limités à « Enregistrer sous », CSP (Nido Core S1, PR 5).
- Pont IA locale : Ollama, LM Studio… relayés sans blocage, ports d'IA seulement.
- Gestionnaire de logiciels complets : Installer / Ouvrir / Mise à jour depuis le portail.
- Dongle OBD sur ordinateur pour Auto dIAg : Bluetooth classique, Bluetooth BLE, USB, Wi‑Fi et câble KKL.
- Catégories d'applis : faites dans le portail (PR 15), donc visibles aussi dans l'appli mère qui l'affiche.
- Logo Nido : icône de l'appli, favicon, bouton d'accueil (PR 1).
- Barre de titre qui suit le thème clair / sombre ; fenêtre qui retient sa taille ; une seule instance.
- README rafraîchi : les suggestions sont des messages internes, plus un `mailto:`.
