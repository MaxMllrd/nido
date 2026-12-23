# Nido Courses

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

- **Première version** (demande de Max, 23/12) : liste en tuiles, ajout libre avec correction d'orthographe (catalogue, puis
  IA), habituels, magasin favori avec ordre des rayons et emplacements notés, mode « Au magasin », même liste que l'onglet
  Courses de Recettes. Reste à faire, dans l'ordre : appliquer la migration `20261223100000_courses_memoire`, fusionner,
  créer le projet Vercel `courses` (Root Directory `apps/courses`, « Vercel Authentication » désactivée, domaine
  `courses-mx-m6.vercel.app`), puis activer l'appli dans Admin › Applis.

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

_(rien)_
