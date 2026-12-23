# Nido Mémoire sur le serveur de la maison

Tout tient dans trois conteneurs : PostgreSQL, PostgREST (qui le rend accessible à l’appli) et l’appli elle-même. Le compte Nido
sert toujours à se connecter. Les notes, elles, ne quittent plus la maison.

## Installer

Il faut Docker avec Compose, git et Tailscale sur la tour. Dans le dépôt, sur la tour :

```bash
cd apps/memoire/serveur
./memoire.sh verifier                            # ce qui manque, sans rien changer ; à relancer en cas de doute
./memoire.sh installer
./memoire.sh autoriser <identifiant du compte>   # une fois par personne
./memoire.sh ouvrir                              # adresse https joignable partout, sans rien installer sur les téléphones
```

**Ouvert ou fermé.** `ouvrir` passe par Tailscale Funnel : la page de connexion devient visible sur internet, à la même adresse. Un inconnu
n’obtient rien d’autre : il faut un compte Nido autorisé ici, son mot de passe et son code à 6 chiffres, et les notes restent chiffrées par
une clé que la tour n’a pas. La commande le vérifie avant d’ouvrir. `./memoire.sh fermer` revient à une adresse visible des seuls appareils
Tailscale. Ouverte, la tour doit rester à jour (Ubuntu, et `git pull` puis `installer`).

L’identifiant est dans Supabase, Authentication, Users ; l’appli l’affiche aussi au premier essai refusé. Sur l’iPhone, ajouter
l’adresse à l’écran d’accueil **avant** de se connecter : Safari et l’appli installée ne partagent pas leur copie des notes. 

**Mettre à jour** : `git pull`, puis `./memoire.sh installer`, puis `./memoire.sh ia <identifiant>` pour chaque IA. Les notes ne bougent pas.

## Déménager par glisser-déposer

1. Dans l’ancienne appli : Réglages, **Télécharger ma mémoire**. On obtient un fichier `.nido`, chiffré.
2. Ouvrir la nouvelle adresse, se connecter, **déposer le fichier**.
3. Ouvrir avec le code de secours, puis **Envoyer mes notes à ce serveur**.
4. Accepter Face ID quand l’appli le propose, juste après le code : une clé d’accès ne marche qu’à l’adresse où elle est née.

Chacun dépose son fichier. La première personne ramène la base commune. La seconde y revient avec un nouveau code
d’invitation. Ensuite, ne plus écrire à l’ancienne adresse : les deux serveurs ne se parlent pas.

**Autre voie, toute la base d’un coup** : `./memoire.sh copier` demande l’adresse de connexion PostgreSQL de Supabase (celle du
« Session pooler »), copie tout et vérifie que les deux bases sont identiques. Aucun code d’invitation à refaire.

## L’IA de chacun

```bash
./memoire.sh ia <identifiant>            # demande les clés (Mistral, Google), les essaie, affiche le mot de passe à coller
./memoire.sh ia <identifiant> arret      # ou : marche, retirer, journal
./memoire.sh confinement                 # essaie de sortir de la cage, et dit ce qui tient
./memoire.sh urgence                     # coupe toutes les IA, même après un redémarrage
```

Une clé suffit ; avec les deux, l’une prend la suite quand le quota de l’autre est épuisé. Relancer la commande pour en ajouter une :
Entrée garde la clé en place, `-` la retire, et le mot de passe ne change pas.

**Changer sa clé depuis l’appli** : Réglages, Mon IA, « Mes clés », sur téléphone comme sur ordinateur. Il faut le mot de passe de l’IA, sa
propre session Nido et un code à 6 chiffres tapé à l’instant. La clé va droit au portier, qui l’essaie, puis la garde dans
`ia/comptes/<identifiant>/cles-ia/`. Une clé refusée ne remplace pas l’ancienne. Aucune clé ne ressort jamais, ni vers l’appli ni dans le
journal. On peut donc aussi installer une IA sans clé (Entrée deux fois) et laisser la personne ajouter la sienne.

Un seul modèle qui répond suffit. Pour l’autre, le script affiche le code et le message du fournisseur (clé refusée, quota, offre pas
activée) et le fait passer en second. Si aucun ne répond, si la cage ne tient pas ou si on interrompt la commande, l’IA est coupée.

### La cage

```
appli ──▶ portier ──▶ cage (OpenCode)        cage ──▶ portier ──▶ l’IA choisie, et rien d’autre
```

Chaque personne a deux conteneurs, sur des réseaux à elle. On part du principe qu’OpenCode ou le modèle peut mal se conduire.

- **La cage** contient OpenCode seul : ni terminal, ni outil système, ni droit, ni fichier de la tour, un compte qui n’existe pas
  sur la machine. Son réseau n’a pas d’issue : pas d’internet, de box, de tour, de base ni d’IA voisine, pas même un nom de site.
  1 Go de mémoire, un processeur et demi, 128 programmes au plus. Elle n’a pas la clé API.
- **Le portier** (`ia/portier.mjs`) est son seul voisin. À l’entrée, il faut le mot de passe de l’IA **et** une
  session Nido de la même personne, ouverte avec la double authentification et encore valable. Ensuite, seulement la conversation et la
  liste des modèles. Un mot de passe volé ne suffit donc pas, et l’autre personne du foyer n’entre pas non plus.
  À la sortie : seulement « demander un texte » au fournisseur du modèle (mistral ou google). Il ajoute la clé, refuse toute question qui
  proposerait un outil au modèle, et s’arrête à 20 questions par minute et 600 par jour (`IA_PAR_JOUR` dans le `.env` du compte).
- **Journal** : heure, taille et résultat de chaque échange, jamais le contenu.

`./memoire.sh ia` essaie la cage avant toute question, et coupe l’IA si elle ne tient pas. À relancer (`confinement`) après une mise à jour
de Docker.

**Ce qui reste possible** : l’IA choisie lit les passages envoyés ; qui tient un appareil déverrouillé, appli ouverte, voit tout ; une faille du noyau Linux ou de Docker permettrait de sortir, d’où les
mises à jour ; une réponse peut être fausse. La clé est dans `ia/comptes/<identifiant>/cles-ia/`, lisible par l’administrateur de la
tour. Une conversation effacée peut rester en mémoire vive jusqu’à l’arrêt du conteneur. Les modèles proposés sont ceux que connaît
cette version d’OpenCode : la cage l’empêche d’aller chercher les nouveaux.

## Sauvegarder

`./memoire.sh sauvegarder <dossier>` écrit deux fichiers : les notes (30 gardés) et les documents (2 gardés, plus
lourds). Les copier **ailleurs que sur la tour** : les
contenus y restent chiffrés. Dans une installation neuve, `./memoire.sh restaurer <fichier>` : les notes d’abord, puis les documents.

## En cas de souci

- « signe encore ses jetons avec un secret partagé » : Supabase, Project Settings, JWT Keys, passer aux clés asymétriques.
- Plus personne ne peut se connecter après un changement de clés chez Supabase : relancer `./memoire.sh installer`.
- Journaux : `docker compose logs`, dans ce dossier.
