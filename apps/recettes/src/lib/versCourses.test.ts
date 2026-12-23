import { expect, it, vi } from 'vitest'
import type { Recette } from './recette'
import { avecRecette, listeVisee, sansRecette, type Liste } from './versCourses'

vi.mock('./supabase', () => ({ supabase: {} }))

const contenu = { titre: 'Quiche', portions: '', personnes: 4, ingredients: [{ nom: 'œufs', quantite: '4' }, { nom: 'lardons', quantite: '200 g' }] } as unknown as Recette
const fiche = { id: 'f1', titre: 'Quiche', contenu }
const ajouts = [{ id: 'a', texte: 'Lait', coche: false, rayon: 'cremerie', emoji: '🥛', note: 'bio' }]
const vide: Liste = { selection: [], coches: ['lardons', 'sel'], ajouts, version: 3 }

it('envoie une recette sans toucher aux articles de Courses, et remet ses ingrédients à prendre', () => {
  const l = avecRecette(vide, fiche, 6, true)
  expect(l.selection).toEqual([{ fiche: 'f1', personnes: 6, titre: 'Quiche', base: 4, ingredients: contenu.ingredients }])
  expect(l.coches).toEqual(['sel'])
  expect(l.ajouts).toBe(ajouts)
})
it('liste perso : seulement le lien vers la recette ; un second envoi change le nombre de personnes', () => {
  const l = avecRecette(avecRecette(vide, fiche, 4, false), fiche, 2, false)
  expect(l.selection).toEqual([{ fiche: 'f1', personnes: 2 }])
  expect(sansRecette(l, 'f1').selection).toEqual([])
})
it('vise la même liste que Courses', () => {
  const g = [{ id: 'g1', nom: 'Moto', foyer: false }, { id: 'g2', nom: 'Nous deux', foyer: true }]
  expect(listeVisee(null, g)).toBe('g2')
  expect(listeVisee('perso', g)).toBe('perso')
  expect(listeVisee('g1', g)).toBe('g1')
  expect(listeVisee('quitté', g)).toBe('perso')
})
