# Nido : consignes pour les assistants IA (Claude, OpenCode…)

1. Lis [README.md](README.md) : tout ce que fait Nido, où est le code, les tâches en cours et à venir.
2. Lis [CONTRIBUTING.md](CONTRIBUTING.md) et suis-le : branches, pull requests, mise en production, sécurité.
3. Au début du travail, lance `node scripts/taches.mjs --installer` : le README suivra les tâches à chaque commit.
4. **Tiens les tâches et le README à jour à chaque développement** (mode d'emploi : [docs/taches/LISEZMOI.md](docs/taches/LISEZMOI.md)) :
   - **toute idée de développement** (fonctionnalité, module, nouvelle appli) va dans **Backlog** : `docs/taches/<appli>.md`, ou
     `docs/taches/futures-applis.md` (catégorie « Idées de développement ») pour une future appli ou un grand module ;
   - un développement **commencé et pas fini** passe dans **En cours** (jamais laissé dans Backlog ni dans Terminé) ;
   - une tâche **en ligne** passe dans **Terminé** avec le numéro de PR ;
   - ne modifie jamais la partie générée du README : mets à jour `docs/taches/<appli>.md`, puis lance
     `node scripts/taches.mjs`. Si l'appli gagne, change ou perd une possibilité, corrige aussi sa description dans le README.
5. Ne touche pas à l'appli de quelqu'un d'autre sans son accord sur une modification précise. Homy (`apps/homy`) est celle de Léa.
6. Ne fusionne dans `main` que sur demande expresse : `main` est en ligne.
