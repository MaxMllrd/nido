import { ACTIONS, CHEVEUX, GESTES, HABITS, MEUBLE, PEAUX, SOLS, type Boite, type Look } from './catalogue'
import { heureDe, humeur, jourDe, poseDe, saisonDe, type Etat, type Personne } from './logique'
import { CASES, gene, interieur, L, taille, tourner, voisine, xDe, yDe, type Cote, type Maison, type Objet } from './maison'

/** Projection : une case fait 64 × 32 points à l'écran, une unité de hauteur 36. */
export const versEcran = (x: number, y: number, z = 0): [number, number] => [(x - y) * 32, (x + y) * 16 - z * 36]
export const versSol = (sx: number, sy: number): [number, number] => [sx / 64 + sy / 32, sy / 32 - sx / 64]

type Ctx = CanvasRenderingContext2D
/** Volume à dessiner, avec sa place dans l'espace pour l'ordre d'affichage. */
type Volume = { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; dessiner: (c: Ctx) => void }
export type Cible = { type: 'gens'; i: number } | { type: 'objet'; i: number }
export type Fantome =
  | { type: 'meuble'; id: string; c: number; r: number; t?: number; sauf?: number }
  | { type: 'zone'; a: number; b: number }
  | { type: 'bord'; k: Cote; i: number }

/* ---------- Couleurs ---------- */
const teintesVues = new Map<string, string>()
/** Assombrit (f < 1) ou éclaircit (f > 1) une couleur #rrggbb, en gardant sa transparence. */
export function nuance(c: string, f: number): string {
  const cle = `${c}${f}`
  let v = teintesVues.get(cle)
  if (!v) {
    const n = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).map((x) => Math.round(f > 1 ? x + (255 - x) * (f - 1) : x * f))
    v = `rgba(${n.join(',')},${c.length > 7 ? parseInt(c.slice(7, 9), 16) / 255 : 1})`
    if (teintesVues.size > 2000) teintesVues.clear()
    teintesVues.set(cle, v)
  }
  return v
}
const HERBE = [['#8fca78', '#88c370'], ['#a5c966', '#9dc25e'], ['#c3b165', '#bba85c'], ['#e3ebef', '#d9e3e9']]
const FEUILLES = ['#6fbb75', '#5aa563', '#d98a45', '#dfe9ec']

/* ---------- Formes ---------- */
function poly(c: Ctx, p: [number, number][], couleur: string) {
  c.fillStyle = couleur
  c.beginPath()
  p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.closePath()
  c.fill()
}
function boite(c: Ctx, x: number, y: number, z: number, l: number, p: number, h: number, couleur: string) {
  const e = versEcran
  if (h > 0.021) {
    poly(c, [e(x, y + p, z), e(x + l, y + p, z), e(x + l, y + p, z + h), e(x, y + p, z + h)], nuance(couleur, 0.88))
    poly(c, [e(x + l, y, z), e(x + l, y + p, z), e(x + l, y + p, z + h), e(x + l, y, z + h)], nuance(couleur, 0.74))
  }
  poly(c, [e(x, y, z + h), e(x + l, y, z + h), e(x + l, y + p, z + h), e(x, y + p, z + h)], nuance(couleur, 1.08))
}

type BoitePlacee = { x: number; y: number; z: number; l: number; p: number; h: number; c: string }
/** Boîtes d'un meuble posé, dans le repère du terrain. */
export function boitesDe(o: Objet, saison = 0): BoitePlacee[] {
  const m = MEUBLE[o.id]
  const teinte = m.teintes?.[o.t ?? 0] ?? '#999999'
  const [ox, oy] = [xDe(o.c), yDe(o.c)]
  const l = m.boites.map(([x, y, z, bl, bp, h, c]: Boite): BoitePlacee => {
    const [ax, ay] = tourner(m, o.r, x, y)
    const [bx, by] = tourner(m, o.r, x + bl, y + bp)
    return { x: ox + Math.min(ax, bx), y: oy + Math.min(ay, by), z, l: Math.abs(bx - ax), p: Math.abs(by - ay), h, c: c === '*' ? teinte : c }
  })
  if (o.id === 'arbre') for (const b of l.slice(1)) b.c = nuanceHex(FEUILLES[saison], b.z > 1 ? 1.1 : 1)
  if (o.id === 'potager') {
    const n = Math.min(4, Math.ceil((o.pousse ?? 0) / 25))
    for (let k = 0; k < 6; k++) if (n) {
      const [px, py] = tourner(m, o.r, 0.28 + k * 0.29, 0.5)
      l.push({ x: ox + px - 0.09, y: oy + py - 0.09, z: 0.24, l: 0.18, p: 0.18, h: 0.07 * n, c: n > 3 ? (k % 2 ? '#e8813a' : '#d9483b') : '#5fae5a' })
    }
  }
  if (o.plat) {
    const [px, py] = o.id === 'table' ? tourner(m, o.r, 1.5, 0.5) : tourner(m, o.r, 0.5, 0.5)
    const z = Math.max(...m.boites.filter((b) => b[2] + b[5] < 1).map((b) => b[2] + b[5]))
    l.push({ x: ox + px - 0.2, y: oy + py - 0.2, z, l: 0.4, p: 0.4, h: 0.05, c: '#ffffff' }, { x: ox + px - 0.13, y: oy + py - 0.13, z: z + 0.05, l: 0.26, p: 0.26, h: 0.03 + 0.03 * o.plat.parts, c: o.plat.q ? '#e0a04a' : '#4a3a30' })
  }
  return l
}
const nuanceHex = (c: string, f: number) => {
  const n = [1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(c.slice(i, i + 2), 16) * f)))
  return `#${n.map((x) => x.toString(16).padStart(2, '0')).join('')}`
}

