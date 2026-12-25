import type { Alea } from '../../noyau/alea'
import { ATOUT, EXCUSE, PETIT, TOUTES, estAtout, estRoi, famille, valeur, type Carte } from './cartes'
import type { Action, Vue } from './partie'
import { CARTES_CHIEN, CARTES_MAIN, appelables, compter, ecartValide, ecartables, jouables, maitre, taillePoignee, type Pli, type Pose } from './regles'

/**
 * Joueurs ordinateur. Ils ne reçoivent que ce que verrait une personne à leur place (`Vue`) : ils ne trichent jamais.
 * Les plus forts imaginent des donnes possibles d'après les cartes tombées, les jouent jusqu'au bout, et gardent la
 * carte qui rapporte le plus en moyenne.
 */
export type Force = { nom: string; emoji: string; note: string; /** Donnes imaginées par décision ; 0 = au jugé. */ mondes: number; ms: number; bevue: number; flou: number }
export const FORCES: Force[] = [
  { nom: 'Oisillon', emoji: '🐣', note: 'pour apprendre', mondes: 0, ms: 0, bevue: 0.35, flou: 6 },
  { nom: 'Moineau', emoji: '🐦', note: 'facile', mondes: 0, ms: 0, bevue: 0.05, flou: 2 },
  { nom: 'Corbeau', emoji: '🐦‍⬛', note: 'moyen', mondes: 4, ms: 500, bevue: 0.04, flou: 1 },
  { nom: 'Hibou', emoji: '🦉', note: 'difficile', mondes: 150, ms: 1100, bevue: 0, flou: 0 },
]

/* ---------- Jouer une carte au jugé ---------- */
type Table = { n: number; attaque: boolean[]; preneur: number; tombees: Uint8Array }

/** Chances, à vue de nez, que `c` tienne le pli alors que `apres` adversaires doivent encore jouer. */
function tient(c: Carte, main: readonly Carte[], pli: readonly Pose[], t: Table, apres: number): number {
  if (!apres) return 1
  let dehorsPlus = 0
  if (estAtout(c)) {
    let dehors = 0
    for (let a = PETIT; a < EXCUSE; a++) if (!t.tombees[a] && !main.includes(a) && !pli.some((p) => p.c === a)) { dehors++; if (a > c) dehorsPlus++ }
    return dehorsPlus ? Math.max(0.05, (1 - dehorsPlus / dehors) ** apres * 0.95) : 1
  }
  const f = famille(c)
  let tombees = 0
  for (let x = f * 14; x < f * 14 + 14; x++) {
    if (t.tombees[x]) tombees++
    else if (x > c && !main.includes(x) && !pli.some((p) => p.c === x)) dehorsPlus++
  }
  const miennes = main.reduce((s, x) => s + (famille(x) === f ? 1 : 0), 0)
  // Plus la couleur est usée, ou longue chez moi, plus elle risque la coupe.
  const coupe = Math.min(0.92, 0.1 + 0.1 * tombees + Math.max(0, miennes - 3) * 0.07)
  return (1 - coupe) * (dehorsPlus ? 0.45 / dehorsPlus : 1)
}

