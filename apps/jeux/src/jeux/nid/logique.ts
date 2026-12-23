import { alea, type Alea } from '../../noyau/alea'
import type { Role } from '../../noyau/types'
import {
  ACTIONS, BESOINS, BORNES_LOOK, BRICOLAGE, COMPETENCES, CREATIVITE, CUISINE, ENERGIE, ENVIE, ENVIES, FAIM, FUN, GESTES, HYGIENE, LOGIQUE, MEUBLE, niveauDe,
  NIVEAU_MAX, PISTE, PRIX, SOCIAL, SOLS, STATUTS, TRAIT, VESSIE, xpPour, type DefAction, type Look, type Pose,
} from './catalogue'
import { abords, bord, CASES, chemin, empreinte, gene, maisonDeDepart, mettre, occupees, rectangle, SORTIE, tour, voisine, type Cote, type Maison, type Objet } from './maison'

/** Une chose à faire : sur un meuble (`o`), vers quelqu'un (`v`), ou marcher (`c`). */
export type Act = {
  a: string; o?: number; v?: number; c?: number
  /** Meuble et place où l'on s'installe (pour la télé, le siège n'est pas la télé). */
  s?: number; p?: number
  ph?: 'va' | 'attend' | 'fait'
  /** Minutes restantes, et minutes déjà passées. */
  r?: number; f?: number
  /** Qualité du plat qu'on mange. */
  q?: number
}
export type Metier = { p: string; n: number; perf: number }
export type Personne = {
  nom: string; look: Look; traits: string[]; age: number
  b: number[]; xp: number[]; metier: Metier | null; pension?: number; conge: boolean
  pos: number; marche: { c: number[]; t0: number; v: number } | null
  act: Act | null; file: Act[]
  /** « ailleurs » : au travail ou à l'école jusqu'à `retour` (minute du jeu). */
  ou: 'maison' | 'ailleurs'; retour?: number
  repos: number; auto: boolean; envies: string[]
  bonus: { n: string; v: number; f: number }[]
  /** Enfant : lien avec chacun des deux parents. */
  lien?: [number, number]
  /** Dernier souvenir vu avant de quitter la partie. */
  vu?: number
}
export type Souvenir = { k: number; m: number; e: string; x: string }
export type Demande = { de: number; v: number; a: string; fin: number; nom?: string; look?: Look }
export type Etat = {
  /** Version du format, pour faire évoluer les vieilles sauvegardes. */
  format: 1
  /** Session en cours, numéro croissant, et sessions dont elle est la suite : le serveur refuse ainsi deux copies qui divergent. */
  sid: number; n: number; lignee: { s: number; n: number }[]
  gens: (Personne | null)[]
  maison: Maison; objets: Objet[]; oid: number
  argent: number; minute: number
  /** Temps de partie déjà simulé, en ms. */
  fait: number
  voeux: [number, number]; chantier: [boolean, boolean]
  /** Qui est connecté. L'absent vit sa vie tout seul. */
  la: [boolean, boolean]
  rel: { ami: number; amour: number; st: number }
  facture: { montant: number; jour: number } | null; courant: boolean
  demande: Demande | null
  /** Derniers messages à l'écran. `q` : pour qui (null = les deux). */
  infos: { k: number; q: number | null; x: string }[]; ninfo: number
  /** Derniers souvenirs. Tous sont recopiés dans l'album du serveur à chaque sauvegarde. */
  album: Souvenir[]; nalbum: number
  partis: string[]; tirage: number
}
export type Action =
  | { type: 'perso'; nom: string; look: number[]; traits: string[] }
  | { type: 'faire'; a: string; o?: number; v?: number; tout?: boolean }
  | { type: 'marcher'; c: number }
  | { type: 'annuler'; i: number }
  | { type: 'repondre'; oui: boolean }
  | { type: 'vitesse'; v: number }
  | { type: 'chantier'; oui: boolean }
  | { type: 'meubler'; id: string; c: number; r: number; t?: number }
  | { type: 'deplacer'; o: number; c: number; r: number }
  | { type: 'vendre'; o: number }
  | { type: 'piece'; a: number; b: number }
  | { type: 'bord'; k: Cote; i: number; v: string }
  | { type: 'sol'; a: number; b: number; v: string }
  | { type: 'metier'; p: string | null }
  | { type: 'conge' }
  | { type: 'payer' }
  | { type: 'auto'; oui: boolean }
  | { type: 'enfant'; nom: string; look: number[] }

export const JOUR = 1440
export const PAS_MS = 500
/** Minutes de jeu par pas d'une demi-seconde, selon la vitesse. */
export const MINUTES = [0, 1, 3, 10]
export const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
/** Une semaine de jeu = une année : printemps, été, automne, hiver. */
export const SAISONS = [{ nom: 'Printemps', e: '🌸' }, { nom: 'Été', e: '☀️' }, { nom: 'Automne', e: '🍂' }, { nom: 'Hiver', e: '❄️' }]
const DELAI_REPONSE = 25_000
const FILE_MAX = 6
const ENFANTS_MAX = 2
export const PRIX_ENFANT = 500

export const jourDe = (m: number) => Math.floor(m / JOUR)
export const heureDe = (m: number) => (m % JOUR) / 60
export const saisonDe = (m: number) => [0, 0, 1, 1, 2, 2, 3][jourDe(m) % 7]
export const vitesse = (s: Etat) => {
  if (s.chantier.some((c, i) => c && s.la[i])) return 0
  const v = s.voeux.filter((_, i) => s.la[i])
  return v.length ? Math.min(...v) : 1
}
export const joueur = (i: number) => i < 2
export const enfant = (p: Personne) => p.age < 18
export const etape = (age: number) => (age < 12 ? 'Enfant' : age < 18 ? 'Ado' : age < 35 ? 'Jeune adulte' : age < 50 ? 'Adulte' : age < 65 ? 'Âge mûr' : 'Senior')
const borner = (v: number, max = 100) => Math.round(Math.min(max, Math.max(0, v)) * 100) / 100
const lookOk = (l: unknown): l is Look => Array.isArray(l) && l.length === BORNES_LOOK.length && l.every((v, i) => Number.isInteger(v) && v >= 0 && v < BORNES_LOOK[i])
const nomPropre = (n: unknown) => (typeof n === 'string' ? n.replace(/\s+/g, ' ').trim().slice(0, 16) : '')
const hasard = (s: Etat): Alea => alea((s.sid + s.tirage++ * 7919) >>> 0)
const objet = (s: Etat, i: number | undefined) => s.objets.find((o) => o.i === i)