/** Ordre d'affichage : du plus loin au plus proche. */
export function ordonner<T extends Omit<Volume, 'dessiner'>>(l: T[]): T[] {
  const E = 0.061
  const avant = (a: T, b: T): boolean => {
    const xy = a.x1 <= b.x0 + E || a.y1 <= b.y0 + E
    const yx = b.x1 <= a.x0 + E || b.y1 <= a.y0 + E
    if (xy !== yx) return xy
    if (xy) return false // chacun d'un côté : ils ne se cachent pas
    return a.z1 <= b.z0 + 0.02 && !(b.z1 <= a.z0 + 0.02)
  }
  const n = l.length
  const vu = new Uint8Array(n)
  const sortie: T[] = []
  const visiter = (i: number) => {
    vu[i] = 1
    for (let j = 0; j < n; j++) if (!vu[j] && avant(l[j], l[i])) visiter(j)
    sortie.push(l[i])
  }
  // Partir du plus loin limite les cycles possibles.
  const ordre = l.map((_, i) => i).sort((a, b) => l[a].x0 + l[a].y0 - l[b].x0 - l[b].y0)
  for (const i of ordre) if (!vu[i]) visiter(i)
  return sortie
}

/* ---------- Murs ---------- */
export const HAUT = 1.95, BAS = 0.28
const MUR = '#fff5e8', BOIS = '#8a5a34'
let mursVus: { cle: string; l: Volume[] } | null = null
/** Hauts seulement au fond de la maison : les autres sont coupés pour laisser voir l'intérieur. */
function murs(m: Maison): Volume[] {
  const cle = m.n + m.o
  if (mursVus?.cle === cle) return mursVus.l
  const dedans = interieur(m)
  const l: Volume[] = []
  const ajouter = (k: Cote, i: number, x: number, y: number) => {
    const v = m[k][i]
    if (v === '.') return
    const avant = k === 'n' ? (y < L ? y * L + x : -1) : x < L ? y * L + x : -1
    const derriere = avant >= 0 ? voisine(avant, k === 'n' ? 0 : 3) : -1
    const haut = avant >= 0 && dedans[avant] && (derriere < 0 || !dedans[derriere])
    const h = haut ? HAUT : BAS
    const [bx, by, bl, bp] = k === 'n' ? [x, y - 0.05, 1, 0.1] : [x - 0.05, y, 0.1, 1]
    const morceau = (d: number, f: number, z: number, hz: number, c: string) =>
      (ctx: Ctx) => (k === 'n' ? boite(ctx, bx + d, by, z, f - d, bp, hz, c) : boite(ctx, bx, by + d, z, bl, f - d, hz, c))
    const p: ((ctx: Ctx) => void)[] = []
    if (v === '#') p.push(morceau(0, 1, 0, h, MUR))
    else if (v === 'P') {
      if (haut) p.push(morceau(0, 0.14, 0, h, MUR), morceau(0.14, 0.2, 0, 1.55, BOIS), morceau(0.8, 0.86, 0, 1.55, BOIS), morceau(0.86, 1, 0, h, MUR), morceau(0.14, 0.86, 1.55, 0.08, BOIS), morceau(0.14, 0.86, 1.63, h - 1.63, MUR))
      else p.push(morceau(0, 0.14, 0, h, BOIS), morceau(0.14, 0.86, 0, 0.02, '#c79a6a'), morceau(0.86, 1, 0, h, BOIS))
    } else if (haut) p.push(morceau(0, 1, 0, 0.7, MUR), morceau(0, 0.14, 0.7, 0.8, MUR), morceau(0.14, 0.86, 0.7, 0.8, '#bfe3f28c'), morceau(0.86, 1, 0.7, 0.8, MUR), morceau(0, 1, 1.5, h - 1.5, MUR))
    else p.push(morceau(0, 1, 0, h * 0.7, MUR), morceau(0, 1, h * 0.7, h * 0.3, '#a9d8ec'))
    l.push({ x0: bx, y0: by, z0: 0, x1: bx + bl, y1: by + bp, z1: h, dessiner: (ctx) => p.forEach((f) => f(ctx)) })
  }
  for (let y = 0; y <= L; y++) for (let x = 0; x < L; x++) ajouter('n', y * L + x, x, y)
  for (let y = 0; y < L; y++) for (let x = 0; x <= L; x++) ajouter('o', y * (L + 1) + x, x, y)
  mursVus = { cle, l }
  return l
}

