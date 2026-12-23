# Futures applis

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

_(rien)_

## À faire

- **Nido Resto** : carnet de restos, liée aux points d'intérêt de Loisirs (table commune `core_lieux`, PR 56).
- **Nido Sorties** : idées de sorties, lieux sympas cartographiés (réutilise les points d'arrêt des balades moto, rangés dans `core_lieux`, PR 56).
- **Nido Énergie** : suivi de la consommation du foyer.
- **Assistant IA Nido** : assistant commun à toutes les applis (IA locale ou clé perso).
- **Cloud privé / serveur maison** : héberger Nido et un cloud perso à la maison (étude du 21/12, reco hybride ; étape 1 sur le go de Max).
- **Appli « Serveur »** (idée de Max, 23/12) : piloter la tour de la maison depuis Nido.
  - **Allumer et éteindre** : arrêt propre (`poweroff`) d’abord, coupure de la prise ensuite ; pour allumer, la prise remet
    le courant et la tour démarre seule (réglage du BIOS à faire).
  - **Prise retenue** : [Shelly Plug M Gen3](https://www.shelly.com/fr/products/shelly-plug-m-gen3-white), à acheter après
    le test du Wi-Fi de la maison (il faut du 2,4 GHz en WPA2).
  - **État** : allumée ou éteinte, processeur, mémoire, disque, température, dernière sauvegarde.
  - **Services** : liste, démarrer, arrêter, redémarrer, journaux récents, mises à jour en attente, alertes.
- **OpenCode sur la tour** (idée de Max, 23/12) : agent de code open source dans un environnement isolé, sans accès aux
  données ni aux secrets de Nido, ouvert et fermé depuis l’appli « Serveur ».
- **Second brain dans Nido** (idée de Max, 23/12) : notes, liens et documents réunis, retrouvables par une recherche et
  interrogeables par l’IA, d’abord sur l’appareil, chiffrés, pour 0 €. Réutilise Documents, la lecture de texte et `ia-relais`.
  Une base par personne (Max, Léa) et une base commune, sur le modèle du coffre commun de Nido Banque.

## Terminé

- **Recettes TikTok** : lancée le 21/12, a maintenant sa propre liste ([recettes.md](recettes.md)).
