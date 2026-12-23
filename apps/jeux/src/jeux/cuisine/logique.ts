import { alea } from '../../noyau/alea'
import type { Bilan, Role } from '../../noyau/types'

/**
 * # plan de travail · T tomates · L salades · V steaks · P pains · A assiettes · B planche · F feu · E passe · X poubelle
 * 0 1 départs. On marche case par case ; l'action agit sur la case en face.
 */
export type Ingredient = 'tomate' | 'salade' | 'steak' | 'pain'
export type Objet =
  | { k: 'ing'; i: Ingredient; pret: boolean; /** coups de couteau donnés */ coups: number; /** posé sur le feu à… */ feu: number | null }
  | { k: 'assiette'; plat: Ingredient[] }
export type Cuisinier = { pos: number; d: number; main: Objet | null; bouge: number }
export type Commande = { id: number; r: number; debut: number; limite: number }
export type Etat = {
  niveau: number; graine: number
  cuisiniers: [Cuisinier, Cuisinier]
  objets: Record<number, Objet>
  commandes: Commande[]; nid: number; prochaine: number
  points: number; servis: number; rates: number
  info: { t: number; texte: string; bon: boolean } | null
}
export type Action = { type: 'aller'; d: 0 | 1 | 2 | 3 } | { type: 'agir' }

export const RECETTES: { nom: string; plat: Ingredient[]; points: number }[] = [
  { nom: 'Salade', plat: ['salade', 'tomate'], points: 20 },
  { nom: 'Sandwich', plat: ['pain', 'steak'], points: 25 },
  { nom: 'Burger', plat: ['pain', 'steak', 'salade'], points: 35 },
  { nom: 'Burger royal', plat: ['pain', 'steak', 'salade', 'tomate'], points: 45 },
]
export const CAISSES: Record<string, Ingredient> = { T: 'tomate', L: 'salade', V: 'steak', P: 'pain' }
export const DUREE = 180_000
export const CUIT = 5000
export const BRULE = 13_000
export const COUPS = 3

export const NIVEAUX = [
  {
    nom: 'La cantine', recettes: [0, 1], rythme: 24_000, patience: 75_000, paliers: [60, 110, 160],
    plan: ['#T#L#A##E#', '#........#', 'P..0..1..F', '#........F', '##B#B##V#X'],
  },
  {
    nom: 'De part et d’autre', recettes: [0, 1, 2], rythme: 24_000, patience: 85_000, paliers: [60, 110, 170],
    // Le plan de travail coupe la cuisine en deux : on se passe tout par-dessus.
    plan: ['#T#L#A#E#', '#...#...#', 'V...#...F', '#.0.#.1.F', 'P...#...X', '#B#B#####'],
  },
  {
    nom: 'Le coup de feu', recettes: [0, 1, 2, 3], rythme: 20_000, patience: 85_000, paliers: [70, 130, 200],
    plan: ['##A#E##F#F#', '#....#....#', 'X.0..#..1.V', '#....#....#', '#B#..#..#P#', '#....#....#', '##T#L##B#X#'],
  },
  {
    nom: 'Le comptoir', recettes: [1, 2, 3], rythme: 20_000, patience: 85_000, paliers: [70, 130, 200],
    // Tout ce qui est cru d'un côté, tout ce qui sert de l'autre : un long comptoir au milieu.
    plan: ['#T#L#V#P#', '#.......#', 'X...0...#', '#########', '#...1...X', '#.......#', '#B#F#A#E#'],
  },
  {
    nom: 'Service royal', recettes: [2, 3], rythme: 17_000, patience: 90_000, paliers: [80, 160, 240],
    plan: ['#T#L##A#E##', '#.........#', 'V..0.#.1..F', 'P....#....F', '#.........#', '#B#B#X#F#B#'],
  },
].map((n) => {
  const l = n.plan[0].length
  const brut = n.plan.join('')
  return { ...n, l, h: n.plan.length, c: brut.replace(/[01]/g, '.'), departs: [brut.indexOf('0'), brut.indexOf('1')] }
})

export function creer(niveau: number, graine: number): Etat {
  const n = NIVEAUX[niveau]
  const c = (i: number): Cuisinier => ({ pos: n.departs[i], d: 2, main: null, bouge: -1000 })
  return { niveau, graine, cuisiniers: [c(0), c(1)], objets: {}, commandes: [], nid: 0, prochaine: 1500, points: 0, servis: 0, rates: 0, info: null }
}

export const cuisson = (o: Objet, t: number): 'cru' | 'cuit' | 'brule' =>
  o.k !== 'ing' || o.feu === null ? 'cru' : t - o.feu >= BRULE ? 'brule' : t - o.feu >= CUIT ? 'cuit' : 'cru'
const brule = (o: Objet) => o.k === 'ing' && o.i === 'steak' && o.coups < 0
const memePlat = (a: Ingredient[], b: Ingredient[]) => a.length === b.length && a.every((x) => b.includes(x))
/** Un ingrédient n'entre dans l'assiette que prêt, en un seul exemplaire. */
const ajoutable = (plat: Ingredient[], o: Objet) => o.k === 'ing' && o.pret && !brule(o) && !plat.includes(o.i)
/** Le steak qu'on retire du feu garde la cuisson qu'il avait (coups = -1 : brûlé). */
const retirer = (o: Objet, t: number): Objet => {
  if (o.k !== 'ing' || o.feu === null) return o
  const c = cuisson(o, t)
  return { ...o, feu: null, pret: c === 'cuit', coups: c === 'brule' ? -1 : 0 }
}