/* ---------- Personnages ---------- */
export type Pose3 = { x: number; y: number; z: number; /** Direction du regard dans le terrain. */ dx: number; dy: number; pose: 'debout' | 'assis' | 'couche' | 'eau' | 'court' | 'marche' }
const centre = (o: Objet): [number, number] => { const [l, p] = taille(MEUBLE[o.id], o.r); return [xDe(o.c) + l / 2, yDe(o.c) + p / 2] }

export function placer(s: Etat, i: number, t: number): Pose3 {
  const p = s.gens[i]!
  if (p.marche) {
    const { c, t0, v } = p.marche
    const k = Math.max(0, Math.min(c.length, (t - t0) / v))
    const j = Math.min(c.length - 1, Math.floor(k))
    const de = j <= 0 ? p.pos : c[j - 1]
    const vers = c[j] ?? p.pos
    const f = Math.min(1, k - j)
    const dx = xDe(vers) - xDe(de), dy = yDe(vers) - yDe(de)
    return { x: xDe(de) + 0.5 + dx * f, y: yDe(de) + 0.5 + dy * f, z: 0, dx, dy, pose: k < c.length ? 'marche' : 'debout' }
  }
  const x = xDe(p.pos) + 0.5, y = yDe(p.pos) + 0.5
  const act = p.act?.ph === 'fait' || p.act?.ph === 'attend' ? p.act : null
  if (act?.v !== undefined && s.gens[act.v]) {
    const q = s.gens[act.v]!
    let dx = xDe(q.pos) - xDe(p.pos), dy = yDe(q.pos) - yDe(p.pos)
    if (!dx && !dy) dx = i < act.v ? 1 : -1
    // Les gestes tendres rapprochent.
    const pres = act.ph === 'fait' && GESTES[act.a]?.demande && Math.abs(dx) + Math.abs(dy) === 1 ? 0.27 : 0
    return { x: x + dx * pres, y: y + dy * pres, z: 0, dx, dy, pose: poseDe(p) === 'court' ? 'court' : 'debout' }
  }
  const o = act && s.objets.find((m) => m.i === (act.s ?? act.o))
  if (act && o && act.p !== undefined && MEUBLE[o.id].places?.[act.p]) {
    const m = MEUBLE[o.id]
    const [px, py, z] = m.places![act.p]
    const [a, b] = tourner(m, o.r, px, py)
    const pose = poseDe(p)
    const but = act.s !== undefined && act.s !== act.o ? s.objets.find((q) => q.i === act.o) : undefined
    // À table on se regarde ; au bureau et sur le tapis de course, on regarde l'écran ; ailleurs, droit devant.
    const [ix, iy] = m.l === 3 ? tourner(m, o.r, 1.5, 0.5) : ['bureau', 'course'].includes(o.id) ? tourner(m, o.r, px, 0) : tourner(m, o.r, px, m.p + 1)
    let [dx, dy] = [ix - a, iy - b]
    if (but) { const [cx, cy] = centre(but); dx = cx - xDe(o.c) - a; dy = cy - yDe(o.c) - b }
    return { x: xDe(o.c) + a, y: yDe(o.c) + b, z, dx, dy, pose }
  }
  const vise = act && act.o !== undefined ? s.objets.find((m) => m.i === act.o) : undefined
  const pose = poseDe(p)
  if (vise) {
    const [cx, cy] = centre(vise)
    if (act!.a === 'yoga') return { x: cx, y: cy, z: 0.03, dx: 1, dy: 1, pose: 'assis' }
    return { x, y, z: 0, dx: cx - x, dy: cy - y, pose: pose === 'court' ? 'court' : 'debout' }
  }
  const o2 = (i % 2 ? 1 : -1) * 0.1
  return { x: x + o2, y: y - o2, z: 0, dx: i % 2 ? 0.2 : 1, dy: i % 2 ? 1 : 0.2, pose: act ? pose : 'debout' }
}

