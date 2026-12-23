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
./memoire.sh ia <identifiant> arret      # ou : marche, retirer
```

Un OpenCode par personne : son conteneur, son réseau, sa clé. Il n’a aucun outil, n’écrit rien sur le disque, et ne voit ni la
base, ni l’OpenCode de l’autre. Il lui faut internet pour joindre l’IA choisie. Compter 200 Mo de mémoire au repos.
Les modèles proposés dans l’appli sont ceux du fournisseur choisi ici. Un portier (`ia/portier.mjs`) ne laisse passer que la
conversation et cette liste : les réglages d’OpenCode, qui contiennent la clé, ne sortent pas du conteneur.

La clé est dans `ia/comptes/<identifiant>/.env`, lisible par l’administrateur de la tour. Une conversation effacée peut rester en
mémoire vive jusqu’à l’arrêt du conteneur.

## Sauvegarder

`./memoire.sh sauvegarder <dossier>` écrit un seul fichier et garde les 30 derniers. Le copier **ailleurs que sur la tour** : les
notes y restent chiffrées. `./memoire.sh restaurer <fichier>` le remet dans une installation neuve.

## En cas de souci

- « signe encore ses jetons avec un secret partagé » : Supabase, Project Settings, JWT Keys, passer aux clés asymétriques.
- Plus personne ne peut se connecter après un changement de clés chez Supabase : relancer `./memoire.sh installer`.
- Journaux : `docker compose logs`, dans ce dossier.
