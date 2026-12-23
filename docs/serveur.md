# Onglet Serveur : la tour reliée à Nido

> Vue d’ensemble de Nido : [README](../README.md).

## Comment ça marche

```
Nido (navigateur) ──► Supabase ◄── la tour (nido-tour, toutes les 15 s)
                         │
                         └─► Edge Function serveur-prise ──► prise Shelly
```

La tour appelle, on ne l’appelle jamais : pas de port ouvert, pas de terminal dans le navigateur. Chaque passage dépose son
état et prend les ordres en attente.

| Morceau | Où |
| --- | --- |
| Écran | `apps/portail/src/hub/serveur/` |
| Droits, ordres, alertes | `supabase/migrations/20261223214903_serveur.sql`, tests dans `supabase/tests/isolation_serveur.sql` |
| Programme de la tour | `apps/portail/public/tour/nido-tour.py` et `installer.sh` |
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
12 W ou si la prise ne donne pas sa mesure. À faire une fois la prise là : déployer `serveur-prise`, puis remplir les trois
champs de l’onglet.

## Sécurité

- **Admin** : session avec double authentification, vérifiée par la base. **Accès simple** : `serveur_vue` ne lui rend aucune
  donnée technique. Les tables ne sont lisibles par personne directement.
- Les ordres sont une **liste fermée**, vérifiée par la base puis par la tour ; jamais de commande libre, jamais de shell.
- Le programme tourne en root (éteindre, mettre à jour et relancer un service le demandent), dans un service systemd bridé.
  Quelqu’un qui volerait le compte admin **et** son code pourrait éteindre la tour, arrêter un conteneur ou lire un journal,
  pas y lancer ce qu’il veut.
- Le jeton de la tour n’est gardé qu’en empreinte ; la clé Shelly est dans le Vault ; les journaux demandés sont effacés après un jour.
- Un ordre non pris en 5 minutes est périmé : une vieille demande n’éteint jamais une tour qui vient de démarrer.
- Le canal ntfy sert de mot de passe et ne transporte que la phrase d’alerte.

## Alerte d’allumage

À chaque démarrage, la base cherche une demande d’allumage ou de redémarrage faite depuis Nido dans les 20 dernières minutes
(une demande n’explique qu’un démarrage). Sinon : pastille et bulle dans Nido, et notification ntfy envoyée par la tour. Un
redémarrage lancé sur la tour elle-même est noté sans alerte.
