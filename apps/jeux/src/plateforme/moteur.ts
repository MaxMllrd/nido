/**
 * Petit moteur de plateforme commun à Fil Rouge et Portails. Une case = 1 unité, y vers le bas, pas fixe de 1/60 s.
 * Chaque appareil calcule SON personnage ; celui de l'autre arrive par le réseau. Les plaques, portes et ponts
 * se déduisent des deux positions, sans rien échanger de plus.
 *
 * Dessin d'un niveau (une lettre par case) :
 *   #  mur          =  panneau blanc (accepte un portail)     ^  épines (mortelles)
 *   0 1  départs    S  sortie     C  point de reprise         o  pelote à ramasser
 *   a b c  plaques  A B C'…  voir PORTES et PONTS : porte ouverte / pont présent tant que la plaque est appuyée
 */
export type Niveau = { nom: string; aide?: string; plan: string[] }

export type Portail = { x: number; y: number; nx: number; ny: number }
export type Portails = [Portail | null, Portail | null]

export type Perso = {
  x: number; y: number; vx: number; vy: number
  sol: boolean
  /** Regard : -1 gauche, 1 droite. */
  face: number
  /** Fil Rouge : bien campé, sert d'ancre au fil. */
  tient: boolean
  /** Fil Rouge : suspendu au fil tendu. */
  pendu: boolean
  /** Longueur de fil disponible (on grimpe en la réduisant). */
  corde: number
  /** Délai avant de pouvoir reprendre un portail. */
  repos: number
  mort: boolean
}

export type Entree = { gauche: boolean; droite: boolean; haut: boolean; bas: boolean; tenir: boolean }
export const RIEN: Entree = { gauche: false, droite: false, haut: false, bas: false, tenir: false }

export type Monde = {
  l: number; h: number
  cases: string[][]
  departs: [Point, Point]
  sorties: Point[]
  reprises: Point[]
  pelotes: Point[]
  plaques: { x: number; y: number; c: string }[]
}
export type Point = { x: number; y: number }

export const DT = 1 / 60
export const DEMI_L = 0.32
export const DEMI_H = 0.42
export const FIL = 6
const PES = 30
const COURSE = 5.2
const SAUT = 11
const CHUTE = 21

const PORTES: Record<string, string> = { D: 'a', E: 'b', F: 'c' }
const PONTS: Record<string, string> = { p: 'a', q: 'b', r: 'c' }
export const plaqueDe = (c: string) => PORTES[c] ?? PONTS[c]
export const estPorte = (c: string) => c in PORTES
export const estPont = (c: string) => c in PONTS

export function lireNiveau(n: Niveau): Monde {
  const l = Math.max(...n.plan.map((r) => r.length))
  const m: Monde = { l, h: n.plan.length, cases: [], departs: [{ x: 1, y: 1 }, { x: 1, y: 1 }], sorties: [], reprises: [], pelotes: [], plaques: [] }
  n.plan.forEach((ligne, y) => {
    m.cases.push([...ligne.padEnd(l, '.')].map((c, x) => {
      const pt = { x: x + 0.5, y: y + 1 - DEMI_H }
      if (c === '0' || c === '1') m.departs[+c] = pt
      else if (c === 'S') m.sorties.push(pt)
      else if (c === 'C') m.reprises.push(pt)
      else if (c === 'o') m.pelotes.push({ x: x + 0.5, y: y + 0.5 })
      else if ('abc'.includes(c)) m.plaques.push({ x, y, c })
      else return c
      return '.'
    }))
  })
  return m
}

export const naitre = (p: Point): Perso => ({ x: p.x, y: p.y, vx: 0, vy: 0, sol: false, face: 1, tient: false, pendu: false, corde: FIL, repos: 0, mort: false })

/** Lettres des plaques sur lesquelles quelqu'un marche. */
export function appuyees(m: Monde, persos: (Point | null)[]): string {
  let r = ''
  for (const q of m.plaques)
    if (!r.includes(q.c) && persos.some((p) => p && Math.abs(p.x - (q.x + 0.5)) < 0.75 && Math.abs(p.y + DEMI_H - (q.y + 1)) < 0.2)) r += q.c
  return r
}

export function solide(m: Monde, x: number, y: number, on: string): boolean {
  if (x < 0 || x >= m.l) return true
  if (y < 0 || y >= m.h) return false
  const c = m.cases[y][x]
  if (c === '#' || c === '=') return true
  if (c in PORTES) return !on.includes(PORTES[c])
  if (c in PONTS) return on.includes(PONTS[c])
  return false
}

type Cadre = { m: Monde; on: string; portails: Portails | null; autre: Perso | null; fil: boolean }

function casesTouchees(p: Point) {
  const e = 1e-6
  return { x0: Math.floor(p.x - DEMI_L + e), x1: Math.floor(p.x + DEMI_L - e), y0: Math.floor(p.y - DEMI_H + e), y1: Math.floor(p.y + DEMI_H - e) }
}

