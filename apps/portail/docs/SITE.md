# Mettre dIAy en ligne (iPhone, partout)

Adresse actuelle du site : <https://diay-ten.vercel.app>

## Page d'accueil « Mes ateliers »

Le site s'ouvre sur la connexion (ou la création de compte). Une fois connecté, on choisit l'atelier :

- **Atelier mécanique** (Auto dIAg) : version en ligne servie sous `/mecanique/`. Elle vient d'un second projet Vercel, `auto-diag-x798` (adresse publique auto-diag-x798.vercel.app), construit depuis le dépôt Auto-dIAg ; `vercel.json` renvoie `/mecanique/…` vers lui, ce qui garde une seule adresse et une seule connexion.
- **Atelier menuiserie** (dIAy) : l'appli de ce dépôt (`/#menuiserie`).
- **Atelier anglais** (Parley) : servi sous `/anglais/`. Il vient du projet Vercel `you-can-do-what-you-want-to-do`, construit depuis le dépôt `You_can_do_what_..._you_want_to_do...` ; `vercel.json` renvoie `/anglais/…` vers lui. Même compte Supabase (tables `parley_*`).

Chaque carte a une miniature cliquable et un bouton de téléchargement qui propose la version Windows sur un PC Windows et la version Mac sur un Mac (les deux sur téléphone). La liste des applis est dans `public/ateliers.json` : ajouter une appli = une entrée de plus (elle sert aussi au menu « changer d'appli » d'Auto dIAg). Les logiciels PC à jour : À chaque push sur `main`, GitHub le dépose dans le stockage privé Supabase (bucket `logiciels`, dossiers `autodiag/` et `diay/`) via la fonction `publier-logiciel` (code dans le dépôt Auto-dIAg, appel prouvé par le jeton OIDC de GitHub, aucune clé à configurer) et l'ancienne version est supprimée. Seuls les utilisateurs connectés au site peuvent le télécharger (lien signé de 10 minutes). Les dépôts restent privés.

Le logiciel Windows de dIAy ouvre directement l'atelier menuiserie, sans cette page.

Le site est exactement la même appli que le logiciel Windows, avec le même compte Supabase : tes projets, tes prix et ton stock sont les mêmes partout.

## Espace perso

Une fois connecté, le menu (sur le côté sur ordinateur, en bas sur téléphone, réglable) donne trois onglets :

- **Mes applis** : les cartes des applis, dans l'ordre choisi. Le bouton ⋯ d'une carte la masque ; les applis masquées se réaffichent en bas de la page ou dans les réglages.
- **Réglages** : prénom, nom, surnom, avatar, thème clair / sombre / auto, couleur, style du menu, densité, animations, ordre et visibilité des applis, clés API (Gemini, Claude, OpenAI, Mistral). Tout est enregistré dans Supabase et se retrouve sur tous les appareils, en direct.
- **Tutoriel** : installer une IA locale (Ollama ou LM Studio) pas à pas, la tester et choisir le modèle utilisé par les applis.
- **Suggestion** : une idée d'évolution ou de nouvelle appli, envoyée en message interne à l'administrateur (avec le nom, le jour et l'heure).
- **Messages** (administrateur) : la boîte de réception des suggestions, avec les non lus.
- **Admin** (administrateur) : connexions en cours et passées, applis utilisées et temps passé.

Détail des données et des fonctions pour les autres applis : [PORTAIL.md](PORTAIL.md). La liste des applis est maintenant dans la table `portail_apps` ; `public/ateliers.json` reste la liste de secours hors ligne.

## 1. Mettre le code sur la branche principale

Fusionne la pull request de dIAy sur GitHub (bouton **Merge pull request**). Vercel publiera ensuite automatiquement chaque nouvelle version.

## 2. Créer le site sur Vercel (gratuit, 3 minutes)

1. Va sur <https://vercel.com/signup> et choisis **Continue with GitHub**.
2. Clique sur **Add New…** > **Project**.
3. Dans la liste, à côté de **dIAy**, clique sur **Import**. Si le dépôt n'apparaît pas, clique sur **Adjust GitHub App Permissions** et autorise le dépôt dIAy.
4. Ne change rien (Vercel reconnaît Vite tout seul) et clique sur **Deploy**.
5. Au bout d'une minute, Vercel affiche l'adresse du site, du type `https://diay-xxxx.vercel.app`.

## 3. Prévenir Supabase de l'adresse du site

Dans Supabase : **Authentication** > **URL Configuration** > **Site URL**, colle l'adresse Vercel (`https://diay-ten.vercel.app`) et clique sur **Save**. Ajoute la même adresse dans **Redirect URLs**. Les liens des e-mails (confirmation de compte, mot de passe oublié) renverront ainsi vers le site.

## 4. L'installer sur l'iPhone

1. Ouvre l'adresse du site dans **Safari**.
2. Touche le bouton **Partager** (le carré avec la flèche), puis **Sur l'écran d'accueil**.
3. Ouvre dIAy depuis l'icône, va dans **Atelier et compte** et connecte-toi avec le même compte que sur le PC.
