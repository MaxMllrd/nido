# Nido Drive : les fichiers sur la tour

> Vue d’ensemble de Nido : [README](../README.md).

L’équivalent de Google Drive, sur la tour. C’est [Nextcloud](https://nextcloud.com) (libre et gratuit), réglé et habillé pour Nido.
Une appli maison a été écartée : iOS n’autorise pas un site à envoyer les photos en arrière-plan ni à apparaître dans l’appli
Fichiers, et il aurait fallu refaire le dossier synchronisé du PC.

| Google Drive | Nido Drive |
| --- | --- |
| Appli iPhone | Appli **Nextcloud** : fichiers, envoi automatique des photos, fichiers gardés hors réseau |
| Dossier Drive sur le PC | Logiciel **Nextcloud** : un dossier dans l’explorateur Windows, synchronisé |
| Site web | L’adresse de la tour, dans n’importe quel navigateur |
| Partage par lien, corbeille, versions | Pareil ; lien avec mot de passe et date de fin au choix |
| Docs et Sheets dans le navigateur | **Pas inclus** : les fichiers Word et Excel s’ouvrent avec le logiciel de l’appareil |
| Toujours joignable | **Seulement quand la tour est allumée** ; sinon, il reste les fichiers gardés sur le PC et le téléphone |

## Installer

Sur la tour : `curl -fsSL https://diay-ten.vercel.app/tour/drive.sh | sudo bash`

Le programme demande un mot de passe, installe, vérifie qu’un inconnu est refusé, puis ouvre l’adresse. Au premier passage,
Tailscale peut afficher un lien à ouvrir pour autoriser l’adresse publique (Funnel). Ensuite, sur l’iPhone et le PC, installer
l’appli Nextcloud et lui donner cette adresse. La même commande met à jour ; `-s -- --fermer` coupe l’accès de dehors,
`-s -- --retirer` enlève le Drive **sans toucher aux fichiers**.

L’adresse de la tour ne s’écrit pas dans ce dépôt, qui est public.

## Comment ça marche

```
iPhone, navigateur ──► Tailscale Funnel (https) ──► la tour ──► nido-drive (Nextcloud) ──► base, mémoire
PC avec Tailscale ───────── en direct ─────────────────┘                        └─► /srv/nido-drive/fichiers
```

- **Rien à installer de Tailscale sur l’iPhone**, et aucun port ouvert sur la box. Le relais de Tailscale ne peut pas lire ce qui passe.
- Le débit de Funnel est limité par Tailscale, qui ne publie pas de chiffre : c’est à mesurer pour les grosses vidéos.
- Les fichiers restent de **vrais fichiers** sur le disque, lisibles sans Nextcloud. 250 Go au plus par compte.
- Quatre conteneurs, visibles dans l’onglet Serveur : environ 370 Mo de mémoire mesurés à l’essai.

## Sécurité

- Contrairement au reste de la tour, **la page de connexion est visible depuis Internet**. Le mot de passe (12 caractères au
  moins) est donc la vraie protection ; les essais ratés sont ralentis par adresse. La double authentification se règle dans
  Nextcloud, Paramètres personnels, Sécurité.
- La base et la mémoire n’ont aucun accès au réseau extérieur. Le Drive ne voit ni les clés de Nido, ni l’atelier de code.
- Mises à jour : relancer la commande, idéalement chaque mois. Une copie de la base est faite juste avant.

## La deuxième copie

Un seul vieux disque dans la tour : sans autre copie, une panne perd tout. Le plus simple est le logiciel du PC, **avec les fichiers
virtuels désactivés** : le PC garde alors une copie complète. Un fichier effacé l’est aussi sur le PC, mais reste 30 jours dans la corbeille.