const chevauche = (c: Cadre, p: Point) => {
  const r = casesTouchees(p)
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) if (solide(c.m, x, y, c.on)) return true
  return false
}

/** Un portail sur la face touchée : on ressort par l'autre en gardant la vitesse. */
function traverser(c: Cadre, p: Perso, x: number, y: number, nx: number, ny: number): boolean {
  if (!c.portails || p.repos > 0) return false
  const [a, b] = c.portails
  if (!a || !b) return false
  const sur = (q: Portail) => q.x === x && q.y === y && q.nx === nx && q.ny === ny
  const vers = sur(a) ? b : sur(b) ? a : null
  if (!vers) return false
  if (Math.abs(nx ? p.y - (y + 0.5) : p.x - (x + 0.5)) > 0.4) return false
  const sortie = {
    x: vers.x + 0.5 + vers.nx * (0.52 + DEMI_L),
    y: vers.y + 0.5 + vers.ny * (0.52 + DEMI_H),
  }
  if (chevauche(c, sortie)) return false
  const elan = Math.max(Math.abs(nx ? p.vx : p.vy), vers.ny < 0 ? 8.5 : 4)
  p.x = sortie.x
  p.y = sortie.y
  p.vx = vers.nx * elan
  p.vy = vers.ny * elan
  if (vers.nx) p.face = vers.nx
  p.repos = 0.12
  p.sol = false
  return true
}

/** Déplace en s'arrêtant sur les murs, un axe après l'autre. */
function deplacer(c: Cadre, p: Perso, dx: number, dy: number) {
  const coince = chevauche(c, p) // une porte vient de se refermer sur lui : il peut en sortir
  if (dx) {
    p.x += dx
    const r = casesTouchees(p)
    const x = dx > 0 ? r.x1 : r.x0
    for (let y = r.y0; y <= r.y1 && !coince; y++)
      if (solide(c.m, x, y, c.on)) {
        if (traverser(c, p, x, y, -Math.sign(dx), 0)) return
        // Tous les contacts d'abord : le portail peut être sur la case suivante.
        if (y < r.y1 && solide(c.m, x, r.y1, c.on) && traverser(c, p, x, r.y1, -Math.sign(dx), 0)) return
        p.x = dx > 0 ? x - DEMI_L : x + 1 + DEMI_L
        p.vx = 0
        break
      }
  }
  if (dy) {
    const piedsAvant = p.y + DEMI_H
    p.y += dy
    const r = casesTouchees(p)
    const y = dy > 0 ? r.y1 : r.y0
    for (let x = r.x0; x <= r.x1 && !coince; x++)
      if (solide(c.m, x, y, c.on)) {
        if (traverser(c, p, x, y, 0, -Math.sign(dy))) return
        if (x < r.x1 && solide(c.m, r.x1, y, c.on) && traverser(c, p, r.x1, y, 0, -Math.sign(dy))) return
        p.y = dy > 0 ? y - DEMI_H : y + 1 + DEMI_H
        if (dy > 0) p.sol = true
        p.vy = 0
        break
      }
    // Courte échelle : on peut se poser sur la tête de l'autre.
    const o = c.autre
    if (c.fil && o && dy > 0 && !p.sol && !o.pendu && Math.abs(p.x - o.x) < 0.58) {
      const tete = o.y - DEMI_H
      if (piedsAvant <= tete + 0.12 && p.y + DEMI_H >= tete) {
        p.y = tete - DEMI_H
        p.vy = 0
        p.sol = true
      }
    }
  }
}

/** Avance un personnage d'un pas de 1/60 s. Modifie `p`. */
export function pas(p: Perso, e: Entree, c: Cadre): void {
  if (p.mort) return
  const dir = (e.droite ? 1 : 0) - (e.gauche ? 1 : 0)
  const auSol = p.sol
  if (dir) p.face = dir
  p.repos = Math.max(0, p.repos - DT)
  p.tient = c.fil && e.tenir && auSol

  // Course
  const cible = p.tient ? 0 : dir * COURSE
  if (auSol) p.vx = approcher(p.vx, cible, 60 * DT)
  else if (dir && (Math.abs(p.vx) < COURSE || Math.sign(p.vx) !== dir)) p.vx = approcher(p.vx, cible, (p.pendu ? 9 : 28) * DT)
  else if (!dir && !p.pendu && Math.abs(p.vx) <= COURSE) p.vx = approcher(p.vx, 0, 14 * DT)

  if (auSol && e.haut && !p.tient) p.vy = -SAUT
  p.vy = Math.min(p.vy + PES * DT, CHUTE)
  // Saut court si on relâche tôt.
  if (!e.haut && p.vy < -6 && !p.pendu && p.repos === 0 && !c.portails) p.vy = -6

  // L'autre pend au bout du fil et je ne suis pas campé : il m'entraîne.
  const o = c.autre
  if (c.fil && o && o.pendu && auSol && !p.tient) p.vx = approcher(p.vx, Math.sign(o.x - p.x) * 3, 90 * DT)

  p.sol = false
  deplacer(c, p, p.vx * DT, 0)
  deplacer(c, p, 0, p.vy * DT)

  if (c.fil && o) tendre(c, p, o, e)
  if (p.sol) {
    p.corde = FIL
    p.pendu = false
  }

  const r = casesTouchees(p)
  if (p.y - DEMI_H > c.m.h) p.mort = true
  for (let y = Math.max(0, r.y0); y <= Math.min(c.m.h - 1, r.y1); y++)
    for (let x = Math.max(0, r.x0); x <= Math.min(c.m.l - 1, r.x1); x++)
      if (c.m.cases[y][x] === '^' && p.y + DEMI_H > y + 0.45) p.mort = true
}

