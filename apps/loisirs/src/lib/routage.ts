// Calcul d'itinéraire avec des services GRATUITS et ouverts (détail, licences et limites : README.md).
//
// 1. BRouter (brouter.de, logiciel MIT, données OpenStreetMap) avec notre profil « balade moto »
//    (profilMoto.ts : petites routes, villes contournées). Si le serveur refuse le profil, on retombe
//    sur son profil « car-vario » réglé au mieux.
// 2. Secours : serveur de démonstration OSRM (router.project-osrm.org, BSD-2), voiture, sans autoroute.
//
// Les deux sont des serveurs publics gérés par des bénévoles : pas de clé, pas de quota écrit, mais un usage
// raisonnable est attendu (une requête à la fois, pas d'usage massif). L'appli n'envoie une requête que
// lorsqu'on clique sur « Générer », jamais en continu.
import { denivele, sinuosite, type Point } from './geo'
import { idProfilMoto, oublierProfilMoto } from './profilMoto'

export type Reglages = {
  eviterAutoroutes: boolean
  eviterPeages: boolean
  eviterNonRevetu: boolean
  contournerVilles: boolean
  /** « tranquille » = petites routes au maximum ; « rapide » = accepte plus de nationales pour aller plus vite. */
  style: 'tranquille' | 'equilibre' | 'rapide'
}

export const REGLAGES_DEFAUT: Reglages = {
  eviterAutoroutes: true,
  eviterPeages: true,
  eviterNonRevetu: true,
  contournerVilles: true,
  style: 'tranquille',
}

/** Part du trajet (0 à 1) par type de route, lue dans les détails renvoyés par BRouter. */
export type Routes = { petites: number; grandes: number; urbain: number }

export type Itineraire = {
  trace: Point[]
  routes?: Routes
  distance_m: number
  duree_s: number
  denivele_m: number
  sinuosite: number
  source: 'brouter' | 'osrm'
  /** Mètres calculés par le secours OSRM quand seules quelques sections n'ont pas pu passer par BRouter. */
  secours_m?: number
}

const VITESSE: Record<Reglages['style'], number> = { tranquille: 70, equilibre: 90, rapide: 110 }
const PETITES_ROUTES: Record<Reglages['style'], number> = { tranquille: 1.5, equilibre: 1, rapide: 0.4 }

export const SERVEURS = {
  brouter: 'https://brouter.de/brouter',
  osrm: 'https://router.project-osrm.org/route/v1/driving',
}

type Fetch = typeof fetch

const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

