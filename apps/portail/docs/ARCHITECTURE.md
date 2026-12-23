# Architecture et feuille de route

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../../README.md#diay-la-menuiserie). Ici : l’architecture du moteur de dIAy. Tâches : [docs/taches/diay.md](../../../docs/taches/diay.md).

## Principes

- **Le moteur est séparé de l'interface.** Tout le calcul est dans `src/core`, en TypeScript pur, sans React ni navigateur. Il est testé (`src/core/core.test.ts`) et pourra tourner tel quel sur un serveur (IA, récupération des prix) ou dans une appli native.
- **Toutes les cotes sont en millimètres**, les prix en euros TTC. Pour une pièce, `length` suit toujours le sens du fil.
- **Le projet est un document sérialisable** (`Project`) avec un numéro de schéma et une fonction de migration, pour que les fichiers restent lisibles quand l'appli évolue.

## Flux de calcul

```
Niche ──fitNiche──► cotes du meuble
                        │
ModelSpec (caisson…) ──generate──► Design { parts, hardware, warnings, elevation }
                                        │
                     ┌──────────────────┼────────────────────┐
               buildCutList        nestParts (par matière)   │
                     │                  │                    │
                     └──────► buildShoppingList ◄── catalogue de prix
```

`computeProject` (`src/core/project.ts`) enchaîne ces étapes et renvoie tout ce que l'interface affiche.

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `core/types.ts` | Matière, pièce, quincaillerie, alertes, vue de face |
| `core/niche.ts` | Niche hors d'équerre et jeu de pose |
| `core/models/cabinet.ts` | Caisson / bibliothèque paramétrique |
| `core/models/table.ts` | Table, banc, établi (piètement : pieds contre-collés ou pleins, ceintures, tablette basse) |
| `core/models/corner.ts` | Meuble d'angle en L : deux caissons, l'aile de retour tournée d'un quart de tour (`Solid.place`) |
| `core/tableGuide.ts` | Guide de fabrication des meubles à piètement |
| `core/drilling.ts` | Perçages pièce par pièce au système 32 (taquets, charnières, coulisses, assemblage) |
| `core/exports.ts` | Plan coté d'une pièce en SVG, DXF R12 des pièces et des panneaux calepinés |
| `ui/pdfExport.ts` | Feuille de route en PDF (jsPDF chargé à la demande) |
| `core/nesting.ts` | Calepinage guillotine avec trait de scie, délignage, fil, stock de chutes |
| `core/cutlist.ts` | Liste de débit, chants, export CSV |
| `core/shopping.ts` | Liste d'achat avec taux de perte et coût |
| `core/catalog.ts` | Matériaux par défaut (avec leurs épaisseurs), catalogue de quincaillerie, interface `PriceProvider` |
| `core/materials.ts` | Matériau + épaisseur → panneau concret (format, prix, portée d'étagère selon l'épaisseur) |
| `core/project.ts` | Projet, calcul complet, fichier `.diay.json`, migrations |
| `storage/repository.ts` | Stockage local (projets, atelier, traces de suppression) |
| `storage/merge.ts` | Fusion de synchro « le plus récent gagne », testée |
| `storage/sync.ts` | Synchro Supabase (schéma `diay`) : envoi, récupération, temps réel |
| `platform.ts` | Différences logiciel (Tauri) / navigateur : enregistrement de fichiers |
| `src-tauri/` | Emballage en logiciel Windows (Tauri 2) |
| `supabase/migrations/20261220081446_diay_init_schema.sql` (racine du dépôt) | Tables et règles d'accès côté serveur |
| `ui/` | Interface React (onglets Conception, Débit, Calepinage, Achats, Atelier) |

## Points d'extension prévus

- **Nouveaux modèles** : table, banc et établi sont faits par `CabinetParams.kind` (le générateur de caisson passe la main à `generateTable`), le dressing par `ColumnSpec.rail`, le meuble d'angle par `CabinetParams.corner`. Pour un autre modèle (bloc de tiroirs, placard sous escalier), même recette : une fonction qui renvoie un `Design`, son guide, son formulaire. Débit, calepinage, achats, plans et exports suivent sans changement.
- **Portes et tiroirs (fait)** : `core/models/fronts.ts`. `planFronts` place les façades et les caissons de tiroir dans chaque colonne (le caisson s'en sert pour retirer les étagères à la place des tiroirs et reculer les étagères derrière des portes encastrées), `emitFronts` ajoute pièces, volumes 3D, vues 2D et quincaillerie. Les volumes mobiles portent `move` (charnière ou coulisse) : l'aperçu 3D les regroupe et les anime. Pistes : tiroirs à l'anglaise, coulisses à fermeture amortie, ouverture par poussoir.
- **Vue 3D** : `Design` contient déjà les dimensions de chaque pièce ; il faudra ajouter leur position 3D (la vue de face `elevation` en est la première étape) et l'afficher avec three.js.
- **Prix Leroy Merlin** : pas d'API officielle (vérifié en décembre 2026). Des services tiers payants (Apify, Bright Data) récupèrent les prix depuis le site ; ils pourraient alimenter un `PriceProvider` côté serveur, avec un jeton personnel. Un `PriceProvider` côté serveur pourra rafraîchir le catalogue (prix, lien produit, disponibilité). Le catalogue personnel reste la source de secours, et d'autres enseignes s'ajoutent de la même façon.
- **Synchronisation entre appareils** : faite (Supabase). Local d'abord : l'appli lit et écrit sur l'appareil, `CloudSync` envoie et récupère en arrière-plan.
- **Photo d'un meuble vers feuille de route** : un service serveur appelle un modèle d'IA multimodal avec la photo et les cotes, qui renvoie un `ModelSpec` à valider, puis une feuille de route (achats, débit, usinages, montage, finition) générée à partir du `Design`.
- **Stock de chutes** : `nestParts` accepte déjà plusieurs formats avec une quantité disponible, les chutes passant en premier ; il reste l'écran pour les saisir.
- **Exports (fait)** : feuille de route PDF, DXF et SVG des pièces et des panneaux, avec les perçages. Pistes : DXF par face (perçages de la face cachée), usinages des feuillures et rainures en calque séparé.

## Feuille de route

1. **MVP (fait)** : niche, caisson paramétrique, débit, calepinage, liste d'achat avec taux de perte, catalogue modifiable, projets et fichiers, logiciel Windows, synchro Supabase.
2. Vue 3D et vue éclatée, plans cotés par pièce, perçages système 32.
3. Portes, tiroirs, quincaillerie associée (fait).
4. Stock de chutes, profil des machines, bois massif.
5. Version iPhone en ligne, prix Leroy Merlin automatiques.
6. Photo vers modèle et feuille de route par IA, création par conversation.
7. Exports DXF / SVG pour CNC.
