# Les tâches de Nido

> Vue d’ensemble de Nido et de toutes les tâches : [README](../../README.md#tâches-en-cours-et-à-venir).

Une liste par appli, dans ce dossier. **C’est ici qu’on modifie les tâches, jamais dans le README** : le script
`scripts/taches.mjs` les y recopie.

## Les quatre sections

| Section | Une tâche y va quand… |
| --- | --- |
| **En cours** | on a commencé et ce n’est pas fini |
| **Mise en prod** | c’est prêt, mais il reste un geste avant que ce soit en ligne (fusion, migration, projet Vercel…) ; écrire lequel |
| **Backlog** | c’est une idée de développement ou un défaut connu, pas commencé |
| **Terminé** | c’est en ligne ; garder le numéro de PR |

**Toutes les idées de développement** (nouvelle fonctionnalité, module, appli) vont dans **Backlog** : dans la liste de
l’appli concernée, ou dans [futures-applis.md](futures-applis.md) — la catégorie « Idées de développement » — pour une
future appli ou un grand module. Dès qu’un développement est **commencé et pas fini**, sa tâche passe dans **En cours**.
Le [README](../../README.md#tâches-en-cours-et-à-venir) recopie ces listes : on ne modifie jamais sa partie générée à la main.

## À chaque pull request

1. Dans la liste de l’appli, déplace la tâche. Si la fusion suffit à la mettre en ligne, passe-la **directement dans
   « Terminé »** avec le numéro de la PR : la liste sera juste au moment où `main` changera.
2. Ajoute dans « Backlog » ce que tu as découvert ou laissé de côté.
3. Lance `node scripts/taches.mjs`, et mets la liste **et** le README dans le commit.

Pour ne plus penser au point 3, une seule fois par copie du dépôt :

```bash
node scripts/taches.mjs --installer
```

Le README est alors refait à chaque commit qui touche une liste. `node scripts/taches.mjs --verifier` dit s’il est à jour.

**Conflit git dans le README, entre les repères `taches` ?** Règle d’abord les listes de ce dossier, puis relance le script :
il réécrit toute la partie.

Ce que montre GitHub est l’état de `main`. Le travail qui n’est pas encore fusionné se voit dans les
[pull requests ouvertes](https://github.com/Nido-LM/nido/pulls).

## Format

```markdown
# Nom de l’appli

## En cours

_(rien)_

## Mise en prod

_(rien)_

## Backlog

- **Titre court** : ce qu’on veut, et pourquoi.
  La suite de la tâche est décalée de deux espaces.

## Terminé

- Ce qui est en ligne (PR 12).
```

Nouvelle appli : crée `docs/taches/<appli>.md` sur ce format, elle apparaît toute seule dans le README.

Homy n’a pas de liste ici : c’est l’appli de Léa, ses idées sont dans [son README](../../apps/homy/README.md).
Léa peut créer `docs/taches/homy.md` si elle le souhaite.
