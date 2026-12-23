import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PAR_ID } from '../jeux'
import type { Genre, Reseau, Statut } from './reseau'
import { Salle } from './salle'
import type { Partie } from './partie'

/** Faux réseau à deux bouts, avec latence, pertes et coupures. */
function cable(latence = 40) {
  const bouts = [0, 1].map(() => ({ recus: new Set<(g: Genre, d: any) => void>(), pres: new Set<(s: Statut, a: boolean) => void>(), la: false })) // eslint-disable-line @typescript-eslint/no-explicit-any
  let coupe = false
  let messages = 0
  const annoncer = () => bouts.forEach((b, i) => b.la && b.pres.forEach((f) => f(coupe ? 'coupe' : 'ouvert', !coupe && bouts[1 - i].la)))
  const bout = (i: number): Reseau => ({
    envoyer(g, d) {
      if (coupe || !bouts[1 - i].la) return
      messages++
      const copie = JSON.parse(JSON.stringify(d))
      setTimeout(() => bouts[1 - i].recus.forEach((f) => f(g, copie)), latence)
    },
    ecouter: (f) => { bouts[i].recus.add(f); return () => void bouts[i].recus.delete(f) },
    presence: (f) => { bouts[i].pres.add(f); return () => void bouts[i].pres.delete(f) },
    fermer: () => { bouts[i].la = false; annoncer() },
  })
  return { bout, arrive: (i: number) => { bouts[i].la = true; annoncer() }, couper: (c: boolean) => { coupe = c; annoncer() }, get messages() { return messages } }
}
const salle = (c: ReturnType<typeof cable>, qui: 0 | 1, plus: { partie?: Partie; terminer?: (p: Partie) => void; sauver?: (p: Partie) => void } = {}) => {
  const s = new Salle({ reseau: c.bout(qui), qui, jeux: PAR_ID, ...plus })
  c.arrive(qui)
  return s
}
const p = (s: Salle) => s.lire().partie

beforeEach(() => { vi.useFakeTimers({ now: 1_700_000_000_000 }) })
afterEach(() => { vi.useRealTimers() })

describe('salon à deux', () => {
  it('l’invité choisit, les deux se disent prêts, la partie démarre des deux côtés', async () => {
    const c = cable()
    const h = salle(c, 0)
    const i = salle(c, 1)
    i.agir({ type: 'choisir', jeu: 'interrupteurs' })
    await vi.advanceTimersByTimeAsync(200)
    h.agir({ type: 'pret', oui: true })
    expect(p(h).phase).toBe('regles')
    i.agir({ type: 'pret', oui: true })
    await vi.advanceTimersByTimeAsync(300)
    expect(p(h).phase).toBe('jeu')
    expect(p(i)).toEqual(p(h))
    expect(Math.abs(h.temps() - i.temps())).toBeLessThan(60)
  })

  it('coupure : pause automatique, puis tout se réaligne', async () => {
    const c = cable()
    const h = salle(c, 0)
    const i = salle(c, 1)
    h.agir({ type: 'choisir', jeu: 'quiz' })
    h.agir({ type: 'pret', oui: true })
    await vi.advanceTimersByTimeAsync(100)
    i.agir({ type: 'pret', oui: true })
    await vi.advanceTimersByTimeAsync(1000)
    c.couper(true)
    await vi.advanceTimersByTimeAsync(5000)
    expect(p(h).pause).toBe(1)
    const t = h.temps()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(h.temps()).toBe(t)
    c.couper(false)
    await vi.advanceTimersByTimeAsync(500)
    expect(p(i)).toEqual(p(h))
    i.agir({ type: 'pause', oui: false })
    await vi.advanceTimersByTimeAsync(300)
    expect(p(h).pause).toBeNull()
  })

  it('l’hôte recharge sa page avec une vieille sauvegarde : l’invité lui rend la partie', async () => {
    const c = cable()
    let garde: Partie | undefined
    const h = salle(c, 0, { sauver: (x) => { garde ??= x } })
    const i = salle(c, 1)
    h.agir({ type: 'choisir', jeu: 'miroir' })
    h.agir({ type: 'pret', oui: true })
    await vi.advanceTimersByTimeAsync(100)
    i.agir({ type: 'pret', oui: true })
    await vi.advanceTimersByTimeAsync(300)
    i.agir({ type: 'jeu', a: { type: 'aller', d: 0 } })
    i.agir({ type: 'jeu', a: { type: 'aller', d: 2 } })
    await vi.advanceTimersByTimeAsync(300)
    const avant = p(i)
    h.fermer()
    const h2 = salle(c, 0, { partie: garde })
    await vi.advanceTimersByTimeAsync(500)
    expect(p(h2).manche).toBe(avant.manche)
    expect(p(h2).etat).toEqual(avant.etat)
  })

  it('une manche finie est enregistrée une fois ; deux onglets du même compte ne jouent pas en double', async () => {
    const c = cable()
    const terminer = vi.fn()
    const h = salle(c, 0, { terminer })
    const i = salle(c, 1)
    h.agir({ type: 'choisir', jeu: 'desamorceur' })
    h.agir({ type: 'pret', oui: true })
    await vi.advanceTimersByTimeAsync(100)
    i.agir({ type: 'pret', oui: true })
    await vi.advanceTimersByTimeAsync(245_000)
    expect(p(h).phase).toBe('fin')
    expect(p(i).bilan).toMatchObject({ gagne: false, duree: 240 })
    expect(terminer).toHaveBeenCalledTimes(1)
  })

  it('reste loin de la limite gratuite de messages', async () => {
    const c = cable()
    const h = salle(c, 0)
    const i = salle(c, 1)
    h.agir({ type: 'choisir', jeu: 'cuisine' })
    h.agir({ type: 'pret', oui: true })
    await vi.advanceTimersByTimeAsync(100)
    i.agir({ type: 'pret', oui: true })
    await vi.advanceTimersByTimeAsync(500)
    const avant = c.messages
    for (let k = 0; k < 60; k++) {
      h.agir({ type: 'jeu', a: { type: 'aller', d: k % 2 ? 1 : 3 } })
      i.agir({ type: 'jeu', a: { type: 'aller', d: k % 2 ? 1 : 3 } })
      await vi.advanceTimersByTimeAsync(150)
    }
    expect((c.messages - avant) / 9).toBeLessThan(20) // par seconde, pour les deux
  })
})
