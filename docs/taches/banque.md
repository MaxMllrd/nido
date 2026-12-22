# Nido Banque (version de test)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

_(rien)_

## À faire

- **Essai avec les vraies banques** Caisse d’Épargne et LCL : durée réelle de l’autorisation, historique, livrets.
- **Essai avec de vrais fichiers** Caisse d’Épargne et LCL : les formats ont été reconstitués d’après des descriptions publiques.
- **Essai sur iPhone** : Face ID, l’appli posée sur l’écran d’accueil, puis le retour depuis l’appli de la banque.
- **Tutoriel PDF** pas à pas pour s’inscrire et connecter sa banque, sans aucune donnée réelle, une fois l’essai réussi
  (demande de Max, 23/12).
- **Coffre commun** pour un compte joint, ouvert par chacun avec sa propre clé d’accès (demande de Max, 22/12).
- **Image de la vignette** dans le portail (pour l’instant une icône).
- **Intégration dans Homy**, seulement avec l’accord de Léa sur un périmètre précis. Marche à suivre dans le README de l’appli.

## Terminé

- **Connexion aux banques par Enable Banking** (PR 49, demande de Max, 22/12) : bouton « Actualiser », rien ne part vers la
  banque sans qu’on appuie. L’autorisation est chiffrée dans le coffre, avec déconnexion et rappel avant la fin.
- **Coffre chiffré et import de fichiers** (PR 48, demande de Max, 22/12) : module séparé, un coffre par personne, en ligne sur
  nido-banque.vercel.app, avec sa vignette dans le portail.
