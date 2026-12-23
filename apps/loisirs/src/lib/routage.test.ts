import { beforeEach, describe, expect, it } from 'vitest'
import { assembler, calculer, lireBrouter, lireRoutes, noteBalade, REGLAGES_DEFAUT, urlBrouter, urlOsrm, variantesTrajet } from './routage'
import { oublierProfilMoto } from './profilMoto'
import { genererBoucles, capsPropositions } from './boucle'
import { destination, type Point } from './geo'

const pts: [number, number][] = [[5.72, 45.19], [5.9, 45.3]]

function reponseBrouter(trace: Point[], longueur: number) {
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { 'track-length': String(longueur), 'total-time': '3600', 'filtered ascend': '850' }, geometry: { type: 'LineString', coordinates: trace } }] }
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status })

/** Faux serveurs : envoi du profil moto, Overpass (aucun lieu par défaut), puis `routage` pour le reste. */
function serveurs(routage: (u: string) => Response | Promise<Response>, lieux: unknown[] = []) {
  return (async (u: string) => {
    if (u.endsWith('/brouter/profile')) return json({ profileid: 'custom_42' })
    if (u.includes('overpass')) return json({ elements: lieux })
    return routage(u)
  }) as typeof fetch
}

beforeEach(() => oublierProfilMoto())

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
  it('URL OSRM sans « exclude » (refusé par le serveur de démonstration)', () => {
    expect(urlOsrm(pts, REGLAGES_DEFAUT)).toMatch(/5\.720000,45\.190000;5\.900000,45\.300000\?overview=full&geometries=geojson$/)
  })
  it('lit la réponse BRouter (nombres en chaînes)', () => {
    const it = lireBrouter(reponseBrouter([[5.72, 45.19, 200], [5.8, 45.25, 400], [5.9, 45.3, 300]], 25432))
    expect(it).toMatchObject({ distance_m: 25432, duree_s: 3600, denivele_m: 850, source: 'brouter' })
    expect(it.trace[0]).toEqual([5.72, 45.19, 200])
  })
  it('URL BRouter avec le profil moto', () => {
    const u = new URL(urlBrouter(pts, REGLAGES_DEFAUT, 0, 'custom_42'))
    expect(u.searchParams.get('profile')).toBe('custom_42')
    expect(u.searchParams.get('profile:petites_routes')).toBe('1.5')
  })
  it('utilise le profil moto envoyé au serveur', async () => {
    const urls: string[] = []
    const f = serveurs((u) => { urls.push(u); return json(reponseBrouter(pts, 20000)) })
    await calculer(pts, REGLAGES_DEFAUT, { f })
    expect(new URL(urls[0]).searchParams.get('profile')).toBe('custom_42')
  })
  it('renvoie le profil si le serveur l’a oublié (réponse 500 vide)', async () => {
    let envois = 0, n = 0
    const f = (async (u: string) => {
      if (u.endsWith('/profile')) { envois++; return json({ profileid: `custom_${envois}` }) }
      n++
      return n === 1 ? new Response('', { status: 500 }) : json(reponseBrouter(pts, 20000))
    }) as typeof fetch
    const it = await calculer(pts, REGLAGES_DEFAUT, { f, attente: 0 })
    expect(it.source).toBe('brouter')
    expect(envois).toBe(2)
  })
  it('retombe sur car-vario si le profil est refusé', async () => {
    const urls: string[] = []
    const f = (async (u: string) => {
      if (u.endsWith('/profile')) return json({ profileid: 'custom_1', error: 'Profile error' })
      urls.push(u); return json(reponseBrouter(pts, 20000))
    }) as typeof fetch
    await calculer(pts, REGLAGES_DEFAUT, { f })
    expect(new URL(urls[0]).searchParams.get('profile')).toBe('car-vario')
  })
  it('réessaie quand BRouter est saturé', async () => {
    let n = 0
    const f = serveurs(() => (++n < 3 ? new Response('operation killed by thread-priority-watchdog after 0 seconds', { status: 500 }) : json(reponseBrouter(pts, 20000))))
    const it = await calculer(pts, REGLAGES_DEFAUT, { f, attente: 0 })
    expect(it.source).toBe('brouter')
    expect(n).toBe(3)
  })
  it('bascule sur OSRM si BRouter échoue', async () => {
    const urls: string[] = []
    const f = serveurs((u) => {
      urls.push(u)
      if (u.includes('brouter')) return new Response('datafile not found', { status: 500 })
      return json({ code: 'Ok', routes: [{ distance: 30000, duration: 1800, geometry: { coordinates: pts } }] })
    })
    const it = await calculer(pts, REGLAGES_DEFAUT, { f })
    expect(it.source).toBe('osrm')
    expect(urls).toHaveLength(2)
  })
  it('erreur claire si aucun service ne répond', async () => {
    const f = serveurs(() => new Response('down', { status: 503 }))
    await expect(calculer(pts, REGLAGES_DEFAUT, { f, attente: 0 })).rejects.toThrow(/Aucun service/)
  })
  it('saturé sur toute la boucle : calcule section par section', async () => {
    const trois: [number, number][] = [[5.72, 45.19], [5.8, 45.25], [5.9, 45.3]]
    const tailles: number[] = []
    const f = serveurs((u) => {
      const lonlats = new URL(u).searchParams.get('lonlats')!.split('|')
      tailles.push(lonlats.length)
      if (lonlats.length > 2) return new Response('operation killed by thread-priority-watchdog after 0 seconds', { status: 400 })
      return json(reponseBrouter(lonlats.map((x) => x.split(',').map(Number) as Point), 10000))
    })
    const it = await calculer(trois, REGLAGES_DEFAUT, { f, attente: 0 })
    expect(it).toMatchObject({ source: 'brouter', distance_m: 20000, duree_s: 7200 })
    expect(it.trace).toHaveLength(3) // le point commun n'est pas doublé
    expect(it.secours_m).toBeUndefined()
    expect(tailles).toEqual([3, 3, 2, 2]) // 2 essais d'un coup, puis les 2 sections
  })
  it('une section qui ne passe pas est calculée seule par OSRM', async () => {
    const trois: [number, number][] = [[5.72, 45.19], [5.8, 45.25], [5.9, 45.3]]
    const f = serveurs((u) => {
      if (u.includes('osrm')) return json({ code: 'Ok', routes: [{ distance: 4000, duration: 300, geometry: { coordinates: [[5.8, 45.25], [5.9, 45.3]] } }] })
      const lonlats = new URL(u).searchParams.get('lonlats')!.split('|')
      if (lonlats.length > 2 || lonlats[0].startsWith('5.8')) return new Response('operation killed by thread-priority-watchdog after 0 seconds', { status: 400 })
      return json(reponseBrouter(lonlats.map((x) => x.split(',').map(Number) as Point), 16000))
    })
    const it = await calculer(trois, REGLAGES_DEFAUT, { f, attente: 0 })
    expect(it).toMatchObject({ source: 'brouter', distance_m: 20000, secours_m: 4000 })
  })
  it('assemble la part de petites routes au prorata des distances', () => {
    const a = { trace: [[0, 0], [1, 0]] as Point[], distance_m: 3000, duree_s: 1, denivele_m: 10, sinuosite: 0, source: 'brouter' as const, routes: { petites: 1, grandes: 0, urbain: 0 } }
    const b = { ...a, trace: [[1, 0], [2, 0]] as Point[], distance_m: 1000, routes: { petites: 0, grandes: 1, urbain: 1 } }
    expect(assembler([a, b]).routes).toEqual({ petites: 0.75, grandes: 0.25, urbain: 0.25 })
  })
  it('lit la part de petites routes, grandes routes et ville', () => {
    const entete = ['Longitude', 'Latitude', 'Elevation', 'Distance', 'CostPerKm', 'ElevCost', 'TurnCost', 'NodeCost', 'InitialCost', 'WayTags', 'NodeTags', 'Time', 'Energy']
    const ligne = (d: number, tags: string) => ['0', '0', '0', String(d), '0', '0', '0', '0', '0', tags, '', '0', '0']
    const r = lireRoutes([entete, ligne(600, 'highway=tertiary surface=asphalt'), ligne(300, 'highway=primary maxspeed=50'), ligne(100, 'highway=residential')])
    expect(r).toEqual({ petites: 0.6, grandes: 0.3, urbain: 0.4 })
    expect(noteBalade({ sinuosite: 60, routes: r })).toBeGreaterThan(noteBalade({ sinuosite: 60, routes: { petites: 0.2, grandes: 0.7, urbain: 0.5 } }))
  })
  it('variantes classées de la plus sinueuse à la moins sinueuse, sans doublon', async () => {
    const droite: Point[] = [[5.72, 45.19], [5.9, 45.3]]
    const lacets: Point[] = [[5.72, 45.19]]
    for (let i = 0; i < 40; i++) lacets.push(destination(lacets[i], i % 2 ? 20 : 80, 300))
    const f = serveurs((u) => {
      const v = new URL(u).searchParams.get('alternativeidx')
      return json(reponseBrouter(v === '1' ? lacets : droite, v === '2' ? 20050 : v === '1' ? 30000 : 20000))
    })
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
    const f = serveurs((u) => {
      n++
      const lonlats = new URL(u).searchParams.get('lonlats')!.split('|').map((s) => s.split(',').map(Number) as Point)
      // Première réponse de chaque boucle trop courte (60 %), la seconde juste.
      const longueur = n === 1 ? 60000 : 100000
      expect(lonlats[0]).toEqual(lonlats[lonlats.length - 1]) // départ = arrivée
      return json(reponseBrouter(lonlats, longueur))
    })
    const res = await genererBoucles([5.72, 45.19], 100, 'hasard', REGLAGES_DEFAUT, { f, attente: 0, graine: 7 })
    expect(res).toHaveLength(3)
    expect(n).toBe(4) // 2 requêtes pour la première (recalibrage), puis 1 par boucle grâce au facteur appris
    expect(res.every((r) => r.distance_m === 100000)).toBe(true)
  })
  it('retire une étape qui tombe sur une route isolée', async () => {
    let n = 0
    const longueurs: number[] = []
    const f = serveurs((u) => {
      n++
      const lonlats = new URL(u).searchParams.get('lonlats')!.split('|')
      longueurs.push(lonlats.length)
      if (n === 1) return new Response('target island detected for section 1', { status: 400 })
      return json(reponseBrouter(lonlats.map((s) => s.split(',').map(Number) as Point), 100000))
    })
    const res = await genererBoucles([4.1, 45.6], 100, 'N', REGLAGES_DEFAUT, { f, attente: 0, nb: 1 })
    expect(res).toHaveLength(1)
    expect(longueurs.slice(0, 2)).toEqual([6, 5]) // départ + 4 étapes + retour, puis une étape de moins
  })
  it('message clair si le départ est sur une route isolée', async () => {
    const f = serveurs(() => new Response('target island detected for section 4', { status: 400 }))
    await expect(genererBoucles([4.2, 45.6], 100, 'N', REGLAGES_DEFAUT, { f, attente: 0, nb: 1 })).rejects.toThrow(/Le départ est sur une route isolée/)
  })
})
