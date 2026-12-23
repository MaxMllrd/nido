# Nido Banque (version de test)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

_(rien)_

## À faire

- **Suivi des vraies banques** : durée réelle de l’autorisation, profondeur de l’historique, livrets.
- **Essai avec de vrais fichiers** Caisse d’Épargne et LCL : les formats ont été reconstitués d’après des descriptions publiques.
- **Essai sur iPhone** : Face ID, l’appli posée sur l’écran d’accueil, puis le retour depuis l’appli de la banque.
- **Connexion directe du compte joint** : vérifier d’abord que sa banque est proposée par Enable Banking et que les conditions l’autorisent.
- **Intégration dans Homy**, seulement avec l’accord de Léa sur un périmètre précis. Marche à suivre dans le README de l’appli.
- **Bouton « Envoyer à Homy »**, côté Banque seulement (idée de Max, 23/12) : la personne choisit ce qui part, et l’appli prévient
  que ces données ne seront plus chiffrées. La réception dans Homy dépend de l’accord de Léa.

## Terminé

- **En ligne le 23/12** : PR 51, avec la mise en prod groupée du 23/12 ; détail dans les lignes qui suivent.
- **Coffre commun** pour un compte joint, ouvert par chacun avec sa propre clé d’accès, avec import OFX ou QIF (demande de Max,
  22/12). Migration `20261223013700_banque_commun`.
- **Image de la vignette** dans le portail (demande de Max, 23/12).
- **Tutoriel PDF** pas à pas, sans aucune donnée réelle : [connecter sa banque](../banque/connecter-sa-banque.pdf) (demande de
  Max, 23/12), après un premier essai réussi avec une vraie banque.
- **Connexion aux banques par Enable Banking** (PR 49, demande de Max, 22/12) : bouton « Actualiser », rien ne part vers la
  banque sans qu’on appuie. L’autorisation est chiffrée dans le coffre, avec déconnexion et rappel avant la fin.
- **Coffre chiffré et import de fichiers** (PR 48, demande de Max, 22/12) : module séparé, un coffre par personne, en ligne sur
  nido-banque.vercel.app, avec sa vignette dans le portail.
