# Homy

La maison de Léa et Max. Première rubrique : **le budget du mois**.

- **Commun** et **frais perso** de chacun, tout visible par le foyer.
- Trois types de catégories :
  - **budget du mois**, que l'on dépense en saisissant ses achats ;
  - **charge fixe**, comptée toute seule chaque mois, le jour du prélèvement (une charge annuelle compte pour 1/12 par mois) ;
  - **cagnotte**, un objectif d'épargne que les versements remplissent.
- Écrans : accueil du mois, détail d'une catégorie, saisie d'une dépense, cagnottes, réglages.

## Données

Tables `homy_foyers`, `homy_categories`, `homy_depenses` (migration `supabase/migrations/20261221100000_homy_budget.sql`,
tests dans `supabase/tests/isolation_homy.sql`). Un foyer appartient à la personne qui l'a créé. Il s'ouvre à un groupe Nido
par un partage en écriture (`core_partager('homy_foyer', …)`), proposé dans les réglages de Homy.

## Lancer

```bash
npm install
npm run dev     # http://localhost:5173/homy/
npm test        # calculs du budget
```

## Plus tard

Une rubrique à la fois : lessives et ménage, courses et recettes, travaux, rangement.

Déployée sur Vercel : projet `homy` (Root Directory `apps/homy`), servie par le portail sous `/homy/`.
