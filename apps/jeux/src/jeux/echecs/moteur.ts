/**
 * Règles complètes des échecs, sans dépendance. Case 0 = a8, 63 = h1 (ordre d'affichage, blancs en bas).
 * Pièces : 1 pion, 2 cavalier, 3 fou, 4 tour, 5 dame, 6 roi ; positif = blanc, négatif = noir, 0 = vide.
 * Coup = nombre : départ | arrivée << 6 | promotion << 12.
 */
export type Position = {
  b: number[]
  /** 0 = aux blancs de jouer, 1 = aux noirs. */
  t: 0 | 1
  /** Droits de roque : 1 petit blanc, 2 grand blanc, 4 petit noir, 8 grand noir. */
  r: number
  /** Case de prise en passant, ou -1. */
  e: number
  /** Demi-coups depuis la dernière prise ou le dernier coup de pion. */
  d: number
  n: number
}
export type Coup = number

export const de = (c: Coup) => c & 63
export const vers = (c: Coup) => (c >> 6) & 63
export const promo = (c: Coup) => c >> 12
export const coup = (a: number, z: number, p = 0): Coup => a | (z << 6) | (p << 12)
export const nomCase = (i: number) => 'abcdefgh'[i & 7] + (8 - (i >> 3))

const LETTRES = ' pnbrqk'
export function lireFen(fen: string): Position {
  const [plan, t, r, e, d, n] = fen.split(' ')
  const b: number[] = []
  for (const c of plan) {
    if (c === '/') continue
    const v = LETTRES.indexOf(c.toLowerCase())
    if (/\d/.test(c)) b.push(...Array<number>(+c).fill(0))
    else b.push(c === c.toLowerCase() ? -v : v)
  }
  return {
    b, t: t === 'w' ? 0 : 1, r: ['K', 'Q', 'k', 'q'].reduce((s, c, i) => s + (r.includes(c) ? 1 << i : 0), 0),
    e: e === '-' ? -1 : 'abcdefgh'.indexOf(e[0]) + (8 - +e[1]) * 8, d: +(d ?? 0), n: +(n ?? 1),
  }
}
export const depart = () => lireFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')

/* Cases atteignables depuis chaque case, calculées une fois. */
const pas = (i: number, dx: number, dy: number) => {
  const x = (i & 7) + dx
  const y = (i >> 3) + dy
  return x < 0 || x > 7 || y < 0 || y > 7 ? -1 : y * 8 + x
}
const DROITES = [[0, -1], [0, 1], [-1, 0], [1, 0]]
const DIAGONALES = [[-1, -1], [1, -1], [-1, 1], [1, 1]]
const SAUTS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]
const cases = Array.from({ length: 64 }, (_, i) => i)
const proches = (l: number[][]) => cases.map((i) => l.map(([x, y]) => pas(i, x, y)).filter((v) => v >= 0))
const rayons = (l: number[][]) => cases.map((i) => l.map(([x, y]) => {
  const v: number[] = []
  for (let c = pas(i, x, y); c >= 0; c = pas(c, x, y)) v.push(c)
  return v
}))
const CAVALIER = proches(SAUTS)
const ROI = proches([...DROITES, ...DIAGONALES])
const TOUR = rayons(DROITES)
const FOU = rayons(DIAGONALES)

/** La case est-elle attaquée par ce camp ? */
export function attaquee(b: number[], c: number, par: 0 | 1): boolean {
  const s = par === 0 ? 1 : -1
  // Un pion blanc attaque vers le haut : il est donc une rangée plus bas.
  for (const dx of [-1, 1]) { const v = pas(c, dx, s); if (v >= 0 && b[v] === s) return true }
  for (const v of CAVALIER[c]) if (b[v] === 2 * s) return true
  for (const v of ROI[c]) if (b[v] === 6 * s) return true
  for (const l of TOUR[c]) for (const v of l) { const p = b[v]; if (p) { if (p === 4 * s || p === 5 * s) return true; break } }
  for (const l of FOU[c]) for (const v of l) { const p = b[v]; if (p) { if (p === 3 * s || p === 5 * s) return true; break } }
  return false
}
export const enEchec = (p: Position, qui: 0 | 1 = p.t) => attaquee(p.b, p.b.indexOf(qui === 0 ? 6 : -6), qui === 0 ? 1 : 0)

/** Coups possibles sans vérifier que le roi reste à l'abri. `prises` : seulement prises et promotions. */
export function pseudo(p: Position, prises = false): Coup[] {
  const { b, t } = p
  const s = t === 0 ? 1 : -1
  const l: Coup[] = []
  const pion = (a: number, z: number) => {
    if (z < 8 || z > 55) for (const q of [5, 4, 3, 2]) l.push(coup(a, z, q))
    else l.push(coup(a, z))
  }
  for (let i = 0; i < 64; i++) {
    const x = b[i] * s
    if (x <= 0) continue
    if (x === 1) {
      const un = i - 8 * s
      if (!b[un] && (!prises || un < 8 || un > 55)) {
        pion(i, un)
        if (!prises && i >> 3 === (t === 0 ? 6 : 1) && !b[un - 8 * s]) l.push(coup(i, un - 8 * s))
      }
      for (const dx of [-1, 1]) {
        const v = pas(i, dx, -s)
        if (v >= 0 && (b[v] * s < 0 || v === p.e)) pion(i, v)
      }
    } else if (x === 2 || x === 6) {
      for (const v of (x === 2 ? CAVALIER : ROI)[i]) if (prises ? b[v] * s < 0 : b[v] * s <= 0) l.push(coup(i, v))
    } else {
      for (const table of x === 3 ? [FOU] : x === 4 ? [TOUR] : [FOU, TOUR])
        for (const ligne of table[i]) for (const v of ligne) {
          if (b[v] * s > 0) break
          if (b[v] || !prises) l.push(coup(i, v))
          if (b[v]) break
        }
    }
  }
  if (!prises) {
    const k = t === 0 ? 60 : 4
    const droits = t === 0 ? p.r : p.r >> 2
    const lui = t === 0 ? 1 : 0
    if (droits & 3 && b[k] === 6 * s && !attaquee(b, k, lui)) {
      if (droits & 1 && b[k + 3] === 4 * s && !b[k + 1] && !b[k + 2] && !attaquee(b, k + 1, lui)) l.push(coup(k, k + 2))
      if (droits & 2 && b[k - 4] === 4 * s && !b[k - 1] && !b[k - 2] && !b[k - 3] && !attaquee(b, k - 1, lui)) l.push(coup(k, k - 2))
    }
  }
  return l
}

