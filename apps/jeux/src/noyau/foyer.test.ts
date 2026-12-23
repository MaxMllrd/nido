import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Etat } from '../jeux/nid/logique'
import { Foyer } from './foyer'
import type { Genre, Reseau, Statut } from './reseau'

/** Faux canal : chaque ouverture crée un bout neuf, comme en vrai. */
function canal(latence = 40) {
  type Bout = { qui: 0 | 1; recus: Set<(g: Genre, d: any) => void>; pres: Set<(s: Statut, a: boolean) => void>; coupe: boolean } // eslint-disable-line @typescript-eslint/no-explicit-any
  const bouts = new Set<Bout>()
  const coupes = new Set<number>()
  const voir = (b: Bout) => [...bouts].some((x) => x.qui !== b.qui && !coupes.has(x.qui)) && !coupes.has(b.qui)
  const annoncer = () => bouts.forEach((b) => b.pres.forEach((f) => f(coupes.has(b.qui) ? 'coupe' : 'ouvert', voir(b))))
  return {
    ouvrir: (qui: 0 | 1) => (): Reseau => {
      const b: Bout = { qui, recus: new Set(), pres: new Set(), coupe: false }
      bouts.add(b)
      setTimeout(annoncer, 10)
      return {
        envoyer(g, d) {
          if (coupes.has(qui)) return
          const copie = JSON.parse(JSON.stringify(d ?? null))
          setTimeout(() => bouts.forEach((x) => x !== b && !coupes.has(x.qui) && x.recus.forEach((f) => f(g, copie))), latence)
        },
        ecouter: (f) => { b.recus.add(f); return () => void b.recus.delete(f) },
        presence: (f) => { b.pres.add(f); return () => void b.pres.delete(f) },
        fermer: () => { bouts.delete(b); annoncer() },
      }
    },
    couper: (qui: number, oui: boolean) => { if (oui) coupes.add(qui); else coupes.delete(qui); annoncer() },
  }
}
/** Même règle que la fonction SQL jeux_monde_sauver. */
function serveur() {
  const s = {
    etat: null as Etat | null, refus: 0, panne: false,
    lire: async () => { if (s.panne) throw new Error('panne'); return structuredClone(s.etat) },
    sauver: async (e: Etat) => {
      if (s.panne) throw new Error('panne')
      const l = s.etat
      const ok = !l || (e.sid === l.sid ? e.n >= l.n : e.lignee.some((x) => x.s === l.sid && l.n <= x.n))
      if (ok) s.etat = structuredClone(e)
      else s.refus++
      return ok
    },
  }
  return s
}
let g = 1
const foyer = (c: ReturnType<typeof canal>, s: ReturnType<typeof serveur>, qui: 0 | 1) => new Foyer({ reseau: c.ouvrir(qui), qui, lire: s.lire, sauver: s.sauver, graine: () => ++g })
const perso = (nom: string, traits = ['zen', 'tendre']) => ({ type: 'perso' as const, nom, look: [0, 0, 0, 0, 0, 0, 0, 0], traits })
const passe = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const e = (f: Foyer) => f.lire().etat!

beforeEach(() => { vi.useFakeTimers({ now: 1_700_000_000_000 }) })
afterEach(() => { vi.useRealTimers() })

