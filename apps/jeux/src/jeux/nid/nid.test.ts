import { describe, expect, it } from 'vitest'
import type { Role } from '../../noyau/types'
import { ACTIONS, BESOINS, CATEGORIES, ENVIES, GESTES, MEUBLE, MEUBLES, PISTES, TRAIT } from './catalogue'
import { agir, creer, etape, humeur, JOUR, PAS_MS, presence, refusEnfant, tic, vitesse, type Action, type Etat } from './logique'
import { abords, CASES, chemin, empreinte, interieur, L, occupees, SORTIE } from './maison'

const LOOK = [0, 0, 0, 0, 0, 0, 0, 0]
/** Une partie qu'on fait avancer pas à pas. */
function partie(la: [boolean, boolean] = [true, true]) {
  const p = {
    s: presence(creer(0, 42), la, 0), t: 0,
    fait(a: Action, r: Role = 0) { p.s = agir(p.s, a, r, p.t); return p },
    passe(minutes: number) { const fin = p.s.minute + minutes; let g = 0; while (p.s.minute < fin && g++ < 2e5) { p.t += PAS_MS; p.s = tic(p.s, p.t) } return p },
  }
  p.fait({ type: 'perso', nom: 'Miel', look: LOOK, traits: ['zen', 'tendre'] })
  p.fait({ type: 'perso', nom: 'Prune', look: LOOK, traits: ['artiste', 'curieux'] }, 1)
  return p
}
const vite = (p: ReturnType<typeof partie>) => p.fait({ type: 'vitesse', v: 3 }).fait({ type: 'vitesse', v: 3 }, 1)

describe('catalogue du nid', () => {
  it('se tient : actions, envies et métiers existent, les places sont dans les meubles', () => {
    for (const m of MEUBLES) {
      for (const a of m.actions) expect(ACTIONS[a], `${m.id} ${a}`).toBeDefined()
      expect(CATEGORIES).toContain(m.cat)
      expect(m.prix).toBeGreaterThan(0)
      for (const [x, y] of m.places ?? []) expect(x > 0 && x < m.l && y > 0 && y < m.p, m.id).toBe(true)
      for (const [x, y, , l, p] of m.boites) expect(x >= 0 && y >= 0 && x + l <= m.l + 0.01 && y + p <= m.p + 0.01, m.id).toBe(true)
    }
    for (const a of Object.keys(ACTIONS)) expect(['eponger', 'reparer', ...MEUBLES.flatMap((m) => m.actions)], a).toContain(a)
    for (const e of ENVIES) { const [k, v] = e.quoi.split(':'); if (v) expect(k === 'geste' ? GESTES[v] : ACTIONS[v], e.id).toBeDefined() }
    expect(PISTES.every((p) => p.postes.length === 6)).toBe(true)
    expect(BESOINS).toHaveLength(6)
    expect(Object.keys(TRAIT).length).toBeGreaterThan(8)
  })
  it('la maison de départ est fermée et tout y est accessible', () => {
    const s = creer(0, 1)
    const pris = occupees(s.objets)
    expect(interieur(s.maison).filter(Boolean).length).toBe(48 + 16 + 16)
    expect(new Set(s.objets.flatMap((o) => (MEUBLE[o.id].plat ? [] : empreinte(MEUBLE[o.id], o.c, o.r)!))).size).toBe(pris.size)
    for (const o of s.objets) if (MEUBLE[o.id].actions.length) expect(chemin(s.maison, pris, SORTIE, abords(s.maison, pris, o)[1]), o.id).not.toBeNull()
  })
})

