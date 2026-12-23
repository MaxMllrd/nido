# Appli mère (Windows, Mac, Linux)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

- **Version 0.4 : mises à jour automatiques, écran d'ouverture aux couleurs Nido, guide d'installation (INSTALLER.md, joint à la release)** (PR 39). Avant de publier :
  Max crée sa clé de mise à jour et les deux secrets du dépôt (pas à pas dans le README de l'appli), puis fusion et tag `nido-v0.4.0`.

## À faire

- **Signature « éditeur » Windows et Mac** (risque S7 de Nido Core) : enlève les alertes « éditeur inconnu ». Rien de gratuit
  et simple : Windows = Azure Artifact Signing (abonnement mensuel payant) ou SignPath Foundation (gratuit pour les projets
  open source sous licence reconnue, sur dossier) ; Mac = compte Apple Developer (99 $ par an). En attendant : alertes à
  contourner une fois (« Exécuter quand même », clic droit > Ouvrir). Les mises à jour, elles, sont déjà vérifiées par signature.
- **Bouton « Rechercher une mise à jour »** dans les réglages du portail quand on est dans l'appli (aujourd'hui : au lancement et toutes les 6 h).
- **Android** (en pause) : APK avec clé de signature fixe (secrets `ANDROID_KEYSTORE` à créer) ; le dongle OBD n'y marche pas encore (module natif à écrire).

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
