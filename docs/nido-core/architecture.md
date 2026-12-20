# Nido Core : architecture

Nido Core n'est pas une appli : c'est le socle que toutes les applis utilisent. Il vit dans la base
Supabase commune (PostgreSQL) et dans le portail. Choix et règles ci-dessous ; l'état d'avancement est dans
[audit.md](audit.md).

## Choix

- **Monolithe modulaire sur une seule base PostgreSQL** (Supabase gratuit aujourd'hui, auto-hébergeable demain :
  Supabase est open source, licence Apache-2.0). Pas de microservices : les Edge Functions servent seulement à ce
  qui ne peut pas tourner dans la base (IA, API externes).
- **Un préfixe par domaine** dans le schéma `public` (`core_`, `portail_`, `parley_`, `autodiag_`, futurs `home_`,
  `loisirs_`, `sorties_`…), plus le schéma `diay` existant. Un schéma par domaine serait plus propre mais
  demande de l'exposer à la main dans Supabase ; le préfixe donne le même cloisonnement grâce à RLS.
- **Toute la sécurité côté serveur** : RLS sur chaque table, écritures sensibles par fonctions `security definer`
  qui vérifient les droits et journalisent. L'interface ne fait jamais office de protection.
- **Chaque règle a son test** dans `supabase/tests/` (lancés en CI sur un PostgreSQL vide).

## Trois catégories de données

| Catégorie | Exemples | Règle |
| --- | --- | --- |
| Privées | projets dIAy, garage Auto dIAg, clés API, journal | propriétaire seul (`user_id = auth.uid()`) |
| Partagées | un projet, une liste de sorties, un itinéraire | propriétaire + ceux à qui une ligne de `core_partages` l'ouvre |
| Publiques | catalogue de restaurants, lieux, itinéraires publiés | tables séparées, jamais mêlées aux données perso |

## Socle (migration `core_groupes_partages`)

| Table | Rôle |
| --- | --- |
| `core_groupes` | couple, famille, amis, motards, projet, autre |
| `core_membres` | qui est dans quel groupe, avec quel rôle : propriétaire, responsable (admin), membre, lecteur |
| `core_invitations` | invitation par e-mail, 14 jours, acceptée ou refusée par la personne invitée seulement |
| `core_partages` | une ressource précise (`ressource_type`, `ressource_id`) ouverte à une personne OU à un groupe, en lecture ou écriture, avec expiration possible |
| `core_journal` | actions de l'utilisateur (groupes, invitations, partages, export) ; chacun ne lit que le sien |

Fonctions : `core_creer_groupe`, `core_inviter`, `core_repondre_invitation`, `core_changer_role`,
`core_retirer_membre` (retire aussi ses partages au groupe), `core_supprimer_groupe`, `core_membres_du_groupe`
(prénom et avatar seulement), `core_partager`, `core_revoquer_partage`, `core_exporter_mes_donnees`,
`core_supprimer_mon_compte`.

**Être dans un groupe ne partage rien.** Seule une ligne de `core_partages` ouvre une ressource.

On ne peut partager que ce qu'on possède : chaque type partageable est déclaré dans
`core_proprietaire_ressource(type, id)` (une branche par type, ajoutée par la migration du module).
Un type non déclaré est refusé.

## Brancher une appli sur le partage

Dans la policy de lecture d'une table de l'appli :

```sql
create policy "projets lisibles" on diay.projects for select to authenticated
  using (user_id = (select auth.uid()) or (select public.core_peut('diay_projet', id, user_id)));
create policy "projets modifiables" on diay.projects for update to authenticated
  using (user_id = (select auth.uid()) or (select public.core_peut('diay_projet', id, user_id, 'ecriture')));
```

Dans l'appli : un bouton « Partager » qui appelle `core_partager('diay_projet', id, groupe)` ; la liste
de ses partages et le bouton « Retirer » existent déjà dans Réglages › Confidentialité.

Un module qui lit les données d'un autre (Énergie qui lit Home) passera par une vue dédiée et un partage
explicite de type `consentement` (à créer avec le premier module concerné), jamais par un accès direct aux tables.

## Authentification

- Supabase Auth (e-mail + mot de passe, hachage bcrypt côté Supabase, jetons JWT courts + jeton de renouvellement).
- Double authentification TOTP pour tous, exigée pour administrer (`portail_is_admin()` demande une session `aal2`).
- Passkeys : pas encore proposées par Supabase Auth en standard ; à revoir.

## Local-first et synchronisation (à venir)

Aujourd'hui : dIAy et Auto dIAg gardent leurs données sur l'appareil et synchronisent (le plus récent gagne,
horloge de l'appareil). Cible : une bibliothèque commune (`packages/nido-core`) avec cache IndexedDB et révision
fixée par le serveur. PowerSync ou ElectricSQL (open source) seulement si la nôtre ne suffit pas.

## Chiffrement

TLS partout, disques chiffrés par Supabase, clés API dans Vault. Le serveur peut lire les données : ce n'est
**pas** du chiffrement de bout en bout. Un « coffre » chiffré sur l'appareil pour les documents les plus
sensibles est prévu ; ils ne seront alors ni cherchables ni lisibles par l'assistant.

## Assistant IA (à venir)

Une Edge Function qui reçoit le jeton de l'utilisateur et n'appelle que des fonctions métier déclarées,
exécutées avec ce jeton (donc soumises à RLS), jamais avec la clé `service_role`. Toute écriture demande
confirmation. Fournisseur interchangeable : IA locale via l'appli mère, ou clé personnelle.