/** Droits de roque perdus quand on quitte ou prend une case. */
const PERD: Record<number, number> = { 60: 3, 63: 1, 56: 2, 4: 12, 7: 4, 0: 8 }
export function jouer(p: Position, c: Coup): Position {
  const a = de(c)
  const z = vers(c)
  const b = p.b.slice()
  const s = p.t === 0 ? 1 : -1
  const x = b[a]
  const pion = x === s
  const prise = b[z] !== 0
  b[z] = promo(c) ? promo(c) * s : x
  b[a] = 0
  if (pion && z === p.e) b[z + 8 * s] = 0
  if (x === 6 * s && Math.abs(z - a) === 2) {
    const [t0, t1] = z > a ? [z + 1, z - 1] : [z - 2, z + 1]
    b[t1] = b[t0]
    b[t0] = 0
  }
  return {
    b, t: p.t === 0 ? 1 : 0, r: p.r & ~((PERD[a] ?? 0) | (PERD[z] ?? 0)),
    e: pion && Math.abs(z - a) === 16 ? (a + z) / 2 : -1,
    d: pion || prise ? 0 : p.d + 1, n: p.n + p.t,
  }
}
export const legaux = (p: Position): Coup[] => pseudo(p).filter((c) => !enEchec(jouer(p, c), p.t))

/** Deux positions identiques au sens de la répétition. La prise en passant ne compte que si elle est jouable. */
export function cle(p: Position): string {
  const e = p.e >= 0 && legaux(p).some((c) => vers(c) === p.e && Math.abs(p.b[de(c)]) === 1) ? p.e : -1
  return `${p.b.map((x) => (x < 0 ? LETTRES[-x] : LETTRES[x].toUpperCase())).join('').replace(/ +/g, (v) => String(v.length) + '.')}${p.t}${p.r}/${e}`
}

export type Fin = { gagnant: 0 | 1 | null; raison: string }
/** Fin imposée par la position. `cles` : positions déjà vues, l'actuelle comprise. */
export function finDe(p: Position, cles: string[] = []): Fin | null {
  if (!legaux(p).length) return enEchec(p) ? { gagnant: p.t === 0 ? 1 : 0, raison: 'Échec et mat' } : { gagnant: null, raison: 'Pat : plus aucun coup possible' }
  if (!materielSuffisant(p.b)) return { gagnant: null, raison: 'Plus assez de pièces pour mater' }
  if (p.d >= 100) return { gagnant: null, raison: '50 coups sans prise ni coup de pion' }
  const ici = cles[cles.length - 1]
  if (ici && cles.filter((c) => c === ici).length >= 3) return { gagnant: null, raison: 'Même position trois fois' }
  return null
}
function materielSuffisant(b: number[]): boolean {
  const reste = b.flatMap((x, i) => (x && Math.abs(x) !== 6 ? [{ x: Math.abs(x), couleur: ((i & 7) + (i >> 3)) & 1 }] : []))
  if (reste.some((q) => q.x === 1 || q.x > 3)) return true
  if (reste.length <= 1) return false
  return !(reste.every((q) => q.x === 3) && new Set(reste.map((q) => q.couleur)).size === 1)
}
/** Ce camp a-t-il encore de quoi mater ? Sinon, sa victoire à la pendule devient une nulle. */
export const peutMater = (b: number[], qui: 0 | 1) => {
  const s = qui === 0 ? 1 : -1
  const l = b.filter((x) => x * s > 0).map(Math.abs)
  return l.some((x) => x === 1 || x === 4 || x === 5) || l.length > 2
}

/** Notation française : C cavalier, F fou, T tour, D dame, R roi. */
const FR = ['', '', 'C', 'F', 'T', 'D', 'R']
export function notation(p: Position, c: Coup): string {
  const a = de(c)
  const z = vers(c)
  const x = Math.abs(p.b[a])
  const q = jouer(p, c)
  const suite = enEchec(q) ? (legaux(q).length ? '+' : '#') : ''
  if (x === 6 && Math.abs(z - a) === 2) return (z > a ? 'O-O' : 'O-O-O') + suite
  const prise = p.b[z] !== 0 || (x === 1 && z === p.e)
  let origine = ''
  if (x === 1) origine = prise ? nomCase(a)[0] : ''
  else {
    const autres = legaux(p).filter((m) => vers(m) === z && de(m) !== a && p.b[de(m)] === p.b[a]).map(de)
    if (autres.length) origine = !autres.some((m) => (m & 7) === (a & 7)) ? nomCase(a)[0] : !autres.some((m) => m >> 3 === a >> 3) ? nomCase(a)[1] : nomCase(a)
  }
  return FR[x] + origine + (prise ? 'x' : '') + nomCase(z) + (promo(c) ? `=${FR[promo(c)]}` : '') + suite
}