function tendre(c: Cadre, p: Perso, o: Perso, e: Entree) {
  if (p.tient && p.sol) return
  const enLAir = !p.sol
  let d = Math.hypot(p.x - o.x, p.y - o.y)
  if (!enLAir) p.corde = FIL
  if (d < p.corde - 0.05) {
    p.pendu = false
    // Fil détendu : en l'air, on peut l'attraper (haut) dès qu'on ne monte plus.
    if (!enLAir || !e.haut || !o.tient || p.y < o.y || p.vy < 0) return
  }
  if (enLAir && o.tient) {
    // Grimper au fil tendu, ou se laisser descendre.
    if (e.haut && p.y > o.y - 0.2 && p.vy >= 0) {
      p.corde = Math.max(0.9, Math.min(p.corde, d) - 3.4 * DT)
      // Arrivé près du bord : on se hisse.
      if (p.y - o.y < 0.75) {
        p.vy = -9.5
        p.corde = FIL
        p.pendu = false
        return
      }
    } else if (e.bas) p.corde = Math.min(FIL, p.corde + 3.4 * DT)
  }
  if (d <= p.corde) return
  const nx = (p.x - o.x) / d
  const ny = (p.y - o.y) / d
  const { vx, vy } = p
  // Ramené au bout du fil, sans traverser les murs.
  const exces = Math.min(d - p.corde, 0.4)
  deplacer(c, p, -nx * exces, 0)
  deplacer(c, p, 0, -ny * exces)
  p.vx = vx
  p.vy = p.sol ? 0 : vy
  d = p.vx * nx + p.vy * ny
  if (d > 0) {
    p.vx -= d * nx
    p.vy -= d * ny
  }
  p.pendu = !p.sol && ny > 0.2
}

const approcher = (v: number, cible: number, pasMax: number) => (v < cible ? Math.min(cible, v + pasMax) : Math.max(cible, v - pasMax))

export type Impact = { x: number; y: number; portail: Portail | null }

/** Tir en ligne droite : première case pleine rencontrée, et le portail possible si c'est un panneau blanc. */
export function viser(m: Monde, on: string, de: Point, vers: Point): Impact | null {
  let dx = vers.x - de.x
  let dy = vers.y - de.y
  const n = Math.hypot(dx, dy)
  if (n < 0.01) return null
  dx /= n
  dy /= n
  let cx = Math.floor(de.x)
  let cy = Math.floor(de.y)
  const sx = Math.sign(dx)
  const sy = Math.sign(dy)
  let tx = dx ? ((sx > 0 ? cx + 1 : cx) - de.x) / dx : Infinity
  let ty = dy ? ((sy > 0 ? cy + 1 : cy) - de.y) / dy : Infinity
  for (let i = 0; i < 100; i++) {
    const horizontal = tx < ty
    const t = horizontal ? tx : ty
    if (horizontal) { cx += sx; tx += Math.abs(1 / dx) } else { cy += sy; ty += Math.abs(1 / dy) }
    if (cx < 0 || cy < 0 || cx >= m.l || cy >= m.h) return null
    if (solide(m, cx, cy, on)) {
      const nx = horizontal ? -sx : 0
      const ny = horizontal ? 0 : -sy
      return { x: de.x + dx * t, y: de.y + dy * t, portail: m.cases[cy][cx] === '=' ? { x: cx, y: cy, nx, ny } : null }
    }
  }
  return null
}

export const memePortail = (a: Portail | null, b: Portail | null) => !!a && !!b && a.x === b.x && a.y === b.y && a.nx === b.nx && a.ny === b.ny
export const dansSortie = (m: Monde, p: Point) => m.sorties.some((s) => Math.abs(s.x - p.x) < 0.8 && Math.abs(s.y - p.y) < 0.8)
