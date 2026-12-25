# Nido Drive : les fichiers sur la tour

> Vue d’ensemble de Nido : [README](../README.md).

L’équivalent de Google Drive, sur la tour. C’est [Nextcloud](https://nextcloud.com) (libre et gratuit), réglé et habillé pour Nido.
Nido en montre l’essentiel dans son propre écran. Refaire le reste a été écarté : iOS n’autorise pas un site à envoyer les photos en arrière-plan ni à apparaître dans l’appli
Fichiers, et il aurait fallu refaire le dossier synchronisé du PC.

| Google Drive | Nido Drive |
| --- | --- |
| Appli iPhone | Appli **Nextcloud** : fichiers, envoi automatique des photos, fichiers gardés hors réseau |
| Dossier Drive sur le PC | Logiciel **Nextcloud** : un dossier dans l’explorateur Windows, synchronisé |
| Site web | **Dans Nido, onglet Drive** : dossiers, envoi, aperçu, recherche, partage, corbeille |
| Partage par lien, corbeille, versions | Pareil ; les anciennes versions et le mot de passe d’un lien se règlent dans le Drive complet |
| Docs et Sheets dans le navigateur | **Pas inclus** : les fichiers Word et Excel s’ouvrent avec le logiciel de l’appareil |
| Toujours joignable | **Seulement quand la tour est allumée** ; sinon, il reste les fichiers gardés sur le PC et le téléphone |

## Installer

Il faut d’abord avoir relié la tour à Nido (onglet Serveur, [mode d’emploi](serveur.md)). Puis, sur la tour :
`curl -fsSL https://diay-ten.vercel.app/tour/drive.sh | sudo bash`

Rien à choisir : le programme installe, vérifie qu’un inconnu est refusé, ouvre l’adresse, puis fait apparaître le Drive dans Nido. Au premier passage,
Tailscale peut afficher un lien à ouvrir pour autoriser l’adresse publique (Funnel). Facultatif ensuite, sur
l’iPhone et le PC : installer l’appli Nextcloud, lui donner l’adresse affichée dans Nido, et toucher « Entrer avec Nido ». La même commande met à jour ; `-s -- --fermer` coupe l’accès de dehors,
`-s -- --retirer` enlève le Drive **sans toucher aux fichiers**.

L’adresse de la tour ne s’écrit pas dans ce dépôt, qui est public.

## Comment ça marche

```
iPhone, navigateur ──► Tailscale Funnel (https) ──► la tour ──► nido-drive (Nextcloud) ──► base, mémoire
PC avec Tailscale ───────── en direct ─────────────────┘                        └─► /srv/nido-drive/fichiers
```

- **Rien à installer de Tailscale sur l’iPhone**, et aucun port ouvert sur la box. Le relais de Tailscale ne peut pas lire ce qui passe.
- Le débit de Funnel est limité par Tailscale, qui ne publie pas de chiffre : c’est à mesurer pour les grosses vidéos.
- L’écran Drive de Nido parle **directement** à la tour : les fichiers ne passent ni par Vercel ni par Supabase.
- Les fichiers restent de **vrais fichiers** sur le disque, lisibles sans Nextcloud. 250 Go au plus par compte.
- Quatre conteneurs, visibles dans l’onglet Serveur : environ 370 Mo de mémoire mesurés à l’essai.

## Sécurité

- **Une seule porte : le compte Nido, avec sa double authentification.** Contrairement au reste de la tour, le Drive est visible
  depuis Internet, mais aucun mot de passe ne l’ouvre.
- Comment on entre : Nido donne un **billet** à usage unique, valable une minute (`drive_billet`). Le navigateur le porte à la
  tour, qui le fait vérifier par Nido (`drive_echanger`) et ouvre la session. La tour ne voit jamais la session Nido.
- L’écran Drive reçoit une clé de 12 heures, gardée en mémoire seulement. Les applis de l’iPhone et du PC ont chacune la leur,
  durable, à retirer dans le Drive complet, Paramètres personnels, Sécurité.
- Seul le site de Nido peut lire les réponses du Drive depuis un navigateur (`tour/drive/cors.conf`).
- La règle « la porte est passée » tient dans une seule fonction de la base, `nido_porte_passee()`.
- La base et la mémoire n’ont aucun accès au réseau extérieur. Le Drive ne voit ni les clés de Nido, ni l’atelier de code.
- Mises à jour : relancer la commande, idéalement chaque mois. Une copie de la base est faite juste avant.

## La deuxième copie

Un seul vieux disque dans la tour : sans autre copie, une panne perd tout. Le plus simple est le logiciel du PC, **avec les fichiers
virtuels désactivés** : le PC garde alors une copie complète. Un fichier effacé l’est aussi sur le PC, mais reste 30 jours dans la corbeille.