/* ================================ Début et reprise ================================ */
export function creer(_niveau: number, graine: number, perso?: unknown): Etat {
  const garde = perso as Etat | null | undefined
  if (garde && Array.isArray(garde.gens)) {
    // On reprend la vie là où elle en était : l'horloge de partie repart de zéro, chacun finit son trajet sur-le-champ.
    const s = structuredClone(garde)
    for (const p of s.gens) if (p) {
      if (p.marche) p.pos = p.marche.c.at(-1) ?? p.pos
      p.marche = null
      if (p.act && p.act.ph !== 'fait') p.act = null
      if (p.act?.v !== undefined) p.act = null
    }
    return { ...s, lignee: [{ s: garde.sid, n: garde.n }, ...garde.lignee].slice(0, 10), sid: graine, fait: 0, demande: null, chantier: [false, false], la: [false, false], voeux: [1, 1] }
  }
  const { maison, objets } = maisonDeDepart()
  return {
    format: 1, sid: graine, n: 0, lignee: [], gens: [null, null], maison, objets, oid: objets.length, argent: 1500, minute: 8 * 60, fait: 0,
    voeux: [1, 1], chantier: [false, false], la: [false, false], rel: { ami: 25, amour: 0, st: 0 }, facture: null, courant: true, demande: null,
    infos: [], ninfo: 0, album: [], nalbum: 0, partis: [], tirage: 0,
  }
}

function dire(s: Etat, q: number | null, x: string) {
  s.infos = [...s.infos.slice(-5), { k: ++s.ninfo, q, x }]
}
function retenir(s: Etat, e: string, x: string) {
  s.album = [...s.album.slice(-39), { k: ++s.nalbum, m: s.minute, e, x }]
  dire(s, null, `${e} ${x}`)
}
const gensLa = (s: Etat) => s.gens.flatMap((p, i) => (p && p.ou === 'maison' ? [{ p, i }] : []))
const bonus = (s: Etat, p: Personne, n: string, v: number, duree: number) => { p.bonus = [...p.bonus.filter((b) => b.n !== n), { n, v, f: s.minute + duree }] }

export function humeur(s: Etat, i: number): number {
  const p = s.gens[i]!
  const poids = [1.3, 1.2, 0.8, 0.9, 1, 0.8]
  let v = p.b.reduce((t, b, k) => t + b * poids[k], 0) / 6
  for (const b of p.b) if (b < 15) v -= 7
  for (const b of p.bonus) v += b.v
  return Math.round(Math.min(100, Math.max(0, v + ambiance(s) - 2)))
}
export const ambiance = (s: Etat) => Math.max(-10, Math.min(14, s.objets.reduce((t, o) => t + (MEUBLE[o.id].deco ?? 0), 0) * 0.45))

/** Fait bouger les compteurs du duo ou le lien avec un enfant. */
function rapprocher(s: Etat, i: number, j: number, ami: number, amour: number) {
  if (joueur(i) && joueur(j)) {
    const tendre = Math.max(TRAIT[s.gens[i]!.traits[0]]?.tendre ?? 1, TRAIT[s.gens[i]!.traits[1]]?.tendre ?? 1)
    s.rel.ami = borner(s.rel.ami + ami)
    s.rel.amour = borner(s.rel.amour + amour * tendre)
    return
  }
  const [e, a] = joueur(i) ? [j, i] : [i, j]
  const p = s.gens[e]
  if (p?.lien && joueur(a)) p.lien[a as Role] = borner(p.lien[a as Role] + ami)
}

/* ---------- Envies et compétences ---------- */
function envieOk(s: Etat, i: number, id: string) {
  if (id === 'bisou') return s.rel.amour >= 25
  if (id === 'slow') return s.rel.amour >= 20
  if (id === 'calin') return s.rel.ami >= 15
  if (id === 'promo') return !!s.gens[i]!.metier
  const besoin = { tableau: 'chevalet', courir: 'course', yoga: 'tapisyoga', danser: 'hifi', dames: 'dames', recolte: 'potager', bain: 'baignoire' }[id]
  return !besoin || s.objets.some((o) => o.id === besoin)
}
function nouvellesEnvies(s: Etat, i: number) {
  const p = s.gens[i]!
  if (!joueur(i)) return
  const libres = hasard(s).melange(ENVIES.filter((e) => !p.envies.includes(e.id) && envieOk(s, i, e.id)))
  while (p.envies.length < 3 && libres.length) p.envies.push(libres.pop()!.id)
}
function evenement(s: Etat, i: number, quoi: string) {
  const p = s.gens[i]
  if (!p || !joueur(i)) return
  const e = p.envies.find((x) => ENVIE[x]?.quoi === quoi)
  if (!e) return
  p.envies = p.envies.filter((x) => x !== e)
  s.argent += ENVIE[e].gain
  bonus(s, p, 'Envie comblée', 8, 360)
  dire(s, i, `✨ Envie comblée : ${ENVIE[e].texte.toLowerCase()}. +${ENVIE[e].gain} 🪶`)
}
function apprendre(s: Etat, i: number, k: number, minutes = 1) {
  const p = s.gens[i]!
  const avant = niveauDe(p.xp[k])
  if (avant >= NIVEAU_MAX) return
  const f = p.traits.reduce((m, t) => m * (TRAIT[t]?.xp?.[k] ?? 1), 1) * (0.55 + humeur(s, i) / 110)
  p.xp[k] = Math.round((p.xp[k] + minutes * f) * 100) / 100
  const n = niveauDe(p.xp[k])
  if (n === avant) return
  dire(s, i, `${COMPETENCES[k].emoji} ${COMPETENCES[k].nom} : niveau ${n} !`)
  bonus(s, p, 'Fierté', 6, 300)
  evenement(s, i, 'niveau')
  if (n === 5 || n === NIVEAU_MAX) retenir(s, COMPETENCES[k].emoji, `${p.nom} atteint le niveau ${n} en ${COMPETENCES[k].nom.toLowerCase()}.`)
}

/* ================================ Agir sur les meubles ================================ */
export const vaut = (id: string) => MEUBLE[id].prix
/** Ce qu'on peut faire avec ce meuble maintenant. */
export function actionsDe(s: Etat, o: Objet): string[] {
  if (o.panne) return ['reparer']
  const l = MEUBLE[o.id].actions.filter((a) => (a === 'manger' || a === 'jeter' ? !!o.plat : a === 'recolter' ? (o.pousse ?? 0) >= 100 : a === 'arroser' ? (o.pousse ?? 0) < 100 : true))
  return o.plat && !l.includes('manger') ? ['manger', 'jeter', ...l] : l
}
/** Raison pour laquelle cette personne ne peut pas le faire, ou null. */
export function refus(s: Etat, i: number, a: string, o: Objet | undefined): string | null {
  const d = ACTIONS[a]
  const p = s.gens[i]!
  if (!o || !d || !actionsDe(s, o).includes(a)) return 'Ce n’est plus possible.'
  if (d.elec && !s.courant) return 'Le courant est coupé : il faut payer la facture.'
  if (d.cout && s.argent < d.cout) return 'Pas assez de plumes.'
  if (d.niveau && d.xp !== undefined && niveauDe(p.xp[d.xp]) < d.niveau) return `Il faut ${COMPETENCES[d.xp].nom} niveau ${d.niveau}.`
  if (enfant(p) && ['cuisiner', 'griller', 'bricoler', 'reparer', 'ecrire'].includes(a)) return 'Il faut être adulte.'
  if (d.plein !== undefined && p.b[d.plein] > 96 && a !== 'mains') return 'Pas besoin pour l’instant.'
  return null
}
const placesPrises = (s: Etat, objet: number, sauf: number) =>
  new Set(s.gens.flatMap((p, i) => (p?.act && i !== sauf && p.act.s === objet && p.act.p !== undefined ? [p.act.p] : [])))