describe('vivre', () => {
  it('faire une action : on marche, on s’installe, le besoin remonte', () => {
    const p = partie()
    p.s.gens[0]!.b = [60, 20, 80, 80, 80, 80]
    p.fait({ type: 'faire', a: 'dormir', o: p.s.objets.find((o) => o.id === 'litdouble')!.i })
    p.passe(120)
    expect(p.s.gens[0]!.act?.a).toBe('dormir')
    expect(p.s.gens[0]!.b[1]).toBeGreaterThan(35)
    p.passe(400)
    expect(p.s.gens[0]!.b[1]).toBeGreaterThan(80)
  })
  it('cuisiner puis manger à deux', () => {
    const p = partie()
    p.s.gens.forEach((g) => { g!.b = [40, 90, 90, 90, 90, 50] })
    p.fait({ type: 'faire', a: 'cuisiner', o: p.s.objets.find((o) => o.id === 'cuisiniere')!.i })
    p.passe(60)
    const table = p.s.objets.find((o) => o.plat)!
    expect(table.id).toBe('table')
    p.fait({ type: 'faire', a: 'manger', o: table.i }, 1).passe(45)
    expect(p.s.gens.every((g) => g!.b[0] > 60)).toBe(true)
  })
  it('un geste se demande : l’autre accepte, refuse, ou n’a pas le temps', () => {
    const p = partie()
    p.fait({ type: 'faire', a: 'calin', v: 1 }).passe(40)
    expect(p.s.demande).toMatchObject({ de: 0, v: 1, a: 'calin' })
    const amour = p.s.rel.amour
    p.fait({ type: 'repondre', oui: true }, 0) // on ne répond pas à sa propre demande
    expect(p.s.demande).not.toBeNull()
    p.fait({ type: 'repondre', oui: true }, 1).passe(15)
    expect(p.s.rel.amour).toBeGreaterThan(amour + 3)
    p.fait({ type: 'faire', a: 'calin', v: 1 }).passe(20)
    p.fait({ type: 'repondre', oui: false }, 1)
    expect(p.s.gens[0]!.act).toBeNull()
    p.fait({ type: 'faire', a: 'calin', v: 1 }).passe(20)
    expect(p.s.demande).not.toBeNull()
    p.passe(60)
    expect(p.s.demande).toBeNull()
  })
  it('travailler rapporte, et une promotion devient un souvenir', () => {
    const p = partie()
    p.fait({ type: 'metier', p: 'labo' })
    p.s.gens[0]!.metier!.perf = 99
    p.s.gens[0]!.xp[2] = 500
    p.passe(100)
    expect(p.s.gens[0]!.ou).toBe('ailleurs')
    expect(p.fait({ type: 'marcher', c: 5 }).s.gens[0]!.act).toBeNull()
    p.passe(420)
    expect(p.s.gens[0]).toMatchObject({ ou: 'maison', metier: { n: 1 } })
    expect(p.s.argent).toBeGreaterThan(1500 + 95)
    expect(p.s.album.some((a) => a.x.includes('Promotion'))).toBe(true)
  })
  it('construire : pièce, porte, meuble, refus et prix', () => {
    const p = partie()
    p.fait({ type: 'chantier', oui: true })
    expect(vitesse(p.s)).toBe(0)
    const c = (x: number, y: number) => y * L + x
    p.fait({ type: 'piece', a: c(0, 0), b: c(1, 1) })
    expect(p.s.argent).toBe(1500 - 8 * 8)
    expect(interieur(p.s.maison)[0]).toBe(true)
    p.fait({ type: 'bord', k: 'n', i: 2 * L, v: 'P' }).fait({ type: 'meubler', id: 'plante', c: 0, r: 0 })
    expect(p.s.argent).toBe(1500 - 64 - 40 - 45)
    const n = p.s.objets.length
    p.fait({ type: 'meubler', id: 'plante', c: 0, r: 0 }).fait({ type: 'meubler', id: 'litdouble', c: c(13, 13), r: 0 }).fait({ type: 'meubler', id: 'plante', c: SORTIE, r: 0 })
    expect(p.s.objets).toHaveLength(n)
    p.fait({ type: 'piece', a: c(9, 2), b: c(9, 3) }) // couperait le lit en deux
    expect(p.s.infos.at(-1)!.x).toContain('meuble')
    p.fait({ type: 'vendre', o: p.s.objets.at(-1)!.i })
    expect(p.s.objets).toHaveLength(n - 1)
  })
  it('actions mal formées : rien ne change', () => {
    const p = partie()
    for (const a of [{ type: 'x' }, {}, { type: 'faire' }, { type: 'faire', a: 'constructor', v: 1 }, { type: 'faire', a: 'dormir', o: 999 }, { type: 'marcher', c: CASES }, { type: 'marcher' }, { type: 'meubler', id: '__proto__', c: 1, r: 0 }, { type: 'meubler', id: 'flaque', c: 1, r: 0 }, { type: 'meubler', id: 'plante', c: 1, r: 7 },
      { type: 'bord', k: 'z', i: 0, v: '#' }, { type: 'bord', k: 'n', i: -1, v: '#' }, { type: 'bord', k: 'n', i: 1, v: '##' }, { type: 'sol', a: 0, b: 1, v: 'zz' }, { type: 'metier', p: 'toString' }, { type: 'vitesse', v: 9 }, { type: 'annuler', i: 4 }, { type: 'vendre', o: -1 }, { type: 'perso', nom: '', look: LOOK, traits: ['zen', 'tendre'] },
      { type: 'perso', nom: 'A', look: [9, 9, 9, 9, 9, 9, 9, 9], traits: ['zen', 'tendre'] }, { type: 'enfant', nom: 'A', look: [1] }, { type: 'repondre', oui: true }, { type: 'metier', p: 'retraite' }])
      expect(agir(p.s, a as Action, 0, p.t), JSON.stringify(a)).toBe(p.s)
  })
})

