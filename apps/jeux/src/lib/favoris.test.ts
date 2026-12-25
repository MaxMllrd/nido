import { expect, it, vi } from 'vitest'

const base = vi.hoisted(() => ({ ligne: null as null | { preferences: Record<string, unknown> } }))
vi.mock('./supabase', () => ({
  supabase: { from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: base.ligne, error: null }) }) }),
    upsert: async (l: { preferences: Record<string, unknown> }) => { base.ligne = l; return { error: null } },
  }) },
}))
import { ecrireFavoris, lireFavoris, nettoyer } from './favoris'

it('les favoris se rangent sans toucher aux autres préférences', async () => {
  base.ligne = { preferences: { theme: 'sombre', notifications: { jeux: false } } }
  expect(await lireFavoris('u')).toEqual([])
  await ecrireFavoris('u', ['tarot', 'quiz'])
  expect(await lireFavoris('u')).toEqual(['tarot', 'quiz'])
  expect(base.ligne?.preferences).toEqual({ theme: 'sombre', notifications: { jeux: false }, jeux_favoris: ['tarot', 'quiz'] })
})
it('une valeur abîmée ne casse pas l’accueil', () => {
  expect(nettoyer({ a: 1 })).toEqual([])
  expect(nettoyer(['quiz', 3, 'quiz'])).toEqual(['quiz'])
})
