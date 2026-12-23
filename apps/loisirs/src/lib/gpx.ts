// Export et import GPX 1.1 (format ouvert, lu par les GPS moto, Calimoto, OsmAnd, Google Earth…).
import type { Point } from './geo'

const echapper = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

export type Balade = {
  nom: string
  notes?: string
  points?: [number, number][]
  trace: Point[]
  /** Arrêts prévus : exportés en points d'intérêt (wpt) avec un symbole que les GPS comprennent. */
  arrets?: { nom: string; categorie: string; lon: number; lat: number }[]
}

/** Symboles GPX courants (Garmin, OsmAnd) par catégorie d'arrêt. */
const SYMBOLES: Record<string, string> = { essence: 'Gas Station', resto: 'Restaurant', cafe: 'Restaurant', panorama: 'Scenic Area', col: 'Summit' }

/**
 * GPX avec le tracé (trk, pour suivre la route exacte) et les points de passage (rte, pour les GPS
 * qui recalculent eux-mêmes l'itinéraire, comme les TomTom ou Garmin moto).
 */
export function versGpx(b: Balade, date = new Date()): string {
  const nom = echapper(b.nom)
  const desc = b.notes ? `\n    <desc>${echapper(b.notes)}</desc>` : ''
  const pt = (tag: string, p: Point, indent: string) =>
    `${indent}<${tag} lat="${p[1].toFixed(6)}" lon="${p[0].toFixed(6)}"` +
    (p[2] !== undefined && Number.isFinite(p[2]) ? `><ele>${p[2].toFixed(1)}</ele></${tag}>` : ' />')
  const route = b.points && b.points.length >= 2
    ? `\n  <rte>\n    <name>${nom}</name>\n${b.points.map((p) => pt('rtept', p, '    ')).join('\n')}\n  </rte>`
    : ''
  const wpts = (b.arrets ?? []).map((a) =>
    `\n  <wpt lat="${a.lat.toFixed(6)}" lon="${a.lon.toFixed(6)}">\n    <name>${echapper(a.nom)}</name>\n    <sym>${SYMBOLES[a.categorie] ?? 'Flag, Blue'}</sym>\n  </wpt>`).join('')
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Nido Loisirs" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${nom}</name>
    <time>${date.toISOString()}</time>
  </metadata>${wpts}${route}
  <trk>
    <name>${nom}</name>${desc}
    <trkseg>
${b.trace.map((p) => pt('trkpt', p, '      ')).join('\n')}
    </trkseg>
  </trk>
</gpx>
`
}

const deXml = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

/** Lit un fichier GPX : tracé (trkpt), sinon route (rtept), sinon points isolés (wpt). */
export function lireGpx(texte: string): Balade {
  if (texte.length > 15_000_000) throw new Error('Fichier trop gros (15 Mo maximum).')
  const lire = (tag: string): Point[] => {
    const res: Point[] = []
    const re = new RegExp(`<${tag}\\b([^>]*?)(/>|>([\\s\\S]*?)</${tag}>)`, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(texte))) {
      const lat = Number(/\blat\s*=\s*["']([^"']+)["']/.exec(m[1])?.[1])
      const lon = Number(/\blon\s*=\s*["']([^"']+)["']/.exec(m[1])?.[1])
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue
      const ele = m[3] ? Number(/<ele>\s*([^<]+)<\/ele>/.exec(m[3])?.[1]) : NaN
      res.push(Number.isFinite(ele) ? [lon, lat, ele] : [lon, lat])
    }
    return res
  }
  const trace = lire('trkpt')
  const rte = lire('rtept')
  const wpt = lire('wpt')
  const choisi = trace.length >= 2 ? trace : rte.length >= 2 ? rte : wpt
  if (choisi.length < 2) throw new Error('Aucun tracé trouvé dans ce fichier GPX.')
  const nomBrut = /<name>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/name>/.exec(texte)?.[1] ?? ''
  const nom = deXml(nomBrut).trim().slice(0, 120) || 'Balade importée'
  // Points d'intérêt nommés (wpt) à côté d'un tracé : ce sont des arrêts (essence, resto…).
  const arrets: NonNullable<Balade['arrets']> = []
  if (choisi !== wpt) {
    for (const m of texte.matchAll(/<wpt\b([^>]*)>([\s\S]*?)<\/wpt>/g)) {
      const lat = Number(/\blat\s*=\s*["']([^"']+)["']/.exec(m[1])?.[1])
      const lon = Number(/\blon\s*=\s*["']([^"']+)["']/.exec(m[1])?.[1])
      const n = /<name>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/name>/.exec(m[2])?.[1]
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || !n) continue
      const sym = /<sym>([^<]*)<\/sym>/.exec(m[2])?.[1] ?? ''
      const categorie = Object.entries(SYMBOLES).find(([, v]) => v === sym)?.[0] ?? (/fuel|gas/i.test(sym) ? 'essence' : 'autre')
      arrets.push({ nom: deXml(n).trim().slice(0, 120), categorie, lon, lat })
      if (arrets.length >= 30) break
    }
  }
  return { nom, trace: choisi, points: rte.length >= 2 ? rte.slice(0, 60).map((p) => [p[0], p[1]]) : [], arrets }
}

/** Nom de fichier sûr : « Boucle du Vercors » → « boucle-du-vercors.gpx ». */
export function nomFichier(nom: string): string {
  const base = nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
  return (base || 'balade') + '.gpx'
}
