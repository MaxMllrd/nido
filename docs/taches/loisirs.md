# Nido Loisirs (balades moto)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

_(rien)_

## À faire

- **Auto-héberger BRouter** : le serveur public reste un serveur bénévole (refus fréquents aux heures chargées, profil
  « balade moto » temporaire). Le calcul section par section limite la casse, mais un BRouter à nous (voir l'étude
  serveur maison) serait plus rapide et sans limite.
- **Carnet de lieux visible** : un écran « Mes lieux » (favoris, notes, retirer) et le partage d'un lieu avec un groupe.
- **Arrêts à l'import GPX dans une balade existante**, et arrêts « maison » posés à la main sur la carte (pas seulement OpenStreetMap).
- **Vérifier le serveur Overpass de secours depuis un navigateur** (pas joignable depuis l'environnement de Claude).
- **Futur module Sorties** (vision Nido Core).
- **Futur module Resto** (vision Nido Core), qui réutilisera les points d'intérêt.

## Terminé

- **En ligne le 23/12** : PR 56, avec la mise en prod groupée du 23/12 ; détail dans les lignes qui suivent.
- **Points d'arrêt dans les balades moto** (idée de Max, 21/12 ; PR 56) : chercher essence, restos, cafés, points de vue
  et cols le long de la route, les ajouter (liste ou icône sur la carte), les voir dans l'ordre avec leur kilomètre,
  alerte au-delà de 150 km sans station, « Faire passer la route par les arrêts », arrêts dans le GPX et en liens Waze,
  arrêts gardés avec la balade (visibles quand elle est partagée) et dans `core_lieux`, le **carnet de lieux commun**
  que Resto et Sorties réutiliseront. Migration `20261223000000_loisirs_arrets_et_lieux`.
- **Routage plus fiable** (PR 56) : quand BRouter refuse une longue requête (serveur saturé), calcul section par
  section, et OSRM seulement pour la section qui ne passe pas (badge « secours sur X km ») ; 6 boucles sur 6 sur les
  petites routes au lieu de 2 sur 6 lors de l'essai du 23/12. Serveur de lieux de secours (overpass.private.coffee) si
  overpass-api.de est saturé.
- **Création de Nido Loisirs** (PR 18, en ligne le 21/12) : balades moto en boucle ou d'un point à un autre,
  Mes balades (partage à un groupe, corbeille, import GPX), Découvrir.
- **Balades repensées** (PR 22, en ligne le 21/12) : profil moto, étapes dans des villages calmes et petites routes,
  allers-retours retirés, note balade, envoi vers un GPS (GPX exact, Google Maps, Waze).
- **Le serveur a raison** (PR 20) : la liste des balades est relue régulièrement et après chaque changement.
- **Noms de lieux sur la carte** (PR 57) : toujours affichés comme du simple texte.
