# Nido IA

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md). Ici : discuter avec des agents qui se relaient, et leur faire coder Nido.

Deux onglets, un même principe : OpenCode tourne sur la tour, et quand un agent n’a plus de quota, le suivant reprend.

- **Discuter** : pour toute personne qui a l’appli. Sans outil : l’IA ne fait que répondre.
- **Coder** : pour l’admin seul, double authentification faite. Une demande = une branche. « Valider » ouvre une pull request,
  « Jeter » efface tout. Rien ne sort de la tour avant.

Tour éteinte, tout se met en pause : les questions et les demandes sont gardées, et partent quand elle s’allume.

## Comment ça marche

```
Nido (navigateur) ──► Supabase : la file, les conversations, les clés d’IA (Vault)
                         ▲  │ sonnette (« viens voir », sans contenu)
        la tour appelle  │  ▼
                      le chef (tour/chef.js) ──► ouvre et ferme les cages
                         │
      ┌──────────────────┴───────────────────┐
 cage « discuter »                      cage « coder »                    le facteur (tour/facteur.js)
 OpenCode, aucun outil                  OpenCode, node, git, psql         copie le dépôt, relit le patch,
 un par personne                        + base PostgreSQL de fausses      pousse la branche, ouvre la PR
      │                                   données                          (seul à avoir la clé GitHub)
      └────────► le portier (tour/portier.js) ◄┘
                    │ deux sorties seulement
        ia-tour (ajoute la clé)    opencode.ai (modèles offerts)
```

- **La discussion** : la base garde la conversation, pas OpenCode. Chaque agent la reçoit en entier (les 200 000 derniers
  caractères), donc le relais ne perd rien.
- **Le code** : la conversation d’OpenCode et la branche restent dans l’espace de code. L’agent suivant reprend les deux ; s’il ne
  peut pas relire la conversation d’un autre modèle, on la lui raconte. Tous épuisés : pause, nouvel essai toutes les 30 minutes.
- **Quota de la minute ou du jour** : en code, le portier attend la minute suivante ; pour le quota du jour, il passe la main.
- **Ce qui est vérifié** : à la fin, la tour relance elle-même les tests, la compilation et, si `supabase/` a changé, les
  migrations sur la base d’essai. L’IA peut avoir changé les tests : ça ne remplace pas une relecture.

## Ce que ça expose

| Où | Ce qui est ouvert | Ce qu’on y trouverait |
| --- | --- | --- |
| La maison et la tour | Aucun port. La tour appelle, comme pour l’onglet Serveur | — |
| Les cages | Un réseau sans issue : ni Internet, ni la maison, ni la tour | Aucune clé. En code : le dépôt, qui est public, et de fausses données |
| Le portier | Deux adresses, en envoi de questions seulement | Un passe de deux heures, qui sert les clés d’IA d’une personne sans les montrer |
| Le facteur | GitHub | La clé GitHub, seulement pendant l’envoi |
| Le chef | Supabase | Il commande Docker, donc toute la tour : c’est le programme de confiance. Il n’écoute rien et ne lit l’IA que comme du texte |
| Supabase | Comme le reste de Nido : chacun ne lit que ses lignes | Les conversations, que l’administrateur de la base peut techniquement lire |
| L’agent qui répond | Il reçoit la conversation ou le code, selon ses propres conditions | — |

**Ce que l’IA ne peut pas envoyer**, même validé par erreur (`tour/regles.js`) : Homy ou une autre appli que celle choisie, les
dépendances, les réglages de Vercel et de GitHub, les Edge Functions, une migration existante, un lien symbolique.

**Essayer de sortir** : `sudo docker exec nido-ia-chef node /nido/tour/confinement.js` lance une cinquantaine d’essais d’évasion avec la recette
des vraies cages. L’installateur le fait aussi, et n’allume rien si un seul réussit. Reste un risque : une faille du noyau Linux
ou de Docker. D’où l’intérêt des mises à jour de l’onglet Serveur.

**Tout couper** : onglet Serveur, arrêter le conteneur `nido-ia-chef` (il ferme les cages en partant).

## Le vrai OpenCode

À côté de Nido IA, la tour garde ouvert OpenCode 2 (`nido-opencode`), le même écran que l’application de bureau. On s’y relie
depuis l’appli OpenCode de l’iPhone (iOS 26 ou plus) ou du PC. Sur la tour :

