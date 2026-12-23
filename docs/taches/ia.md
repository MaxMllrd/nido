# Nido IA (discuter avec des agents qui se relaient)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

- **Première version** (demande de Max, 23/12, à la place de Nido Mémoire) : discussion simple avec la connexion Nido, OpenCode
  sur une machine jetable chez Vercel (pas sur la tour), relais entre Gemini, Mistral et les modèles offerts d’OpenCode sans
  perdre la conversation. Prête, à fusionner. Étapes de mise en ligne : [README de l’appli](../../apps/ia/README.md#mettre-en-ligne).

## À faire

- **Vérifier en vrai après la mise en ligne** : le réveil de la machine chez Vercel, une vraie clé Gemini, la clé Mistral (elle
  était refusée le 23/12 sur la tour), les modèles offerts d’OpenCode, et l’iPhone.
- **Photos et documents** dans la discussion.
- **Atelier de code sur la tour** (demande de Max, 23/12, sur son « go code ») : une copie du dépôt, une branche par fonction ;
  « Valider » pousse et ouvre la PR, « Jeter » efface tout. Fausses données, clé GitHub et secrets invisibles pour l’IA (un autre
  programme pousse), aucune mise en ligne, Homy interdite sans l’accord de Léa. S’appuyer sur le programme de la tour de l’onglet
  Serveur (PR 68), qui appelle Nido sans ouvrir de port. `serveur/opencode.js` et `serveur/relais.js` ne dépendent pas de Vercel.
- **ChatGPT dans l’équipe** : `ia-relais` n’ouvre pas encore l’adresse que demandent ses modèles récents.

## Terminé

_(rien)_