/** Prépare une action : où aller, où s'installer. Rend la raison si c'est impossible, null si c'est parti. */
function demarrer(s: Etat, i: number, act: Act, t: number): string | null {
  const p = s.gens[i]!
  const pris = occupees(s.objets)
  const autres = gensLa(s).filter((g) => g.i !== i).map((g) => g.p.pos)
  const aller = (buts: Set<number>) => {
    const libres = new Set([...buts].filter((c) => !autres.includes(c)))
    return (libres.size ? chemin(s.maison, pris, p.pos, libres) : null) ?? chemin(s.maison, pris, p.pos, buts)
  }
  const partir = (c: number[], a: Act): null => {
    p.act = { ...a, ph: 'va' }
    p.repos = 0
    p.marche = { c, t0: t, v: [220, 220, 130, 60][vitesse(s)] }
    return null
  }
  if (act.a === 'marcher') {
    const c = chemin(s.maison, pris, p.pos, new Set([act.c!]))
    return c ? partir(c, act) : 'Le passage est bloqué.'
  }
  if (act.a === 'sortir') return partir(chemin(s.maison, pris, p.pos, new Set([SORTIE])) ?? [], act)
  if (act.v !== undefined) {
    const q = s.gens[act.v]
    const non = refusGeste(s, i, act.a, act.v)
    if (non || !q) return non ?? 'Ce n’est plus possible.'
    const la = placeDe(q, t)
    const buts = new Set([0, 1, 2, 3].map((d) => voisine(la, d)).filter((c) => c >= 0 && !pris.has(c)))
    if (!pris.has(la)) buts.add(la)
    const c = aller(new Set([...buts].filter((x) => x !== la))) ?? aller(buts)
    return c ? partir(c, act) : 'Le passage est bloqué.'
  }
  const o = objet(s, act.o)
  const non = refus(s, i, act.a, o)
  if (non || !o) return non ?? 'Ce n’est plus possible.'
  const d = ACTIONS[act.a]
  const rejoindre = (m: Objet, place?: number): number[] | null => {
    const [devant, autour] = abords(s.maison, pris, m)
    const c = aller(devant) ?? aller(autour)
    return c && partir(c, { ...act, s: m.i, p: place }) === null ? c : null
  }
  if (d.assise) { // un siège libre près de la télé
    const [ox, oy] = [o.c % 14, Math.floor(o.c / 14)]
    const loin = (m: Objet) => Math.hypot((m.c % 14) - ox, Math.floor(m.c / 14) - oy)
    for (const m of s.objets.filter((m) => (m.id === 'canape' || m.id === 'fauteuil') && loin(m) < 7).sort((a, b) => loin(a) - loin(b))) {
      const prises = placesPrises(s, m.i, i)
      const place = MEUBLE[m.id].places!.findIndex((_, k) => !prises.has(k))
      if (place >= 0 && rejoindre(m, place)) return null
    }
  } else if (d.pose && MEUBLE[o.id].places) {
    const prises = placesPrises(s, o.i, i)
    const place = MEUBLE[o.id].places!.findIndex((_, k) => !prises.has(k))
    if (place < 0) return 'La place est prise.'
    return rejoindre(o, place) ? null : 'Impossible d’y accéder.'
  }
  return rejoindre(o) ? null : 'Impossible d’y accéder.'
}

/** Case où se trouve quelqu'un, même en marche. */
export function placeDe(p: Personne, t: number): number {
  if (!p.marche) return p.pos
  const k = Math.floor((t - p.marche.t0) / p.marche.v)
  return k <= 0 ? p.pos : p.marche.c[Math.min(k, p.marche.c.length) - 1] ?? p.pos
}
function arreter(s: Etat, i: number, t: number) {
  const p = s.gens[i]!
  p.pos = placeDe(p, t)
  p.marche = null
  if (s.demande && s.demande.de === i) s.demande = null
  p.act = null
}

/* ---------- Vers les autres ---------- */
const TENDRES = ['flirter', 'slow', 'bisou', 'couple', 'mariage', 'masser']
export function gestesPour(s: Etat, i: number, v: number): string[] {
  const duo = joueur(i) && joueur(v)
  return Object.keys(GESTES).filter((g) => {
    if (!duo) return !TENDRES.includes(g) && g !== 'excuses'
    if (g === 'couple') return s.rel.st === 0
    if (g === 'mariage') return s.rel.st === 1
    if (g === 'excuses') return s.rel.ami < 30
    return true
  })
}
export function refusGeste(s: Etat, i: number, g: string, v: number): string | null {
  const q = s.gens[v]
  const d = GESTES[g]
  if (!q || !d || v === i || !gestesPour(s, i, v).includes(g)) return 'Ce n’est plus possible.'
  if (q.ou !== 'maison') return `${q.nom} n’est pas à la maison.`
  if (q.act?.ph === 'fait' && ACTIONS[q.act.a]?.pose === 'couche') return `${q.nom} dort.`
  if (q.act?.ph === 'fait' && ['toilettes', 'douche', 'bain'].includes(q.act.a)) return `${q.nom} est dans la salle de bain.`
  if (joueur(i) && joueur(v)) {
    if (d.amiMin && s.rel.ami < d.amiMin) return `Il faut ${d.amiMin} de complicité.`
    if (d.amourMin && s.rel.amour < d.amourMin) return `Il faut ${d.amourMin} de tendresse.`
    if ((g === 'couple' || g === 'mariage') && !s.la[v]) return `Une décision pareille se prend à deux : attends que ${q.nom} soit là.`
  }
  return null
}
function lancerGeste(s: Etat, i: number, g: string, v: number) {
  const d = GESTES[g]
  const p = s.gens[i]!
  p.act = { a: g, v, ph: 'fait', r: d.min, f: 0 }
  if (d.demande) {
    const q = s.gens[v]!
    if (q.act?.ph === 'fait' && q.act.v === undefined && q.act.o !== undefined) q.file = [{ a: q.act.a, o: q.act.o }, ...q.file].slice(0, FILE_MAX)
    q.marche = null
    q.act = { a: g, v: i, ph: 'fait', r: d.min, f: 0 }
  }
}
function finGeste(s: Etat, i: number, g: string, v: number) {
  const d = GESTES[g]
  const p = s.gens[i]!
  const q = s.gens[v]
  if (!q) return
  rapprocher(s, i, v, d.ami, d.amour)
  evenement(s, i, `geste:${g}`)
  if (d.demande) evenement(s, v, `geste:${g}`)
  if (g === 'compliment') bonus(s, q, 'Un joli compliment', 5, 240)
  if (g === 'calin' || g === 'bisou') { bonus(s, q, 'De la tendresse', 7, 300); bonus(s, p, 'De la tendresse', 7, 300) }
  if (g === 'bisou' && joueur(v) && !s.album.some((a) => a.e === '💋') && s.rel.st === 0) retenir(s, '💋', `Premier baiser de ${p.nom} et ${q.nom}.`)
  if (g === 'couple' || g === 'mariage') {
    s.rel.st = g === 'couple' ? 1 : 2
    for (const x of [p, q]) bonus(s, x, STATUTS[s.rel.st], 15, 4 * JOUR)
    if (g === 'couple') retenir(s, '💘', `${p.nom} et ${q.nom} sont en couple.`)
    else { retenir(s, '💍', `${p.nom} et ${q.nom} se marient dans le jardin.`); s.argent += 400 }
  }
}

