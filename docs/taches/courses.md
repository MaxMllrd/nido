# Nido Courses

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

_(rien)_

## À faire

- **Vérifier en vrai** : la correction avec une vraie clé d'IA, la recherche de magasins, et les liens vers Carrefour,
  Auchan, Intermarché et Lidl (essayés seulement avec un faux serveur, ces sites sont bloqués depuis l'atelier de Claude).
- **Prix et disponibilité Carrefour dans l'appli** : demanderait l'accès à Carrefour Agent Connect (bêta, candidature avec une
  société et un e-mail professionnel). Même là, l'emplacement en rayon n'est pas fourni.
- **Liens directs vers d'autres enseignes** (E.Leclerc, Système U, Monoprix…) : adresse de recherche à vérifier ; en
  attendant, l'appli ouvre une recherche web.
- **Prévenir le foyer** : notification « je pars faire les courses » ou « liste mise à jour ».
- **Photo d'un article** : pour montrer la bonne marque à l'autre.

## Terminé

- **Rayons plus fins** (PR 67, en ligne le 23/12 ; demande de Max : « le fromage râpé et la pâte à pizza ne sont pas dans le même rayon ») :
  23 rayons au lieu de 14 (fromages, yaourts, traiteur, charcuterie, poisson, apéritif, petit-déjeuner, pâtisserie,
  alcools séparés), catalogue élargi, mots-clés pour les produits inconnus. Les listes, habituels et magasins déjà
  enregistrés passent dans les nouveaux rayons sans rien perdre.
- **Recherche de magasins plus solide** (PR 66, en ligne le 23/12 ; capture de Max : « recherche saturée » avec 95590) : trois serveurs
  Overpass interrogés en même temps, puis repli sur Nominatim (le service qui trouve déjà la ville). Essayé en vrai sur
  95590 alors que les serveurs Overpass étaient saturés : Carrefour, Leclerc, Aldi, Lidl de L'Isle-Adam trouvés.
- **Écrans plus simples et plus jolis** (demande de Max, PR 63, en ligne le 23/12) : un seul geste par produit, grand bouton « Faire les
  courses », idées par onglets, réglages regroupés, zoom et sélection bloqués hors des champs. Aucune migration.
- **Première version** (demande de Max, PR 61 et 62, en ligne le 23/12) : liste en tuiles, ajout libre avec correction
  d'orthographe (catalogue, puis IA), habituels, magasin favori avec ordre des rayons et emplacements notés, mode « Au
  magasin », même liste que l'onglet Courses de Recettes. Projet Vercel `nido-courses`, migration
  `20261223100000_courses_memoire`.