const ligne = (c: Ctx, x0: number, y0: number, x1: number, y1: number, w: number, couleur: string) => {
  c.strokeStyle = couleur
  c.lineWidth = w
  c.lineCap = 'round'
  c.beginPath()
  c.moveTo(x0, y0)
  c.lineTo(x1, y1)
  c.stroke()
}
const rond = (c: Ctx, x: number, y: number, rx: number, ry: number, couleur: string) => {
  c.fillStyle = couleur
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  c.fill()
}
function cheveux(c: Ctx, look: Look, gris: boolean, dos: boolean, arriere: boolean) {
  const coif = look[1]
  const h = gris ? '#c9c6c2' : CHEVEUX[look[2]]
  const ombre = nuance(h, 0.86)
  if (arriere) { // derrière la tête
    if (coif === 1) { c.fillStyle = ombre; c.beginPath(); c.roundRect(-9.5, -5, 19, 20, 6); c.fill() }
    if (coif === 4) { c.fillStyle = ombre; c.beginPath(); c.roundRect(-10.5, -6, 21, 15, 6); c.fill() }
    if (coif === 2) rond(c, 0, -11.5, 5, 4.6, ombre)
    if (coif === 3) for (const [x, y] of [[-8, -4], [8, -4], [-9, 2], [9, 2], [-5, -9], [5, -9], [0, -11]]) rond(c, x, y, 4.6, 4.6, ombre)
    return
  }
  if (coif === 5) { c.globalAlpha = 0.35; c.fillStyle = h; c.beginPath(); c.arc(0, 0, 9.6, Math.PI, 0); c.fill(); c.globalAlpha = 1; return }
  if (dos) {
    rond(c, 0, -0.6, 10, 9.9, h)
    if (coif === 1) { c.fillStyle = h; c.beginPath(); c.roundRect(-9.5, -4, 19, 20, 6); c.fill() }
    if (coif === 4) { c.fillStyle = h; c.beginPath(); c.roundRect(-10.5, -4, 21, 13, 6); c.fill() }
    if (coif === 2) rond(c, 0, -10, 5, 4.6, ombre)
    if (coif === 3) for (const [x, y] of [[-7, -5], [7, -5], [-8, 3], [8, 3], [0, -9], [0, 2]]) rond(c, x, y, 4.4, 4.4, h)
    return
  }
  c.fillStyle = h
  c.beginPath()
  c.arc(0, -0.5, 10, Math.PI * 1.03, -0.03 * Math.PI)
  if (coif === 0) c.quadraticCurveTo(5, -7, -3, -4.5)
  else c.quadraticCurveTo(2, -8.5, -9.8, -1)
  c.closePath()
  c.fill()
  if (coif === 1 || coif === 4) { rond(c, -9.2, 1.5, 2, coif === 1 ? 8 : 6, h); rond(c, 9.2, 1.5, 2, coif === 1 ? 8 : 6, h) }
  if (coif === 3) for (const [x, y] of [[-8, -5], [-3, -8.5], [3, -8.5], [8, -5]]) rond(c, x, y, 3.9, 3.9, h)
}
/** Une tête, centrée en 0,0. Sert aussi aux portraits. */
export function tete(c: Ctx, look: Look, age: number, o: { dos?: boolean; dort?: boolean; content?: number; clin?: boolean } = {}) {
  const peau = PEAUX[look[0]]
  const gris = age >= 62
  cheveux(c, look, gris, !!o.dos, true)
  rond(c, 0, 0, 9.6, 9.8, peau)
  if (!o.dos) {
    rond(c, -9.2, 1.4, 1.8, 2.4, peau); rond(c, 9.2, 1.4, 1.8, 2.4, peau)
    c.strokeStyle = '#2a1f2b'; c.lineWidth = 1.2; c.lineCap = 'round'
    if (o.dort || o.clin) for (const x of [-3.7, 3.7]) { c.beginPath(); c.arc(x, 0.8, 1.7, 0.15, Math.PI - 0.15); c.stroke() }
    else for (const x of [-3.7, 3.7]) { rond(c, x, 1, 1.35, 1.75, '#2a1f2b'); rond(c, x + 0.45, 0.4, 0.45, 0.5, '#ffffff') }
    c.globalAlpha = 0.35; rond(c, -6, 4, 1.9, 1.2, '#f2808a'); rond(c, 6, 4, 1.9, 1.2, '#f2808a'); c.globalAlpha = 1
    const barbe = look[5]
    const poil = gris ? '#c9c6c2' : CHEVEUX[look[2]]
    if (barbe === 1) { c.fillStyle = poil; c.beginPath(); c.arc(0, 1.5, 9, 0.12 * Math.PI, 0.88 * Math.PI); c.quadraticCurveTo(0, 2, 8.2, 5); c.fill() }
    if (barbe === 2) { c.fillStyle = poil; c.beginPath(); c.ellipse(0, 4.3, 3.8, 1.3, 0, 0, Math.PI * 2); c.fill() }
    const m = o.content ?? 60
    c.strokeStyle = '#a2464b'; c.beginPath()
    if (o.dort) c.arc(0, 5.6, 0.9, 0, Math.PI * 2)
    else if (m >= 45) c.arc(0, 4, 2.6, 0.2, Math.PI - 0.2)
    else if (m >= 28) { c.moveTo(-2, 6); c.lineTo(2, 6) }
    else c.arc(0, 8, 2.4, Math.PI + 0.3, -0.3)
    c.stroke()
    if (look[6]) { c.strokeStyle = '#34303d'; c.lineWidth = 0.9; for (const x of [-3.8, 3.8]) { c.beginPath(); c.arc(x, 1, 3, 0, Math.PI * 2); c.stroke() } c.beginPath(); c.moveTo(-0.8, 0.8); c.lineTo(0.8, 0.8); c.stroke() }
  }
  cheveux(c, look, gris, !!o.dos, false)
}
const grandeur = (age: number) => (age < 12 ? 0.62 + age * 0.012 : age < 18 ? 0.88 : 1)

