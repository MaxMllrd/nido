import { describe, expect, it } from 'vitest'
import { alea } from '../../noyau/alea'
import { agir, appliquer, bilan, creer, pendule, tic, type Etat } from './logique'
import { cle, coup, de, finDe, jouer, legaux, lireFen, nomCase, notation, promo, vers, type Position } from './moteur'
import { chercher, evaluer, FORCES } from './ordi'

const perft = (p: Position, n: number): number => (n === 0 ? 1 : legaux(p).reduce((s, c) => s + (n === 1 ? 1 : perft(jouer(p, c), n - 1)), 0))
const jouerNoms = (s: Etat, noms: string): Etat => noms.split(' ').reduce((e, n) => {
  const c = legaux(e.p).find((x) => notation(e.p, x) === n)
  if (c === undefined) throw new Error(`${n} impossible ; possibles : ${legaux(e.p).map((x) => notation(e.p, x)).join(' ')}`)
  return appliquer(e, c, 0)
}, s)

describe('règles', () => {
  // Nombres de positions de référence : https://www.chessprogramming.org/Perft_Results
  it.each([
    ['départ', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [20, 400, 8902]],
    ['roques et prises (Kiwipete)', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
    ['prise en passant et clouages', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
    ['promotions', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
    ['position 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ])('nombre exact de coups : %s', (_, fen, attendu) => {
    expect(attendu.map((_n, i) => perft(lireFen(fen), i + 1))).toEqual(attendu)
  }, 60_000)

  it('mat du lion, mat du berger, notation', () => {
    const s = jouerNoms(creer(0), 'f3 e5 g4 Dh4#')
    expect(s.fin).toMatchObject({ gagnant: 1, raison: 'Échec et mat' })
    expect(bilan(jouerNoms(creer(0), 'e4 e5 Fc4 Cc6 Dh5 Cf6 Dxf7#'))).toMatchObject({ gagne: true, gagnant: 0, score: 1 })
  })
  it('nulles : pat, matériel, 50 coups, répétition', () => {
    expect(finDe(lireFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))).toMatchObject({ gagnant: null })
    expect(finDe(lireFen('7k/8/6K1/8/8/8/8/6B1 w - - 0 1'))).toMatchObject({ gagnant: null })
    expect(finDe(lireFen('7k/8/6K1/8/8/8/8/6R1 w - - 0 1'))).toBeNull()
    expect(finDe(lireFen('7k/8/6K1/8/8/8/8/6R1 w - - 100 80'))).toMatchObject({ gagnant: null })
    const s = jouerNoms(creer(0), 'Cf3 Cf6 Cg1 Cg8 Cf3 Cf6 Cg1')
    expect(s.fin).toBeNull()
    expect(jouerNoms(s, 'Cg8').fin?.raison).toBe('Même position trois fois')
  })
  it('répétition : une prise en passant injouable ne change pas la position', () => {
    expect(cle(lireFen('4k3/8/8/8/4P3/8/8/4K3 b - e3 0 1'))).toBe(cle(lireFen('4k3/8/8/8/4P3/8/8/4K3 b - - 0 1')))
  })
})

describe('partie à deux', () => {
  it('chacun son tour, coups illégaux et messages en double ignorés', () => {
    const s = creer(0)
    expect(agir(s, { type: 'jouer', de: 12, vers: 28, n: 0 }, 1, 0)).toBe(s)
    expect(agir(s, { type: 'jouer', de: 52, vers: 20, n: 0 }, 0, 0)).toBe(s)
    const a = agir(s, { type: 'jouer', de: 52, vers: 36, n: 0 }, 0, 0)
    expect(a.coups.map((c) => c.n)).toEqual(['e4'])
    expect(agir(a, { type: 'jouer', de: 52, vers: 36, n: 0 }, 0, 0)).toBe(a)
  })
  it('promotion au choix, dame par défaut', () => {
    const s = { ...creer(0), p: lireFen('7k/P7/8/8/8/8/8/K7 w - - 0 1') }
    expect(agir(s, { type: 'jouer', de: 8, vers: 0, n: 0 }, 0, 0).p.b[0]).toBe(5)
    expect(agir(s, { type: 'jouer', de: 8, vers: 0, promo: 2, n: 0 }, 0, 0).p.b[0]).toBe(2)
    expect(agir(s, { type: 'jouer', de: 8, vers: 0, promo: 6, n: 0 }, 0, 0)).toBe(s)
  })
  it('pendule : seul le temps du camp au trait descend, et le temps écoulé fait perdre', () => {
    let s = creer(2)
    s = agir(s, { type: 'jouer', de: 52, vers: 36, n: 0 }, 0, 10_000)
    expect([pendule(s, 0, 15_000), pendule(s, 1, 15_000)]).toEqual([290_000, 295_000])
    expect(tic(s, 309_000)).toBe(s)
    expect(tic(s, 310_000).fin).toMatchObject({ gagnant: 0, raison: 'Temps écoulé' })
  })
  it('nulle proposée puis acceptée, refusée, et abandon', () => {
    const s = creer(0)
    const n = agir(s, { type: 'nulle', oui: true }, 0, 0)
    expect(agir(n, { type: 'nulle', oui: true }, 0, 0)).toBe(n)
    expect(bilan(agir(n, { type: 'nulle', oui: true }, 1, 0))).toMatchObject({ gagne: false, gagnant: null })
    expect(agir(n, { type: 'nulle', oui: false }, 1, 0).nulle).toBeNull()
    expect(agir(s, { type: 'abandonner' }, 0, 0).fin).toMatchObject({ gagnant: 1 })
  })
})

describe('ordinateur', () => {
  const nom = (fen: string, f = 3) => { const p = lireFen(fen); return notation(p, chercher(p, FORCES[f])!) }
  it('trouve les mats', () => {
    expect(nom('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1')).toBe('Ta8#')
    // Mat en deux coups.
    let p = lireFen('kbK5/pp6/1P6/8/8/8/8/R7 w - - 0 1')
    p = jouer(p, chercher(p, FORCES[3])!)
    p = jouer(p, legaux(p)[0])
    expect(notation(p, chercher(p, FORCES[3])!)).toMatch(/#$/)
  }, 20_000)
  it('prend une dame offerte et ne donne pas la sienne', () => {
    expect(nom('4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1', 2)).toBe('exd5')
    const p = lireFen('4k3/4p3/3p4/8/8/8/8/3QK3 w - - 0 1')
    const q = jouer(p, chercher(p, FORCES[2])!)
    expect(legaux(q).some((c) => q.b[vers(c)] === 5)).toBe(false)
  }, 20_000)
  it('évaluation symétrique', () => {
    expect(evaluer(lireFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'))).toBe(0)
  })
  it('le Corbeau bat l’Oisillon, sans jamais jouer un coup interdit', () => {
    const h = alea(11)
    const rapide = { ...FORCES[2], profondeur: 2, ms: 150 }
    let points = 0
    for (const fort of [0, 1]) {
      let s = creer(0)
      while (!s.fin && s.coups.length < 160) {
        const c = chercher(s.p, s.p.t === fort ? rapide : { ...FORCES[0], ms: 50 }, s.cles, () => h.entier(1000) / 1000)!
        expect(legaux(s.p)).toContain(c)
        s = appliquer(s, c, 0)
      }
      points += s.fin?.gagnant === fort ? 1 : 0
    }
    expect(points).toBe(2)
  }, 60_000)
})

it('codage des coups', () => {
  const c = coup(8, 0, 5)
  expect([nomCase(de(c)), nomCase(vers(c)), promo(c)]).toEqual(['a7', 'a8', 5])
})
