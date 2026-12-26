import { describe, expect, it } from 'vitest'
import { alea } from '../../noyau/alea'
import { EXCUSE, PETIT, TOUTES, VINGT_ET_UN, roi, valeur } from './cartes'
import { decider, imaginer } from './ordi'
import { agir, campDe, creer, passage, passer, vuePour, type Etat } from './partie'
import { appelables, cartesPoignee, compter, ecartValide, ecartables, jouables, maitre, petitSec, taillePoignee, type Nombre, type Pli } from './regles'

const p = (...c: number[]) => c.map((x, j) => ({ j, c: x }))
const A = (n: number) => 55 + n

describe('règles du tarot', () => {
  it('le paquet vaut 91 points', () => expect(TOUTES.reduce((s, c) => s + valeur(c), 0)).toBe(182))
  it('fournir, couper, monter, pisser', () => {
    expect(jouables([0, 5, 20, A(3), EXCUSE], p(8))).toEqual([0, 5, EXCUSE])
    expect(jouables([20, A(3), A(9)], p(8))).toEqual([A(3), A(9)])
    expect(jouables([20, A(3), A(9)], p(8, A(5)))).toEqual([A(9)])
    expect(jouables([20, A(3), A(4)], p(8, A(5)))).toEqual([A(3), A(4)]) // on sous-coupe si l'on ne peut pas monter
    expect(jouables([20, 30], p(8))).toEqual([20, 30])
    expect(jouables([0, 20, A(2)], p(EXCUSE))).toHaveLength(3) // Excuse à l'entame : le suivant choisit
    expect(jouables([0, 20, A(2)], p(EXCUSE, 21))).toEqual([20])
  })
  it('à cinq, on n’entame pas la couleur appelée, sauf la carte elle-même', () => {
    expect(jouables([0, 13, 20], [], 13)).toEqual([13, 20])
    expect(jouables([0, 5], [], 13)).toEqual([0, 5])
  })
  it('qui prend le pli', () => {
    expect(maitre(p(3, 8, 20, 5)).j).toBe(1)
    expect(maitre(p(3, A(1), 13, A(2))).j).toBe(3)
    expect(maitre(p(EXCUSE, 3, 2, 20)).j).toBe(1)
  })
  it('écart : ni roi, ni bout, des atouts si l’on n’a rien d’autre', () => {
    const main = [0, 1, 2, 13, A(2), A(3), PETIT, VINGT_ET_UN]
    expect(ecartValide(main, [0, 1, 2], 3)).toBe(true)
    expect(ecartValide(main, [0, 1, 13], 3)).toBe(false)
    expect(ecartValide(main, [0, 1, A(2)], 3)).toBe(false)
    expect(ecartValide(main, [0, 1, 2, A(2)], 4)).toBe(true)
    expect(ecartValide(main, [0, 1, A(3), A(2)], 4)).toBe(false)
    expect(ecartValide(main, [0, 1, 2, PETIT], 4)).toBe(false)
    expect(ecartables(main, 4).atoutsRequis).toBe(1)
  })
  it('appel : un roi, ou une dame avec les quatre rois', () => {
    expect(appelables([13, 27])).toEqual([13, 27, 41, 55])
    expect(appelables([13, 27, 41, 55])).toEqual([12, 26, 40, 54])
  })
  it('petit sec et poignées', () => {
    expect(petitSec([PETIT, 3, 4])).toBe(true)
    expect(petitSec([PETIT, EXCUSE, 4])).toBe(false)
    const dix = [PETIT, EXCUSE, ...Array.from({ length: 9 }, (_, i) => A(i + 5))]
    expect([taillePoignee(dix, 4), taillePoignee(dix, 3), taillePoignee(dix, 5)]).toEqual([1, 0, 2])
    expect(cartesPoignee(dix, 4, 1)).not.toContain(EXCUSE)
  })
})