function personnage(c: Ctx, s: Etat, i: number, k: Pose3, t: number) {
  const p = s.gens[i]!
  const [sx, sy] = versEcran(k.x, k.y, k.z)
  const g = grandeur(p.age)
  const peau = PEAUX[p.look[0]], haut = HABITS[p.look[3]], bas = HABITS[p.look[4]], robe = p.look[7] === 1
  const versDroite = k.dx - k.dy >= 0 ? 1 : -1
  const dos = k.dx + k.dy < -0.01
  const h = humeur(s, i)
  const o = p.act?.s ?? p.act?.o
  const meuble = s.objets.find((m) => m.i === o)
  c.save()
  c.translate(sx, sy)
  if (k.pose === 'couche' && k.z > 0) {
    // Tête sur l'oreiller, corps sous la couverture.
    const m = MEUBLE[meuble!.id]
    const lit = m.p === 2
    const [ax, ay] = lit ? tourner(m, meuble!.r, 0, -0.62) : tourner(m, meuble!.r, -0.55, 0)
    const [zx, zy] = tourner(m, meuble!.r, 0, 0)
    const [hx, hy] = versEcran(ax - zx, ay - zy, 0.12)
    const [fx, fy] = versEcran((zx - ax) * 0.95, (zy - ay) * 0.95, 0.06)
    const souffle = Math.sin(t / 900) * 0.6
    ligne(c, hx * 0.45, hy * 0.45 - souffle, fx, fy - 2, 15 * g, lit ? nuance(m.teintes?.[meuble!.t ?? 0] ?? haut, 1.12) : haut)
    c.translate(hx, hy - 3)
    c.rotate((hx < 0 ? -1 : 1) * 0.5)
    c.scale(0.92 * g, 0.92 * g)
    tete(c, p.look, p.age, { dort: true })
    c.restore()
    return
  }
  c.globalAlpha = 0.18
  if (!k.z) rond(c, 0, 0, 12 * g, 6 * g, '#000000')
  c.globalAlpha = 1
  c.scale(g * versDroite, g)
  const marche = k.pose === 'marche' || (k.pose === 'court' && (p.act?.a === 'courir'))
  const danse = k.pose === 'court' && !marche
  const phase = t / (k.pose === 'court' ? 75 : 95)
  const saut = marche ? Math.abs(Math.sin(phase)) * 1.6 : danse ? Math.abs(Math.sin(t / 190)) * 3 : 0
  const pas = marche ? Math.sin(phase) * 5 : 0
  if (k.pose === 'couche') { // endormi par terre
    c.rotate(-1.35)
    c.translate(0, 4)
  }
  if (k.pose === 'eau') {
    const douche = meuble?.id === 'douche'
    if (douche) {
      ligne(c, -3, -14, -3, 0, 5, peau); ligne(c, 3, -14, 3, 0, 5, peau)
      c.fillStyle = haut; c.beginPath(); c.roundRect(-7, -31, 14, 19, 5); c.fill()
      c.fillStyle = '#ffffffd9'; for (let b = 0; b < 7; b++) { c.beginPath(); c.arc(Math.sin(b * 2.4) * 8, -9 - b * 2.6, 3.6, 0, 7); c.fill() }
      c.strokeStyle = '#7cc4e8aa'; c.lineWidth = 1
      for (let b = 0; b < 6; b++) { const y = ((t / 6 + b * 17) % 46) - 58; c.beginPath(); c.moveTo(-8 + b * 3.2, y); c.lineTo(-8 + b * 3.2, y + 7); c.stroke() }
      c.translate(0, -39)
    } else {
      c.fillStyle = haut; c.beginPath(); c.roundRect(-8, -24, 16, 13, 5); c.fill()
      for (let b = 0; b < 8; b++) { c.fillStyle = '#ffffffd0'; c.beginPath(); c.arc(-14 + b * 4, -11 + Math.sin(b * 3 + t / 500) * 1.4, 3 + (b % 3), 0, 7); c.fill() }
      c.translate(0, -32)
    }
    tete(c, p.look, p.age, { dos, content: 90, clin: true })
    c.restore()
    return
  }
  const assis = k.pose === 'assis'
  const jambe = robe ? peau : bas
  c.translate(0, -saut)
  if (assis) {
    // Cuisses vers l'avant, puis le bas de la jambe.
    for (const d of [-2.5, 2.5]) { ligne(c, d, -4, d + (dos ? 3 : 7), dos ? -5 : 0, 5.4, jambe); ligne(c, d + (dos ? 3 : 7), dos ? -5 : 0, d + (dos ? 3 : 7), dos ? -1 : 9, 5, jambe) }
    c.translate(0, 11)
  } else {
    ligne(c, -3, -15, -3 + pas, -2 + Math.max(0, pas) * -0.4, 5.6, jambe); ligne(c, 3, -15, 3 - pas, -2 + Math.max(0, -pas) * -0.4, 5.6, jambe)
    ligne(c, -3 + pas, -1.4, -1 + pas, -1.4, 4.4, '#3b3340'); ligne(c, 3 - pas, -1.4, 5 - pas, -1.4, 4.4, '#3b3340')
  }
  const act = p.act?.ph === 'fait' ? p.act.a : ''
  const bras = danse ? Math.sin(t / 190) * 9 : ['cuisiner', 'griller', 'peindre', 'bricoler', 'reparer', 'guitare', 'eponger', 'mains', 'programmer', 'ecrire', 'jouer'].includes(act) ? Math.sin(t / 130) * 2.5 : 0
  const devant = act !== '' && !danse && !['asseoir', 'tele', 'film', 'discuter', 'plaisanter'].includes(act)
  const enlace = p.act?.v !== undefined && p.act.ph === 'fait' && !!GESTES[act]?.demande
  const manche = nuance(haut, 0.9)
  const main = (d: number): [number, number] => (enlace ? [11, -22 + d] : danse ? [d * 13, -32 - bras * d] : devant ? [10 + (d > 0 ? 1 : -2), -21 + bras * d] : marche ? [d * 7 - pas * d * 0.9, -17] : assis ? [d * 5 + 2, -14] : [d * 8.5, -16 + Math.sin(t / 700 + d) * 0.5])
  const dessinerBras = (d: number) => { const [x, y] = main(d); ligne(c, d * 6.5, -27, x, y, 4.6, manche); rond(c, x, y, 2.6, 2.6, peau) }
  dessinerBras(-1)
  if (robe) poly(c, assis ? [[-6, -26], [6, -26], [11, -10], [-9, -10]] : [[-6, -26], [6, -26], [10, -7], [-10, -7]], haut)
  c.fillStyle = haut
  c.beginPath()
  c.roundRect(-7.5, -31, 15, robe ? 13 : 18, 5.5)
  c.fill()
  if (!robe) { c.fillStyle = nuance(haut, 0.92); c.fillRect(-7.5, -15.5, 15, 2) }
  if (act === 'lire' || act === 'recettes' || act === 'manuel') { c.fillStyle = ACTIONS[act].emoji === '📘' ? '#4a78b8' : '#b8503f'; c.fillRect(6, -29, 9, 8) }
  if (act === 'guitare') { ligne(c, 2, -21, 15, -29, 2.6, '#6e4526'); rond(c, 1, -20, 6, 5, '#d08b3e') }
  dessinerBras(1)
  c.translate(0, -39.5)
  if (danse) c.rotate(Math.sin(t / 190) * 0.12)
  tete(c, p.look, p.age, { dos, content: h, dort: act === 'sieste', clin: Math.floor(t / 140 + i * 9) % 30 === 0 || act === 'bisou' || act === 'calin' })
  c.restore()
}

