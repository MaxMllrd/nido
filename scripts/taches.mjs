#!/usr/bin/env node
/**
 * Recopie les tâches de docs/taches/*.md dans le README (entre les deux repères « taches »).
 *
 *   node scripts/taches.mjs              met le README à jour
 *   node scripts/taches.mjs --verifier   ne change rien, sort en erreur si le README est en retard
 *   node scripts/taches.mjs --installer  branche le crochet git qui fait tout ça à chaque commit
 *
 * Aucune dépendance : Node 18 ou plus récent suffit. Mode d'emploi : docs/taches/LISEZMOI.md.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const dossier = join(racine, 'docs/taches');
const readme = join(racine, 'README.md');
const DEBUT = '<!-- taches:debut (généré par scripts/taches.mjs, ne pas modifier à la main) -->';
const FIN = '<!-- taches:fin -->';
const SECTIONS = ['En cours', 'Mise en prod', 'À faire', 'Terminé'];
/** Ordre d'affichage ; une liste absente d'ici s'ajoute à la fin, par ordre alphabétique. */
const ORDRE = ['portail', 'diay', 'auto-diag', 'parley', 'loisirs', 'recettes', 'courses', 'memoire', 'appli-mere', 'futures-applis'];

function arreter(message) {
  console.error(`taches : ${message}`);
  process.exit(1);
}

/** Lit une liste : un titre, puis les quatre sections, puis une tâche par puce non décalée. */
function lire(fichier) {
  const lignes = readFileSync(join(dossier, fichier), 'utf8').split(/\r?\n/);
  const titre = lignes.find((l) => l.startsWith('# '))?.slice(2).trim();
  if (!titre) arreter(`${fichier} n'a pas de titre « # … ».`);
  const sections = Object.fromEntries(SECTIONS.map((s) => [s, []]));
  const vues = new Set();
  let taches = null;
  lignes.forEach((ligne, i) => {
    const ou = `${fichier}, ligne ${i + 1}`;
    if (/^(<{7}|={7}|>{7})/.test(ligne)) arreter(`${ou} : conflit git à régler.`);
    if (ligne.startsWith('## ')) {
      const nom = ligne.slice(3).trim();
      if (!SECTIONS.includes(nom)) arreter(`${ou} : section « ${nom} » inconnue (attendu : ${SECTIONS.join(', ')}).`);
      vues.add(nom);
      taches = sections[nom];
    } else if (taches && ligne.startsWith('- ')) {
      taches.push([ligne]);
    } else if (taches && ligne.trim() && ligne.trim() !== '_(rien)_') {
      if (!taches.length || !/^\s/.test(ligne)) arreter(`${ou} : une tâche commence par « - », sa suite est décalée de deux espaces.`);
      taches.at(-1).push(ligne);
    }
  });
  const manquantes = SECTIONS.filter((s) => !vues.has(s));
  if (manquantes.length) arreter(`${fichier} : section manquante (${manquantes.join(', ')}).`);
  return { fichier, titre, sections };
}

function rang({ fichier }) {
  const i = ORDRE.indexOf(fichier.replace(/\.md$/, ''));
  return i < 0 ? ORDRE.length : i;
}

function generer() {
  const listes = readdirSync(dossier)
    .filter((f) => f.endsWith('.md') && f !== 'LISEZMOI.md')
    .sort()
    .map(lire)
    .sort((a, b) => rang(a) - rang(b));
  const nombre = (l, s) => l.sections[s].length;
  const total = (s) => listes.reduce((t, l) => t + nombre(l, s), 0);
  const texte = (taches) => taches.map((t) => t.join('\n')).join('\n');
  const sortie = [
    '| Liste | 🔨 En cours | 🚀 Mise en prod | 📋 À faire | ✅ Terminé |',
    '| --- | :-: | :-: | :-: | :-: |',
    ...listes.map((l) => `| [${l.titre}](docs/taches/${l.fichier}) | ${SECTIONS.map((s) => nombre(l, s) || '·').join(' | ')} |`),
    `| **Total** | ${SECTIONS.map((s) => `**${total(s)}**`).join(' | ')} |`,
  ];
  for (const [section, titre] of [
    ['En cours', '🔨 En cours'],
    ['Mise en prod', '🚀 Mise en prod'],
  ]) {
    sortie.push('', `### ${titre}`, '');
    const pleines = listes.filter((l) => nombre(l, section));
    if (!pleines.length) sortie.push('_Rien pour l’instant._');
    sortie.push(pleines.map((l) => `**${l.titre}**\n\n${texte(l.sections[section])}`).join('\n\n'));
  }
  sortie.push('', '### 📋 À faire', '');
  for (const l of listes.filter((x) => nombre(x, 'À faire'))) {
    sortie.push(`<details>\n<summary><b>${l.titre}</b> · ${nombre(l, 'À faire')}</summary>\n`, texte(l.sections['À faire']), '\n</details>\n');
  }
  return sortie.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const option = process.argv[2];
if (option && !['--verifier', '--installer'].includes(option)) arreter(`option inconnue : ${option}`);

if (option === '--installer') {
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: racine });
  console.log('Crochet branché : le README suivra docs/taches/ à chaque commit.');
}

const avant = readFileSync(readme, 'utf8');
const debut = avant.indexOf(DEBUT);
const fin = avant.lastIndexOf(FIN);
if (debut < 0 || fin < debut) arreter('repères « taches:debut » et « taches:fin » introuvables dans le README.');
const apres = `${avant.slice(0, debut + DEBUT.length)}\n\n${generer()}\n\n${avant.slice(fin)}`;

if (apres === avant) {
  console.log('README déjà à jour.');
} else if (option === '--verifier') {
  arreter('le README est en retard sur docs/taches/. Lance : node scripts/taches.mjs');
} else {
  writeFileSync(readme, apres);
  console.log('README mis à jour.');
}
