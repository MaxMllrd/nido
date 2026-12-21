import { describe, expect, it } from 'vitest'
import { ajusterRecette, ecrireNombre, lireQuantite, personnesDe } from './portions'
import { lireRecette } from './recette'

describe('lecture des quantités', () => {
  it('nombres, fractions, fourchettes, unités et notes', () => {
    expect(lireQuantite('200 g')).toMatchObject({ valeur: 200, unite: 'g' })
    expect(lireQuantite('1 ½')).toMatchObject({ valeur: 1.5, unite: '' })
    expect(lireQuantite('1/2 c. à café (estimé)')).toMatchObject({ valeur: 0.5, unite: 'c. à café', note: '(estimé)' })
    expect(lireQuantite('2-3 gousses')).toMatchObject({ valeur: 2, max: 3, unite: 'gousses' })
    expect(lireQuantite('12,5 cl')).toMatchObject({ valeur: 12.5, unite: 'cl' })
    expect(lireQuantite('1 1/2 tasse')).toMatchObject({ valeur: 1.5, unite: 'tasse' })
    expect(lireQuantite('un peu')).toBeNull()
    expect(lireQuantite('')).toBeNull()
  })
  it('écriture en quarts', () => {
    expect(ecrireNombre(0.75, true)).toBe('¾')
    expect(ecrireNombre(2.25, true)).toBe('2 ¼')
    expect(ecrireNombre(3, true)).toBe('3')
    expect(ecrireNombre(12.5, false)).toBe('12,5')
  })
})

const recette = lireRecette(JSON.stringify({
  titre: 'Pâtes', portions: '2 personnes', personnes: 2, etapes: ['Cuire.'],
  ingredients: [
    { nom: 'oignon', quantite: '1' },
    { nom: 'poivron rouge', quantite: '1' },
    { nom: 'œufs', quantite: '3' },
    { nom: 'pâtes', quantite: '250 g (estimé)' },
    { nom: 'crème liquide', quantite: '20 cl' },
    { nom: 'concentré de tomate', quantite: '2 c. à soupe' },
    { nom: 'sel', quantite: '1 pincée' },
    { nom: 'parmesan', quantite: 'un peu' },
  ],
}))
const q = (r: ReturnType<typeof ajusterRecette>) => Object.fromEntries(r.ingredients.map((i) => [i.nom, i.quantite]))

describe('règle de 3 avec arrondis de cuisine', () => {
  it('pour 3 personnes au lieu de 2', () => {
    const r = ajusterRecette(recette, 2, 3)
    expect(r.portions).toBe('3 personnes')
    expect(q(r)).toEqual({
      oignon: '1 ½', 'poivron rouge': '1 ½', 'œufs': '5', 'pâtes': '380 g (estimé)', 'crème liquide': '30 cl',
      'concentré de tomate': '3 c. à soupe', sel: '2 pincées', parmesan: 'un peu',
    })
  })
  it('pour 1 personne : jamais 0 oignon, au moins 1 œuf', () => {
    const r = ajusterRecette(recette, 2, 1)
    expect(q(r).oignon).toBe('½')
    expect(q(r)['œufs']).toBe('2')
    expect(q(r).sel).toBe('1 pincée')
    expect(q(r)['pâtes']).toBe('130 g (estimé)')
  })
  it('pas de 0,378 oignon : 1 oignon pour 8 → pour 3 = ½', () => {
    const r = ajusterRecette(lireRecette('{"titre":"Soupe","personnes":8,"etapes":["a"],"ingredients":[{"nom":"oignon","quantite":"1"},{"nom":"bouillon","quantite":"2 l"}]}'), 8, 3)
    expect(q(r).oignon).toBe('½')
    // Les poids suivent l'arrondi réel (½ au lieu de 0,375), dans la limite de +25 % de la règle de 3.
    expect(q(r).bouillon).toBe('1 l')
  })
  it('même nombre : recette inchangée ; nombre de personnes lu dans « portions »', () => {
    expect(ajusterRecette(recette, 2, 2)).toBe(recette)
    expect(personnesDe(lireRecette('{"titre":"a","etapes":["b"],"portions":"6 parts"}'))).toBe(6)
    expect(personnesDe(lireRecette('{"titre":"a","etapes":["b"]}'))).toBeNull()
  })
})
