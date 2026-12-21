# Portail « Nido » : données partagées

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../../README.md#le-portail). Ici : les données et fonctions du portail. Tâches : [docs/taches/portail.md](../../../docs/taches/portail.md).

Le portail (src/hub) et toutes les applis (site, appli mère mobile / Windows / Mac, sous-applis) lisent les mêmes données dans le projet Supabase partagé `xekskwmyyafnjuumunqc`. Schéma complet : [supabase/migrations/20261220123724_portail_init.sql](../../../supabase/migrations/20261220123724_portail_init.sql).

## Connexion
- E-mail + mot de passe Supabase. Clé de session `diay.auth` (localStorage), commune à toutes les sous-applis servies sous diay-ten.vercel.app.
- Liens des e-mails (confirmation, mot de passe oublié) : renvoient vers `location.origin`. Pour une appli native, ajouter son schéma d'URL (ex. `appmere://auth`) dans Supabase > Authentication > URL Configuration > Redirect URLs.

## Tables (schéma public, RLS : chacun ne voit que ses lignes)
| Table | Contenu |
|---|---|
| `portail_apps` | Catalogue : id, nom, atelier, description, adresse, icone, couleur, couleur_claire, miniature, logiciel, ordre, actif. Lecture seule pour les utilisateurs. |
| `portail_profiles` | prenom, nom, surnom, avatar (emoji), `preferences` jsonb. |
| `portail_app_prefs` | (user_id, app_id) → masquee, position. |
| `portail_api_keys` | fournisseur, libelle, apercu (4 derniers caractères). Le secret est dans Supabase Vault. |
| `portail_suggestions` | Messages envoyés à l'admin : categorie, message, auteur_nom et auteur_email (remplis par le serveur), contexte (heure locale, fuseau, appareil), lu_at. L'admin voit et gère tout ; chacun voit les siens. |
| `portail_admins` | Liste des administrateurs (lue via `portail_is_admin()`). |
| `portail_sessions` | Une connexion = un onglet ou une fenêtre : début, dernier signe de vie, fin, plateforme, appareil, appli en cours. |
| `portail_app_usage` | Temps passé par appli dans chaque connexion (début, fin). |

`preferences` : `{ theme: 'systeme'|'clair'|'sombre', accent: '#rrggbb', menu: 'auto'|'lateral'|'bas', densite: 'confort'|'compact', animations: boolean, ia_locale?: { outil: 'ollama'|'lmstudio', url, modele } }`. `ia_locale` est choisi dans l'onglet IA. `menu` n'est plus réglable : menu à gauche sur ordinateur, bouton ☰ sur téléphone. Une appli peut y ajouter ses propres clés sans rien casser.

## Fonctions (RPC)
- `portail_set_api_key(p_fournisseur, p_cle, p_libelle)` : enregistre ou remplace une clé (gemini, anthropic, openai, mistral…).
- `portail_delete_api_key(p_fournisseur)`.
- `portail_get_api_key(p_fournisseur)` → texte : **plus appelable depuis un navigateur** (migration `cles_api_cote_serveur`). Une sous-appli passe par la fonction `ia-relais` : voir [architecture.md](../../../docs/nido-core/architecture.md).
- `portail_get_api_key_for(p_user, p_fournisseur)` : réservé au service_role (Edge Functions).

- `portail_is_admin()` → booléen.
- `portail_heartbeat(p_session, p_app, p_plateforme, p_appareil)` et `portail_end_session(p_session)` : présence (voir plus bas).
- `portail_admin_overview(p_jours)` → JSON (utilisateurs, connexions avec applis et durées, totaux par appli). Réservé à l'admin.

## Présence (onglet Admin)
Le script même origine `/portail-presence.js` envoie un signe de vie toutes les 30 s tant que la page est visible et la personne active (connexion close après 5 min sans action, onglet caché ou page quittée). Dans une sous-appli : une balise script `src="/portail-presence.js"` avec `data-app="anglais"` (id de `portail_apps`) et `defer`, ou `window.portailPresence.start('anglais')`. L'id de connexion est gardé dans `sessionStorage['portail.session']`, donc passer du portail à une sous-appli dans le même onglet reste la même connexion. Une connexion est « en cours » si son dernier signe de vie a moins de 90 s.

## Synchronisation en direct
`portail_profiles`, `portail_app_prefs` et `portail_api_keys` sont dans la publication `supabase_realtime` : s'abonner à `postgres_changes` filtré sur `user_id=eq.<id>`. Le thème choisi sur un appareil s'applique tout de suite sur les autres.

Dans le navigateur, le portail recopie aussi le thème effectif dans `localStorage['portail.theme']` (`clair` / `sombre`) et les préférences dans `localStorage['portail.prefs']`, pour que les sous-applis du même site puissent les lire sans requête.

## Panel admin avancé (migration `20261220162303_portail_admin_panel.sql`)

Tables (RLS, accès réservé à l'admin sauf mention) :
- `portail_bans` : sanctions par compte (`user_id`) ou par adresse IP (`ip`), `expire_le` nul = définitive, `leve_le` quand on lève.
- `portail_app_blocks` : applis retirées à un utilisateur ; elles disparaissent de son catalogue.
- `portail_annonces` (+ `portail_annonces_vues`) : annonces `info | important | urgent`, pour tout le monde (`cible` nul) ou une liste d'utilisateurs. Chacun lit celles qui le visent.
- `portail_admin_journal` : trace de chaque action d'admin.
- `portail_sessions.ip` : IP vue par Supabase au moment du signal de présence.

Fonctions :
- `portail_statut()` (anon + connectés) : `{banni, motif, jusqua, par_ip}`. Le portail l'appelle au chargement puis toutes les minutes et affiche l'écran « Accès bloqué ».
- `portail_heartbeat(...)` renvoie maintenant un JSON ; s'il contient `banni: true`, `/portail-presence.js` déconnecte la sous-appli.
- Admin : `portail_admin_users()`, `portail_admin_user(id)`, `portail_admin_action(id, action, param)` (suspendre, bannir, reactiver, deconnecter, promouvoir, retrograder, bloquer_app, debloquer_app, supprimer), `portail_admin_ban_ip`, `portail_admin_unban`, `portail_admin_bans`, `portail_admin_annonce`, `portail_admin_annonce_retirer`, `portail_admin_annonces`. Le journal se lit directement dans la table.
- Un admin ne peut ni se sanctionner ni bannir sa propre IP.

Annonces : les utilisateurs en ligne les reçoivent en direct (Realtime), les autres à leur prochaine connexion. Chaque annonce n'apparaît qu'une fois par personne.