/** Ce que fait quelqu'un, en un dessin. */
export function emojiDe(s: Etat, i: number): string | null {
  const p = s.gens[i]
  const a = p?.act
  if (!p) return null
  if (a?.ph === 'attend') return '❓'
  if (a && a.a !== 'marcher' && a.a !== 'sortir') return a.v !== undefined ? GESTES[a.a].emoji : ACTIONS[a.a].emoji
  const bas = p.b.findIndex((v) => v < 18)
  return bas >= 0 ? ['🍽️', '🥱', '🫧', '🚽', '😶', '💭'][bas] : null
}
export const couleurHumeur = (h: number) => (h >= 70 ? '#3fae6a' : h >= 50 ? '#9cc24a' : h >= 32 ? '#eda53a' : '#dd5148')

function bulle(c: Ctx, s: Etat, i: number, k: Pose3, moi: number, t: number) {
  const p = s.gens[i]!
  const [x, y0] = versEcran(k.x, k.y, k.z)
  const y = y0 - (k.pose === 'couche' ? 34 : k.pose === 'eau' ? 50 : k.pose === 'assis' ? 48 : 60) * grandeur(p.age) - 8 + Math.sin(t / 500 + i) * 1.2
  const e = emojiDe(s, i)
  const h = couleurHumeur(humeur(s, i))
  if (e) {
    rond(c, x, y - 6, 11.5, 11.5, h)
    rond(c, x, y - 6, 9.6, 9.6, '#ffffff')
    c.font = '12px system-ui'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#000'
    c.fillText(e, x, y - 5.4)
    const a = p.act
    if (a?.ph === 'fait' && a.f !== undefined && a.r !== undefined) {
      c.strokeStyle = '#2d3140'; c.lineWidth = 1.9; c.beginPath(); c.arc(x, y - 6, 10.6, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * a.f) / Math.max(1, a.f + a.r)); c.stroke()
    }
  } else if (i === moi) rond(c, x, y + 2, 4, 4, h)
}

/* ---------- Toute la scène ---------- */
export type Zone = { cible: Cible; /** Contour à l'écran de chaque boîte, en points de la scène. */ x: number; y: number; l: number; h: number; formes?: [number, number][][] }
const contour = (b: { x: number; y: number; z: number; l: number; p: number; h: number }): [number, number][] => [
  versEcran(b.x, b.y, b.z + b.h), versEcran(b.x + b.l, b.y, b.z + b.h), versEcran(b.x + b.l, b.y, b.z), versEcran(b.x + b.l, b.y + b.p, b.z), versEcran(b.x, b.y + b.p, b.z), versEcran(b.x, b.y + b.p, b.z + b.h),
]
const dedansPoly = (f: [number, number][], x: number, y: number) => {
  let ok = false
  for (let i = 0, j = f.length - 1; i < f.length; j = i++) if (f[i][1] > y !== f[j][1] > y && x < ((f[j][0] - f[i][0]) * (y - f[i][1])) / (f[j][1] - f[i][1]) + f[i][0]) ok = !ok
  return ok
}
/** Ce qui est sous ce point de la scène : une personne d'abord, sinon le meuble le plus proche de nous. */
export function viser(s: Etat, x: number, y: number, t: number, meublesSeuls = false): Cible | null {
  if (!meublesSeuls) for (let i = 0; i < s.gens.length; i++) {
    const p = s.gens[i]
    if (!p || p.ou !== 'maison') continue
    const k = placer(s, i, t)
    const [px, py] = versEcran(k.x, k.y, k.z)
    const g = grandeur(p.age)
    if (Math.abs(x - px) < 13 * g && y < py + 3 && y > py - (k.pose === 'couche' ? 26 : 70) * g) return { type: 'gens', i }
  }
  let bon: { i: number; d: number } | null = null
  for (const o of s.objets) {
    const [cx, cy] = centre(o)
    const d = cx + cy - (MEUBLE[o.id].plat ? 100 : 0)
    if ((!bon || d > bon.d) && boitesDe(o).some((b) => dedansPoly(contour(b), x, y))) bon = { i: o.i, d }
  }
  return bon && { type: 'objet', i: bon.i }
}

