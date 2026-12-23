# Auto dIAg (auto et moto)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

_(rien)_

## À faire

- **Modèle 3D du véhicule** (piste gardée de côté) : la refonte utilise la photo, un modèle 3D par modèle de véhicule n'existe pas gratuitement.
- **Essai du pont OBD de l'appli mère sur une vraie voiture** : le branchement par l'appli mère (Bluetooth classique, Bluetooth basse consommation, USB, câble KKL) est codé mais n'a pas encore été essayé en vrai. Le câble KKL n'a jamais été essayé sur une voiture.

## Terminé

- **En ligne le 23/12** : PR 52, avec la mise en prod groupée du 23/12 ; détail dans les lignes qui suivent.
- **Documents du véhicule** (PR 52, sans migration) : carte grise, factures, contrôles techniques, assurance… rangés depuis la fiche du véhicule dans les Documents de Nido (module « autodiag », étiquette du véhicule) ; ouvrir, renommer, corbeille ; aussi visibles dans Nido › Documents.
- **Photo du véhicule synchronisée** (même PR) : « Ma photo » est rangée dans les Documents de Nido et suit le compte sur le PC, le téléphone et la version en ligne ; changée ou retirée sur un appareil, elle l'est partout ; hors ligne, l'envoi attend le retour du réseau.
- **Refonte visuelle (PR 33, mise en ligne le 21/12 avec la mise en prod groupée PR 35)** : le dessin du véhicule est remplacé par une grande photo (ta photo avec « Ma photo », sinon celle du modèle sur Wikipédia, aussi en ligne ; sans photo, un fond à la couleur du véhicule) ; style plus moderne partout ; fiche lisible sur téléphone ; plus de vide en haut de la Boutique. Captures mises à jour.
- **Motos et scooters** : type « Moto », 36 marques au catalogue, dessin, plan d'entretien adapté (chaîne, soupapes, fourche), prise de diagnostic de chaque marque (PR 17, 21/12).
- **Onglet Introduction** : compatibilité selon type, marque, modèle et année ; achats conseillés avec recherches Amazon ; 12 petits tutos (PR 17, 21/12). Les badges « Choix d'Amazon » et les notes ne sont pas vérifiables par le logiciel : l'écran demande de les vérifier.
- **Clés IA via le relais serveur** : la clé du portail ne sort plus du serveur, l'assistant passe par le relais `ia-relais` (PR 14 + migration appliquée le 21/12).
- **Reconnexion Vercel au dépôt Nido-LM** : auto-diag-x798 redéploie bien depuis main (dernier déploiement réussi le 21/12).
- **Branchement sur la voiture depuis l'appli mère** : pont natif Bluetooth / USB / KKL pour la version en ligne ouverte dans l'appli mère sur ordinateur (PR 2, 20/12).
- **Unification avec le portail** : thème, couleur, barre commune, connexion unique, clés API du portail (PR 3, 20/12).
