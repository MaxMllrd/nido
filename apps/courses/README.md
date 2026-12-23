# Nido Courses

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md#nido-courses-la-liste-du-foyer). Ici : le détail de Nido Courses. Tâches : [docs/taches/courses.md](../../docs/taches/courses.md).

La liste de courses du foyer, en tuiles : on touche un produit pour l'ajouter, on touche « Faire les courses » pour cocher au magasin.
Adresse : `/courses/`, dans la vignette « Cuisine » du portail.

## Comment ça marche

1. **Une seule liste avec Recettes** (`src/lib/liste.ts`). Pas de table en double : l'appli lit et écrit `recettes_courses`
   (liste perso) et `recettes_courses_groupe` (liste du foyer). Nido Recettes y envoie ses recettes : leurs ingrédients
   arrivent ici, réunis avec l'article du même nom, et le nombre de personnes se règle ici aussi (`FeuilleRecettes.tsx`). Dans `ajouts`, Courses range en plus quantité, note, rayon et emoji.
2. **Ajout libre** (`saisie.ts`) : « 2 kg de tomates, lait x3 et du pain » donne trois articles. On peut dicter ou coller une liste.
3. **Orthographe**, en deux temps :
   - le catalogue (`catalogue.ts`, environ 290 produits et quelques marques) corrige tout de suite, gratuitement et sans réseau ;
   - un mot inconnu est ajouté tel quel, puis l'IA de la personne (`orthographe.ts`, clé via `ia-relais` ou IA locale) le
     corrige, le sépare ou le range. On peut toujours annuler, ou couper cette vérification dans les réglages.
4. **Sans réseau** (`depot.ts`) : chaque geste est gardé sur l'appareil puis rejoué sur la dernière version du serveur.
   Deux personnes peuvent modifier la liste en même temps, rien n'est écrasé.
5. **Habituels et magasins** (`memoire.ts`) : table `courses_memoire`, une ligne par personne ou par groupe.

6. **Ni zoom ni sélection** : bloqués partout sauf dans les champs où l'on écrit (`main.tsx`, `styles.css`). Safari sur iPhone
   ignore `user-scalable=no`, d'où le refus du geste lui-même.

## Magasin : ce qui est possible

| Souhait | Réponse |
| --- | --- |
| Choisir son magasin | Oui, autour de soi ou par ville (OpenStreetMap), ou en écrivant son nom |
| Emplacement des produits | Aucune donnée ouverte trouvée. On note l'allée soi-même (partagée avec le foyer), on règle l'ordre des rayons, et « Faire les courses » apprend le trajet |
| Stock et prix | Pas d'accès ouvert trouvé. Un lien ouvre la recherche du produit sur le site de l'enseigne (Carrefour, Auchan, Intermarché, Lidl ; recherche web pour les autres) |

[Carrefour Agent Connect](https://www.carrefour.fr/services/carrefour-agent-connect) donne prix et disponibilités par magasin,
mais c'est une bêta sur sélection, et sa page ne parle pas d'emplacement en rayon.

## Fichiers communs

`courses.ts`, `portions.ts`, `ia.ts` et `serveur.ts` sont des copies exactes de ceux de Recettes : un test échoue si elles
s'écartent (les deux applis doivent calculer la même liste). Pour les changer, modifier les deux.

## Lancer et tester

```bash
npm install
npm run dev     # http://localhost:5173/courses/
npm test        # saisie, orthographe, liste commune, hors ligne, magasin
```
