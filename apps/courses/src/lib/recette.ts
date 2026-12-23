// Types partagés avec Nido Recettes (apps/recettes/src/lib/recette.ts), réduits à ce que la liste de courses lit.
export type Ingredient = { nom: string; quantite: string }
export type Recette = { titre: string; portions: string; personnes: number; ingredients: Ingredient[] }