describe('comptes', () => {
  /** Donne fabriquée : le joueur 0 gagne les plis indiqués. */
  const donne = (plis: Pli[], o: Partial<Parameters<typeof compter>[0]> = {}) =>
    compter({ n: 4, preneur: 0, partenaire: null, contrat: 2, plis, ecart: [], chien: [], poignees: [], chelemAnnonce: false, ...o })
  it('exemple officiel : garde, 49 points et 2 bouts, Petit au bout', () => {
    // 25 + 8 de gain, + 10 de Petit, le tout doublé = 86 par défenseur (49 - 41 = 8).
    const ecart = [roi(0), roi(1), roi(2), roi(3), 12, 26, 40, 54, 11, 25, 39] // 18 + 14 + 7,5 = 39,5
    const plis: Pli[] = [
      { g: 0, cartes: p(VINGT_ET_UN, 1, 2, 3) }, // 4,5 + 1,5 = 6
      { g: 1, cartes: p(5, 53, 4, 6) },
      { g: 0, cartes: p(PETIT, 30, 31, 32) }, // 6
    ]
    const c = donne(plis, { ecart: [...ecart.slice(0, 10)] }) // 37 + 12 = 49
    expect([c.demis, c.bouts, c.ecart, c.petit, c.mise]).toEqual([98, 2, 8, 1, 86])
    expect(c.gains).toEqual([258, -86, -86, -86])
  })
  it('la poignée va au camp gagnant, le Petit au bout à celui qui le prend', () => {
    const plis: Pli[] = [{ g: 0, cartes: p(20, 1, 2, 3) }, { g: 1, cartes: p(PETIT, A(9), 4, 5) }]
    const c = donne(plis, { poignees: [{ taille: 1 }] })
    expect(c.reussi).toBe(false)
    expect(c.petit).toBe(-1)
    expect(c.mise).toBe((-(25 + 54) - 10) * 2 - 20)
  })
  it('l’Excuse reste à son camp, sauf au dernier pli', () => {
    const milieu = donne([{ g: 1, cartes: p(EXCUSE, 13, 2, 3) }, { g: 0, cartes: p(20, 4, 5, 6) }])
    expect([milieu.bouts, milieu.demis]).toEqual([1, 9 - 1 + 4])
    const dernier = donne([{ g: 0, cartes: p(20, 4, 5, 6) }, { g: 1, cartes: p(EXCUSE, 13, 2, 3) }])
    expect([dernier.bouts, dernier.demis]).toEqual([0, 4])
  })
  it('à cinq, le partenaire compte simple et le preneur double ; seul, quatre fois', () => {
    const plis: Pli[] = [{ g: 1, cartes: p(1, 2, 3, 4, 5) }, { g: 0, cartes: p(20, 21, 22, 23, 24) }]
    const c = donne(plis, { n: 5, partenaire: 3 })
    expect(c.gains).toEqual([2 * c.mise, -c.mise, -c.mise, c.mise, -c.mise])
    expect(donne(plis, { n: 5 }).gains[0]).toBe(4 * c.mise)
  })
  it('demi-point : toujours au camp gagnant', () => {
    expect(donne([{ g: 0, cartes: p(1, 2, 3) }, { g: 1, cartes: p(5, 6, 7) }], { n: 3 }).ecart).toBe(55) // 1,5 point : 54,5 manquants → 55
  })
})

/** Joue une partie entière au hasard et vérifie les invariants à chaque pas. */
function auHasard(n: Nombre, graine: number, total = 3): Etat {
  const a = alea(graine)
  let e = creer(n, total, graine)
  for (let k = 0; e.phase !== 'fin'; k++) {
    if (k > 5000) throw new Error('partie sans fin')
    const t = passage(e)
    if (t) { e = passer(e, t.p); continue }
    if (e.phase === 'compte') { e = passer(e, 'suivante'); continue }
    const j = e.tour
    const v = vuePour(e, j)
    let s = e
    if (e.phase === 'encheres') s = agir(e, { type: 'encherir', e: a.n() < 0.5 && e.contrat < 4 ? e.contrat + 1 : 0 }, j)
    else if (e.phase === 'appel') s = agir(e, { type: 'appeler', c: a.choix(appelables(v.main)) }, j)
    else if (e.phase === 'ecart') {
      const x = ecartables(v.main, e.chien.length, e.appelee)
      const cartes = e.contrat > 2 ? [] : [...a.melange(x.atouts).slice(0, x.atoutsRequis), ...a.melange(x.libres).slice(0, e.chien.length - x.atoutsRequis)]
      s = agir(e, { type: 'ecarter', cartes, chelem: a.n() < 0.1 }, j)
    } else s = agir(e, { type: 'jouer', c: a.choix(v.ok), poignee: true }, j)
    if (s === e) throw new Error(`coup refusé en ${e.phase}`)
    e = s
    const vues = [...e.mains.flat(), ...e.plis.flatMap((x) => x.cartes.map((y) => y.c)), ...e.pli.map((x) => x.c),
      ...(e.contrat > 2 || !['ecart', 'jeu', 'compte', 'fin'].includes(e.phase) ? e.chien : e.ecart)]
    if (e.phase !== 'compte' && new Set(vues).size !== 78) throw new Error(`cartes perdues en ${e.phase} : ${new Set(vues).size}`)
  }
  return e
}