function coords(points: [number, number][]) {
  if (points.length < 2) throw new Error('Il faut au moins un départ et une arrivée.')
  if (points.length > 30) throw new Error('30 points de passage au maximum.')
  return points.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`)
}

/** `profil` : identifiant « custom_… » du profil moto, ou « car-vario » en secours. */
export function urlBrouter(points: [number, number][], r: Reglages, variante = 0, profil = 'car-vario'): string {
  const q = new URLSearchParams({
    lonlats: coords(points).join('|'),
    profile: profil,
    alternativeidx: String(variante),
    format: 'geojson',
  })
  q.set('profile:avoid_motorways', r.eviterAutoroutes ? '1' : '0')
  q.set('profile:avoid_toll', r.eviterPeages ? '1' : '0')
  q.set('profile:avoid_unpaved', r.eviterNonRevetu ? '1' : '0')
  q.set('profile:consider_town', r.contournerVilles ? '1' : '0')
  q.set('profile:vmax', String(VITESSE[r.style]))
  if (profil !== 'car-vario') q.set('profile:petites_routes', String(PETITES_ROUTES[r.style]))
  return `${SERVEURS.brouter}?${q.toString()}`
}

// Le serveur de démonstration refuse tout paramètre « exclude » (« Exclude flag combination is not
// supported », vérifié le 21/12/2026 pour motorway, toll et ferry) : en secours, l'itinéraire peut donc
// passer par l'autoroute. L'appli le signale par un badge « secours ».
export function urlOsrm(points: [number, number][], _r: Reglages): string {
  const q = new URLSearchParams({ overview: 'full', geometries: 'geojson' })
  return `${SERVEURS.osrm}/${coords(points).join(';')}?${q.toString()}`
}

/** Erreur du service, avec le code HTTP (0 si la réponse n'était pas lisible). */
export class ErreurService extends Error {
  constructor(message: string, public statut: number) { super(message) }
}

async function obtenir(url: string, f: Fetch, signal?: AbortSignal): Promise<unknown> {
  const rep = await f(url, { signal })
  const texte = await rep.text()
  if (!rep.ok) throw new ErreurService(texte.slice(0, 200).trim() || `Erreur ${rep.status}`, rep.status)
  try {
    return JSON.parse(texte)
  } catch {
    throw new Error(texte.slice(0, 200))
  }
}

/** Réponse GeoJSON de BRouter → itinéraire. Les propriétés numériques y sont des chaînes. */
export function lireBrouter(json: unknown): Itineraire {
  const f = (json as { features?: { properties?: Record<string, unknown>; geometry?: { coordinates?: number[][] } }[] })?.features?.[0]
  const c = f?.geometry?.coordinates
  if (!c || c.length < 2) throw new Error('BRouter n’a pas trouvé de route.')
  const trace = c.map((p) => (p.length > 2 && Number.isFinite(p[2]) ? [p[0], p[1], p[2]] : [p[0], p[1]]) as Point)
  const n = (k: string) => Number(f?.properties?.[k] ?? NaN)
  const d = n('track-length')
  return {
    trace,
    routes: lireRoutes(f?.properties?.messages),
    distance_m: Math.round(Number.isFinite(d) ? d : 0),
    duree_s: Math.round(n('total-time') || 0),
    denivele_m: Math.round(n('filtered ascend') || denivele(trace)),
    sinuosite: sinuosite(trace),
    source: 'brouter',
  }
}

export function lireOsrm(json: unknown): Itineraire {
  const j = json as { code?: string; message?: string; routes?: { distance: number; duration: number; geometry: { coordinates: number[][] } }[] }
  const r = j?.routes?.[0]
  if (j?.code !== 'Ok' || !r) throw new Error(j?.message || 'OSRM n’a pas trouvé de route.')
  const trace = r.geometry.coordinates.map((p) => [p[0], p[1]] as Point)
  return { trace, distance_m: Math.round(r.distance), duree_s: Math.round(r.duration), denivele_m: 0, sinuosite: sinuosite(trace), source: 'osrm' }
}

const PETITES = /^highway=(secondary|tertiary|unclassified)(_link)?$/
const GRANDES = /^highway=(motorway|trunk|primary)(_link)?$/
const URBAIN = /^(maxspeed=(50|30|20|urban)|highway=(residential|living_street))$/

/**
 * Détails BRouter (« messages » : une ligne par tronçon, la première donne les colonnes) → part du trajet
 * sur petites routes (départementales, communales), grandes routes (nationales, voies rapides) et en ville.
 */
export function lireRoutes(messages: unknown): Routes | undefined {
  if (!Array.isArray(messages) || messages.length < 2) return undefined
  const entete = messages[0] as string[]
  const iD = entete.indexOf('Distance')
  const iT = entete.indexOf('WayTags')
  if (iD < 0 || iT < 0) return undefined
  let total = 0, petites = 0, grandes = 0, urbain = 0
  for (const ligne of messages.slice(1) as string[][]) {
    const d = Number(ligne[iD]) || 0
    const tags = String(ligne[iT] ?? '').split(' ')
    total += d
    if (tags.some((t) => PETITES.test(t))) petites += d
    else if (tags.some((t) => GRANDES.test(t))) grandes += d
    if (tags.some((t) => URBAIN.test(t))) urbain += d
  }
  if (!total) return undefined
  const r = (x: number) => Math.round((x / total) * 100) / 100
  return { petites: r(petites), grandes: r(grandes), urbain: r(urbain) }
}

/**
 * Note « balade » de 0 à 100 pour classer les propositions : petites routes, virages, peu de ville et de
 * grandes routes. Sans détails (OSRM), on ne juge que les virages.
 */
export function noteBalade(it: Pick<Itineraire, 'sinuosite' | 'routes'>): number {
  const virages = Math.min(1, it.sinuosite / 120)
  if (!it.routes) return Math.round(virages * 60)
  const { petites, grandes, urbain } = it.routes
  return Math.round(Math.max(0, Math.min(100, 45 * petites + 35 * virages + 20 * (1 - urbain) - 25 * grandes)))
}

/** « target island detected for section 2 » : un point tombe sur un bout de route isolé (zone piétonne…). */
export function sectionIsolee(message: string): number | null {
  const m = /island detected for section (\d+)/.exec(message)
  return m ? Number(m[1]) : null
}

const SATURE = /watchdog|busy|too many|timeout/i

/** Le serveur public est saturé (« thread-priority-watchdog », 429, 503) : ça vaut la peine de réessayer. */
export function estSature(e: unknown): boolean {
  const err = e as ErreurService
  return SATURE.test(err?.message ?? '') || err?.statut === 503 || err?.statut === 429
}

/** Attente avant l'essai n° essai + 1 : de plus en plus longue, avec un peu de hasard pour ne pas tomber en rythme. */
const attenteEssai = (attente: number, essai: number) => Math.round(attente * (essai + 1) * (0.75 + Math.random() * 0.5))

/**
 * Une requête BRouter, avec le profil moto ; réessaie `essais` fois si le serveur est saturé, et renvoie le
 * profil s'il l'a oublié.
 */
async function brouter(points: [number, number][], r: Reglages, variante: number, f: Fetch, signal: AbortSignal | undefined, attente: number, essais: number): Promise<Itineraire> {
  let profil = 'car-vario'
  try { profil = await idProfilMoto(f) } catch { /* profil refusé : car-vario réglé au mieux */ }
  let profilRenvoye = false
  for (let essai = 0; ; essai++) {
    try {
      return lireBrouter(await obtenir(urlBrouter(points, r, variante, profil), f, signal))
    } catch (e) {
      if (signal?.aborted) throw e
      const err = e as ErreurService
      // Profil oublié par le serveur : réponse 500 vide. On le renvoie une fois.
      if (profil !== 'car-vario' && !profilRenvoye && err.statut === 500 && /^Erreur 500$/.test(err.message)) {
        profilRenvoye = true
        oublierProfilMoto()
        try { profil = await idProfilMoto(f) } catch { profil = 'car-vario' }
        continue
      }
      if (essai < essais && estSature(e)) {
        await pause(attenteEssai(attente, essai))
        continue
      }
      throw e
    }
  }
}

/** Met bout à bout les itinéraires de sections successives (le dernier point d'une section = le premier de la suivante). */
export function assembler(parts: Itineraire[]): Itineraire {
  const trace: Point[] = []
  parts.forEach((p, i) => trace.push(...(i === 0 ? p.trace : p.trace.slice(1))))
  const distance = parts.reduce((s, p) => s + p.distance_m, 0)
  const avecDetails = parts.filter((p) => p.routes)
  const base = avecDetails.reduce((s, p) => s + p.distance_m, 0)
  const part = (k: keyof Routes) => Math.round((avecDetails.reduce((s, p) => s + p.routes![k] * p.distance_m, 0) / base) * 100) / 100
  const secours = parts.filter((p) => p.source === 'osrm').reduce((s, p) => s + p.distance_m, 0)
  return {
    trace,
    routes: base > 0 && base >= 0.5 * distance ? { petites: part('petites'), grandes: part('grandes'), urbain: part('urbain') } : undefined,
    distance_m: distance,
    duree_s: parts.reduce((s, p) => s + p.duree_s, 0),
    denivele_m: parts.reduce((s, p) => s + p.denivele_m, 0),
    sinuosite: sinuosite(trace),
    source: secours > distance / 2 ? 'osrm' : 'brouter',
    ...(secours > 0 ? { secours_m: secours } : {}),
  }
}

type OptsCalcul = { variante?: number; signal?: AbortSignal; f?: Fetch; attente?: number }

/**
 * Section par section : le serveur public BRouter tue souvent les longues requêtes quand il est chargé
 * (constaté le 23/12/2026 : 4 refus de suite pour la même boucle de 120 km, alors que ses morceaux passent).
 * Chaque section a ses propres essais ; une section qui ne passe toujours pas est calculée par OSRM,
 * seule : le reste de la balade garde les petites routes.
 */
async function parSections(points: [number, number][], r: Reglages, f: Fetch, opts: OptsCalcul, attente: number): Promise<Itineraire> {
  const parts: Itineraire[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const section = [points[i], points[i + 1]]
    try {
      parts.push(await brouter(section, r, 0, f, opts.signal, attente, 3))
    } catch (e) {
      if (opts.signal?.aborted) throw e
      const s = sectionIsolee((e as Error).message)
      if (s !== null) throw new ErreurService(`target island detected for section ${i + s}`, 400)
      parts.push(lireOsrm(await obtenir(urlOsrm(section, r), f, opts.signal)))
    }
    if (i < points.length - 2) await pause(Math.min(500, attente))
  }
  return assembler(parts)
}

/**
 * Calcule un itinéraire : BRouter (profil moto) d'un seul coup ; si le serveur est saturé, section par
 * section ; OSRM en dernier recours.
 */
export async function calculer(points: [number, number][], r: Reglages, opts: OptsCalcul = {}): Promise<Itineraire> {
  const f = opts.f ?? fetch
  const attente = opts.attente ?? 2000
  const variante = opts.variante ?? 0
  const plusieursSections = points.length > 2 && variante === 0
  let erreur: unknown
  try {
    // Une seule section : rien à découper, on insiste davantage.
    return await brouter(points, r, variante, f, opts.signal, attente, plusieursSections ? 1 : 4)
  } catch (e) {
    if (opts.signal?.aborted) throw e
    if (sectionIsolee((e as Error).message) !== null) throw e // OSRM ne ferait pas mieux : il faut déplacer le point
    if (variante > 0) throw e // les variantes n'existent que chez BRouter
    erreur = e
  }
  try {
    if (plusieursSections && estSature(erreur)) return await parSections(points, r, f, opts, attente)
    return lireOsrm(await obtenir(urlOsrm(points, r), f, opts.signal))
  } catch (e2) {
    if (opts.signal?.aborted || sectionIsolee((e2 as Error).message) !== null) throw e2
    throw new Error(`Aucun service de routage n’a répondu (${(erreur as Error).message} / ${(e2 as Error).message}).`)
  }
}

/** Message clair quand le départ, l'arrivée ou une étape tombe sur une route isolée. */
export function messageIle(e: unknown, noms: string[]): Error {
  const s = sectionIsolee((e as Error)?.message ?? '')
  if (s === null) return e as Error
  const nom = noms[s + 1] ?? noms[noms.length - 1] ?? 'un point'
  return new Error(`${nom} est sur une route isolée (zone piétonne, parking privé…) : déplace-le un peu sur une vraie route.`)
}

/**
 * Trajet A → B : demande jusqu'à 3 variantes à BRouter et les classe de la meilleure balade à la moins bonne.
 * Une seconde entre deux requêtes, par politesse envers le serveur public.
 */
export async function variantesTrajet(points: [number, number][], r: Reglages, opts: { signal?: AbortSignal; f?: Fetch; attente?: number } = {}): Promise<Itineraire[]> {
  const res: Itineraire[] = []
  for (let v = 0; v < 3; v++) {
    try {
      const it = await calculer(points, r, { ...opts, variante: v })
      if (!res.some((x) => Math.abs(x.distance_m - it.distance_m) < 200)) res.push(it)
      if (it.source === 'osrm') break
    } catch (e) {
      if (v === 0) throw e
      break
    }
    if (v < 2) await pause(opts.attente ?? 1000)
  }
  return res.sort((a, b) => noteBalade(b) - noteBalade(a))
}
