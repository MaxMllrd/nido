import { test } from 'node:test'
import assert from 'node:assert/strict'
import { budgetMensuel, euros, lireMontant, mois, resume, type Categorie, type Depense } from './budget.ts'

const cat = (o: Partial<Categorie>): Categorie => ({
  id: 'x', foyer_id: 'f', nom: 'x', portee: 'commun', personne: null, genre: 'variable', montant: 0,
  periodicite: 'mensuel', jour: null, couleur: 'peche', icone: 'circle', ordre: 0, archivee: false, ...o,
})
const dep = (categorie_id: string, montant: number, le: string): Depense =>
  ({ id: le + montant, foyer_id: 'f', categorie_id, montant, le, paye_par: null, note: null })

const le18dec = new Date(2026, 11, 18)
const dec = mois(le18dec)
const cats = [
  cat({ id: 'courses', montant: 400 }),
  cat({ id: 'internet', genre: 'fixe', montant: 30, jour: 5 }),
  cat({ id: 'elec', genre: 'fixe', montant: 78, jour: 25 }),
  cat({ id: 'taxe', genre: 'fixe', montant: 1200, periodicite: 'annuel' }),
  cat({ id: 'vacances', genre: 'cagnotte', montant: 2000 }),
  cat({ id: 'essence', portee: 'perso', personne: 'lea', montant: 120 }),
]
const deps = [dep('courses', 64.2, '2026-12-18'), dep('courses', 23.5, '2026-12-02'), dep('courses', 300, '2026-11-30'),
  dep('vacances', 100, '2026-12-01'), dep('essence', 50, '2026-12-10')]

test('taxe annuelle comptée 1/12 par mois', () => assert.equal(budgetMensuel(cats[3]), 100))

test('résumé du mois commun', () => {
  // budget : 400 + 30 + 78 + 100 ; dépensé : 87,70 de courses + internet (le 5) + taxe ; l'électricité (le 25) pas encore.
  assert.deepEqual(resume(cats, deps, 'commun', dec, le18dec), { budget: 608, depense: 217.7, reste: 390.3 })
})

test('mois passé : toutes les charges sont prélevées, dépenses de novembre seulement', () => {
  assert.deepEqual(resume(cats, deps, 'commun', dec - 1, le18dec), { budget: 608, depense: 508, reste: 100 })
})

test('frais perso séparés du commun', () => {
  assert.deepEqual(resume(cats, deps, 'lea', dec, le18dec), { budget: 120, depense: 50, reste: 70 })
})

test('lecture des montants', () => {
  assert.equal(lireMontant('12,5'), 12.5)
  assert.equal(lireMontant(' 1 200.456 '), 1200.46)
  assert.equal(lireMontant('-3'), null)
  assert.equal(lireMontant('abc'), null)
})

test('affichage des euros', () => {
  assert.equal(euros(400).replace(/\s/g, ' '), '400 €')
  assert.equal(euros(129.5).replace(/\s/g, ' '), '129,50 €')
})
