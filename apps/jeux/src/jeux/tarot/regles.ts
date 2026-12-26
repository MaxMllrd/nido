import { ATOUT, EXCUSE, PETIT, estBout, estRoi, famille, rang, valeur, type Carte } from './cartes'

/** Règles de la Fédération française de tarot (donnes libres) : https://fftarot.fr */
export type Nombre = 3 | 4 | 5
export type Pose = { j: number; c: Carte }
export type Pli = { cartes: Pose[]; g: number }

export const CARTES_MAIN: Record<Nombre, number> = { 3: 24, 4: 18, 5: 15 }
export const CARTES_CHIEN: Record<Nombre, number> = { 3: 6, 4: 6, 5: 3 }
/** 0 passe, 1 petite, 2 garde, 3 garde sans, 4 garde contre. */
export const CONTRATS = ['Passe', 'Petite', 'Garde', 'Garde sans le chien', 'Garde contre le chien']
export const MULTIPLES = [0, 1, 2, 4, 6]
/** Points à faire selon le nombre de bouts. */
export const SEUILS = [56, 51, 41, 36]
export const POIGNEES: Record<Nombre, [number, number, number]> = { 3: [13, 15, 18], 4: [10, 13, 15], 5: [8, 10, 13] }
export const PRIMES_POIGNEE = [0, 20, 30, 40]

/** Carte qui commande la couleur du pli : la première, ou la deuxième si l'Excuse a été jouée d'abord. */
export const demandee = (pli: readonly Pose[]): number | null => {
  const p = pli.find((x) => x.c !== EXCUSE)
  return p ? famille(p.c) : null
}

/** La pose qui tient le pli (l'Excuse ne gagne jamais, sauf au bout d'un chelem : voir partie.ts). */
export function maitre(pli: readonly Pose[]): Pose {
  let m = pli[0]
  for (const p of pli) {
    if (p.c === EXCUSE) continue
    if (m.c === EXCUSE) { m = p; continue }
    const a = p.c >= 56, b = m.c >= 56
    if (a ? !b || p.c > m.c : !b && famille(p.c) === famille(m.c) && p.c > m.c) m = p
  }
  return m
}

/** Cartes autorisées. `interdite` : à cinq, la carte appelée, dont on n'entame pas la couleur au premier pli. */
export function jouables(main: readonly Carte[], pli: readonly Pose[], interdite: Carte | null = null): Carte[] {
  const f = demandee(pli)
  if (f === null) {
    if (interdite === null || pli.length) return [...main]
    const ok = main.filter((c) => c === interdite || famille(c) !== famille(interdite))
    return ok.length ? ok : [...main]
  }
  const excuse = main.includes(EXCUSE) ? [EXCUSE] : []
  if (f < ATOUT) {
    const l = main.filter((c) => famille(c) === f)
    if (l.length) return [...l, ...excuse]
  }
  const atouts = main.filter((c) => famille(c) === ATOUT)
  if (!atouts.length) return [...main]
  let haut = 0
  for (const p of pli) if (famille(p.c) === ATOUT) haut = Math.max(haut, p.c)
  const plus = atouts.filter((c) => c > haut)
  return [...(plus.length ? plus : atouts), ...excuse]
}

/** Cartes que le preneur peut écarter : ni roi, ni bout ; des atouts seulement s'il n'a pas le choix. */
export function ecartables(main: readonly Carte[], combien: number, appelee: Carte | null = null): { libres: Carte[]; atouts: Carte[]; atoutsRequis: number } {
  const libres = main.filter((c) => c < 56 && !estRoi(c) && c !== appelee)
  const atoutsRequis = Math.max(0, combien - libres.length)
  return { libres, atoutsRequis, atouts: atoutsRequis ? main.filter((c) => famille(c) === ATOUT && !estBout(c)) : [] }
}
export function ecartValide(main: readonly Carte[], ecart: readonly Carte[], combien: number, appelee: Carte | null = null): boolean {
  if (ecart.length !== combien || new Set(ecart).size !== combien) return false
  const { libres, atouts, atoutsRequis } = ecartables(main, combien, appelee)
  return ecart.every((c) => libres.includes(c) || atouts.includes(c)) && ecart.filter((c) => c >= 56).length === atoutsRequis
}

/** À cinq, cartes que l'on peut appeler : un roi ; une dame si l'on a les quatre rois, et ainsi de suite. */
export function appelables(main: readonly Carte[]): Carte[] {
  for (let r = 13; r > 9; r--) {
    const l = [0, 1, 2, 3].map((f) => f * 14 + r)
    if (l.some((c) => !main.includes(c))) return l
  }
  return []
}

/** Le Petit seul d'atout, sans l'Excuse : la donne est annulée. */
export const petitSec = (main: readonly Carte[]) => main.includes(PETIT) && main.filter((c) => c >= 56).length === 1

