# Nido Loisirs (balades moto)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

_(rien)_

## À faire

- **Points d'arrêt dans les balades moto** (idée de Max, 21/12) : pouvoir choisir des arrêts (essence, nourriture,
  café, point de vue…) et les intégrer à la balade. Les lieux choisis sont gardés dans un stockage commun et
  réutilisable, pour servir plus tard aux applis Sorties et Resto (cartographier des lieux sympas).
  Aujourd'hui, le bouton « ⛽ Arrêts sur la route » montre seulement les lieux le long du tracé, sans les ajouter.
- **Fiabiliser le routage** : BRouter (serveur bénévole) coupe parfois (« thread-priority-watchdog ») ; notre profil
  « balade moto » y est temporaire (identifiant `custom_…` oublié par le serveur). Piste : auto-héberger BRouter
  (voir l'étude serveur maison).
- **Futur module Sorties** (vision Nido Core).
- **Futur module Resto** (vision Nido Core), qui réutilisera les points d'intérêt.

## Terminé

- **Création de Nido Loisirs** (PR 18, en ligne le 21/12) : balades moto en boucle ou d'un point à un autre,
  Mes balades (partage à un groupe, corbeille, import GPX), Découvrir.
- **Balades repensées** (PR 22, en ligne le 21/12) : profil moto, étapes dans des villages calmes et petites routes,
  allers-retours retirés, note balade, envoi vers un GPS (GPX exact, Google Maps, Waze).
- **Le serveur a raison** (PR 20) : la liste des balades est relue régulièrement et après chaque changement.
- **Noms de lieux sur la carte** (PR 57) : toujours affichés comme du simple texte.
