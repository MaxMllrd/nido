import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alea } from '../../noyau/alea'
import { decider } from './ordi'
import type { Vue } from './partie'
import { auHasard, nouveauMonde, Table, type Monde } from './table'

const hasard = alea(3)
const penser = async (v: Vue) => decider(v, 1, hasard)
const o = { moi: { nom: 'Max', avatar: '🙂' }, penser, vitesse: () => 1 }
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })
/** Une personne simulée qui répond dès que c'est à elle. */
const joueur = (t: Table) => setInterval(() => {
  const v = t.lire().jeu
  if (v.phase === 'compte') t.agir({ type: 'pret' })
  else if (v.tour === v.moi) t.agir(decider(v, 1, hasard))
}, 200)

describe('table de tarot', () => {
  it.each([3, 4, 5] as const)('à %i, une partie va jusqu’au bout, puis on peut rejouer', async (n) => {
    const t = new Table({ ...o, monde: nouveauMonde({ n, total: 3, force: 1 }, 'Max', 5), sauver: () => {} })
    const js = joueur(t)
    await vi.advanceTimersByTimeAsync(900_000)
    clearInterval(js)
    expect(t.lire().jeu.phase).toBe('fin')
    expect(t.lire().jeu.comptes).toHaveLength(3)
    t.rejouer()
    expect(t.lire().jeu.donne).toBe(1)
    t.detruire()
  })
  it('on retrouve la partie rangée ; un coup interdit est ignoré', async () => {
    let garde: Monde | null = null
    const t = new Table({ ...o, monde: nouveauMonde({ n: 5, total: 5, force: 0 }, 'Max', 8), sauver: (m) => { garde = JSON.parse(JSON.stringify(m)) as Monde } })
    const js = joueur(t)
    await vi.advanceTimersByTimeAsync(30_000)
    clearInterval(js)
    await vi.advanceTimersByTimeAsync(30_000)
    const v = t.lire().jeu
    t.agir({ type: 'jouer', c: 999 })
    expect(t.lire().jeu).toBe(v)
    t.detruire()
    const t2 = new Table({ ...o, monde: garde!, sauver: () => {} })
    expect(t2.lire().jeu).toEqual(v)
    t2.detruire()
  })
  it('un ordinateur en panne est relancé', async () => {
    let pannes = 2
    const t = new Table({ ...o, penser: async (v) => { if (pannes-- > 0) throw new Error('panne'); return penser(v) }, monde: nouveauMonde({ n: 4, total: 1, force: 1 }, 'Max', 3), sauver: () => {} })
    const js = joueur(t)
    await vi.advanceTimersByTimeAsync(300_000)
    clearInterval(js)
    expect(t.lire().jeu.phase).toBe('fin')
    t.detruire()
  })
  it.each(['ordi', 'hasard'] as const)('sans réponse, « %s » joue à ma place et la partie va au bout', async (delai) => {
    for (const n of [3, 5] as const) {
      const t = new Table({ ...o, delai: () => delai, monde: nouveauMonde({ n, total: 1, force: 1 }, 'Max', 5), sauver: () => {} })
      await vi.advanceTimersByTimeAsync(3_600_000)
      expect(t.lire().jeu.phase).toBe('compte') // les comptes attendent toujours la personne
      expect(t.lire().secours!.n).toBeGreaterThan(14)
      t.detruire()
    }
  })
  it('le délai attend 30 secondes, s’arrête en pause, et peut être coupé', async () => {
    let delai: 'hasard' | 'non' = 'hasard'
    const t = new Table({ ...o, delai: () => delai, monde: nouveauMonde({ n: 4, total: 1, force: 1 }, 'Max', 5), sauver: () => {} })
    const aMoi = () => t.lire().jeu.tour === t.lire().moi
    while (!aMoi()) await vi.advanceTimersByTimeAsync(100)
    const v = t.lire().jeu
    await vi.advanceTimersByTimeAsync(29_000)
    expect(t.lire().jeu).toBe(v)
    t.suspendre(true)
    expect(t.lire().limite).toBe(null)
    await vi.advanceTimersByTimeAsync(120_000)
    expect(t.lire().secours).toBe(null)
    t.suspendre(false)
    await vi.advanceTimersByTimeAsync(29_000)
    expect(t.lire().secours).toBe(null)
    delai = 'non'
    t.relancer()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(t.lire().secours).toBe(null)
    delai = 'hasard'
    t.relancer()
    await vi.advanceTimersByTimeAsync(30_500)
    expect(t.lire().secours).toEqual({ n: 1, par: 'hasard' })
    expect(auHasard(v)).toEqual({ type: 'encherir', e: 0 })
    t.detruire()
  })
})
