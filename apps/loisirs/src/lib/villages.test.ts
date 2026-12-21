import { describe, expect, it } from 'vitest'
import { choisirEtapes, densite, lireLieux, requeteLieux, type Lieu } from './villages'
import { liensGoogleMaps, pointsReguliers, pointsRoute, pointsWaze } from './navigation'
import { destination, distance, longueur, type Point } from './geo'

const ville: Lieu = { lon: 2.36, lat: 48.94, nom: 'Saint-Denis', genre: 'city' }
const bourgs: Lieu[] = [0, 1, 2].map((i) => ({ lon: 2.40 + i * 0.03, lat: 48.91, nom: `Bourg ${i}`, genre: 'town' }))
const villageUrbain: Lieu = { lon: 2.34, lat: 48.945, nom: 'L’Île-Saint-Denis', genre: 'village' }
const villageCalme: Lieu = { lon: 2.62, lat: 49.12, nom: 'Ève', genre: 'village' }
const hameau: Lieu = { lon: 2.60, lat: 49.10, nom: 'Le Hameau', genre: 'hamlet' }
const lieux = [ville, ...bourgs, villageUrbain, villageCalme, hameau]

describe('étapes dans des villages calmes', () => {
  it('densité forte près d’une ville, nulle à la campagne', () => {
    expect(densite([villageUrbain.lon, villageUrbain.lat], lieux)).toBeGreaterThan(2)
    expect(densite([villageCalme.lon, villageCalme.lat], lieux)).toBe(0)
  })
  it('ne choisit jamais un village collé à une ville', () => {
    const { points, noms } = choisirEtapes([[2.345, 48.94]], lieux, 40000)
    expect(noms[0]).not.toBe('L’Île-Saint-Denis')
    expect(['Ève', 'Le Hameau']).toContain(noms[0])
    expect(points).toHaveLength(1)
  })
  it('retire un point en ville quand aucun village calme n’est à portée', () => {
    const { points } = choisirEtapes([[2.36, 48.94]], lieux, 3000)
    expect(points).toHaveLength(0)
  })
  it('garde le point idéal s’il est déjà à la campagne', () => {
    const { points, noms } = choisirEtapes([[3.5, 47.5]], lieux, 3000)
    expect(points).toEqual([[3.5, 47.5]])
    expect(noms).toEqual(['Point de passage'])
  })
  it('ne prend pas deux fois le même village', () => {
    const { noms } = choisirEtapes([[2.62, 49.12], [2.62, 49.121]], lieux, 20000)
    expect(new Set(noms).size).toBe(2)
  })
  it('requête et lecture Overpass', () => {
    expect(requeteLieux([2.35, 48.85], 10000)).toMatch(/node\["place"~"\^\(village\|hamlet\|city\|town\|suburb\)\$"\]\(48\.7\d+,2\.2\d+,48\.9\d+,2\.4\d+\)/)
    expect(lireLieux({ elements: [{ lon: 1, lat: 2, tags: { place: 'village', name: 'X' } }, { lon: 1 }] })).toEqual([{ lon: 1, lat: 2, nom: 'X', genre: 'village' }])
  })
})

/** Ligne droite de `km` km vers l'est, un point tous les 500 m. */
function ligne(km: number): Point[] {
  const t: Point[] = [[2, 48]]
  for (let i = 0; i < km * 2; i++) t.push(destination(t[i], 90, 500))
  return t
}

