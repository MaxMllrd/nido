# Portail « Mes ateliers » : données partagées

Le portail (src/hub) et toutes les applis (site, appli mère mobile / Windows / Mac, sous-applis) lisent les mêmes données dans le projet Supabase partagé `xekskwmyyafnjuumunqc`. Schéma complet : [supabase/portail.sql](../supabase/portail.sql).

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
| `portail_suggestions` | categorie, message. |

`preferences` : `{ theme: 'systeme'|'clair'|'sombre', accent: '#rrggbb', menu: 'auto'|'lateral'|'bas', densite: 'confort'|'compact', animations: boolean }`. Une appli peut y ajouter ses propres clés sans rien casser.

## Fonctions (RPC)
- `portail_set_api_key(p_fournisseur, p_cle, p_libelle)` : enregistre ou remplace une clé (gemini, anthropic, openai, mistral…).
- `portail_delete_api_key(p_fournisseur)`.
- `portail_get_api_key(p_fournisseur)` → texte : la clé en clair de l'utilisateur connecté. C'est ce qu'appelle une sous-appli pour utiliser la clé.
- `portail_get_api_key_for(p_user, p_fournisseur)` : réservé au service_role (Edge Functions).

## Synchronisation en direct
`portail_profiles`, `portail_app_prefs` et `portail_api_keys` sont dans la publication `supabase_realtime` : s'abonner à `postgres_changes` filtré sur `user_id=eq.<id>`. Le thème choisi sur un appareil s'applique tout de suite sur les autres.

Dans le navigateur, le portail recopie aussi le thème effectif dans `localStorage['portail.theme']` (`clair` / `sombre`) et les préférences dans `localStorage['portail.prefs']`, pour que les sous-applis du même site puissent les lire sans requête.