describe('parties entières', () => {
  it.each([3, 4, 5] as const)('à %i : 78 cartes, somme nulle, contrats vérifiés', (n) => {
    for (let g = 1; g <= 60; g++) {
      const e = auHasard(n, g)
      expect(e.scores.reduce((s, x) => s + x, 0)).toBe(0)
      for (const c of e.comptes) expect(c.demis).toBeGreaterThanOrEqual(0)
      for (const c of e.comptes) expect(c.demis).toBeLessThanOrEqual(182)
    }
  })
  it('le chelem fini par l’Excuse gagne le dernier pli', () => {
    const e = { ...creer(4, 1, 1), phase: 'jeu' as const, preneur: 0, contrat: 2 }
    const plis: Pli[] = Array.from({ length: 17 }, () => ({ g: 0, cartes: p(0, 1, 2, 3) }))
    const f = passer({ ...e, plis, pli: p(EXCUSE, 13, 27, 41), ecart: [] }, 'ramasser')
    expect(f.plis[17].g).toBe(0)
    expect(f.comptes[0].chelem).toBe(200)
  })
  it('personne ne voit ce qu’il ne doit pas voir', () => {
    let e = creer(5, 1, 7)
    const j = e.tour
    const autre = (j + 1) % 5
    expect(vuePour(e, autre).chien).toEqual([])
    e = agir(e, { type: 'encherir', e: 4 }, j)
    e = agir(e, { type: 'appeler', c: appelables(e.mains[j]).find((c) => !e.mains[j].includes(c))! }, j)
    const temoin = [0, 1, 2, 3, 4].find((x) => x !== j && x !== e.partenaire)!
    const v = vuePour(e, temoin)
    expect(v.partenaire).toBeNull()
    expect(v.chien).toEqual([])
    expect(JSON.stringify(v)).not.toContain('mains')
    if (e.partenaire !== null) expect(vuePour(e, e.partenaire).partenaire).toBe(e.partenaire)
    expect(agir(e, { type: 'jouer', c: v.main[0] }, temoin)).toBe(e)
  })
})

describe('ordinateurs', () => {
  it.each([[3, 0], [4, 1], [5, 2], [4, 3]] as const)('à %i, force %i : toujours un coup permis', (n, force) => {
    const a = alea(9)
    for (let g = 1; g <= (force > 1 ? 1 : 12); g++) {
      let e = creer(n, 1, g)
      while (e.phase !== 'compte') {
        const t = passage(e)
        if (t) { if (e.phase === 'passee') break; e = passer(e, t.p); continue }
        const s = agir(e, decider(vuePour(e, e.tour), force, a), e.tour)
        expect(s).not.toBe(e)
        e = s
      }
    }
  }, 60_000)
  it('les donnes imaginées respectent ce que l’on sait', () => {
    const a = alea(4)
    let e = creer(4, 1, 21)
    e = agir(e, { type: 'encherir', e: 4 }, e.tour)
    e = agir(e, { type: 'ecarter', cartes: [] }, e.tour)
    for (let k = 0; k < 40 && e.phase === 'jeu'; k++) {
      const t = passage(e)
      if (t) { e = passer(e, t.p); continue }
      const v = vuePour(e, e.tour)
      const m = imaginer(v, a)
      expect(m.mains.map((x) => x.length)).toEqual(v.tailles)
      expect(m.mains[v.moi]).toEqual(v.main)
      expect(new Set([...m.mains.flat(), ...m.chien, ...v.plis.flatMap((x) => x.cartes.map((y) => y.c)), ...v.pli.map((x) => x.c)]).size).toBe(78)
      e = agir(e, { type: 'jouer', c: a.choix(v.ok) }, e.tour)
    }
  })
})

describe('camps affichés', () => {
  it('à quatre, tous connus dès le contrat ; rien avant', () => {
    let e = creer(4, 3, 5)
    expect([0, 1, 2, 3].map((j) => campDe(vuePour(e, 0), j))).toEqual([null, null, null, null])
    while (e.phase === 'encheres') e = agir(e, { type: 'encherir', e: e.contrat ? 0 : 1 }, e.tour)
    expect([0, 1, 2, 3].map((j) => campDe(vuePour(e, 0), j))).toEqual([0, 1, 2, 3].map((j) => (j === e.preneur ? 'attaque' : 'defense')))
  })
  it('à cinq, le partenaire reste secret pour les autres jusqu’à la carte appelée', () => {
    let vus = 0
    for (let g = 1; g < 40; g++) {
      let e = creer(5, 3, g)
      while (e.phase === 'encheres') e = agir(e, { type: 'encherir', e: e.contrat ? 0 : 3 }, e.tour)
      e = agir(e, { type: 'appeler', c: appelables(e.mains[e.tour])[0] }, e.tour)
      if (e.partenaire === null) continue
      vus++
      const temoin = [0, 1, 2, 3, 4].find((j) => j !== e.preneur && j !== e.partenaire)!
      const autres = [0, 1, 2, 3, 4].filter((j) => j !== e.preneur && j !== temoin)
      expect(autres.map((j) => campDe(vuePour(e, temoin), j))).toEqual([null, null, null])
      expect(campDe(vuePour(e, e.preneur!), e.partenaire)).toBe(null)
      expect(campDe(vuePour(e, e.partenaire), temoin)).toBe('defense')
      const d = { ...e, devoile: true }
      expect(autres.map((j) => campDe(vuePour(d, temoin), j))).toEqual(autres.map((j) => (j === e.partenaire ? 'attaque' : 'defense')))
    }
    expect(vus).toBeGreaterThan(5)
  })
})