/* ---------- Arrivée, déroulement et fin d'une action ---------- */
function arriver(s: Etat, i: number, t: number) {
  const p = s.gens[i]!
  p.pos = p.marche!.c.at(-1) ?? p.pos
  p.marche = null
  const act = p.act
  if (!act) return
  if (act.a === 'marcher') { p.act = null; return }
  if (act.a === 'sortir') { p.act = null; p.ou = 'ailleurs'; p.file = []; return }
  if (act.v !== undefined) {
    const non = refusGeste(s, i, act.a, act.v)
    const q = s.gens[act.v]
    if (non || !q) { p.act = null; dire(s, i, non ?? 'Ce n’est plus possible.'); return }
    // L'autre a bougé entre-temps : on le rattrape.
    const la = placeDe(q, t)
    if (la !== p.pos && ![0, 1, 2, 3].some((d) => voisine(la, d) === p.pos) && !q.act?.s) { demarrer(s, i, act, t); return }
    if (GESTES[act.a].demande && joueur(act.v) && s.la[act.v as Role]) {
      if (s.demande) { p.act = null; dire(s, i, `${q.nom} réfléchit déjà à une autre demande.`); return }
      s.demande = { de: i, v: act.v, a: act.a, fin: t + DELAI_REPONSE }
      p.act = { ...act, ph: 'attend' }
      return
    }
    lancerGeste(s, i, act.a, act.v)
    return
  }
  const o = objet(s, act.o)
  const non = refus(s, i, act.a, o) ?? (act.p !== undefined && placesPrises(s, act.s!, i).has(act.p) ? 'La place est prise.' : null)
  if (non || !o) { p.act = null; dire(s, i, non ?? 'Ce n’est plus possible.'); return }
  const d = ACTIONS[act.a]
  if (d.cout) s.argent -= d.cout
  p.act = { ...act, ph: 'fait', r: d.min, f: 0 }
  if (act.a === 'manger' && o.plat) {
    p.act.q = o.plat.q
    o.plat = o.plat.parts > 1 ? { ...o.plat, parts: o.plat.parts - 1 } : undefined
  }
}

function finir(s: Etat, i: number, act: Act) {
  const p = s.gens[i]!
  const o = objet(s, act.o)
  const h = hasard(s)
  const vendre = (base: number, k: number, quoi: string) => {
    const n = niveauDe(p.xp[k])
    const prix = Math.round((base + n * 24) * (0.8 + h.n() * 0.5))
    s.argent += prix
    dire(s, i, `${ACTIONS[act.a].emoji} ${quoi} vendu ${prix} 🪶`)
    if (n >= 8 && h.n() < 0.12) { s.argent += 600; retenir(s, '🏆', `${p.nom} crée un chef-d’œuvre, vendu ${prix + 600} plumes.`) }
  }
  switch (act.a) {
    case 'cuisiner': case 'griller': {
      const n = niveauDe(p.xp[CUISINE])
      const rate = h.n() < 0.2 - n * 0.03
      const q = rate ? 0 : Math.min(5, 1 + Math.floor(n / 2 + h.n() * 1.4))
      const table = s.objets.find((x) => x.id === 'table' && !x.plat) ?? o
      if (table) table.plat = { parts: 4, q }
      dire(s, null, rate ? `🔥 ${p.nom} a un peu brûlé le plat…` : `🍲 ${p.nom} a préparé ${['', 'un plat simple', 'un bon plat', 'un très bon plat', 'un délice', 'un festin'][q]}. À table !`)
      if (p.b[FAIM] < 80 && table) p.file.unshift({ a: 'manger', o: table.i })
      break
    }
    case 'manger': if ((act.q ?? 1) >= 2) bonus(s, p, 'Un bon repas', 2 + (act.q ?? 1) * 2, 300); break
    case 'peindre': vendre(26, CREATIVITE, 'Tableau'); break
    case 'ecrire': vendre(60, CREATIVITE, 'Texte'); break
    case 'bricoler': vendre(28, BRICOLAGE, 'Objet'); break
    case 'recolter': if (o) { o.pousse = 0; s.argent += 55; p.b[FAIM] = borner(p.b[FAIM] + 15); dire(s, i, '🥕 Belle récolte ! +55 🪶') } break
    case 'arroser': if (o) o.pousse = Math.min(100, (o.pousse ?? 0) + 30); break
    case 'gamelle': if (o) o.faim = 0; break
    case 'reparer': if (o) { o.panne = undefined; bonus(s, p, 'C’est réparé', 5, 200) } break
    case 'eponger': s.objets = s.objets.filter((x) => x !== o); break
    case 'jeter': if (o) o.plat = undefined; break
    case 'bain': case 'bulles': bonus(s, p, 'Détente', 7, 300); break
  }
  if (o && MEUBLE[o.id].fragile && act.a !== 'reparer' && h.n() < 0.035) {
    o.panne = true
    dire(s, null, `⚠️ En panne : ${MEUBLE[o.id].nom.toLowerCase()}.`)
  }
  evenement(s, i, `fait:${act.a}`)
}

/** Qui fait la même chose au même endroit que cette personne ? */
function compagnie(s: Etat, i: number): number[] {
  const a = s.gens[i]!.act!
  return s.gens.flatMap((q, j) => (q && j !== i && q.act?.ph === 'fait' && q.act.a === a.a && q.act.v === undefined && (q.act.o === a.o || a.a === 'yoga') ? [j] : []))
}