- `sudo nido-opencode` affiche un QR code et un lien, valables 5 minutes et une seule fois ;
- dans l’appli, ouvrir le dossier `nido` pour travailler sur Nido ;
- `sudo nido-opencode couper` ferme l’accès à distance et change le mot de passe, donc délie tous les appareils.

**Ce que ça expose.** Le lien passe par OpenTunnel, le relais d’OpenCode (`opentunnel.xyz`). D’après le programme, le chiffrement va
de l’appareil à la tour : le relais voit l’adresse et des octets chiffrés. Aucun port ne s’ouvre sur la box. Un appareil relié
a un terminal **dans la cage** : ses projets et Internet (port 443), jamais la tour, la maison, Docker ou une clé.
Un programme piégé dans la cage pourrait donc envoyer ses projets dehors : n’y mets rien de secret.

**Le relais entre modèles** se cache derrière un seul modèle, « Nido » : `nido-opencode-porte` essaie Gemini, Mistral, puis les
modèles offerts, et garde la conversation entière. Claude n’en fait pas partie.

**La branche `opencode`.** Le dossier `nido` d’OpenCode est une copie du dépôt. Une à deux minutes après la dernière modification,
tout ce qui a changé part sur la branche `opencode` de GitHub, commit ou non, et une pull request s’ouvre. Rien ne va sur `main`
sans une fusion faite à la main.

- OpenCode n’a pas la clé GitHub : la tour relève sa copie dans une cage sans réseau, et c’est le facteur qui pousse (`tour/branche.js`).
- Jamais envoyés, même s’il les change : Homy, les fichiers cachés (dont `.github`), `vercel.json`, une migration déjà en place, un lien.
- Après une fusion, ou si quelqu’un complète la branche sur GitHub, la copie prend la nouvelle version et garde le travail en cours.
  En cas de contradiction, plus rien ne part tant qu’OpenCode ne l’a pas réglée.
- `projets/ENVOI.txt` dit où ça en est ; OpenCode sait le lire. Une autre branche ou un autre dossier ne part pas.

**Place** : les 10 Go sont partagés avec l’espace de code ; 2,5 Go de mémoire au plus.
**L’arrêter** : onglet Serveur, conteneur `nido-opencode`. Il reste arrêté tant qu’on ne le rallume pas.

**Pas encore vérifié en vrai** : le lien à distance (QR code, iPhone, PC) et les vrais modèles avec leurs outils.

## La place sur la tour

- **Espace de code : 10 Go**, réservés d’avance dans un fichier-disque. La limite est réelle : plein, il refuse d’écrire.
  Mesuré : environ 150 à 450 Mo par chantier (dépendances comprises), donc 10 Go suffisent aux 12 chantiers permis.
- **Images Docker : environ 3 Go**, à côté, hors de portée de l’IA.
- **Discussion : rien sur le disque.** 1 Go de mémoire au plus par personne, rendu après 20 minutes sans question.
- **Code : 3 Go de mémoire au plus**, un chantier à la fois. Sur les 8 Go de la tour, les deux tiennent ensemble.
- Sur les 378 Go d’Ubuntu, il reste largement les 250 à 300 Go voulus pour les photos.

## Développer

```bash
npm install
npm test        # relais, portier, règles du facteur
npm run dev     # l'écran
```

La partie `tour/` est en JavaScript vérifié par TypeScript (`checkJs`), sans dépendance : les images la prennent telle quelle.

## Mettre en ligne

La tour doit être reliée à l’onglet Serveur (fait le 23/12). Après la fusion :

1. Migrations `20261223221924_ia_conversations`, `20261223222032_ia_tour` et `20261223224015_ia_tour_signe` : appliquées le 23/12.
2. Edge Function `ia-tour`, sans vérification de JWT (elle vérifie le passe elle-même) : déployée le 23/12.
3. Vercel : projet `nido-ia` (Root Directory `apps/ia`, « Vercel Authentication » désactivée), créé le 23/12.
4. `apps/portail/vercel.json` : `/ia/` mène à `nido-ia.vercel.app`, fait le 23/12.
5. Sur la tour, une commande : `curl -fsSL https://diay-ten.vercel.app/tour/ia.sh | sudo bash`. Elle demande une clé GitHub
   limitée au dépôt Nido (lien prérempli) ; sans clé, la discussion marche et « Valider » non.
6. Essayer, puis activer « Nido IA » dans Admin › Applis.

La même commande met à jour ; avec `-s -- --retirer`, elle enlève tout.
