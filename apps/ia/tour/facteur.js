/**
 * Le facteur : le seul programme qui parle à GitHub. Il tourne dans un conteneur à part, le temps d'un geste.
 *   preparer  copie le dépôt et installe les dépendances de l'appli, AVANT que l'IA ne touche à quoi que ce soit ;
 *   examiner  dit ce que contient le patch de l'IA, sans réseau et sans clé ;
 *   envoyer   vérifie encore, puis pousse la branche et ouvre la pull request. Seul moment où il a la clé GitHub.
 *   effacer   supprime la copie de travail.
 * Le travail de l'IA lui arrive en patch : il ne lance rien d'elle et n'ouvre jamais SA copie du dépôt (réglages git piégés).
 * Demande en JSON sur l'entrée, réponse en JSON sur la sortie.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { MAX_FICHIERS, MAX_PATCH, refuser } from './regles.js'

const DEPOT = process.env.NIDO_DEPOT || 'https://github.com/Nido-LM/nido.git'
const API = process.env.NIDO_GITHUB || 'https://api.github.com/repos/Nido-LM/nido'
const ORGA = 'Nido-LM'
const LOCAL = '/depot/nido.git'
const SHA = /^[0-9a-f]{40}$/
const MAX_DIFF = 400_000

/** @param {string} programme @param {string[]} args @param {{ cwd?: string, input?: string, env?: Record<string, string> }} [o] */
function lancer(programme, args, { cwd, input, env } = {}) {
  const r = spawnSync(programme, args, { cwd, input, encoding: 'utf8', maxBuffer: 50_000_000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1', ...env } })
  if (r.status !== 0) throw new Error(`${programme} ${args[0]} : ${(r.stderr || r.error?.message || '').trim().slice(-600)}`)
  return r.stdout
}
/** @param {string[]} args @param {Parameters<typeof lancer>[2]} [o] */
const git = (args, o) => lancer('git', args, { cwd: LOCAL, ...o })

/** @param {{ chantier: string, appli: string, branche: string }} d */
function preparer({ chantier, appli, branche }) {
  if (!existsSync(LOCAL)) lancer('git', ['init', '-q', '--bare', LOCAL])
  git(['fetch', '-q', '--depth', '50', DEPOT, '+refs/heads/main:refs/heads/main'])
  const base = git(['rev-parse', 'refs/heads/main']).trim()
  const la = `/chantiers/${chantier}`
  rmSync(la, { recursive: true, force: true })
  mkdirSync(`${la}/maison`, { recursive: true, mode: 0o700 })
  lancer('git', ['clone', '-q', '--branch', 'main', `file://${LOCAL}`, `${la}/nido`])
  const copie = { cwd: `${la}/nido` }
  lancer('git', ['remote', 'remove', 'origin'], copie)
  lancer('git', ['switch', '-q', '-c', branche], copie)
  lancer('git', ['config', 'user.name', 'Atelier Nido'], copie)
  lancer('git', ['config', 'user.email', 'atelier@nido.invalid'], copie)
  // Les versions du dépôt, et aucun script de paquet lancé.
  if (existsSync(`${la}/nido/apps/${appli}/package-lock.json`)) {
    lancer('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error', '--cache', '/depot/npm'], { cwd: `${la}/nido/apps/${appli}` })
  }
  return { base }
}

/** Pose le patch sur la base, dans un index à part : aucun fichier n'est écrit, aucun crochet ne tourne. @param {{ base: string, patch: string, appli: string }} d */
function lire({ base, patch, appli }) {
  if (!SHA.test(base)) throw new Error('base inconnue')
  if (patch.length > MAX_PATCH) return { fichiers: [], refus: [{ chemin: '(tout)', raison: 'changement trop gros' }], diff: '', arbre: '', env: {} }
  mkdirSync('/tmp/objets', { recursive: true })
  const env = { GIT_INDEX_FILE: '/tmp/index', GIT_OBJECT_DIRECTORY: '/tmp/objets', GIT_ALTERNATE_OBJECT_DIRECTORIES: `${LOCAL}/objects` }
  git(['read-tree', base], { env })
  if (patch.trim()) git(['apply', '--cached', '--binary', '--whitespace=nowarn', '-'], { env, input: patch })
  const arbre = git(['write-tree'], { env }).trim()
  const brut = git(['diff-tree', '-r', '-z', '--raw', '--no-renames', base, arbre], { env }).split('\0')
  /** @type {Map<string, { chemin: string, etat: string, plus: number, moins: number }>} */
  const fichiers = new Map()
  /** @type {{ chemin: string, raison: string }[]} */
  const refus = []
  for (let i = 0; i + 1 < brut.length; i += 2) {
    const [, mode, , , etat] = brut[i].split(' ')
    const chemin = brut[i + 1]
    fichiers.set(chemin, { chemin, etat, plus: 0, moins: 0 })
    const raison = refuser(appli, { chemin, etat, mode })
    if (raison) refus.push({ chemin, raison })
  }
  for (const l of git(['diff-tree', '-r', '-z', '--numstat', '--no-renames', base, arbre], { env }).split('\0')) {
    const [plus, moins, chemin] = l.split('\t')
    const f = fichiers.get(chemin)
    if (f) { f.plus = Number(plus) || 0; f.moins = Number(moins) || 0 }
  }
  if (fichiers.size > MAX_FICHIERS) refus.unshift({ chemin: '(tout)', raison: `plus de ${MAX_FICHIERS} fichiers` })
  const diff = git(['diff-tree', '-r', '-p', '--no-renames', '--no-ext-diff', '--no-textconv', base, arbre], { env }).slice(0, MAX_DIFF)
  return { fichiers: [...fichiers.values()].slice(0, MAX_FICHIERS), refus: refus.slice(0, 50), diff, arbre, env }
}

/** @param {Parameters<typeof lire>[0]} d */
function examiner(d) {
  const { fichiers, refus, diff } = lire(d)
  return { fichiers, refus, diff }
}

/** Le texte de l'IA ne doit prévenir personne sur GitHub ni se faire passer pour autre chose. @param {string} t */
export const neutraliser = (t) => t.replace(/@(?=\w)/g, '@\u200b').replace(/<!--/g, '<\u200b!--')

/** @param {{ base: string, patch: string, appli: string, branche: string, titre: string, resume: string, dernier: string | null, cle: string }} d */
async function envoyer(d) {
  const { refus, fichiers, arbre, env } = lire(d)
  if (refus.length) throw new Error(`refusé : ${refus[0].chemin}, ${refus[0].raison}`)
  if (!fichiers.length) throw new Error('rien à envoyer')
  if (!new RegExp(`^${d.appli}/atelier-[a-z0-9-]+$`).test(d.branche)) throw new Error('nom de branche refusé')
  const secret = { ...env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `http.${new URL(DEPOT).origin}/.extraheader`, GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${btoa(`x-access-token:${d.cle}`)}` }
  const ref = `refs/heads/${d.branche}`
  const enLigne = git(['ls-remote', DEPOT, ref], { env: secret }).split('\t')[0].trim()
  if (enLigne && enLigne !== d.dernier) throw new Error('la branche a changé sur GitHub depuis le dernier envoi')
  if (enLigne) git(['fetch', '-q', '--depth', '1', DEPOT, ref], { env: secret })
  let tete = enLigne
  if (!enLigne || git(['rev-parse', `${enLigne}^{tree}`], { env }).trim() !== arbre) {
    const qui = { GIT_AUTHOR_NAME: 'Atelier Nido', GIT_AUTHOR_EMAIL: 'atelier@nido.invalid', GIT_COMMITTER_NAME: 'Atelier Nido', GIT_COMMITTER_EMAIL: 'atelier@nido.invalid' }
    tete = git(['commit-tree', arbre, '-p', enLigne || d.base, '-F', '-'], { env: { ...env, ...qui }, input: `${d.appli}: ${d.titre}\n\nÉcrit par une IA dans l'atelier de code de Nido, validé avant l'envoi.\n` }).trim()
    git(['push', '-q', DEPOT, `${tete}:${ref}`], { env: secret })
  }
  const demander = async (/** @type {string} */ chemin, /** @type {object | null} */ corps) => {
    const r = await fetch(API + chemin, {
      method: corps ? 'POST' : 'GET', headers: { authorization: `Bearer ${d.cle}`, accept: 'application/vnd.github+json', 'user-agent': 'nido-atelier', 'content-type': 'application/json' },
      ...(corps && { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    })
    if (!r.ok) throw new Error(`GitHub ${r.status} : ${(await r.text()).slice(0, 200)}`)
    return r.json()
  }
  const [ouverte] = await demander(`/pulls?state=open&head=${ORGA}:${encodeURIComponent(d.branche)}`, null)
  const pr = ouverte ?? await demander('/pulls', {
    title: neutraliser(`${d.appli} : ${d.titre}`), head: d.branche, base: 'main',
    body: `Écrit par une IA dans l'atelier de code de la tour, envoyé après validation dans Nido.\n\n## Ce que l'IA en dit\n\n${neutraliser(d.resume).slice(0, 20_000)}\n\n## Avant de fusionner\n\nRelire le code. Une migration éventuelle n'est **pas** appliquée.\n`,
  })
  return { pr_url: pr.html_url, tete }
}

/** @param {{ chantier: string }} d */
function effacer({ chantier }) {
  const la = `/chantiers/${chantier}`
  if (!existsSync(la)) return {}
  try { rmSync(la, { recursive: true, force: true }) } catch {
    lancer('chmod', ['-R', 'u+rwX', la]) // L'IA a pu s'enlever le droit d'effacer.
    rmSync(la, { recursive: true, force: true })
  }
  return {}
}

if (process.argv[1]?.endsWith('facteur.js')) {
  let entree = ''
  for await (const m of process.stdin.setEncoding('utf8')) entree += m
  const d = JSON.parse(entree)
  const cache = (/** @type {string} */ t) => (d.cle ? t.replaceAll(d.cle, '(clé)').replaceAll(btoa(`x-access-token:${d.cle}`), '(clé)') : t)
  try {
    if (d.chantier !== undefined && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(d.chantier)) throw new Error('chantier inconnu')
    const gestes = /** @type {Record<string, (d: any) => unknown>} */ ({ preparer, examiner, envoyer, effacer })
    process.stdout.write(JSON.stringify(await gestes[process.argv[2]](d)))
  } catch (e) {
    process.stderr.write(cache(e instanceof Error ? e.message : String(e)))
    process.exit(1)
  }
}