describe('une vie entière', () => {
  it('seul avec l’autre en autonomie : l’absent se débrouille', () => {
    const p = partie([false, true])
    p.fait({ type: 'vitesse', v: 3 }, 1)
    let bas = 0
    for (let j = 0; j < 10; j++) for (let h = 0; h < 24; h++) { p.passe(60); if (humeur(p.s, 0) < 30) bas++ }
    expect(bas).toBeLessThan(24)
    expect(p.s.infos.every((i) => !i.x.includes('Trop tard pour Miel'))).toBe(true)
  })
  it('des années passent : âges, enfants, départ du nid, album, et un état toujours valide et léger', () => {
    const p = vite(partie())
    for (const r of [0, 1] as const) p.fait({ type: 'metier', p: r ? 'art' : 'labo' }, r)
    p.s.rel = { ami: 90, amour: 90, st: 1 }
    p.s.argent = 5000
    p.fait({ type: 'meubler', id: 'lit', c: 2 * L + 0, r: 0, t: 1 })
    expect(refusEnfant(p.s)).toBeNull()
    p.fait({ type: 'enfant', nom: 'Pomme', look: LOOK }).fait({ type: 'repondre', oui: true }, 1)
    expect(p.s.gens[2]).toMatchObject({ nom: 'Pomme', age: 5 })
    p.s = presence(p.s, [false, true], p.t) // l'un des deux n'est plus là
    p.fait({ type: 'vitesse', v: 3 }, 1)
    const poids = () => JSON.stringify(p.s).length
    for (let j = 0; j < 14 * 7; j++) {
      p.passe(JOUR)
      if (p.s.facture) p.fait({ type: 'payer' }, 1)
      for (const g of p.s.gens) if (g) {
        expect(g.b.every((v) => v >= 0 && v <= 100)).toBe(true)
        expect(g.pos >= 0 && g.pos < CASES).toBe(true)
      }
      expect(Number.isFinite(p.s.argent) && p.s.argent >= 0).toBe(true)
    }
    expect(p.s.gens[0]!.age).toBe(22 + 14)
    expect(etape(p.s.gens[0]!.age)).toBe('Adulte')
    expect(p.s.partis).toEqual(['Pomme'])
    expect(p.s.album.map((a) => a.x).join()).toContain('quitte le nid')
    expect(p.s.gens[1]!.metier!.n + p.s.gens[0]!.metier!.n).toBeGreaterThan(0)
    expect(poids()).toBeLessThan(30_000)
    // Et le tout se reprend après sauvegarde.
    const r = creer(0, 7, JSON.parse(JSON.stringify(p.s))) as Etat
    expect(r.lignee[0]).toEqual({ s: p.s.sid, n: p.s.n })
    expect([r.minute, r.argent, r.nalbum]).toEqual([p.s.minute, p.s.argent, p.s.nalbum])
  })
})
