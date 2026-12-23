# Nido Mémoire (second brain)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

- **Première version** (PR 59, go de Max du 23/12) : notes et liens chiffrés, une base par personne et une commune, recherche,
  hors ligne, déménagement par fichier, un OpenCode par personne et sa fenêtre de dialogue (Plume : nom, couleur, modèle,
  anneau des tokens), dans une cage sans issue. Installée sur la tour le 23/12 avec Max ; restent l’iPhone, l’IA et la vignette :
  - **sur la tour** : `apps/memoire/serveur/memoire.sh installer`, une fois l’accès Tailscale réglé ;
  - **ou sur Supabase d’abord** : migrations `20261223120000_memoire` et `20261223120100_memoire_vignette`, projet Vercel
    `nido-memoire` (dossier `apps/memoire`, « Vercel Authentication » désactivée), puis activer la vignette (`portail_apps.actif`).

- **Deuxième lot, 23/12 au soir** (PR 59) : mise en forme des notes, documents chiffrés sur la tour, conversations gardées, autre
  modèle quand le quota est épuisé. Même installation que le troisième lot.

- **Troisième lot, demande de Max du 23/12 à 20 h 42** (PR 59) : deux onglets Mémoire et Plume, dossiers, import d’un schéma,
  rangement proposé par Plume, réponses sur le contenu des documents, notes privées, session Nido exigée pour joindre l’IA.
  À installer : `git pull`, `memoire.sh installer`, puis `memoire.sh ia` (le portier a changé).

## À faire

- **Essai réel** : Face ID et écran d’accueil sur iPhone, à deux, puis une vraie IA avec OpenCode.
- **Démarrer et arrêter son OpenCode depuis Nido** : avec l’appli « Serveur ». Pour l’instant, une commande sur la tour.
- **Changer sa clé API depuis l’appli** (idée de Max, 23/12), sur téléphone aussi : chacun la sienne seulement, avec sa session Nido
  et la double authentification. La clé part droit à la tour, ne se réaffiche jamais, et les essais (modèle, cage) sont refaits.
- **Documents de Nido dans la recherche**, avec la lecture de texte déjà faite.
- **Recherche par le sens**, pas seulement par les mots.
- **Récupération par mail et par Léa** (deux moitiés de clé) : proposée le 23/12, pas validée.
- **Ajouter un lien depuis le menu Partager** du téléphone.
- **Sauvegarde automatique** hors de la tour.

## Terminé

_(rien)_