function derouler(s: Etat, i: number) {
  const p = s.gens[i]!
  const act = p.act!
  act.r = (act.r ?? 0) - 1
  act.f = (act.f ?? 0) + 1
  if (act.v !== undefined) {
    const d = GESTES[act.a]
    const q = s.gens[act.v]
    p.b[SOCIAL] = borner(p.b[SOCIAL] + d.social)
    if (d.fun) p.b[FUN] = borner(p.b[FUN] + d.fun)
    if (d.energie) p.b[ENERGIE] = borner(p.b[ENERGIE] + d.energie)
    if (d.xp !== undefined) apprendre(s, i, d.xp)
    // Discuter ou plaisanter n'interrompt pas l'autre, mais lui fait du bien aussi.
    if (!d.demande && q && q.ou === 'maison') { q.b[SOCIAL] = borner(q.b[SOCIAL] + d.social * 0.8); if (d.fun) q.b[FUN] = borner(q.b[FUN] + d.fun * 0.8) }
    if (act.r <= 0 || !q) {
      p.act = null
      // Un geste à deux se termine une fois, chez celui qui a proposé (le premier à finir libère l'autre).
      if (q) finGeste(s, i, act.a, act.v)
      if (d.demande && q?.act?.a === act.a && q.act.v === i) q.act = null
    }
    return
  }
  const d: DefAction = ACTIONS[act.a]
  const o = objet(s, act.o)
  if (act.o !== undefined && !o) { p.act = null; return }
  if (d.elec && !s.courant) { p.act = null; dire(s, i, 'Plus de courant !'); return }
  const force = act.a === 'manger' ? 0.65 + (act.q ?? 1) * 0.12 : 1
  for (const [k, v] of Object.entries(d.b ?? {})) p.b[+k] = borner(p.b[+k] + v! * (v! > 0 ? force : 1))
  if (d.xp !== undefined) apprendre(s, i, d.xp)
  if (d.ensemble) for (const j of compagnie(s, i)) {
    p.b[SOCIAL] = borner(p.b[SOCIAL] + (d.pose === 'couche' ? 0.05 : 0.5))
    if (j > i) rapprocher(s, i, j, d.pose === 'couche' ? 0.01 : 0.07, act.a === 'film' ? 0.14 : d.pose === 'couche' ? 0.015 : 0.05)
    if (act.f === 15) evenement(s, i, `ensemble:${act.a}`)
  }
  const plein = d.plein !== undefined && p.b[d.plein] >= 99.5
  if (act.r <= 0 || plein) {
    p.act = null
    if (d.pose === 'couche' && act.f >= 240) { bonus(s, p, 'Bien dormi', 8, 480); evenement(s, i, 'nuit') }
    if (act.o !== undefined) finir(s, i, act)
  }
}

/* ================================ Le temps qui passe ================================ */
/** Horaires du jour : travail pour les adultes, école pour les enfants. */
export function horaires(s: Etat, i: number): [debut: number, fin: number] | null {
  const p = s.gens[i]!
  if (jourDe(s.minute) % 7 > 4) return null
  if (enfant(p)) return [8, 15]
  return p.metier && !p.conge ? [PISTE[p.metier.p].debut, PISTE[p.metier.p].fin] : null
}
/** Compétence demandée pour passer au poste suivant. */
export const niveauPromo = (n: number) => n * 2 + 1

function rentrer(s: Etat, i: number) {
  const p = s.gens[i]!
  p.ou = 'maison'
  p.pos = SORTIE
  p.retour = undefined
  p.repos = 0
  p.b[FAIM] = borner(Math.max(p.b[FAIM], 45))
  p.b[VESSIE] = borner(Math.max(p.b[VESSIE], 55))
  p.b[SOCIAL] = borner(p.b[SOCIAL] + 18)
  if (enfant(p)) { apprendre(s, i, LOGIQUE, 45); return }
  const m = p.metier
  if (!m) return
  const piste = PISTE[m.p]
  const [poste, salaire] = piste.postes[m.n]
  const h = humeur(s, i)
  s.argent += salaire
  m.perf = Math.round(Math.min(100, Math.max(0, m.perf + (h - 35) / 2.2 + niveauDe(p.xp[piste.comp]) * 2)))
  dire(s, i, `${piste.emoji} ${poste} : +${salaire} 🪶${h < 35 ? '. Une bonne humeur aiderait au travail.' : ''}`)
  if (m.perf >= 100 && m.n < piste.postes.length - 1) {
    const il = niveauPromo(m.n)
    if (niveauDe(p.xp[piste.comp]) < il) dire(s, i, `Promotion à portée : il manque ${COMPETENCES[piste.comp].nom} niveau ${il}.`)
    else {
      m.n++
      m.perf = 20
      const prime = piste.postes[m.n][1]
      s.argent += prime
      bonus(s, p, 'Promotion', 14, 2 * JOUR)
      evenement(s, i, 'promotion')
      retenir(s, piste.emoji, `Promotion pour ${p.nom} : « ${piste.postes[m.n][0]} ». Prime de ${prime} plumes.`)
    }
  }
}

function vivre(s: Etat, i: number, t: number) {
  const p = s.gens[i]!
  const dort = p.act?.ph === 'fait' && ACTIONS[p.act.a]?.pose === 'couche'
  const absent = p.ou === 'ailleurs'
  const f = (absent ? 0.6 : dort ? 0.4 : 1) * (joueur(i) ? 1 : 0.8)
  for (let k = 0; k < 6; k++) {
    if (dort && k === ENERGIE) continue
    p.b[k] = borner(p.b[k] - BESOINS[k].baisse * f * p.traits.reduce((m, x) => m * (TRAIT[x]?.baisse?.[k] ?? 1), 1))
  }
  if (p.bonus.some((b) => b.f <= s.minute)) p.bonus = p.bonus.filter((b) => b.f > s.minute)
  if (absent) { if (s.minute >= (p.retour ?? 0)) rentrer(s, i); return }

  const hor = horaires(s, i)
  if (hor && s.minute % JOUR === hor[0] * 60 && p.act?.a !== 'sortir') {
    if (p.b[ENERGIE] < 8) dire(s, i, `${p.nom} n’a pas la force d’y aller aujourd’hui.`)
    else {
      arreter(s, i, t)
      p.file = []
      p.retour = s.minute + (hor[1] - hor[0]) * 60
      demarrer(s, i, { a: 'sortir' }, t)
      dire(s, i, enfant(p) ? `🎒 ${p.nom} part à l’école.` : `${PISTE[p.metier!.p].emoji} C’est l’heure du travail pour ${p.nom}.`)
      return
    }
  }
  if (p.b[VESSIE] <= 0) {
    p.b[VESSIE] = 85
    p.b[HYGIENE] = borner(p.b[HYGIENE] - 40)
    bonus(s, p, 'Trop tard…', -12, 240)
    s.objets.push({ i: ++s.oid, id: 'flaque', c: placeDe(p, t), r: 0 })
    dire(s, null, `💧 Trop tard pour ${p.nom}…`)
  }
  if (p.b[ENERGIE] <= 0 && !dort) {
    arreter(s, i, t)
    p.act = { a: 'sieste', ph: 'fait', r: 200, f: 0 }
    dire(s, null, `😴 ${p.nom} s’endort sur place.`)
  }
  if (p.b[FAIM] <= 0) {
    p.b[FAIM] = 45
    s.argent = Math.max(0, s.argent - 30)
    bonus(s, p, 'Le ventre vide', -10, 300)
    dire(s, null, `🥣 Une voisine apporte une soupe à ${p.nom} (30 🪶).`)
  }
  if (p.act?.ph === 'fait') { derouler(s, i); return }
  if (p.act) return
  if (p.file.length) {
    const a = p.file.shift()!
    const non = demarrer(s, i, a, t)
    if (non) dire(s, i, non)
    return
  }
  p.repos++
  if (joueur(i) && s.la[i] ? p.auto && p.repos >= 25 && p.repos % 10 === 0 : p.repos >= 6 && p.repos % 5 === 0) decider(s, i, t)
}

