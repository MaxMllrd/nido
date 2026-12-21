# Le serveur a raison

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../README.md#le-socle-commun-nido-core). Ici : la règle de synchronisation et son outil.

Règle de Nido (Max, 21/12/2026) : **Supabase est la source de vérité.** Ce qu'une appli affiche doit être
vérifié régulièrement contre la valeur du serveur et réaligné en cas d'écart. Après un ajout ou une
modification, l'affichage est relu sur le serveur, pour toujours montrer une vraie valeur.

## L'outil commun : `src/lib/serveur.ts`

La référence est [`apps/_modele/src/lib/serveur.ts`](../apps/_modele/src/lib/serveur.ts). Le portail, Parley et
Loisirs en ont une **copie identique** (un test du portail vérifie que les copies ne divergent pas).
Pour le modifier : changer la référence, puis la recopier dans chaque appli.

Une « surveillance » relit les données :

| Quand | Comment |
| --- | --- |
| Au démarrage | tout de suite |
| En direct | temps réel Supabase sur les tables écoutées (seulement si la table est dans la publication `supabase_realtime`) ; après une coupure du direct, une relecture rattrape ce qui a été manqué |
| Au retour sur l'appli | onglet de nouveau visible, fenêtre au premier plan, réseau revenu (au plus une fois toutes les 15 s) |
| Régulièrement | toutes les 3 min (10 min si le direct est branché), **seulement quand l'appli est visible** |
| Après une écriture | `apresEcriture(…)` ou `signaler(…)` : toutes les surveillances du même sujet relisent, aussi dans les autres onglets du même appareil |

Les lectures ne se chevauchent jamais : une demande pendant une lecture en relance une juste après.

### Limites gratuites de Supabase

Rien ne tourne en arrière-plan, l'intervalle minimal par défaut est de 3 min, et les déclenchements rapprochés
sont regroupés. Pour deux personnes, cela reste très loin des quotas (requêtes illimitées sur le plan gratuit,
5 Go de trafic par mois, 200 connexions temps réel simultanées).

## Utilisation

### Dans un composant React (le plus simple)

```tsx
import { apresEcriture, useServeur } from '../lib/serveur'

const { donnees: depenses, pret, erreur } = useServeur(
  userId, // clé : quand elle change, on relit depuis zéro ; null = ne rien lire
  async () => {
    const { data, error } = await supabase.from('monappli_depenses').select('*').order('date')
    if (error) throw error
    return data
  },
  { sujets: ['monappli.depenses'], client: supabase, ecoutes: [{ table: 'monappli_depenses' }] },
)

// Ajout : on écrit, puis tout ce qui affiche les dépenses relit le serveur (même si l'écriture échoue).
await apresEcriture(supabase.from('monappli_depenses').insert(nouvelle), 'monappli.depenses')
```

`remplacer(f)` permet un affichage optimiste immédiat ; la relecture qui suit l'écriture remet la vraie valeur.

### Sans React, ou avec une fonction de chargement existante

```ts
import { surveiller } from '../lib/serveur'

useEffect(() => {
  const s = surveiller(relire, { sujets: ['monappli.liste'] }) // relire() met à jour l'état
  return () => s.arreter()
}, [relire])
```

### Écouter une table en direct

Ajouter la table à la publication dans une migration :

```sql
alter publication supabase_realtime add table public.monappli_depenses;
```

Les règles RLS s'appliquent aussi au direct : chacun ne reçoit que ce qu'il a le droit de lire.
Tant que la table n'est pas publiée, ne pas la mettre dans `ecoutes` : la relecture périodique suffit.

## Où c'est branché

- **Portail** : profil, applis masquées, clés API (direct + relecture complète au retour et toutes les 10 min ;
  relecture après chaque enregistrement), annonces, statut du compte, groupes et invitations, confidentialité,
  documents, durées de conservation, panneau admin (connexions toutes les 30 s seulement onglet visible,
  utilisateurs, annonces, bannissements), messages. Synchronisation dIAy : plus de relecture en arrière-plan,
  relecture au retour sur l'onglet.
- **Parley** : profil (XP, série, niveau), accueil, lexique, progrès, avis « clé Gemini ». Fin de partie,
  ajout, révision ou suppression d'un mot : relecture partout.
- **Auto dIAg** (Flutter, pas de copie du fichier) : synchronisation relancée au retour sur l'appli,
  et plus de relecture chaque minute en arrière-plan (sauf changements à envoyer).
- **Appli mère** : elle affiche le portail, elle en profite donc directement.
- **Loisirs** : liste des balades (mes balades et celles partagées avec moi), relue au retour et toutes les 3 min ;
  elle l'était déjà après chaque enregistrement, modification ou partage.
- **Homy** : appli de Léa, non modifiée. Elle peut adopter `serveur.ts` si elle le souhaite (copier le fichier
  dans `apps/homy/src/lib/`, puis `useServeur` / `apresEcriture` comme ci-dessus).