function auJuge(j: number, main: readonly Carte[], ok: readonly Carte[], pli: readonly Pose[], t: Table, bruit?: () => number): Carte {
  if (ok.length === 1) return ok[0]
  const reste = main.length
  const moi = t.attaque[j]
  let mieux = ok[0]
  let max = -Infinity
  const m = pli.length ? maitre(pli) : null
  let enjeu = 0
  for (const p of pli) if (p.c !== EXCUSE) enjeu += valeur(p.c)
  // Adversaires et alliés qui parlent encore après moi.
  let contre = 0, avec = 0
  for (let k = 1; k < t.n - pli.length; k++) t.attaque[(j + k) % t.n] === moi ? avec++ : contre++
  const campTient = !!m && m.c !== EXCUSE && t.attaque[m.j] === moi
  const siRien = campTient ? tient(m!.c, main, pli, t, contre) : avec ? 0.3 : 0.02
  let atouts = 0, dehors = 0
  for (let a = PETIT; a < EXCUSE; a++) main.includes(a) ? atouts++ : t.tombees[a] || dehors++
  for (const c of ok) {
    let s: number
    if (c === EXCUSE) s = (2 * siRien - 1) * enjeu + (reste <= 2 ? 30 : reste <= 5 ? 3 : m ? -2.5 : -7)
    else {
      const v = valeur(c)
      const prend = !m || (maitre([...pli, { j, c }]).j === j)
      const p = prend ? tient(c, main, pli, t, contre) : siRien
      s = (2 * p - 1) * (enjeu + v)
      if (estAtout(c)) {
        s -= (c - PETIT) * 0.12
        if (c === PETIT) s += p > 0.97 ? 6 : -16 * (1 - p) - (reste > 1 && atouts > 3 ? 1 : 0)
      } else if (!prend) s -= v > 1 ? 0.2 : 0
      if (!m) {
        if (estAtout(c)) {
          // Le preneur long à l'atout fait tomber ceux des autres ; la défense évite de le faire à sa place.
          s += moi ? (atouts * (t.n - 1) > dehors * 1.3 ? 4 + (c > PETIT + 9 ? 2 : 0) : -3) : j !== t.preneur ? -5 : 0
          if (!dehors && !moi) s += 3
        } else {
          let longue = 0, usee = 0
          const f = famille(c)
          for (let x = f * 14; x < f * 14 + 14; x++) { if (main.includes(x)) longue++; if (t.tombees[x]) usee++ }
          s += moi ? longue * 0.4 : usee * 0.35 + (longue > 3 ? 1 : 0)
          if (longue === 1 && !estRoi(c)) s += 1
        }
      }
    }
    if (bruit) s += bruit()
    if (s > max) { max = s; mieux = c }
  }
  return mieux
}

/* ---------- Imaginer les mains cachées ---------- */
type Monde = { mains: Carte[][]; ecart: Carte[]; chien: Carte[]; partenaire: number | null }

/** Ce que les plis joués ont révélé : couleurs absentes, et atout le plus fort possible, pour chaque joueur. */
function indices(v: Vue) {
  const vides = Array.from({ length: v.n }, () => [false, false, false, false, false])
  const plafond = Array<number>(v.n).fill(EXCUSE)
  for (const cartes of [...v.plis.map((p) => p.cartes), v.pli]) {
    let f: number | null = null
    let haut = 0
    for (const { j, c } of cartes) {
      if (c === EXCUSE) continue
      const g = famille(c)
      if (f === null) f = g
      else {
        if (g !== f) { vides[j][f] = true; if (g !== ATOUT) vides[j][ATOUT] = true }
        if (g === ATOUT && c < haut) plafond[j] = Math.min(plafond[j], haut)
      }
      if (g === ATOUT) haut = Math.max(haut, c)
    }
  }
  return { vides, plafond }
}