/** L'autonomie : satisfaire le besoin le plus pressant, sinon s'occuper. */
function decider(s: Etat, i: number, t: number) {
  const p = s.gens[i]!
  const seul = !joueur(i) || !s.la[i as Role]
  const essayer = (a: string) => {
    const l = s.objets.filter((o) => actionsDe(s, o).includes(a))
    return hasard(s).melange(l).some((o) => demarrer(s, i, { a, o: o.i }, t) === null)
  }
  const h = heureDe(s.minute)
  const nuit = h >= 22 || h < 6
  const dodo = ['dormirbien', 'dormir']
  if (seul && nuit && p.b[ENERGIE] < 75 && dodo.some(essayer)) return
  const choix: string[][] = [
    seul && !enfant(p) && p.b[FAIM] > 20 && s.argent > 60 ? ['manger', 'cuisiner', 'grignoter'] : ['manger', 'grignoter'],
    [...dodo, 'sieste'], ['douche', 'bain', 'mains'], ['toilettes'], ['tele', 'jouer', 'danser', 'lire', 'guitare', 'caresser', 'asseoir'], [],
  ]
  const seuil = seul ? 50 : 28
  const ordre = p.b.map((v, k) => ({ v, k })).filter((x) => x.v < (x.k === ENERGIE ? (seul ? 25 : 15) : seuil)).sort((a, b) => a.v - b.v)
  for (const { k } of ordre) {
    if (k === SOCIAL) {
      const amis = gensLa(s).filter((g) => g.i !== i)
      if (amis.some((g) => demarrer(s, i, { a: hasard(s).choix(['discuter', 'plaisanter']), v: g.i }, t) === null)) return
    } else if (choix[k].some(essayer)) return
  }
  if (!seul || nuit) return
  const casse = !enfant(p) && s.objets.find((o) => o.panne)
  if (casse && demarrer(s, i, { a: 'reparer', o: casse.i }, t) === null) return
  if (hasard(s).melange(['lire', 'tele', 'guitare', 'yoga', 'danser', 'dames', 'arroser', 'recolter', 'caresser', 'jouer', 'courir', 'eponger', 'parler']).some(essayer)) return
}

function minuit(s: Etat) {
  const j = jourDe(s.minute)
  s.rel.ami = borner(Math.max(s.rel.ami - 1, [0, 30, 45][s.rel.st]))
  s.rel.amour = borner(Math.max(s.rel.amour - 1, [0, 30, 55][s.rel.st]))
  for (const o of s.objets) {
    if (o.id === 'potager') o.pousse = Math.min(100, (o.pousse ?? 0) + 12)
    if (o.id === 'niche') o.faim = Math.min(3, (o.faim ?? 0) + 1)
  }
  if (s.objets.some((o) => (o.faim ?? 0) >= 2)) for (const { p } of gensLa(s)) bonus(s, p, 'Le chat a faim', -5, JOUR)
  if (s.facture && j - s.facture.jour >= 3 && s.courant) { s.courant = false; dire(s, null, '🔌 Facture impayée : le courant est coupé.') }
  s.gens.forEach((p, i) => {
    if (!p) return
    p.conge = false
    if (p.pension && j % 7 < 5) s.argent += p.pension
    nouvellesEnvies(s, i)
    if (j % 7 === 0) anniversaire(s, i)
  })
  if (j % 7 === 0 && s.partis.length) {
    s.argent += 80 * s.partis.length
    dire(s, null, `💌 Des nouvelles de ${s.partis.join(' et ')}, avec un petit billet : +${80 * s.partis.length} 🪶`)
  }
}
/** Une semaine de jeu = une année. */
function anniversaire(s: Etat, i: number) {
  const p = s.gens[i]!
  const avant = etape(p.age)
  p.age++
  bonus(s, p, 'Joyeux anniversaire', 10, JOUR)
  if (p.lien && p.age >= 18) {
    retenir(s, '🕊️', `${p.nom} a 18 ans et quitte le nid.`)
    s.partis.push(p.nom)
    for (const q of s.gens) if (q?.act?.v === i) q.act = null
    s.gens[i] = null
    return
  }
  if (etape(p.age) !== avant) retenir(s, '🎂', `${p.nom} a ${p.age} ans : une nouvelle étape, ${etape(p.age).toLowerCase()}.`)
  else if (p.age % 10 === 0) retenir(s, '🎂', `${p.nom} fête ses ${p.age} ans.`)
  else dire(s, null, `🎂 Bon anniversaire ${p.nom} : ${p.age} ans !`)
}

function minute(s: Etat, t: number) {
  s.minute++
  if (s.minute % JOUR === 0) minuit(s)
  if (s.minute % JOUR === 8 * 60 && jourDe(s.minute) % 3 === 2 && !s.facture) {
    s.facture = { montant: Math.round(25 + s.objets.reduce((v, o) => v + vaut(o.id), 0) * 0.014), jour: jourDe(s.minute) }
    dire(s, null, `✉️ Facture à payer : ${s.facture.montant} 🪶`)
  }
  for (let i = 0; i < s.gens.length; i++) if (s.gens[i]) vivre(s, i, t)
}

export function tic(s0: Etat, t: number): Etat {
  if (!s0.gens.some(Boolean)) return s0
  const v = vitesse(s0)
  let pas = v ? Math.floor((t - s0.fait) / PAS_MS) : 0
  const arrivee = s0.gens.some((p) => p?.marche && t >= p.marche.t0 + p.marche.c.length * p.marche.v)
  const delai = s0.demande && t >= s0.demande.fin
  if (pas <= 0 && !arrivee && !delai) return s0
  const s = structuredClone(s0)
  s.n++
  if (delai) repondre(s, s.demande!.v, false)
  s.gens.forEach((p, i) => { if (p?.marche && t >= p.marche.t0 + p.marche.c.length * p.marche.v) arriver(s, i, t) })
  // Appareil endormi un moment : on reprend sans rattraper d'un coup.
  if (pas > 10) { pas = 1; s.fait = t - PAS_MS }
  for (; pas > 0; pas--) {
    s.fait += PAS_MS
    for (let k = 0; k < MINUTES[v]; k++) minute(s, t)
  }
  return s
}

