import { useState } from 'react'
import type { Point } from '../lib/geo'
import { nomFichier, versGpx } from '../lib/gpx'
import { lienWaze, liensGoogleMaps, pointsRoute, pointsWaze } from '../lib/navigation'
import { placer, type Arret } from '../lib/arrets'
import { emojiArret } from './Arrets'
import { telecharger } from './Stats'

/**
 * « Rouler avec » : GPX (tracé exact), Google Maps (par parties) ou Waze (point par point).
 * Ce que chaque option fait vraiment est écrit sous chaque bouton : pas de promesse que l'appli ne tient pas.
 */
export function EnvoyerGps({ nom, trace, notes, arrets = [] }: { nom: string; trace: Point[]; notes?: string; arrets?: Arret[] }) {
  const [ouvert, setOuvert] = useState<'' | 'google' | 'waze'>('')
  const [info, setInfo] = useState('')

  async function gpx() {
    const contenu = versGpx({ nom: nom || 'Balade', notes, points: pointsRoute(trace), trace, arrets })
    const fichier = nomFichier(nom)
    // Sur téléphone, le partage ouvre directement OsmAnd, Calimoto… quand le navigateur le permet.
    try {
      const f = new File([contenu], fichier, { type: 'application/gpx+xml' })
      if (navigator.canShare?.({ files: [f] })) {
        await navigator.share({ files: [f], title: nom })
        setInfo('')
        return
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
    telecharger(fichier, contenu)
    setInfo('Fichier téléchargé : ouvre-le avec OsmAnd (gratuit), Calimoto, Kurviger ou ton GPS moto.')
  }

  const google = ouvert === 'google' ? liensGoogleMaps(trace) : []
  const waze = ouvert === 'waze' ? pointsWaze(trace) : []

  return (
    <div className="envoyer">
      <span className="etiquette">🧭 Rouler avec un GPS</span>
      <div className="ligne enroule">
        <button onClick={gpx}>📍 GPX (tracé exact)</button>
        <button aria-pressed={ouvert === 'google'} onClick={() => setOuvert(ouvert === 'google' ? '' : 'google')}>Google Maps</button>
        <button aria-pressed={ouvert === 'waze'} onClick={() => setOuvert(ouvert === 'waze' ? '' : 'waze')}>Waze</button>
      </div>
      {info && <p className="discret">{info}</p>}
      {ouvert === '' && (
        <p className="discret">Le GPX garde la route exacte : OsmAnd (gratuit, Android et iPhone) le suit avec guidage vocal.{arrets.length > 0 && ' Les arrêts y sont aussi, en points d’intérêt.'}</p>
      )}
      {ouvert === 'google' && (
        <>
          <p className="discret">Google Maps n’accepte que 3 étapes par lien sur téléphone et recalcule sa route : la balade est découpée en parties d’environ 40 km qui le gardent proche du tracé. Ouvre la partie suivante à la fin de chacune.</p>
          <div className="puces">{google.map((p) => <a key={p.url} className="puce" href={p.url} target="_blank" rel="noreferrer">{p.titre}</a>)}</div>
        </>
      )}
      {ouvert === 'waze' && (
        <>
          <p className="discret">Waze ne prend qu’une destination à la fois, sans tracé : voici un point tous les 12 km environ, à ouvrir l’un après l’autre. Entre deux points, Waze choisit sa route (mode moto, sans autoroute ni péage), qui peut s’écarter de la balade.</p>
          <div className="puces">{waze.map((p, i) => <a key={i} className="puce" href={p.url} target="_blank" rel="noreferrer">{i + 1}. {p.titre}</a>)}</div>
          {arrets.length > 0 && (
            <>
              <span className="etiquette">Aller droit à un arrêt</span>
              <div className="puces">{placer(trace, arrets).map((a, i) => <a key={i} className="puce" href={lienWaze(a)} target="_blank" rel="noreferrer">{emojiArret(a.categorie)} {a.nom} · km {Math.round(a.km)}</a>)}</div>
            </>
          )}
        </>
      )}
    </div>
  )
}
