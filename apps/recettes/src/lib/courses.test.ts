import { describe, expect, it } from 'vitest'
import { cleProduit, rayonDe, regrouper, texteCourses } from './courses'

const q = (l: ReturnType<typeof regrouper>) => Object.fromEntries(l.map((x) => [x.cle, x.quantite]))

describe('même produit malgré des noms différents', () => {
  it('pluriels, accents, préparation et parenthèses', () => {
    expect(cleProduit('Oignons')).toBe('oignon')
    expect(cleProduit('oignon jaune (émincé)')).toBe('oignon')
    expect(cleProduit('Échalote ciselée')).toBe('echalote')
    expect(cleProduit('pâtes (penne)')).toBe('pates')
    expect(cleProduit("gousses d'ail")).toBe('ail')
    expect(cleProduit('Parmesan râpé')).toBe('parmesan')
    expect(cleProduit('citron non traité (zeste et jus)')).toBe('citron')
    expect(cleProduit('crème liquide entière')).toBe('creme liquide')
    expect(cleProduit("huile d'olive")).toBe('huile d olive')
    expect(cleProduit('Œufs')).not.toBe('')
    expect(cleProduit('crème fraîche')).not.toBe(cleProduit('crème liquide'))
  })
})

describe('regroupement de plusieurs recettes', () => {
  const lignes = regrouper([
    {
      titre: 'Pâtes jambon',
      ingredients: [
        { nom: 'pâtes (penne)', quantite: '380 g (estimé)' },
        { nom: 'échalote', quantite: '1 ½' },
        { nom: 'crème liquide', quantite: '30 cl' },
        { nom: "gousse d'ail", quantite: '1' },
        { nom: 'sel', quantite: '' },
        { nom: 'parmesan râpé', quantite: 'un peu' },
      ],
    },
    {
      titre: 'Gratin',
      ingredients: [
        { nom: 'Pâtes', quantite: '0,5 kg' },
        { nom: 'Échalotes', quantite: '2' },
        { nom: 'crème liquide entière', quantite: '100 ml' },
        { nom: 'crème liquide entière', quantite: '2 c. à soupe' },
        { nom: 'ail', quantite: '2 gousses' },
        { nom: 'Parmesan', quantite: '50 g' },
        { nom: 'œufs', quantite: '3' },
        { nom: 'paprika', quantite: '1 c. à café' },
        { nom: 'paprika', quantite: '1 c. à soupe' },
      ],
    },
  ])
  it('additionne en convertissant les unités', () => {
    const t = q(lignes)
    expect(t.pates).toBe('880 g')
    expect(t.echalote).toBe('3 ½')
    expect(t['creme liquide']).toBe('43 cl') // 300 + 100 + 2 × 15 ml
    expect(t.ail).toBe('3 gousses')
    expect(t.parmesan).toBe('50 g') // « un peu » + 50 g : on garde le chiffre
    expect(t.sel).toBe('selon besoin')
    expect(t.paprika).toBe('1 ¼ c. à soupe') // 1 + ⅓ arrondi au quart
  })
  it('garde la trace des recettes et range par rayon', () => {
    const pates = lignes.find((l) => l.cle === 'pates')!
    expect(pates.recettes).toEqual(['Pâtes jambon', 'Gratin'])
    expect(pates.rayon).toBe('epicerie')
    expect(lignes[0].rayon).toBe('fruits-legumes')
    expect(rayonDe('lait de coco')).toBe('epicerie')
    expect(rayonDe('lardons')).toBe('boucherie')
    expect(rayonDe('oeuf')).toBe('cremerie')
  })
  it('ce qui ne s’additionne pas reste côte à côte', () => {
    const l = regrouper([
      { titre: 'A', ingredients: [{ nom: 'tomates', quantite: '2' }] },
      { titre: 'B', ingredients: [{ nom: 'tomate', quantite: '200 g' }] },
      { titre: 'C', ingredients: [{ nom: 'farine', quantite: '1,2 kg' }, { nom: 'lait', quantite: '1,5 l' }] },
    ])
    expect(q(l).tomate).toBe('2 + 200 g')
    expect(q(l).farine).toBe('1,2 kg')
    expect(q(l).lait).toBe('1,5 l')
  })
  it('texte à copier, sans ce qui est coché', () => {
    const t = texteCourses(lignes, new Set(['sel']), [{ texte: 'papier toilette', coche: false }, { texte: 'café', coche: true }])
    expect(t).toContain('FRUITS ET LÉGUMES\n- Ail : 3 gousses\n- Échalote : 3 ½')
    expect(t).not.toContain('Sel')
    expect(t).toContain('EN PLUS\n- papier toilette')
    expect(t).not.toContain('café')
  })
})
