// Carte Leaflet (BSD-2) avec le fond OpenStreetMap. Règles du fond de carte (tile.openstreetmap.org) :
// attribution visible, seulement les tuiles affichées (pas de téléchargement hors ligne ni de préchargement).
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Point } from '../lib/geo'
import { boite } from '../lib/geo'

export type TraceCarte = { id: string; trace: Point[]; actif?: boolean; couleur?: string }
export type Repere = { id: string; lon: number; lat: number; texte: string; genre: 'depart' | 'arrivee' | 'etape' | 'lieu' | 'arret'; emoji?: string }

type Props = {
  traces: TraceCarte[]
  reperes: Repere[]
  /** Change cette valeur pour recadrer la carte sur les traces / repères actuels. */
  cadrage: number
  onClic?: (lon: number, lat: number) => void
  onTrace?: (id: string) => void
  onRepere?: (id: string) => void
  onBouge?: (centre: [number, number], rayon: number) => void
  /** Centre la carte sur ce point (change `n` pour recommencer). */
  focus?: { lon: number; lat: number; n: number } | null
}

const FRANCE: L.LatLngBoundsExpression = [[42.3, -4.8], [51.1, 8.3]]

/**
 * Élément de texte pour Leaflet : une chaîne passée à Leaflet (tooltip, icône) y est lue comme du HTML. Les noms
 * viennent d'OpenStreetMap ou de balades partagées : on les met toujours en texte, jamais en HTML.
 */
export function etiquette(texte: string, balise: 'span' | 'div' = 'span'): HTMLElement {
  const el = document.createElement(balise)
  el.textContent = texte
  return el
}

function icone(r: Repere): L.DivIcon {
  const contenu = r.genre === 'lieu' || r.genre === 'arret' ? (r.emoji ?? '📍') : r.genre === 'depart' ? 'D' : r.genre === 'arrivee' ? 'A' : '•'
  return L.divIcon({ className: `repere repere-${r.genre}`, html: etiquette(contenu), iconSize: [28, 28], iconAnchor: [14, 14] })
}

export function Carte({ traces, reperes, cadrage, onClic, onTrace, onRepere, onBouge, focus }: Props) {
  const boiteRef = useRef<HTMLDivElement>(null)
  const carte = useRef<L.Map | null>(null)
  const couche = useRef<L.LayerGroup | null>(null)
  const rappels = useRef({ onClic, onTrace, onRepere, onBouge })
  rappels.current = { onClic, onTrace, onRepere, onBouge }

  useEffect(() => {
    const m = L.map(boiteRef.current!, { zoomControl: true, attributionControl: true }).fitBounds(FRANCE)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · routage <a href="https://brouter.de" target="_blank" rel="noopener">BRouter</a>',
    }).addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => rappels.current.onClic?.(Math.round(e.latlng.lng * 1e5) / 1e5, Math.round(e.latlng.lat * 1e5) / 1e5))
    const bouge = () => {
      const c = m.getCenter()
      const b = m.getBounds()
      rappels.current.onBouge?.([c.lng, c.lat], Math.round(c.distanceTo(b.getNorthEast())))
    }
    m.on('moveend', bouge)
    couche.current = L.layerGroup().addTo(m)
    carte.current = m
    // La carte se redimensionne avec son conteneur (panneau qui s'ouvre, rotation du téléphone).
    const obs = new ResizeObserver(() => m.invalidateSize())
    obs.observe(boiteRef.current!)
    return () => { obs.disconnect(); m.remove(); carte.current = null }
  }, [])

  useEffect(() => {
    const g = couche.current
    if (!g) return
    g.clearLayers()
    // Traces inactives d'abord, la trace active par-dessus.
    for (const t of [...traces].sort((a, b) => Number(!!a.actif) - Number(!!b.actif))) {
      const ll = t.trace.map((p) => [p[1], p[0]] as [number, number])
      if (t.actif) L.polyline(ll, { color: '#ffffff', weight: 9, opacity: 0.9, interactive: false }).addTo(g)
      const ligne = L.polyline(ll, {
        color: t.couleur ?? (t.actif ? '#e4572e' : '#7a7a8c'),
        weight: t.actif ? 5 : 4,
        opacity: t.actif ? 1 : 0.55,
      }).addTo(g)
      ligne.on('click', (e) => { L.DomEvent.stop(e); rappels.current.onTrace?.(t.id) })
    }
    for (const r of reperes) {
      const mk = L.marker([r.lat, r.lon], { icon: icone(r), title: r.texte, keyboard: true }).addTo(g)
      if (r.genre === 'lieu' || r.genre === 'arret') mk.bindTooltip(etiquette(r.texte))
      mk.on('click', (e) => { L.DomEvent.stop(e); rappels.current.onRepere?.(r.id) })
    }
  }, [traces, reperes])

  useEffect(() => {
    const m = carte.current
    if (!m || !cadrage) return
    const actives = traces.filter((t) => t.actif)
    const pts: Point[] = (actives.length ? actives : traces).flatMap((t) => t.trace)
    for (const r of reperes) pts.push([r.lon, r.lat])
    if (pts.length === 1) m.setView([pts[0][1], pts[0][0]], 12)
    else if (pts.length > 1) m.fitBounds(boite(pts), { padding: [30, 30], maxZoom: 14 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cadrage])

  useEffect(() => {
    if (focus && carte.current) carte.current.setView([focus.lat, focus.lon], Math.max(carte.current.getZoom(), 14))
  }, [focus])

  return <div ref={boiteRef} className="carte" role="application" aria-label="Carte" />
}