export function imaginer(v: Vue, a: Alea, ind = indices(v)): Monde {
  const enJeu = v.phase === 'jeu'
  const vus = new Set<Carte>([...v.main, ...v.plis.flatMap((p) => p.cartes.map((x) => x.c)), ...v.pli.map((x) => x.c), ...v.ecart])
  const inconnues = TOUTES.filter((c) => !vus.has(c))
  const chienVu = new Set(v.chien)
  const montrees = new Map<Carte, number>()
  for (const p of v.poignees) for (const c of p.cartes) montrees.set(c, p.j)
  // Dernière case : l'écart du preneur, ou le chien resté fermé.
  const X = v.n
  const ecarte = enJeu && v.contrat <= 2
  const caches = v.moi === v.preneur && (v.contrat <= 2) && v.phase !== 'appel' ? 0 : ecarte ? CARTES_CHIEN[v.n] - v.ecart.length : CARTES_CHIEN[v.n]
  const permis = (c: Carte, j: number, strict: boolean): boolean => {
    if (montrees.has(c)) return montrees.get(c) === j
    if (chienVu.has(c)) return j === v.preneur || (j === X && ecarte && c < 56 && !estRoi(c))
    if (j === X) return !ecarte || (c < 56 && !estRoi(c) && c !== v.appelee)
    if (!strict) return true
    if (c === v.appelee && j === v.preneur) return false
    const f = famille(c)
    return c === EXCUSE || (!ind.vides[j][f] && (f !== ATOUT || c < ind.plafond[j]))
  }
  for (let essai = 0; ; essai++) {
    const strict = essai < 12
    const places = v.tailles.map((t, j) => (j === v.moi ? 0 : t))
    places.push(caches)
    const mains: Carte[][] = Array.from({ length: v.n + 1 }, () => [])
    const cartes = a.melange(inconnues).map((c) => ({ c, l: places.map((_, j) => j).filter((j) => places[j] > 0 && (essai > 24 || permis(c, j, strict))) })).sort((x, y) => x.l.length - y.l.length)
    let rate = false
    for (const { c, l } of cartes) {
      let total = 0
      const poids = l.map((j) => { const p = places[j] * (j === v.preneur && c >= 56 ? 1.5 : 1); total += p; return p })
      if (!total) { rate = true; break }
      let t = a.n() * total
      let i = 0
      while (i < l.length - 1 && (t -= poids[i]) >= 0) i++
      while (!places[l[i]]) i = (i + 1) % l.length
      mains[l[i]].push(c)
      places[l[i]]--
    }
    if (rate) { if (essai > 40) throw new Error('main impossible'); continue }
    mains[v.moi] = [...v.main]
    const x = mains.pop()!
    const p = v.appelee === null ? -1 : mains.findIndex((m) => m.includes(v.appelee!))
    return {
      mains, ecart: ecarte ? [...v.ecart, ...x] : v.ecart, chien: ecarte || caches === 0 ? v.chien : x,
      partenaire: v.partenaire ?? (p < 0 || p === v.preneur ? null : p),
    }
  }
}

/* ---------- Jouer une donne imaginée jusqu'au bout ---------- */
type Suite = { n: 3 | 4 | 5; preneur: number; contrat: number; appelee: Carte | null; plis: Pli[]; pli: Pose[]; tour: number; poignees: { taille: number }[]; chelem: boolean }

/** Rend le compte final. `premiere` : la carte à essayer d'abord. */
function finir(s: Suite, monde: Monde, premiere: Carte | null) {
  const mains = monde.mains.map((m) => [...m])
  const attaque = mains.map((_, j) => j === s.preneur || j === monde.partenaire)
  const plis = [...s.plis]
  let pli = [...s.pli]
  let tour = s.tour
  const tombees = new Uint8Array(78)
  for (const p of plis) for (const x of p.cartes) tombees[x.c] = 1
  const table: Table = { n: s.n, attaque, preneur: s.preneur, tombees }
  const total = CARTES_MAIN[s.n]
  while (plis.length < total) {
    const main = mains[tour]
    const ok = jouables(main, pli, !plis.length && !pli.length ? s.appelee : null)
    const c = premiere ?? auJuge(tour, main, ok, pli, table)
    premiere = null
    main.splice(main.indexOf(c), 1)
    pli.push({ j: tour, c })
    if (pli.length < s.n) { tour = (tour + 1) % s.n; continue }
    const x = pli.find((p) => p.c === EXCUSE)
    const g = x && plis.length === total - 1 && plis.every((p) => attaque[p.g] === attaque[x.j]) ? x.j : maitre(pli).j
    plis.push({ cartes: pli, g })
    for (const p of pli) tombees[p.c] = 1
    pli = []
    tour = g
  }
  return compter({ n: s.n, preneur: s.preneur, partenaire: monde.partenaire, contrat: s.contrat, plis, ecart: monde.ecart, chien: monde.chien, poignees: s.poignees, chelemAnnonce: s.chelem })
}

