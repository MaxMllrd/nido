import { describe, expect, it } from 'vitest'
import { infosUtiles, placer, plusLongSansEssence, pointsAvecArrets, memeLieu, type Arret } from './arrets'
import { lireGpx, versGpx } from './gpx'
import { overpass, SERVEURS_OVERPASS } from './overpass'
import type { Point } from './geo'

// Une route droite vers l'est : un point tous les ~730 m (0,01° de longitude à 48,8°), 101 points ≈ 73 km.
const route: Point[] = Array.from({ length: 101 }, (_, i) => [2 + i * 0.01, 48.8])
const arret = (nom: string, lon: number, categorie = 'essence', lat = 48.801): Arret => ({ nom, categorie, lon, lat })

describe('arrêts', () => {
  it('place les arrêts dans l’ordre de la balade, avec leur kilomètre', () => {
    const p = placer(route, [arret('Loin', 2.9), arret('Près', 2.1)])
    expect(p.map((a) => a.nom)).toEqual(['Près', 'Loin'])
    expect(p[0].km).toBeCloseTo(7.3, 0)
    expect(p[0].ecart_m).toBeLessThan(150)
  })
  it('glisse les arrêts entre les points de passage, à leur place', () => {
    const points: [number, number][] = [[2, 48.8], [2.5, 48.8], [3, 48.8]]
    const res = pointsAvecArrets(points, route, [arret('B', 2.8), arret('A', 2.2)])
    expect(res).toEqual([[2, 48.8], [2.2, 48.801], [2.5, 48.8], [2.8, 48.801], [3, 48.8]])
  })
  it('boucle : le retour au départ reste à la fin', () => {
    const boucle: Point[] = [...route, ...route.slice().reverse().map((p) => [p[0], p[1] + 0.05] as Point)]
    const pts: [number, number][] = [[2, 48.8], [3, 48.8], [2, 48.8]]
    const res = pointsAvecArrets(pts, boucle, [arret('Retour', 2.5, 'cafe', 48.851)])
    expect(res[res.length - 1]).toEqual([2, 48.8])
    expect(res[2]).toEqual([2.5, 48.851]) // après le point le plus à l'est, sur le chemin du retour
  })
  it('jamais plus de 30 points : on garde les arrêts', () => {
    const points: [number, number][] = route.filter((_, i) => i % 4 === 0).map((p) => [p[0], p[1]])
    const arrets = Array.from({ length: 10 }, (_, i) => arret(`A${i}`, 2.05 + i * 0.09))
    const res = pointsAvecArrets(points, route, arrets)
    expect(res).toHaveLength(30)
    for (const a of arrets) expect(res).toContainEqual([a.lon, a.lat])
    expect(res[0]).toEqual(points[0]); expect(res[29]).toEqual(points[points.length - 1])
  })
  it('garde seulement les informations utiles d’OpenStreetMap', () => {
    expect(infosUtiles({ opening_hours: '24/7', brand: 'Total', 'fuel:diesel': 'yes', 'contact:phone': '+33 1' }))
      .toEqual({ horaires: '24/7', marque: 'Total', tel: '+33 1' })
  })
  it('repère le plus long trajet sans essence', () => {
    expect(plusLongSansEssence(route, placer(route, [arret('Mi-chemin', 2.5)]))).toBe(37)
    expect(plusLongSansEssence(route, [])).toBe(73)
  })
  it('reconnaît un même lieu', () => {
    expect(memeLieu({ ...arret('X', 2), osm_id: 'node/1' }, { ...arret('Y', 3), osm_id: 'node/1' })).toBe(true)
    expect(memeLieu(arret('X', 2), arret('X', 2.5))).toBe(false)
  })
  it('GPX : les arrêts partent en points d’intérêt et reviennent à l’import', () => {
    const gpx = versGpx({ nom: 'Balade', trace: route, arrets: [arret('Total & Cie', 2.5), arret('Chez Lulu', 2.7, 'resto')] })
    expect(gpx).toContain('<sym>Gas Station</sym>')
    expect(gpx).toContain('Total &amp; Cie')
    const lu = lireGpx(gpx)
    expect(lu.nom).toBe('Balade')
    expect(lu.arrets).toEqual([arret('Total & Cie', 2.5), arret('Chez Lulu', 2.7, 'resto')])
  })
})

describe('serveurs Overpass', () => {
  it('passe au serveur de secours si le premier est saturé', async () => {
    const appels: string[] = []
    const f = (async (u: string) => {
      appels.push(u)
      return u === SERVEURS_OVERPASS[0] ? new Response('busy', { status: 504 }) : new Response('{"elements":[]}')
    }) as typeof fetch
    expect(await overpass('[out:json];', f)).toEqual({ elements: [] })
    expect(appels).toEqual(SERVEURS_OVERPASS)
  })
  it('une requête refusée n’est pas renvoyée ailleurs', async () => {
    let n = 0
    const f = (async () => { n++; return new Response('bad', { status: 400 }) }) as typeof fetch
    await expect(overpass('x', f)).rejects.toThrow(/indisponible \(400\)/)
    expect(n).toBe(1)
  })
  it('tous saturés : message clair', async () => {
    const f = (async () => { throw new TypeError('Failed to fetch') }) as typeof fetch
    await expect(overpass('x', f)).rejects.toThrow(/saturé/)
  })
})