function interagir(s: Etat, role: Role, t: number): Etat {
  const n = NIVEAUX[s.niveau]
  const moi = s.cuisiniers[role]
  const f = moi.pos + [-n.l, 1, n.l, -1][moi.d]
  const c = n.c[f]
  const o = s.objets[f] as Objet | undefined
  const rendre = (main: Objet | null, sur?: Objet | null, plus: Partial<Etat> = {}): Etat => {
    const objets = { ...s.objets }
    if (sur === null) delete objets[f]
    else if (sur) objets[f] = sur
    const cuisiniers: Etat['cuisiniers'] = [...s.cuisiniers]
    cuisiniers[role] = { ...moi, main }
    return { ...s, objets, cuisiniers, ...plus }
  }
  if (c === undefined || c === '.') return s
  const main = moi.main
  if (!main) {
    if (o) {
      if (c === 'B' && o.k === 'ing' && !o.pret && (o.i === 'tomate' || o.i === 'salade')) {
        const coups = o.coups + 1
        return rendre(null, { ...o, coups, pret: coups >= COUPS })
      }
      return rendre(retirer(o, t), null)
    }
    if (CAISSES[c]) return rendre({ k: 'ing', i: CAISSES[c], pret: c === 'P', coups: 0, feu: null })
    if (c === 'A') return rendre({ k: 'assiette', plat: [] })
    return s
  }
  if (c === 'X') return rendre(main.k === 'assiette' && main.plat.length ? { k: 'assiette', plat: [] } : null)
  if (c === 'E') {
    if (main.k !== 'assiette' || !main.plat.length) return { ...s, info: { t, texte: 'Il faut un plat dans une assiette', bon: false } }
    const k = s.commandes.findIndex((x) => memePlat(RECETTES[x.r].plat, main.plat))
    if (k < 0) return { ...s, info: { t, texte: 'Personne n’a commandé ça', bon: false } }
    const cmd = s.commandes[k]
    const bonus = Math.round(((cmd.limite - t) / (cmd.limite - cmd.debut)) * 10)
    const gain = RECETTES[cmd.r].points + Math.max(0, bonus)
    return rendre(null, undefined, { commandes: s.commandes.filter((_, i) => i !== k), points: s.points + gain, servis: s.servis + 1, info: { t, texte: `+${gain}`, bon: true } })
  }
  if (o) {
    if (o.k === 'assiette' && ajoutable(o.plat, main) && main.k === 'ing') return rendre(null, { k: 'assiette', plat: [...o.plat, main.i] })
    const pris = retirer(o, t)
    if (main.k === 'assiette' && pris.k === 'ing' && ajoutable(main.plat, pris)) return rendre({ k: 'assiette', plat: [...main.plat, pris.i] }, null)
    return s
  }
  // Une assiette tendue vers la caisse de pain se sert directement.
  if (c === 'P' && main.k === 'assiette' && !main.plat.includes('pain')) return rendre({ k: 'assiette', plat: [...main.plat, 'pain'] })
  if (c === '#') return rendre(null, main)
  if (c === 'B' && main.k === 'ing' && main.i !== 'steak' && main.i !== 'pain') return rendre(null, main)
  if (c === 'F' && main.k === 'ing' && main.i === 'steak' && !main.pret && !brule(main)) return rendre(null, { ...main, feu: t })
  // Remettre dans sa caisse ce qu'on vient de prendre.
  if (main.k === 'ing' && CAISSES[c] === main.i && main.coups === 0 && (!main.pret || main.i === 'pain')) return rendre(null)
  if (c === 'A' && main.k === 'assiette' && !main.plat.length) return rendre(null)
  return s
}

export function agir(s: Etat, a: Action, role: Role, t: number): Etat {
  if (a.type === 'agir') return interagir(s, role, t)
  const n = NIVEAUX[s.niveau]
  const moi = s.cuisiniers[role]
  if (![0, 1, 2, 3].includes(a.d) || t - moi.bouge < 95) return s
  const v = moi.pos + [-n.l, 1, n.l, -1][a.d]
  const libre = n.c[v] === '.' && s.cuisiniers[1 - role].pos !== v
  if (!libre && moi.d === a.d) return s
  const cuisiniers: Etat['cuisiniers'] = [...s.cuisiniers]
  cuisiniers[role] = { ...moi, d: a.d, pos: libre ? v : moi.pos, bouge: libre ? t : moi.bouge }
  return { ...s, cuisiniers }
}

export function tic(s: Etat, t: number): Etat {
  const n = NIVEAUX[s.niveau]
  let r = s
  const perdues = r.commandes.filter((c) => t >= c.limite)
  if (perdues.length) r = { ...r, commandes: r.commandes.filter((c) => t < c.limite), rates: r.rates + perdues.length, points: Math.max(0, r.points - 10 * perdues.length), info: { t, texte: 'Client parti… −10', bon: false } }
  if ((t >= r.prochaine || !r.commandes.length && t > 1500) && r.commandes.length < 4 && t < DUREE - 25_000) {
    const recette = n.recettes[alea(r.graine + r.nid * 7919).entier(n.recettes.length)]
    r = { ...r, commandes: [...r.commandes, { id: r.nid, r: recette, debut: t, limite: t + n.patience }], nid: r.nid + 1, prochaine: t + n.rythme }
  }
  return r
}

export function bilan(s: Etat, t: number): Bilan | null {
  if (t < DUREE) return null
  const p = NIVEAUX[s.niveau].paliers
  const etoiles = p.filter((x) => s.points >= x).length as 0 | 1 | 2 | 3
  return { gagne: etoiles > 0, etoiles, score: s.points, texte: `${s.servis} plat${s.servis > 1 ? 's' : ''} servi${s.servis > 1 ? 's' : ''}, ${s.points} points${etoiles ? '' : ` (il en fallait ${p[0]})`}.` }
}