/* ================================ Actions des joueurs ================================ */
function repondre(s: Etat, qui: number, oui: boolean): boolean {
  const d = s.demande
  if (!d || d.v !== qui) return false
  s.demande = null
  const de = s.gens[d.de]
  const p = s.gens[qui]
  if (!de || !p) return true
  if (d.a === 'enfant') {
    if (!oui) { dire(s, d.de, `${p.nom} préfère attendre.`); return true }
    if (refusEnfant(s)) { dire(s, null, refusEnfant(s)!); return true }
    s.argent -= PRIX_ENFANT
    const e = nouveau(d.nom!, d.look!, [], 5)
    e.lien = [40, 40]
    let k = s.gens.findIndex((g, j) => j >= 2 && !g)
    if (k < 0) k = s.gens.length
    s.gens[k] = e
    for (const x of [p, de]) bonus(s, x, 'La famille s’agrandit', 15, 4 * JOUR)
    retenir(s, '🐣', `${e.nom}, 5 ans, rejoint la famille.`)
    return true
  }
  if (de.act?.ph === 'attend') de.act = null
  if (!oui) { dire(s, d.de, `${p.nom} n’en a pas envie maintenant.`); return true }
  const non = refusGeste(s, d.de, d.a, qui)
  if (non) dire(s, d.de, non)
  else lancerGeste(s, d.de, d.a, qui)
  return true
}
export function refusEnfant(s: Etat): string | null {
  if (s.rel.st < 1) return 'Il faut d’abord être en couple.'
  const n = s.gens.filter((p, i) => p && i >= 2).length
  if (n >= ENFANTS_MAX) return 'La maison est déjà bien remplie.'
  if (s.objets.filter((o) => o.id === 'lit').length <= n) return 'Il faut un lit simple pour l’enfant.'
  if (s.argent < PRIX_ENFANT) return `Il faut ${PRIX_ENFANT} plumes de côté.`
  if (!s.gens[0] || !s.gens[1] || !s.la[0] || !s.la[1]) return 'Une décision pareille se prend à deux, en même temps.'
  return null
}
const nouveau = (nom: string, look: Look, traits: string[], age: number): Personne => ({
  nom, look, traits, age, b: [80, 85, 80, 75, 65, 60], xp: [0, 0, 0, 0, 0, 0], metier: null, conge: false, pos: SORTIE, marche: null, act: null, file: [],
  ou: 'maison', repos: 0, auto: true, envies: [], bonus: [],
})

const estCase = (c: unknown): c is number => Number.isInteger(c) && (c as number) >= 0 && (c as number) < CASES

