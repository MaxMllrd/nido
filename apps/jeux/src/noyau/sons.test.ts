import { describe, expect, it } from 'vitest'
import { PAR_ID } from '../jeux'
import { ambianceDe, sonDe } from '../jeux/sons'
import { partieVide, reduire, type ActionPartie, type Partie } from './partie'
import { jouer, SONS } from './sons'
import type { Role } from './types'

const c = { jeux: PAR_ID, maintenant: 0, graine: () => 7, id: () => 'm' }
const faire = (p: Partie, a: ActionPartie, qui: Role = 0) => reduire(p, a, qui, c)
const lancer = (jeu: string) => faire(faire(faire(partieVide(), { type: 'choisir', jeu }), { type: 'pret', oui: true }), { type: 'pret', oui: true }, 1)

describe('sons', () => {
  it('se taisent sans planter quand il n’y a pas de sortie audio', () => {
    for (const s of Object.keys(SONS)) expect(() => jouer(s as keyof typeof SONS)).not.toThrow()
  })
  it('chaque jeu fait entendre son départ et a une ambiance', () => {
    for (const id of Object.keys(PAR_ID)) {
      expect(sonDe(partieVide(), lancer(id), 0), id).toBe('depart')
      expect(['douce', 'pressee']).toContain(ambianceDe(id))
    }
  })
  it('quiz : un clic, puis l’accord', () => {
    const a = lancer('quiz')
    const b = faire(a, { type: 'jeu', a: { type: 'choisir', n: 0, r: 0 } })
    expect(sonDe(a, b, 0)).toBe('clic')
    expect(sonDe(b, faire(b, { type: 'jeu', a: { type: 'choisir', n: 0, r: 0 } }, 1), 0)).toBe('bon')
    expect(sonDe(b, faire(b, { type: 'jeu', a: { type: 'choisir', n: 0, r: 1 } }, 1), 0)).toBe('faux')
  })
  it('une pause ne fait pas de bruit de jeu', () => {
    const a = lancer('fil')
    expect(sonDe(a, faire(a, { type: 'pause', oui: true }), 0)).toBeNull()
  })
  it('fin de duel : chacun entend son résultat', () => {
    const a = { ...lancer('echecs') }
    const b: Partie = { ...a, phase: 'fin', bilan: { gagne: true, etoiles: 0, score: 1, texte: '', gagnant: 1, duree: 1 } }
    expect([sonDe(a, b, 0), sonDe(a, b, 1)]).toEqual(['perdu', 'gagne'])
  })
})