/** Taille de la meilleure poignée (0 : aucune). L'Excuse compte comme un atout. */
export function taillePoignee(main: readonly Carte[], n: Nombre): 0 | 1 | 2 | 3 {
  const a = main.filter((c) => c >= 56).length
  const [s, d, t] = POIGNEES[n]
  return a >= t ? 3 : a >= d ? 2 : a >= s ? 1 : 0
}
/** Atouts montrés : on garde caché ce qui renseigne le plus (l'Excuse, puis le Petit). */
export function cartesPoignee(main: readonly Carte[], n: Nombre, taille: 1 | 2 | 3): Carte[] {
  const ordre = main.filter((c) => c >= 56).sort((a, b) => poids(a) - poids(b))
  return ordre.slice(0, POIGNEES[n][taille - 1])
}
const poids = (c: Carte) => (c === EXCUSE ? 200 : c === PETIT ? 100 : c)

export type Compte = {
  /** Demi-points du preneur, bouts, points à faire. */
  demis: number; bouts: number; seuil: number
  reussi: boolean
  /** Écart au contrat, arrondi en faveur du camp gagnant. */
  ecart: number
  /** +1 au camp du preneur, -1 à la défense, 0 : pas de Petit au bout. */
  petit: -1 | 0 | 1
  poignee: number
  chelem: number
  /** Ce que chaque défenseur donne (ou reçoit si négatif). */
  mise: number
  gains: number[]
}

export function compter(d: {
  n: Nombre; preneur: number; partenaire: number | null; contrat: number
  plis: readonly Pli[]; ecart: readonly Carte[]; chien: readonly Carte[]
  poignees: readonly { taille: number }[]; chelemAnnonce: boolean
}): Compte {
  const attaque = (j: number) => j === d.preneur || j === d.partenaire
  const dernier = d.plis.length - 1
  const gagnes = d.plis.filter((p) => attaque(p.g)).length
  const siens: Carte[] = []
  // Le chien resté fermé va au preneur (garde sans) ou à la défense (garde contre).
  if (d.contrat <= 2) siens.push(...d.ecart)
  else if (d.contrat === 3) siens.push(...d.chien)
  let demis = 0
  d.plis.forEach((p, i) => {
    for (const { j, c } of p.cartes) {
      if (c !== EXCUSE) { if (attaque(p.g)) siens.push(c); continue }
      const camp = attaque(j)
      // L'Excuse reste à son camp, qui donne une petite carte en échange. Au dernier pli, elle change de camp,
      // sauf au bout d'un chelem, où elle gagne le pli. Une défense sans aucun pli n'a rien à donner : elle la perd.
      const garde = i === dernier ? p.g === j : camp ? gagnes > 0 || d.contrat <= 3 : gagnes < d.plis.length || d.contrat === 4
      if (camp === garde) {
        siens.push(c)
        if (garde && attaque(p.g) !== camp) demis -= 1
        // Perdue par la défense, elle ne donne pas de carte en échange.
      } else if (!camp && garde && attaque(p.g)) demis += 1
    }
  })
  for (const c of siens) demis += valeur(c)
  const bouts = siens.filter(estBout).length
  const seuil = SEUILS[bouts]
  const reussi = demis >= seuil * 2
  const ecart = Math.ceil(Math.abs(demis - seuil * 2) / 2)
  const signe = reussi ? 1 : -1

  // Petit au bout : dans le dernier pli, ou l'avant-dernier si l'Excuse termine un chelem.
  const auBout = d.plis[dernier].cartes.some((p) => p.c === EXCUSE && p.j === d.plis[dernier].g) ? dernier - 1 : dernier
  const petit = d.plis[auBout]?.cartes.some((p) => p.c === PETIT) ? (attaque(d.plis[auBout].g) ? 1 : -1) : 0
  const poignee = signe * d.poignees.reduce((s, p) => s + PRIMES_POIGNEE[p.taille], 0)
  const tous = gagnes === d.plis.length
  const chelem = tous ? (d.chelemAnnonce ? 400 : 200) : d.chelemAnnonce ? -200 : gagnes === 0 ? -200 : 0
  const mise = (signe * (25 + ecart) + petit * 10) * MULTIPLES[d.contrat] + poignee + chelem

  const gains = Array.from({ length: d.n }, () => -mise)
  const defenseurs = d.n - 1 - (d.partenaire === null ? 0 : 1)
  if (d.partenaire !== null) gains[d.partenaire] = mise
  gains[d.preneur] = mise * (defenseurs - (d.partenaire === null ? 0 : 1))
  return { demis, bouts, seuil, reussi, ecart, petit, poignee, chelem, mise, gains }
}

export { rang }
