# Nido : consignes pour Claude

1. Lis [README.md](README.md) : tout ce que fait Nido, où est le code, les tâches en cours et à venir.
2. Lis [CONTRIBUTING.md](CONTRIBUTING.md) et suis-le : branches, pull requests, mise en production, sécurité.
3. Au début du travail, lance `node scripts/taches.mjs --installer` : le README suivra les tâches à chaque commit.
4. Dans chaque pull request, mets à jour `docs/taches/<appli>.md` (jamais la partie générée du README) et, si l'appli
   fait quelque chose de nouveau, sa description dans le README. Mode d'emploi : [docs/taches/LISEZMOI.md](docs/taches/LISEZMOI.md).
5. Ne touche pas à l'appli de quelqu'un d'autre sans son accord sur une modification précise. Homy (`apps/homy`) est celle de Léa.
6. Ne fusionne dans `main` que sur demande expresse : `main` est en ligne.
