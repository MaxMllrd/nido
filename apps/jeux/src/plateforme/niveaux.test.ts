import { describe, expect, it } from 'vitest'
import { NIVEAUX as FIL } from '../jeux/fil/niveaux'
import { NIVEAUX as PORTAILS } from '../jeux/portails/niveaux'
import { resoudre } from './solveur'

// Le programme joue vraiment chaque niveau avec le moteur du jeu.
const LONG = 60_000
describe('Fil Rouge', () => {
  it.each(FIL.map((n) => [n.nom, n] as const))('%s : faisable à deux', (_, n) => {
    expect(resoudre(n, { fil: true, max: 1500 })).not.toBeNull()
  }, LONG)
  it.each(FIL.map((n) => [n.nom, n] as const))('%s : infaisable seul', (_, n) => {
    expect(resoudre(n, { fil: true, seul: 1, max: 1500 })).toBeNull()
  }, LONG)
})
describe('Portails', () => {
  it.each(PORTAILS.map((n) => [n.nom, n] as const))('%s : faisable à deux', (_, n) => {
    expect(resoudre(n, { fil: false, portails: true })).not.toBeNull()
  }, LONG)
  it.each(PORTAILS.map((n) => [n.nom, n] as const))('%s : infaisable sans portails', (_, n) => {
    expect(resoudre(n, { fil: false, max: 1500 })).toBeNull()
  }, LONG)
})