describe('foyer partagé', () => {
  it('se joue seul, se range, et se retrouve à l’identique', async () => {
    const c = canal(), s = serveur()
    const a = foyer(c, s, 1) // même l'invité du salon peut commencer seul
    await passe(2000)
    a.agir(perso('Prune'))
    await passe(30_000)
    expect(e(a).minute).toBeGreaterThan(8 * 60 + 40)
    a.detruire()
    await passe(100)
    const fin = s.etat!
    expect(fin.gens[1]?.nom).toBe('Prune')
    await passe(86_400_000 * 90) // trois mois plus tard : la vie a attendu
    const b = foyer(c, s, 1)
    await passe(1600)
    expect(e(b).gens[1]?.nom).toBe('Prune')
    expect(e(b).minute - fin.minute).toBeLessThan(3)
    expect(e(b).album).toEqual(fin.album)
    expect(s.refus).toBe(0)
    b.detruire()
  })
  it('à deux : même état, puis l’autre prend la suite sans rien perdre quand celui qui mène s’en va', async () => {
    const c = canal(), s = serveur()
    const a = foyer(c, s, 0), b = foyer(c, s, 1)
    await passe(3500)
    expect([a.mene, b.mene]).toEqual([true, false])
    a.agir(perso('Miel')); b.agir(perso('Prune'))
    await passe(5000)
    expect(e(b).gens.map((p) => p?.nom)).toEqual(['Miel', 'Prune'])
    a.agir({ type: 'chantier', oui: true })
    await passe(500)
    expect(e(b)).toEqual(e(a)) // le temps est arrêté : comparaison exacte
    a.agir({ type: 'chantier', oui: false })
    await passe(20_000)
    const m = e(a).minute
    a.fermer()
    await passe(4000)
    expect(b.mene).toBe(true)
    expect(e(b).la).toEqual([false, true])
    expect(e(b).minute).toBeGreaterThanOrEqual(m)
    // Le premier revient : il suit, il ne reprend pas la main.
    a.ouvrir()
    await passe(3000)
    expect([a.mene, b.mene]).toEqual([false, true])
    expect(e(a).sid).toBe(e(b).sid)
    expect(e(b).la).toEqual([true, true])
    expect(s.refus).toBe(0)
    a.detruire(); b.detruire()
  })
  it('coupure réseau de celui qui mène : une seule suite survit', async () => {
    const c = canal(), s = serveur()
    const a = foyer(c, s, 0), b = foyer(c, s, 1)
    await passe(3500)
    a.agir(perso('Miel')); b.agir(perso('Prune'))
    await passe(3000)
    c.couper(0, true)
    await passe(30_000)
    expect(b.mene).toBe(true)
    b.agir({ type: 'vitesse', v: 2 })
    await passe(5000)
    c.couper(0, false)
    await passe(3000)
    expect([a.mene, b.mene].filter(Boolean)).toHaveLength(1)
    expect(e(a).sid).toBe(e(b).sid)
    await passe(45_000)
    expect(s.etat!.sid).toBe(e(b).sid)
    a.detruire(); b.detruire()
  })
  it('même compte sur un deuxième appareil : le premier s’efface, la partie continue', async () => {
    const c = canal(), s = serveur()
    const a = foyer(c, s, 0)
    await passe(2000)
    a.agir(perso('Miel'))
    await passe(15_000)
    const m = e(a).minute
    const b = foyer(c, s, 0)
    await passe(4000)
    expect(a.lire().ailleurs).toBe(true)
    expect(b.mene).toBe(true)
    expect(e(b).minute).toBeGreaterThanOrEqual(m)
    a.reprendre()
    await passe(4000)
    expect([a.mene, b.lire().ailleurs]).toEqual([true, true])
    expect(e(a).minute).toBeGreaterThan(m)
    a.detruire(); b.detruire()
  })
  it('lecture impossible : rien ne démarre, la sauvegarde n’est jamais écrasée', async () => {
    const c = canal(), s = serveur()
    const a = foyer(c, s, 0)
    await passe(2000)
    a.agir(perso('Miel'))
    await passe(1000)
    a.detruire()
    await passe(100)
    const avant = structuredClone(s.etat)
    s.panne = true
    const b = foyer(c, s, 0)
    await passe(10_000)
    expect(b.lire().erreur).toBe('panne')
    b.agir(perso('Intrus'))
    s.panne = false
    await passe(30_000)
    expect(s.etat).toEqual(avant)
    b.reprendre()
    await passe(2000)
    expect(e(b).gens[0]?.nom).toBe('Miel')
    b.detruire()
  })
})
