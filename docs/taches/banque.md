# Nido Banque (version de test)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

- **Coffre chiffré et import de fichiers** (demande de Max, 22/12) : module séparé, un coffre par personne. Appliquer la migration
  `20261223090000_banque_coffre`, fusionner, puis créer le projet Vercel `apps/banque` à sa propre adresse. Ne pas l’ajouter
  aux réécritures du portail.

## À faire

- **Essai avec de vrais fichiers** Caisse d’Épargne et LCL : les formats ont été reconstitués d’après des descriptions publiques.
- **Essai sur iPhone** : Face ID, puis l’appli posée sur l’écran d’accueil.
- **Connexion aux banques par Enable Banking**, avec un bouton « Actualiser » : rien ne part vers la banque sans qu’on appuie
  (choix de Max, 22/12). L’autorisation bancaire est chiffrée dans le coffre.
- **Une inscription Enable Banking par personne** : leurs conditions n’autorisent que les comptes de la personne inscrite.
- **Bouton pour déconnecter sa banque**, et rappel avant la fin de l’autorisation (180 jours au plus).
- **Intégration dans Homy**, seulement avec l’accord de Léa sur un périmètre précis. Marche à suivre dans le README de l’appli.

## Terminé

_(rien)_
