import { describe, expect, it } from 'vitest'
import { calculer, lireBrouter, REGLAGES_DEFAUT, urlBrouter, urlOsrm, variantesTrajet } from './routage'
import { genererBoucles, capsPropositions } from './boucle'
import { destination, type Point } from './geo'

const pts: [number, number][] = [[5.72, 45.19], [5.9, 45.3]]

function reponseBrouter(trace: Point[], longueur: number) {
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { 'track-length': String(longueur), 'total-time': '3600', 'filtered ascend': '850' }, geometry: { type: 'LineString', coordinates: trace } }] }
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status })

describe('routage', () => {
  it('URL BRouter avec les réglages moto', () => {
    const u = new URL(urlBrouter(pts, REGLAGES_DEFAUT, 1))
    expect(u.searchParams.get('lonlats')).toBe('5.720000,45.190000|5.900000,45.300000')
    expect(u.searchParams.get('profile')).toBe('car-vario')
    expect(u.searchParams.get('profile:avoid_motorways')).toBe('1')
    expect(u.searchParams.get('profile:avoid_toll')).toBe('1')
    expect(u.searchParams.get('profile:vmax')).toBe('70')
    expect(u.searchParams.get('alternativeidx')).toBe('1')
    expect(u.searchParams.get('format')).toBe('geojson')
  })
  it('URL OSRM sans autoroute ni péage', () => {
    expect(urlOsrm(pts, REGLAGES_DEFAUT)).toContain('5.720000,45.190000;5.900000,45.300000?overview=full&geometries=geojson&exclude=motorway%2Ctoll')
  })
  it('lit la réponse BRouter (nombres en chaînes)', () => {
    const it = lireBrouter(reponseBrouter([[5.72, 45.19, 200], [5.8, 45.25, 400], [5.9, 45.3, 300]], 25432))
    expect(it).toMatchObject({ distance_m: 25432, duree_s: 3600, denivele_m: 850, source: 'brouter' })
    expect(it.trace[0]).toEqual([5.72, 45.19, 200])
  })
  it('bascule sur OSRM si BRouter échoue', async () => {
    const urls: string[] = []
    const f = (async (u: string) => {
      urls.push(u)
      if (u.includes('brouter')) return new Response('datafile not found', { status: 500 })
      return json({ code: 'Ok', routes: [{ distance: 30000, duration: 1800, geometry: { coordinates: pts } }] })
    }) as typeof fetch
    const it = await calculer(pts, REGLAGES_DEFAUT, { f })
    expect(it.source).toBe('osrm')
    expect(urls).toHaveLength(2)
  })
  it('erreur claire si aucun service ne répond', async () => {
    const f = (async () => new Response('down', { status: 503 })) as typeof fetch
    await expect(calculer(pts, REGLAGES_DEFAUT, { f })).rejects.toThrow(/Aucun service/)
  })
  it('variantes classées de la plus sinueuse à la moins sinueuse, sans doublon', async () => {
    const droite: Point[] = [[5.72, 45.19], [5.9, 45.3]]
    const lacets: Point[] = [[5.72, 45.19]]
    for (let i = 0; i < 40; i++) lacets.push(destination(lacets[i], i % 2 ? 20 : 80, 300))
    const f = (async (u: string) => {
      const v = new URL(u).searchParams.get('alternativeidx')
      return json(reponseBrouter(v === '1' ? lacets : droite, v === '2' ? 20050 : v === '1' ? 30000 : 20000))
    }) as typeof fetch
    const res = await variantesTrajet(pts, REGLAGES_DEFAUT, { f, attente: 0 })
    expect(res).toHaveLength(2) // la variante 2 (20 050 m) est un doublon de la 0
    expect(res[0].distance_m).toBe(30000)
  })
})

describe('boucles', () => {
  it('caps autour de la direction choisie', () => {
    const c = capsPropositions('E', 3, 1)
    expect(c[0]).toBeGreaterThan(80); expect(c[0]).toBeLessThan(100)
    expect(c).toHaveLength(3)
  })
  it('recalibre une boucle trop courte et trie par sinuosité', async () => {
    let n = 0
    const f = (async (u: string) => {
      n++
      const lonlats = new URL(u).searchParams.get('lonlats')!.split('|').map((s) => s.split(',').map(Number) as Point)
      // Première réponse de chaque boucle trop courte (60 %), la seconde juste.
      const longueur = n === 1 ? 60000 : 100000
      expect(lonlats[0]).toEqual(lonlats[lonlats.length - 1]) // départ = arrivée
      return json(reponseBrouter(lonlats, longueur))
    }) as typeof fetch
    const res = await genererBoucles([5.72, 45.19], 100, 'hasard', REGLAGES_DEFAUT, { f, attente: 0, graine: 7 })
    expect(res).toHaveLength(3)
    expect(n).toBe(4) // 2 requêtes pour la première (recalibrage), puis 1 par boucle grâce au facteur appris
    expect(res.every((r) => r.distance_m === 100000)).toBe(true)
  })
})