/* ---------- Décisions ---------- */
/** Écarts raisonnables : on vide des couleurs, dans tous les ordres possibles. */
function ecartsPossibles(main: readonly Carte[], combien: number, appelee: Carte | null): Carte[][] {
  const { libres, atouts, atoutsRequis } = ecartables(main, combien, appelee)
  const force = atouts.sort((a, b) => a - b).slice(0, atoutsRequis)
  const vus = new Map<string, Carte[]>()
  const ordre = (reste: number[], pris: Carte[]) => {
    if (pris.length >= combien || !reste.length) {
      const l = pris.slice(0, combien)
      if (l.length === combien) vus.set([...l].sort((a, b) => a - b).join(), l)
      return
    }
    // Dans la dernière couleur, entamée sans être vidée, on met à l'abri les figures.
    for (const f of reste) ordre(reste.filter((x) => x !== f), [...pris, ...libres.filter((c) => famille(c) === f).sort((a, b) => b - a)])
  }
  ordre([0, 1, 2, 3], force)
  const note = (l: Carte[]) => {
    let s = 0
    for (const c of l) s += valeur(c) * 0.9
    for (let f = 0; f < 4; f++) {
      const reste = main.filter((c) => famille(c) === f && !l.includes(c))
      if (!reste.length) s += 5
      else if (reste.length === 1) s += 1
      if (reste.length && reste.length < 3 && !reste.some(estRoi) && reste.some((c) => valeur(c) >= 5)) s -= 4
    }
    return s
  }
  return [...vus.values()].map((l) => ({ l, s: note(l) })).sort((a, b) => b.s - a.s).map((x) => x.l)
}

function appel(v: Vue): Carte {
  const l = appelables(v.main).filter((c) => !v.main.includes(c))
  const note = (r: Carte) => v.main.filter((c) => famille(c) === famille(r)).reduce((s, c) => s + 1 + (valeur(c) >= 5 ? 1.5 : 0), 0)
  return l.sort((a, b) => note(b) - note(a))[0]
}

/** Simule la prise : part des donnes imaginées où chaque contrat passerait. */
function chances(v: Vue, a: Alea, essais: number, fin: number): { ouvert: number; sans: number; contre: number } {
  const base = { ...v, preneur: null, contrat: 0, partenaire: null, appelee: null }
  const r = { ouvert: 0, sans: 0, contre: 0 }
  const appelee = v.n === 5 ? appel(v) : null
  let k = 0
  for (; k < essais && (k < 8 || Date.now() < fin); k++) {
    const m = imaginer(base, a)
    const p = appelee === null ? -1 : m.mains.findIndex((x) => x.includes(appelee))
    const partenaire = p < 0 ? null : p
    const tour = (v.donneur + 1) % v.n
    const s: Suite = { n: v.n, preneur: v.moi, contrat: 2, appelee, plis: [], pli: [], tour, poignees: [], chelem: false }
    const main = [...v.main, ...m.chien]
    const ecart = ecartsPossibles(main, m.chien.length, appelee)[0]
    if (finir(s, { ...m, partenaire, ecart, mains: m.mains.map((x, j) => (j === v.moi ? main.filter((c) => !ecart.includes(c)) : x)) }, null).reussi) r.ouvert++
    const ferme = finir({ ...s, contrat: 3 }, { ...m, partenaire, ecart: [] }, null)
    if (ferme.reussi) r.sans++
    if (finir({ ...s, contrat: 4 }, { ...m, partenaire, ecart: [] }, null).reussi) r.contre++
  }
  return { ouvert: r.ouvert / k, sans: r.sans / k, contre: r.contre / k }
}

function encherir(v: Vue, f: Force, a: Alea): number {
  const c = chances(v, a, f.mondes ? Math.max(24, f.mondes / 2) : 14, Date.now() + Math.max(250, f.ms))
  const flou = f.flou ? (a.n() - 0.5) * f.flou * 0.06 : 0
  const voulu = c.contre + flou > 0.86 ? 4 : c.sans + flou > 0.74 ? 3 : c.ouvert + flou > 0.52 ? 2 : c.ouvert + flou > 0.36 ? 1 : 0
  if (voulu > v.contrat) return voulu
  return 0
}

