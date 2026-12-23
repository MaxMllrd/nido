# Nido Mémoire sur le serveur de la maison

Tout tient dans trois conteneurs : PostgreSQL, PostgREST (qui le rend accessible à l’appli) et l’appli elle-même. Le compte Nido
sert toujours à se connecter. Les notes, elles, ne quittent plus la maison.

## Installer

Il faut Docker avec Compose, git, et Tailscale sur la tour **et** sur chaque appareil. Dans le dépôt, sur la tour :

```bash
cd apps/memoire/serveur
./memoire.sh verifier                            # ce qui manque, sans rien changer ; à relancer en cas de doute
./memoire.sh installer
./memoire.sh autoriser <identifiant du compte>   # une fois par personne
sudo tailscale serve --bg 8090                   # adresse https, visible seulement des appareils Tailscale
```

L’identifiant est dans Supabase, Authentication, Users ; l’appli l’affiche aussi au premier essai refusé. Sur l’iPhone, ajouter
l’adresse à l’écran d’accueil **avant** de se connecter : Safari et l’appli installée ne partagent pas leur copie des notes. Relancer `installer` met à jour, sans toucher aux notes.

## Déménager par glisser-déposer

1. Dans l’ancienne appli : Réglages, **Télécharger ma mémoire**. On obtient un fichier `.nido`, chiffré.
2. Ouvrir la nouvelle adresse, se connecter, **déposer le fichier**.
3. Ouvrir avec le code de secours, puis **Envoyer mes notes à ce serveur**.
4. Dans les réglages, « Ajouter cet appareil » pour retrouver Face ID : une clé d’accès ne marche qu’à l’adresse où elle est née.

Chacun dépose son fichier. La première personne ramène la base commune. La seconde y revient avec un nouveau code
d’invitation. Ensuite, ne plus écrire à l’ancienne adresse : les deux serveurs ne se parlent pas.

**Autre voie, toute la base d’un coup** : `./memoire.sh copier` demande l’adresse de connexion PostgreSQL de Supabase (celle du
« Session pooler »), copie tout et vérifie que les deux bases sont identiques. Aucun code d’invitation à refaire.

## L’IA de chacun

```bash
./memoire.sh ia <identifiant>            # demande le modèle et la clé, les essaie, affiche le mot de passe à coller
./memoire.sh ia <identifiant> arret      # ou : marche, retirer, journal
./memoire.sh confinement                 # essaie de sortir de la cage, et dit ce qui tient
./memoire.sh urgence                     # coupe toutes les IA, même après un redémarrage
```

### La cage

```
appli ──▶ portier ──▶ cage (OpenCode)        cage ──▶ portier ──▶ l’IA choisie, et rien d’autre
```

Chaque personne a deux conteneurs, sur des réseaux à elle. On part du principe qu’OpenCode ou le modèle peut mal se conduire.

- **La cage** contient OpenCode seul : ni terminal, ni outil système, ni droit, ni fichier de la tour, un compte qui n’existe pas
  sur la machine. Son réseau n’a pas d’issue : pas d’internet, de box, de tour, de base ni d’IA voisine, pas même un nom de site.
  1 Go de mémoire, un processeur et demi, 128 programmes au plus. Elle n’a pas la clé API.
- **Le portier** (`ia/portier.mjs`) est son seul voisin. À l’entrée : le mot de passe, puis la conversation et la liste des modèles.
  À la sortie : seulement « demander un texte » au fournisseur choisi (mistral ou google). Il ajoute la clé, refuse toute question qui
  proposerait un outil au modèle, et s’arrête à 20 questions par minute et 300 par jour (`IA_PAR_JOUR` dans le `.env` du compte).
- **Journal** : heure, taille et résultat de chaque échange, jamais le contenu.

`./memoire.sh ia` essaie la cage à l’installation et coupe l’IA si elle ne tient pas. À relancer (`confinement`) après une mise à jour
de Docker.

**Ce qui reste possible** : l’IA choisie lit les notes envoyées ; une faille du noyau Linux ou de Docker permettrait de sortir, d’où les
mises à jour ; une réponse peut être fausse. La clé est dans `ia/comptes/<identifiant>/.env`, lisible par l’administrateur de la
tour. Une conversation effacée peut rester en mémoire vive jusqu’à l’arrêt du conteneur. Les modèles proposés sont ceux que connaît
cette version d’OpenCode : la cage l’empêche d’aller chercher les nouveaux.

## Sauvegarder

`./memoire.sh sauvegarder <dossier>` écrit un seul fichier et garde les 30 derniers. Le copier **ailleurs que sur la tour** : les
notes y restent chiffrées. `./memoire.sh restaurer <fichier>` le remet dans une installation neuve.

## En cas de souci

- « signe encore ses jetons avec un secret partagé » : Supabase, Project Settings, JWT Keys, passer aux clés asymétriques.
- Plus personne ne peut se connecter après un changement de clés chez Supabase : relancer `./memoire.sh installer`.
- Journaux : `docker compose logs`, dans ce dossier.
