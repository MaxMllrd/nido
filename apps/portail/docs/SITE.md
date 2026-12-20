# Mettre dIAy en ligne (iPhone, partout)

Adresse actuelle du site : <https://diay-ten.vercel.app>

## Page d'accueil « Mes ateliers »

Le site s'ouvre sur la connexion (ou la création de compte). Une fois connecté, on choisit l'atelier :

- **Atelier mécanique** (Auto dIAg) : version en ligne servie sous `/mecanique/`. Elle vient d'un second projet Vercel, `autodiag-atelier-meca`, construit depuis le dépôt Auto-dIAg ; `vercel.json` renvoie `/mecanique/…` vers lui, ce qui garde une seule adresse et une seule connexion.
- **Atelier menuiserie** (dIAy) : l'appli de ce dépôt (`/#menuiserie`).

Chaque carte propose aussi le logiciel Windows à jour (release GitHub `pc-latest`, mise à jour à chaque push sur `main`). Les dépôts étant privés, il faut être connecté à GitHub pour télécharger.

Le logiciel Windows de dIAy ouvre directement l'atelier menuiserie, sans cette page.

Le site est exactement la même appli que le logiciel Windows, avec le même compte Supabase : tes projets, tes prix et ton stock sont les mêmes partout.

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