export function peindre(c: Ctx, s: Etat, t: number, o: { moi: number; choisi?: Cible | null; fantome?: Fantome | null; grille?: boolean }) {
  const saison = saisonDe(s.minute)
  // Terrain et sols
  const [vert, vert2] = HERBE[saison]
  boite(c, -0.3, -0.3, -0.35, L + 0.6, L + 0.6, 0.35, '#a37b55')
  poly(c, [versEcran(-0.3, -0.3), versEcran(L + 0.3, -0.3), versEcran(L + 0.3, L + 0.3), versEcran(-0.3, L + 0.3)], vert)
  for (let k = 0; k < CASES; k++) {
    const x = xDe(k), y = yDe(k)
    const v = s.maison.sols[k]
    const pair = (x + y) % 2 === 0
    if (v === '.' && pair) continue
    const sol = SOLS[v]
    poly(c, [versEcran(x, y), versEcran(x + 1.01, y), versEcran(x + 1.01, y + 1.01), versEcran(x, y + 1.01)], v === '.' ? vert2 : pair ? sol.c : sol.d)
    if (v === 'a' || v === 'd') { const [x0, y0] = versEcran(x, y + 0.5), [x1, y1] = versEcran(x + 1, y + 0.5); ligne(c, x0, y0, x1, y1, 0.6, '#00000018') }
  }
  if (o.grille) {
    c.strokeStyle = '#ffffff66'; c.lineWidth = 0.7; c.beginPath()
    for (let k = 0; k <= L; k++) { c.moveTo(...versEcran(k, 0)); c.lineTo(...versEcran(k, L)); c.moveTo(...versEcran(0, k)); c.lineTo(...versEcran(L, k)) }
    c.stroke()
  }
  // Tapis et flaques, à plat
  for (const m of s.objets) if (MEUBLE[m.id].plat) dessinerMeuble(c, m, saison)

  // Tout ce qui a du volume
  const poses = s.gens.map((p, i) => (p && p.ou === 'maison' ? placer(s, i, t) : null))
  const volumes: Volume[] = [...murs(s.maison)]
  const occupes = new Set(s.gens.flatMap((p) => (p?.act?.ph === 'fait' && p.act.p !== undefined ? [p.act.s] : [])))
  for (const m of s.objets) {
    const d = MEUBLE[m.id]
    if (d.plat) continue
    if (occupes.has(m.i)) for (const b of boitesDe(m, saison)) volumes.push({ x0: b.x, y0: b.y, z0: b.z, x1: b.x + b.l, y1: b.y + b.p, z1: b.z + b.h, dessiner: (q) => boite(q, b.x, b.y, b.z, b.l, b.p, b.h, b.c) })
    else {
      const [l, p] = taille(d, m.r)
      volumes.push({ x0: xDe(m.c), y0: yDe(m.c), z0: 0, x1: xDe(m.c) + l, y1: yDe(m.c) + p, z1: 2, dessiner: (q) => dessinerMeuble(q, m, saison) })
    }
  }
  poses.forEach((k, i) => {
    if (!k) return
    const r = k.pose === 'couche' && k.z ? 0.3 : 0.16
    volumes.push({ x0: k.x - r, y0: k.y - r, z0: k.z ? k.z + 0.02 : 0, x1: k.x + r, y1: k.y + r, z1: k.z + 1.4, dessiner: (q) => personnage(q, s, i, k, t) })
  })
  for (const v of ordonner(volumes)) v.dessiner(c)

  // Pannes et gamelle vide
  c.font = '15px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'
  for (const m of s.objets) {
    const e = m.panne ? '⚠️' : m.id === 'potager' && (m.pousse ?? 0) >= 100 ? '🥕' : (m.faim ?? 0) >= 2 ? '🥣' : null
    if (e) { const [cx, cy] = centre(m); const [x, y] = versEcran(cx, cy, 1.3); c.fillStyle = '#000'; c.fillText(e, x, y + Math.sin(t / 300) * 2) }
  }
  if (o.choisi?.type === 'objet') { const m = s.objets.find((x) => x.i === (o.choisi as { i: number }).i); if (m) cadre(c, xDe(m.c), yDe(m.c), ...taille(MEUBLE[m.id], m.r), '#ffffff') }

  nuit(c, s)
  poses.forEach((k, i) => { if (k) bulle(c, s, i, k, o.moi, t) })
  if (o.fantome) fantome(c, s, o.fantome, poses.flatMap((k) => (k ? [Math.floor(k.y) * L + Math.floor(k.x)] : [])))
}
function cadre(c: Ctx, x: number, y: number, l: number, p: number, couleur: string) {
  c.strokeStyle = couleur; c.lineWidth = 2; c.beginPath()
  c.moveTo(...versEcran(x, y)); c.lineTo(...versEcran(x + l, y)); c.lineTo(...versEcran(x + l, y + p)); c.lineTo(...versEcran(x, y + p)); c.closePath(); c.stroke()
}
const ordreBoites = new Map<string, number[]>()
/** Un meuble seul, à sa place sur le terrain. */
export function dessinerMeuble(c: Ctx, m: Objet, saison = 0) {
  const l = boitesDe(m, saison)
  const cle = `${m.id}${m.r}${l.length}`
  let ordre = ordreBoites.get(cle)
  if (!ordre) {
    ordre = ordonner(l.map((b, i) => ({ x0: b.x, y0: b.y, z0: b.z, x1: b.x + b.l, y1: b.y + b.p, z1: b.z + b.h, i }))).map((x) => x.i)
    ordreBoites.set(cle, ordre)
  }
  for (const i of ordre) { const b = l[i]; boite(c, b.x, b.y, b.z, b.l, b.p, b.h, b.c) }
}
/** Obscurité entre 0 et 1 selon l'heure. */
export const obscurite = (h: number) => (h < 5 ? 1 : h < 7.5 ? 1 - (h - 5) / 2.5 : h < 18.5 ? 0 : h < 21.5 ? (h - 18.5) / 3 : 1)
function nuit(c: Ctx, s: Etat) {
  const n = obscurite(heureDe(s.minute))
  if (!n) return
  c.save()
  c.globalCompositeOperation = 'multiply'
  c.fillStyle = `rgba(74,84,168,${0.62 * n})`
  c.fillRect(-L * 32 - 200, -400, L * 64 + 400, L * 32 + 800)
  c.globalCompositeOperation = 'soft-light'
  if (s.courant) for (const o of s.objets) if (MEUBLE[o.id].lumiere || (o.id === 'tele' && s.gens.some((p) => p?.act?.ph === 'fait' && p.act.o === o.i))) {
    const [cx, cy] = centre(o)
    const [x, y] = versEcran(cx, cy, 0.8)
    const g = c.createRadialGradient(x, y, 4, x, y, 130)
    const teinte = o.id === 'tele' ? '150,190,255' : '255,214,130'
    g.addColorStop(0, `rgba(${teinte},${n})`); g.addColorStop(1, `rgba(${teinte},0)`)
    c.fillStyle = g
    c.fillRect(x - 130, y - 130, 260, 260)
  }
  c.restore()
}
function fantome(c: Ctx, s: Etat, f: Fantome, gens: number[]) {
  if (f.type === 'meuble') {
    const non = gene(s.maison, s.objets, gens, f.id, f.c, f.r, f.sauf)
    const [l, p] = taille(MEUBLE[f.id], f.r)
    const x = xDe(f.c), y = yDe(f.c)
    poly(c, [versEcran(x, y), versEcran(x + l, y), versEcran(x + l, y + p), versEcran(x, y + p)], non ? '#e0483e88' : '#3fae6a88')
    c.globalAlpha = 0.85
    dessinerMeuble(c, { i: 0, id: f.id, c: f.c, r: f.r, t: f.t })
    c.globalAlpha = 1
    cadre(c, x, y, l, p, non ? '#e0483e' : '#ffffff')
  } else if (f.type === 'zone') {
    const [x0, x1] = [xDe(f.a), xDe(f.b)].sort((a, b) => a - b), [y0, y1] = [yDe(f.a), yDe(f.b)].sort((a, b) => a - b)
    poly(c, [versEcran(x0, y0), versEcran(x1 + 1, y0), versEcran(x1 + 1, y1 + 1), versEcran(x0, y1 + 1)], '#6d5efc55')
    cadre(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1, '#ffffff')
  }
}
/** Le bord de case le plus proche d'un point du terrain. */
export function bordProche(x: number, y: number): [Cote, number] | null {
  if (x < -0.3 || y < -0.3 || x > L + 0.3 || y > L + 0.3) return null
  const dx = Math.abs(x - Math.round(x)), dy = Math.abs(y - Math.round(y))
  const borne = (v: number, m: number) => Math.min(m, Math.max(0, v))
  return dx < dy ? ['o', borne(Math.floor(y), L - 1) * (L + 1) + borne(Math.round(x), L)] : ['n', borne(Math.round(y), L) * L + borne(Math.floor(x), L - 1)]
}
export const dateDe = (m: number) => ({ jour: jourDe(m), heure: `${String(Math.floor(heureDe(m))).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` })
export type { Personne }