describe('envoi vers un GPS', () => {
  it('points réguliers le long du tracé, sans doublon à l’arrivée', () => {
    const p = pointsReguliers(ligne(100), 12000)
    expect(p.map((x) => x.km)).toEqual([12, 24, 36, 48, 60, 72, 84])
    expect(distance([2, 48], [p[0].lon, p[0].lat])).toBeGreaterThan(11900)
  })
  it('Google Maps : parties de 3 étapes au plus, la dernière finit à l’arrivée', () => {
    const parties = liensGoogleMaps(ligne(100))
    expect(parties.length).toBe(3)
    expect(parties[0].titre).toBe('Partie 1 sur 3')
    for (const p of parties) {
      const u = new URL(p.url)
      expect(u.origin + u.pathname).toBe('https://www.google.com/maps/dir/')
      expect(u.searchParams.get('api')).toBe('1')
      expect(u.searchParams.get('avoid')).toBe('highways,tolls')
      expect((u.searchParams.get('waypoints') ?? '').split('|').filter(Boolean).length).toBeLessThanOrEqual(3)
    }
    const fin = ligne(100).at(-1)!
    expect(new URL(parties[2].url).searchParams.get('destination')).toBe(`${fin[1].toFixed(5)},${fin[0].toFixed(5)}`)
  })
  it('Google Maps : une seule partie pour une petite balade', () => {
    expect(liensGoogleMaps(ligne(30)).map((p) => p.titre)).toEqual(['Toute la balade'])
  })
  it('Waze : une destination par lien, mode moto sans autoroute', () => {
    const w = pointsWaze(ligne(30))
    expect(w.map((x) => x.titre)).toEqual(['km 12', 'Arrivée'])
    const u = new URL(w[0].url)
    expect(u.host).toBe('waze.com')
    expect(u.searchParams.get('navigate')).toBe('yes')
    expect(u.searchParams.get('vehicle_type')).toBe('motorcycle')
    expect(u.searchParams.get('avoid_freeways')).toBe('t')
  })
  it('points de route du GPX : départ, un tous les 5 km, arrivée', () => {
    const r = pointsRoute(ligne(30))
    expect(r).toHaveLength(2 + 5)
    expect(r[0]).toEqual([2, 48])
  })
})

describe('allers-retours', () => {
  it('coupe une impasse parcourue aller et retour', async () => {
    const { couperAllersRetours } = await import('./boucle')
    const a: Point = [2, 48], b: Point = [2.01, 48], c: Point = [2.02, 48], cul: Point = [2.02, 48.01], d: Point = [2.03, 48]
    expect(couperAllersRetours([a, b, c, cul, c, d])).toEqual([a, b, c, d])
  })
  it('garde une vraie boucle (départ = arrivée)', async () => {
    const { couperAllersRetours } = await import('./boucle')
    const t = ligne(10)
    const boucle = [...t, ...t.slice(0, -1).reverse()]
    expect(couperAllersRetours(boucle)).toHaveLength(boucle.length)
  })
})

describe('allers-retours (suite)', () => {
  it('coupe un aller-retour avec un tour de place au bout', async () => {
    const { couperAllersRetours } = await import('./boucle')
    const route = ligne(3) // 3 km vers l'est
    const entree = route[2]
    const impasse: Point[] = [entree]
    for (let i = 0; i < 6; i++) impasse.push(destination(impasse[i], 0, 200)) // 1,2 km vers le nord
    const bout = impasse[impasse.length - 1]
    const place: Point[] = [destination(bout, 90, 40), destination(destination(bout, 90, 40), 180, 40)]
    const retour = impasse.slice(0, -1).reverse().map((p) => destination(p, 90, 6) as Point) // autre côté de la route
    const t = [...route.slice(0, 2), ...impasse, ...place, ...retour, ...route.slice(3)]
    const c = couperAllersRetours(t)
    expect(longueur(c)).toBeLessThan(3100)
  })
  it('garde des lacets (virages en épingle)', async () => {
    const { couperAllersRetours } = await import('./boucle')
    const t: Point[] = [[6, 45]]
    for (let l = 0; l < 6; l++) {
      for (let i = 0; i < 5; i++) t.push(destination(t[t.length - 1], l % 2 ? 270 : 90, 100))
      t.push(destination(t[t.length - 1], 0, 15))
    }
    expect(couperAllersRetours(t)).toHaveLength(t.length)
  })
})