function ecarter(v: Vue, f: Force, a: Alea): Action {
  if (v.contrat > 2) return { type: 'ecarter', cartes: [] }
  const l = ecartsPossibles(v.main, v.chien.length, v.appelee)
  if (f.bevue > 0.2) return { type: 'ecarter', cartes: l[Math.min(l.length - 1, a.entier(6))] }
  if (!f.mondes) return { type: 'ecarter', cartes: l[0] }
  const essais = l.slice(0, 10).map((cartes) => ({ cartes, s: 0, chelems: 0 }))
  const fin = Date.now() + f.ms * 1.3
  const vide = { ...v, chien: [] } // tout le chien est dans ma main
  let k = 0
  for (; k < f.mondes / 2 && (k < 6 || Date.now() < fin); k++) {
    const m = imaginer(vide, a)
    for (const e of essais) {
      const s: Suite = { n: v.n, preneur: v.moi, contrat: v.contrat, appelee: v.appelee, plis: [], pli: [], tour: (v.donneur + 1) % v.n, poignees: [], chelem: false }
      const r = finir(s, { ...m, ecart: e.cartes, mains: m.mains.map((x, j) => (j === v.moi ? v.main.filter((c) => !e.cartes.includes(c)) : x)) }, null)
      e.s += r.gains[v.moi]
      if (r.chelem > 0) e.chelems++
    }
  }
  essais.sort((x, y) => y.s - x.s)
  return { type: 'ecarter', cartes: essais[0].cartes, chelem: k >= 20 && essais[0].chelems / k > 0.95 }
}

function jouer(v: Vue, f: Force, a: Alea): Carte {
  if (v.ok.length === 1) return v.ok[0]
  if (a.n() < f.bevue) return a.choix(v.ok)
  const tombees = new Uint8Array(78)
  for (const p of v.plis) for (const x of p.cartes) tombees[x.c] = 1
  if (!f.mondes) {
    // Tant que l'appel n'est pas tombé, un défenseur ne sait pas avec qui il joue : il se fie au preneur seul.
    const attaque = v.tailles.map((_, j) => j === v.preneur || j === v.partenaire)
    return auJuge(v.moi, v.main, v.ok, v.pli, { n: v.n, attaque, preneur: v.preneur!, tombees }, () => (a.n() - 0.5) * f.flou * 2)
  }
  // Deux cartes voisines et de même valeur se valent : inutile d'essayer les deux.
  const libres = new Set([...v.main, ...v.plis.flatMap((p) => p.cartes.map((x) => x.c))])
  const essais = [...v.ok].sort((x, y) => x - y).filter((c, i, l) => {
    const d = l[i - 1]
    if (d === undefined || c === EXCUSE || d === PETIT || famille(c) !== famille(d) || valeur(c) !== valeur(d)) return true
    for (let x = d + 1; x < c; x++) if (!libres.has(x)) return true
    return false
  }).map((c) => ({ c, s: 0 }))
  if (essais.length === 1) return essais[0].c
  const s: Suite = { n: v.n, preneur: v.preneur!, contrat: v.contrat, appelee: v.appelee, plis: v.plis, pli: v.pli, tour: v.moi, poignees: v.poignees, chelem: v.chelem }
  const ind = indices(v)
  const fin = Date.now() + f.ms
  for (let k = 0; k < f.mondes && (k < 5 || Date.now() < fin); k++) {
    const m = imaginer(v, a, ind)
    for (const e of essais) e.s += finir(s, m, e.c).gains[v.moi]
  }
  return essais.reduce((x, y) => (y.s > x.s ? y : x)).c
}

/** Décision du joueur `v.moi`, dont c'est le tour. */
export function decider(v: Vue, force: number, a: Alea): Action {
  const f = FORCES[force] ?? FORCES[1]
  if (v.phase === 'encheres') return { type: 'encherir', e: encherir(v, f, a) }
  if (v.phase === 'appel') return { type: 'appeler', c: appel(v) }
  if (v.phase === 'ecart') {
    const e = ecarter(v, f, a)
    return e.type === 'ecarter' && v.contrat <= 2 && !ecartValide(v.main, e.cartes, v.chien.length, v.appelee) ? { type: 'ecarter', cartes: ecartsPossibles(v.main, v.chien.length, v.appelee)[0] } : e
  }
  return { type: 'jouer', c: jouer(v, f, a), poignee: !v.plis.length && taillePoignee(v.main, v.n) > 0 }
}
