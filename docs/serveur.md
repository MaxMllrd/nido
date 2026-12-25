# Onglet Serveur : la tour reliée à Nido

> Vue d’ensemble de Nido : [README](../README.md).

## Comment ça marche

```
Nido (navigateur) ──► Supabase ◄── la tour (nido-tour, toutes les 15 s)
                         │
                         └─► Edge Function serveur-prise ──► prise Shelly
```

La tour appelle, on ne l’appelle jamais : pas de port ouvert. Chaque passage dépose son
état et prend les ordres en attente.

| Morceau | Où |
| --- | --- |
| Écran | `apps/portail/src/hub/serveur/` |
| Droits, ordres, alertes | `supabase/migrations/20261223214903_serveur.sql`, tests dans `supabase/tests/isolation_serveur.sql` |
| Programme de la tour | `apps/portail/public/tour/nido-tour.py` et `installer.sh` |
| Invite de commande | `supabase/migrations/20261225080000_serveur_terminal.sql`, tests dans `isolation_serveur_terminal.sql`, écran `Terminal.tsx` |
| Allumage par la prise | `supabase/functions/serveur-prise/` |

## Installer

1. Appliquer la migration, puis fusionner (l’installateur est servi par le portail).
2. Dans Nido, onglet **Serveur**, « Préparer la commande », et la coller sur la tour. Le code vaut 15 minutes, une fois.
3. Donner l’accès simple à qui on veut, dans le même onglet.

Mettre à jour : la même commande sans code. Retirer : `… | sudo bash -s -- --retirer`, puis « Couper le lien » dans Nido.
Voir ce que la tour envoie : `sudo python3 /usr/local/lib/nido-tour/nido-tour.py --etat`.

## La prise

Éteindre se fait toujours par un arrêt propre d’Ubuntu, sans toucher au courant. Pour allumer, la prise coupe 10 secondes puis
se rallume seule, et la carte mère démarre (réglage du BIOS au retour du courant). Rien n’est coupé si la tour consomme plus de
12 W ou si la prise ne donne pas sa mesure. Pour en changer : les trois champs du bloc « Prise connectée ».

## L’invite de commande

Un vrai terminal sur la tour, pour l’admin seul. Toutes les 5 secondes environ, la tour demande si un terminal est attendu ;
elle lance alors le service `nido-terminal`, qui ouvre une session du **compte ordinaire** (le premier créé, uid 1000). Les
frappes et les réponses passent par deux tables tampon, chaque côté attendant la suite dans une lecture longue.

- **Ouvrir** demande un code à 6 chiffres saisi à l’instant : la base lit l’heure de vérification dans le jeton de connexion et
  refuse un code de plus de 2 minutes ou déjà utilisé. La session n’obéit ensuite qu’à la connexion qui l’a ouverte.
- **sudo** demande le mot de passe de la tour, comme en SSH.
- **Fermeture seule** : page quittée 5 minutes, rien de tapé pendant 30 minutes, 4 heures au plus. Ce qui tourne au premier plan
  s’arrête avec le terminal ; pour un long travail, utiliser `tmux` ou `nohup`.
- **Trace** : chaque ouverture est notée dans « Qui a fait quoi » et notifiée par ntfy.
- **Interdire** : `sudo rm /etc/systemd/system/nido-terminal.service` sur la tour. Une mise à jour du programme le remet.

À savoir : ce qui est tapé, mots de passe compris, passe par Supabase en connexion chiffrée et y reste le temps d’être lu
(tables hors journal de la base, lignes effacées dès la lecture suivante, le reste en 5 heures au plus tant que la tour est allumée). Pour un secret très
sensible, préférer SSH.

## Sécurité

- **Admin** : session avec double authentification, vérifiée par la base. **Accès simple** : `serveur_vue` ne lui rend aucune
  donnée technique. Les tables ne sont lisibles par personne directement.
- Les boutons sont une **liste fermée**, vérifiée par la base puis par la tour, sans shell. La seule commande libre est
  l’invite de commande, avec ses propres protections (plus haut).
- Le programme tourne en root (éteindre, mettre à jour et relancer un service le demandent), dans un service systemd bridé.
  Quelqu’un qui volerait le compte admin **et** l’appli de codes pourrait éteindre la tour et ouvrir l’invite de commande :
  il aurait les droits du compte ordinaire (ses fichiers, et Docker si ce compte est dans le groupe `docker`, ce qui vaut
  alors root), pas `sudo` sans le mot de passe de la tour. L’ouverture prévient les téléphones abonnés.
- Le jeton de la tour n’est gardé qu’en empreinte ; la clé Shelly est dans le Vault ; les journaux demandés sont effacés après un jour.
- Un ordre non pris en 5 minutes est périmé : une vieille demande n’éteint jamais une tour qui vient de démarrer.
- Le canal ntfy sert de mot de passe et ne transporte que la phrase d’alerte.

## Alerte d’allumage

À chaque démarrage, la base cherche une demande d’allumage ou de redémarrage faite depuis Nido dans les 20 dernières minutes
(une demande n’explique qu’un démarrage). Sinon : pastille et bulle dans Nido, et notification ntfy envoyée par la tour. Un
redémarrage lancé sur la tour elle-même est noté sans alerte.
