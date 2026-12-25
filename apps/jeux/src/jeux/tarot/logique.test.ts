import { describe, expect, it } from 'vitest'
import { EXCUSE, PETIT, VINGT_ET_UN, roi, valeur } from './cartes'
import { sensees, type Table } from './ordi'
import { agir, creer, passage, passer, pointsCamps, vuePour, type Etat } from './partie'
import { tirer } from './personnages'
import { compter, jouables } from './regles'
import { auHasard } from './table'

const A = (n: number) => 55 + n
const pose = (...l: [number, number][]) => l.map(([j, c]) => ({ j, c }))
/** Table à 4, le joueur 0 prend. */
const table = (tombees: number[] = []): Table => ({ n: 4, attaque: [true, false, false, false], preneur: 0, tombees: Uint8Array.from({ length: 78 }, (_, c) => +tombees.includes(c)), vides: new Uint8Array(20) })
const choix = (j: number, main: number[], pli: { j: number; c: number }[], t = table()) => sensees(j, main, jouables(main, pli), pli, t, (k) => t.attaque[k] === t.attaque[j])

describe('l’ordinateur ne fait pas de coup absurde', () => {
  it('ne coupe pas du 21 quand un petit atout suffit', () => {
    expect(choix(0, [20, 21, 22, 23, A(6), VINGT_ET_UN], pose([1, 3], [2, 8], [3, 5]))).toEqual([A(6)])
  })
  it('met le Petit à l’abri quand il parle en dernier', () => {
    expect(choix(0, [20, 21, 22, 23, PETIT, A(12)], pose([1, 3], [2, 8], [3, 5]))).toContain(PETIT)
  })
  it('ne lâche pas le Petit sous un atout adverse', () => {
    expect(choix(0, [20, 21, 22, PETIT, A(3)], pose([1, 3], [2, A(15)]))).toEqual([A(3)])
  })
  it('ne donne ni roi ni dame à un pli perdu', () => {
    expect(choix(1, [roi(0), 12, 2, 20, 21], pose([0, A(9)], [2, 5], [3, 6]), table())).not.toContain(12)
  })
  it('sauve l’Excuse avant le dernier pli', () => {
    expect(choix(0, [EXCUSE, 20], pose([1, 25], [2, 26]))).toEqual([EXCUSE])
  })
})

describe('personnages', () => {
  it('tous différents, et jamais le prénom du joueur', () => {
    for (let g = 1; g < 200; g++) {
      const l = tirer(4, ' hugo ', g)
      expect(new Set(l.map((x) => x.nom)).size).toBe(4)
      expect(new Set(l.map((x) => x.photo)).size).toBe(4)
      expect(l.some((x) => x.nom === 'Hugo')).toBe(false)
    }
  })
})

describe('points de chaque camp', () => {
  it('rejoignent les comptes de fin de donne, sans dévoiler le partenaire', () => {
    let secrets = 0
    for (const n of [3, 4, 5] as const)
      for (let g = 1; g < 60; g++) {
        let e: Etat = creer(n, 1, g)
        for (let i = 0; i < 400 && e.phase !== 'compte'; i++) {
          const t = passage(e)
          if (t) { e = passer(e, t.p); continue }
          const v = vuePour(e, e.tour)
          e = agir(e, e.phase === 'encheres' && !v.contrat ? { type: 'encherir', e: 2 } : auHasard(v), e.tour)
          if (e.phase === 'jeu' && n === 5 && !e.devoile && e.partenaire !== null) {
            const autre = [0, 1, 2, 3, 4].find((j) => j !== e.preneur && j !== e.partenaire)!
            const p = pointsCamps(vuePour(e, autre))
            const preneur = e.plis.filter((x) => x.g === e.preneur).flatMap((x) => x.cartes).filter((x) => x.c !== EXCUSE).reduce((s, x) => s + valeur(x.c), 0)
            if (!e.plis.some((x) => x.cartes.some((y) => y.c === EXCUSE))) { expect(p.attaque).toBe(preneur); secrets++ }
            expect(p.surs).toBe(false)
          }
        }
        // L'Excuse au dernier pli suit une règle à part.
        if (e.phase !== 'compte' || e.plis.at(-1)!.cartes.some((x) => x.c === EXCUSE)) continue
        const p = pointsCamps({ ...vuePour(e, e.preneur!), phase: 'jeu', partenaire: e.partenaire })
        const c = compter({ n, preneur: e.preneur!, partenaire: e.partenaire, contrat: e.contrat, plis: e.plis, ecart: e.ecart, chien: e.chien, poignees: [], chelemAnnonce: false })
        expect(p.attaque).toBe(c.demis)
        expect(p.attaque + p.reste).toBe(182)
      }
    expect(secrets).toBeGreaterThan(50)
  }, 30_000)
})