export function agir(s0: Etat, a: Action, role: Role, t: number): Etat {
  const s = structuredClone(s0)
  if (!appliquer(s, a, role, t)) return s0
  s.n++
  // Le temps était arrêté et repart : ne pas rattraper la pause.
  if (!vitesse(s0) || !s0.gens.some(Boolean)) s.fait = t
  return s
}
function appliquer(s: Etat, a: Action, role: Role, t: number): boolean {
  const p = s.gens[role]
  if (a.type === 'perso') {
    const nom = nomPropre(a.nom)
    if (!nom || !lookOk(a.look) || !Array.isArray(a.traits) || a.traits.length !== 2 || a.traits[0] === a.traits[1] || !a.traits.every((x) => Object.hasOwn(TRAIT, x))) return false
    if (p) { p.nom = nom; p.look = a.look; return true } // relooking : le caractère, lui, ne change pas
    s.gens[role] = nouveau(nom, a.look, a.traits, 22)
    nouvellesEnvies(s, role)
    const autre = s.gens[1 - role]
    retenir(s, '🏡', autre ? `${nom} emménage avec ${autre.nom}.` : `${nom} s’installe dans une petite maison.`)
    return true
  }
  if (!p) return false
  const payer = (n: number) => { if (s.argent < n) { dire(s, role, 'Pas assez de plumes.'); return false } s.argent -= n; return true }
  const positions = gensLa(s).map((g) => placeDe(g.p, t))
  switch (a.type) {
    case 'faire': case 'marcher': {
      const act: Act = a.type === 'marcher' ? { a: 'marcher', c: a.c } : a.v !== undefined ? { a: a.a, v: a.v } : { a: a.a, o: a.o }
      if (p.ou !== 'maison') { return false }
      if (a.type === 'marcher') { if (!estCase(a.c)) return false }
      else if (a.v !== undefined) { if (!Object.hasOwn(GESTES, a.a) || !Number.isInteger(a.v) || !s.gens[a.v]) return false }
      else if (!Object.hasOwn(ACTIONS, a.a) || !objet(s, a.o)) return false
      const non = a.type === 'marcher' ? null : a.v !== undefined ? refusGeste(s, role, a.a, a.v) : refus(s, role, a.a, objet(s, a.o))
      if (non) { dire(s, role, non); return true }
      // Une marche en cours laisse la place ; le reste attend son tour.
      if (p.act && (p.act.a === 'marcher' || (a.type === 'faire' && a.tout))) arreter(s, role, t)
      if (p.act || p.file.length) {
        if (p.file.length >= FILE_MAX) { dire(s, role, 'La liste est déjà longue.'); return true }
        p.file.push(act)
        return true
      }
      const err = demarrer(s, role, act, t)
      if (err) dire(s, role, err)
      return true
    }
    case 'annuler':
      if (a.i === -1 && p.act && p.act.a !== 'sortir') {
        const q = p.act.v !== undefined && p.act.ph === 'fait' ? s.gens[p.act.v] : null
        if (q?.act?.v === role && q.act.a === p.act.a) q.act = null
        arreter(s, role, t)
        return true
      }
      if (!p.file[a.i]) return false
      p.file.splice(a.i, 1)
      return true
    case 'repondre': return repondre(s, role, a.oui === true)
    case 'vitesse':
      if (![0, 1, 2, 3].includes(a.v) || s.voeux[role] === a.v) return false
      s.voeux[role] = a.v
      return true
    case 'chantier':
      if (typeof a.oui !== 'boolean' || s.chantier[role] === a.oui) return false
      s.chantier[role] = a.oui
      return true
    case 'meubler': {
      const def = Object.hasOwn(MEUBLE, a.id ?? '') ? MEUBLE[a.id] : null
      if (!def || !def.prix || !estCase(a.c) || ![0, 1, 2, 3].includes(a.r)) return false
      const non = gene(s.maison, s.objets, positions, a.id, a.c, a.r)
      if (non) { dire(s, role, non); return true }
      if (s.objets.length >= 120) { dire(s, role, 'La maison est pleine.'); return true }
      if (!payer(def.prix)) return true
      s.objets.push({ i: ++s.oid, id: a.id, c: a.c, r: a.r, ...(def.teintes && { t: Number.isInteger(a.t) ? Math.abs(a.t!) % def.teintes.length : 0 }) })
      evenement(s, role, 'achat')
      if (a.id === 'niche') retenir(s, '🐈', 'Un chat adopte la maison.')
      else if (def.prix >= 1500) retenir(s, def.emoji, `Une folie pour la maison : ${def.nom.toLowerCase()}.`)
      return true
    }
    case 'deplacer': case 'vendre': {
      const o = objet(s, a.o)
      if (!o || o.id === 'flaque') return false
      if (s.gens.some((g) => g?.act && (g.act.s === o.i || g.act.o === o.i))) { dire(s, role, 'Quelqu’un s’en sert.'); return true }
      if (a.type === 'vendre') {
        s.objets = s.objets.filter((x) => x !== o)
        s.argent += Math.round(vaut(o.id) * 0.7)
        return true
      }
      if (!estCase(a.c) || ![0, 1, 2, 3].includes(a.r)) return false
      const non = gene(s.maison, s.objets, positions, o.id, a.c, a.r, o.i)
      if (non) dire(s, role, non)
      else { o.c = a.c; o.r = a.r }
      return true
    }
    case 'piece': {
      if (!estCase(a.a) || !estCase(a.b)) return false
      const l = tour(a.a, a.b).filter(([k, i]) => s.maison[k][i] === '.')
      if (l.some(([k, i]) => coupe(s, k, i))) { dire(s, role, 'Un meuble est sur le passage du mur.'); return true }
      if (!l.length || !payer(l.length * PRIX.mur)) return true
      for (const [k, i] of l) s.maison[k] = mettre(s.maison[k], i, '#')
      return true
    }
    case 'bord': {
      if ((a.k !== 'n' && a.k !== 'o') || !Number.isInteger(a.i) || a.i < 0 || a.i >= s.maison[a.k].length || !['.', '#', 'P', 'F'].includes(a.v)) return false
      const la = s.maison[a.k][a.i]
      if (la === a.v) return false
      if ((a.v === 'P' || a.v === 'F') && la === '.') { dire(s, role, 'Il faut d’abord un mur.'); return true }
      if (a.v === '#' && la === '.' && coupe(s, a.k, a.i)) { dire(s, role, 'Un meuble est sur le passage du mur.'); return true }
      if (!payer(a.v === '.' ? 0 : a.v === 'P' ? PRIX.porte : a.v === 'F' ? PRIX.fenetre : la === '.' ? PRIX.mur : 0)) return true
      s.maison[a.k] = mettre(s.maison[a.k], a.i, a.v)
      return true
    }
    case 'sol': {
      if (!estCase(a.a) || !estCase(a.b) || !Object.hasOwn(SOLS, a.v ?? '')) return false
      const l = rectangle(a.a, a.b).filter((c) => s.maison.sols[c] !== a.v)
      if (!l.length || !payer(a.v === '.' ? 0 : l.length * PRIX.sol)) return true
      for (const c of l) s.maison.sols = mettre(s.maison.sols, c, a.v)
      return true
    }
    case 'metier':
      if (a.p === 'retraite') {
        if (p.age < 60 || !p.metier) return false
        p.pension = Math.round(PISTE[p.metier.p].postes[p.metier.n][1] * 0.6)
        p.metier = null
        retenir(s, '🏖️', `${p.nom} prend sa retraite, avec ${p.pension} plumes par jour ouvré.`)
        return true
      }
      if (p.ou !== 'maison' || (a.p !== null && !Object.hasOwn(PISTE, a.p ?? '')) || (p.metier?.p ?? null) === a.p) return false
      p.metier = a.p === null ? null : { p: a.p, n: 0, perf: 30 }
      if (a.p) { p.pension = undefined; dire(s, role, `${PISTE[a.p].emoji} Premier poste : ${PISTE[a.p].postes[0][0].toLowerCase()}. Du lundi au vendredi, dès ${PISTE[a.p].debut} h.`) }
      return true
    case 'conge':
      if (!p.metier || p.conge || p.ou !== 'maison') return false
      p.conge = true
      p.metier.perf = Math.max(0, p.metier.perf - 12)
      if (p.act?.a === 'sortir') { arreter(s, role, t); p.retour = undefined }
      dire(s, role, 'Journée à la maison.')
      return true
    case 'payer':
      if (!s.facture || !payer(s.facture.montant)) return !!s.facture
      s.facture = null
      s.courant = true
      return true
    case 'auto':
      if (typeof a.oui !== 'boolean' || p.auto === a.oui) return false
      p.auto = a.oui
      return true
    case 'enfant': {
      const nom = nomPropre(a.nom)
      if (!nom || !lookOk(a.look)) return false
      const non = refusEnfant(s) ?? (s.demande ? 'Une autre demande attend déjà une réponse.' : null)
      if (non) dire(s, role, non)
      else s.demande = { de: role, v: 1 - role, a: 'enfant', fin: t + 60_000, nom, look: a.look }
      return true
    }
    default: return false
  }
}
/** Ce bord passe-t-il au milieu d'un meuble ? */
function coupe(s: Etat, k: Cote, i: number): boolean {
  return s.objets.some((o) => {
    const e = empreinte(MEUBLE[o.id], o.c, o.r)!
    return e.some((c) => [1, 2].some((d) => { const v = voisine(c, d); const [kk, ii] = bord(c, d); return v >= 0 && e.includes(v) && kk === k && ii === i }))
  })
}

/** Quelqu'un arrive ou s'en va : l'absent vit sa vie tout seul. */
export function presence(s0: Etat, la: [boolean, boolean], t: number): Etat {
  if (s0.la[0] === la[0] && s0.la[1] === la[1]) return s0
  const s = structuredClone(s0)
  s.n++
  for (const i of [0, 1] as const) {
    const p = s.gens[i]
    if (p && s.la[i] && !la[i]) p.vu = s.nalbum
    if (la[i] !== s.la[i]) { s.chantier[i] = false; s.voeux[i] = 1 }
  }
  if (!vitesse(s0)) s.fait = t
  s.la = la
  return s
}
/** La vie ne se gagne pas et ne se finit pas. */
export const bilan = () => null

export const poseDe = (p: Personne): Pose => {
  if (p.act?.ph !== 'fait') return 'debout'
  if (p.act.v !== undefined) return GESTES[p.act.a]?.pose ?? 'debout'
  const d = ACTIONS[p.act.a]
  return d.assise ? (p.act.p !== undefined ? 'assis' : 'debout') : d.pose ?? 'debout'
}
export { xpPour }
