import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alea } from '../../noyau/alea'
import { decider } from './ordi'
import type { Vue } from './partie'
import { nouveauMonde, Table, type Monde } from './table'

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
    const t = new Table({ ...o, monde: nouveauMonde({ n, total: 3, force: 1 }, 5), sauver: () => {} })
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
    const t = new Table({ ...o, monde: nouveauMonde({ n: 5, total: 5, force: 0 }, 8), sauver: (m) => { garde = JSON.parse(JSON.stringify(m)) as Monde } })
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
    const t = new Table({ ...o, penser: async (v) => { if (pannes-- > 0) throw new Error('panne'); return penser(v) }, monde: nouveauMonde({ n: 4, total: 1, force: 1 }, 3), sauver: () => {} })
    const js = joueur(t)
    await vi.advanceTimersByTimeAsync(300_000)
    clearInterval(js)
    expect(t.lire().jeu.phase).toBe('fin')
    t.detruire()
  })
})
