/**
 * Vérifie qu'un niveau peut être fini, en jouant vraiment avec le moteur (tests seulement, pas dans l'appli).
 * On explore les situations « au repos » des deux personnages ; à chaque étape un seul bouge.
 */
import { appuyees, dansSortie, lireNiveau, memePortail, naitre, pas, RIEN, viser, type Entree, type Monde, type Niveau, type Perso, type Point, type Portail, type Portails } from './moteur'

export type Coup = { qui: 0 | 1; texte: string; seq?: [Partial<Entree>, number][]; tir?: Point; tenir?: [boolean, boolean] }
type Noeud = { p: [Perso, Perso]; tenir: [boolean, boolean]; portails: Portails; via: Coup | null; pere: Noeud | null; cout: number }

const cle = (n: Noeud) =>
  n.p.map((p) => `${Math.round(p.x * 2)},${Math.round(p.y * 2)}`).join('|') + `|${n.tenir}|` + n.portails.map((q) => (q ? `${q.x},${q.y},${q.nx},${q.ny}` : '-')).join('|')

const D = { gauche: { gauche: true }, droite: { droite: true } } as const

function sequences(fil: boolean): { texte: string; seq: [Partial<Entree>, number][] }[] {
  const l: { texte: string; seq: [Partial<Entree>, number][] }[] = []
  for (const d of ['gauche', 'droite'] as const) {
    const o = d === 'gauche' ? 'droite' : 'gauche'
    for (const n of [6, 14, 30, 70]) l.push({ texte: `court ${d} ${n}`, seq: [[D[d], n]] })
    for (const n of [12, 24, 50]) l.push({ texte: `saute ${d} ${n}`, seq: [[{ ...D[d], haut: true }, n]] })
    l.push({ texte: `saute puis ${d}`, seq: [[{ haut: true }, 14], [D[d], 24]] })
    l.push({ texte: `élan + saut ${d}`, seq: [[D[d], 12], [{ ...D[d], haut: true }, 45]] })
    if (fil) {
      l.push({ texte: `saute ${d} et grimpe`, seq: [[{ ...D[d], haut: true }, 170]] })
      l.push({ texte: `élan ${d} et grimpe`, seq: [[D[d], 12], [{ ...D[d], haut: true }, 170]] })
      l.push({ texte: `balance ${o} puis ${d}`, seq: [[D[o], 35], [D[d], 80]] })
      l.push({ texte: `descend ${d}, revient`, seq: [[D[d], 20], [D[o], 40]] })
    }
  }
  l.push({ texte: 'saute sur place', seq: [[{ haut: true }, 20]] })
  l.push({ texte: 'attend', seq: [[{}, 10]] })
  return l
}

export function jouer(m: Monde, n: Noeud, c: Coup, fil: boolean, tenirAutre = n.tenir[1 - c.qui]): [Perso, Perso] | null {
  const p: [Perso, Perso] = [{ ...n.p[0] }, { ...n.p[1] }]
  const autre = 1 - c.qui
  const un = (e: Partial<Entree>) => {
    const on = appuyees(m, p)
    const entree = { ...RIEN, ...e }
    pas(p[c.qui], entree, { m, on, portails: n.portails, autre: fil ? p[autre] : null, fil })
    pas(p[autre], { ...RIEN, tenir: tenirAutre }, { m, on: appuyees(m, p), portails: n.portails, autre: fil ? { ...p[c.qui] } : null, fil })
    return !p[0].mort && !p[1].mort
  }
  for (const [e, k] of c.seq ?? []) for (let i = 0; i < k; i++) if (!un(e)) return null
  // Laisser retomber jusqu'au repos.
  let calme = 0
  for (let i = 0; i < 240; i++) {
    if (!un({})) return null
    calme = p.every((q) => q.sol && Math.abs(q.vx) < 0.05) ? calme + 1 : 0
    if (calme > 4) return p
  }
  return null
}

export function resoudre(niveau: Niveau, o: { fil: boolean; portails?: boolean; max?: number; seul?: 0 | 1 }): { coups: Coup[]; explores: number } | null {
  const m = lireNiveau(niveau)
  const debut: Noeud = { p: [naitre(m.departs[0]), naitre(m.departs[1])], tenir: [false, false], portails: [null, null], via: null, pere: null, cout: 0 }
  const pose = jouer(m, debut, { qui: 0, texte: '' }, o.fil)
  if (!pose) return null
  debut.p = pose
  const vus = new Set([cle(debut)])
  // Meilleur d'abord : peu de coups, et près de la sortie.
  const but = m.sorties[0]
  const files: Noeud[][] = []
  const ranger = (n: Noeud) => {
    const loin = n.p.reduce((t, p, i) => t + (o.seul === undefined || o.seul === i ? Math.hypot(p.x - but.x, p.y - but.y) : 0), 0)
    const f = Math.round(n.cout * 2 + loin * 0.5)
    ;(files[f] ??= []).push(n)
  }
  ranger(debut)
  let explores = 0
  const seqs = sequences(o.fil)
  const max = o.max ?? 4000
  for (;;) {
    const n = files.find((f) => f?.length)?.shift()
    if (!n || explores >= max) return null
    explores++
    const fini = o.seul === undefined ? n.p.every((p) => dansSortie(m, p)) : dansSortie(m, n.p[o.seul])
    if (fini) {
      const coups: Coup[] = []
      for (let k: Noeud | null = n; k?.via; k = k.pere) coups.unshift({ ...k.via, tenir: k.tenir })
      return { coups, explores }
    }
    const ajouter = (s: Noeud) => {
      const k = cle(s)
      if (vus.has(k)) return
      vus.add(k)
      ranger(s)
    }
    for (const qui of [0, 1] as const) {
      if (o.seul !== undefined && qui !== o.seul) continue
      if (o.portails) for (const [r, vise] of cibles(m, n, qui)) {
        const portails: Portails = [...n.portails]
        portails[qui] = r
        ajouter({ ...n, portails, via: { qui, texte: `portail ${r.x},${r.y} face ${r.nx},${r.ny}`, tir: vise }, pere: n, cout: n.cout + 1 })
      }
      for (const s of seqs)
        for (const tient of o.fil && o.seul === undefined ? [false, true] : [false]) {
          const p = jouer(m, n, { qui, texte: s.texte, seq: s.seq }, o.fil, tient)
          if (!p) continue
          const tenir: [boolean, boolean] = [false, false]
          tenir[1 - qui] = tient
          ajouter({ p, tenir, portails: n.portails, via: { qui, texte: s.texte + (tient ? ' (l’autre tient)' : ''), seq: s.seq }, pere: n, cout: n.cout + 1 })
        }
    }
  }
}

/** Faces blanches visibles depuis la position de `qui`, une sur deux le long d'un même mur pour rester rapide. */
function cibles(m: Monde, n: Noeud, qui: 0 | 1): [Portail, Point][] {
  const on = appuyees(m, n.p)
  const de = { x: n.p[qui].x, y: n.p[qui].y }
  const l: [Portail, Point][] = []
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.l; x++) if (m.cases[y][x] === '=')
    for (const [nx, ny] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const vise = { x: x + 0.5 + nx * 0.5, y: y + 0.5 + ny * 0.5 }
      if ((vise.x - de.x) * nx + (vise.y - de.y) * ny >= 0) continue
      const r = viser(m, on, de, { x: vise.x - nx * 0.01, y: vise.y - ny * 0.01 })?.portail
      if (r && r.x === x && r.y === y && r.nx === nx && r.ny === ny && !memePortail(r, n.portails[0]) && !memePortail(r, n.portails[1])) l.push([r, vise])
    }
  return l
}
