# Nido : consignes pour les assistants IA

Les consignes communes à tous les assistants (Claude, OpenCode, autres) sont dans **[CLAUDE.md](CLAUDE.md)** : à lire
avant d'agir, avec le [README.md](README.md) et [CONTRIBUTING.md](CONTRIBUTING.md).

En résumé : une branche par tâche, jamais de commit direct sur `main`, et à chaque développement on tient les tâches à
jour dans `docs/taches/<appli>.md` (idées dans **Backlog**, développements commencés et pas finis dans **En cours**),
puis on lance `node scripts/taches.mjs` pour recopier le README. Mode d'emploi : [docs/taches/LISEZMOI.md](docs/taches/LISEZMOI.md).
