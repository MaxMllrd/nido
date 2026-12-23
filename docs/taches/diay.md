# dIAy (menuiserie)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

- Mansarde vers l'arrière (pente du mur du fond), crayon sur la vue de face (glisser les étagères, toucher une cote pour la changer), panneau « Arrondis » (portes, tiroirs, côtés, dessus, étagères, arêtes), sections repliables et écran Conception réordonné : PR PRNUM prête, à fusionner

## À faire

- Nouveaux modèles de meubles : bloc de tiroirs, placard sous escalier
- Profil des machines de l'atelier (scie, défonceuse…) pris en compte dans le guide
- Bois massif (et pas seulement des panneaux)
- Prix Leroy Merlin automatiques (pas d'API officielle : passer par un service côté serveur), puis d'autres enseignes
- Photo d'un meuble → modèle et feuille de route par l'IA
- Créer un meuble en discutant avec l'IA
- Garder le choix du mode simple ou complet dans le compte (synchronisé entre appareils), pas seulement sur l'appareil
- Coupe de côté du Plan : y montrer les façades et les tiroirs
- Tiroirs : coulisses à fermeture amortie, ouverture par poussoir, tiroirs à l'anglaise (intérieurs, derrière une porte)
- Meuble d'angle : coin coupé (pan coupé), portes et tiroirs qui s'ouvrent aussi en 3D dans l'aile de retour, vue de face de l'aile de retour
- Tables : rallonges, plateau rond ou ovale, pieds en bois massif
- Découpe autour d'un obstacle (prise, tuyau, poutre)
- Afficher les projets que le groupe partage avec moi (lecture) dans l'interface, au-delà du panneau de partage

## Terminé

- **En ligne le 23/12** : PR 55, avec la mise en prod groupée du 23/12 ; détail dans les lignes qui suivent.
- Plans cotés pièce par pièce avec perçages au système 32, exports DXF et SVG (pièces et panneaux calepinés), feuille de route en vrai PDF ; nouveaux meubles : table, banc, établi, dressing (penderies), meuble d'angle en L ; fond coupé en plusieurs parties quand il dépasse un panneau (PR 55)
- Version de base : meuble aux cotes ou niche entre deux murs, caisson paramétrique, contrôles (flèche, fixation murale…)
- Plan 2D coté imprimable et guide de fabrication étape par étape
- Liste de débit (export CSV), calepinage sur panneaux, liste d'achat avec taux de perte
- Matériau et épaisseur séparés, étagères avec leur propre matériau
- Atelier : matériaux, formats et prix modifiables, bouton de recherche Leroy Merlin
- Projets multiples, variantes, export et import `.diay.json`
- Stock de l'atelier (panneaux, chutes, quincaillerie), utilisé en priorité par le calepinage
- Synchronisation entre appareils (Supabase), qui marche aussi sans réseau
- Logiciel Windows (installateur généré par GitHub)
- Version en ligne pour iPhone, et mode compagnon sur téléphone (Projets, Stock, Courses, Réglages)
- Formes créatives (côtés inclinés ou arrondis, étagères galbées, pieds…)
- Aperçu 3D, vue éclatée, export STL pour SketchUp
- Intégré au portail Nido, dans la catégorie Bricolage
- Partage des projets en lecture avec le groupe (étape 4 de Nido Core)
- Portes et tiroirs, colonne par colonne, avec charnières, coulisses et poignées, et ouverture dans l'aperçu 3D (PR 38)
- Mode simple (modèles de meubles, réglages essentiels) et mode complet (largeur de chaque colonne, hauteur de chaque étagère et de chaque tiroir, coins du dessus arrondis) (PR 40)
- Adapter le meuble à la pièce : sous-pente (dessus, côtés, montants, fond, étagères et portes coupés à l'angle du plafond), niche en pente qui suit les deux hauteurs mesurées, encoche pour la plinthe du mur (PR 40)
- Charnières en automatique : les poignées des portes vont vers le centre du meuble, comme une armoire (PR 40)
