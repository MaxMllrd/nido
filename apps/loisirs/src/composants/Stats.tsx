import { formatDistance, formatDuree, noteVirages } from '../lib/geo'

export function Etoiles({ sinuosite }: { sinuosite: number }) {
  const n = noteVirages(sinuosite)
  return (
    <span className="etoiles" title={`${Math.round(sinuosite)}° de virage par km`} aria-label={`Virages : ${n} sur 5`}>
      {'★'.repeat(n)}<span className="vide">{'★'.repeat(5 - n)}</span>
    </span>
  )
}

export function Stats({ distance_m, duree_s, denivele_m, sinuosite }: { distance_m: number; duree_s: number; denivele_m: number; sinuosite: number }) {
  return (
    <dl className="stats">
      <div><dt>Distance</dt><dd>{formatDistance(distance_m)}</dd></div>
      <div><dt>Durée</dt><dd>{duree_s ? formatDuree(duree_s) : '—'}</dd></div>
      <div><dt>Dénivelé</dt><dd>{denivele_m ? `${denivele_m} m` : '—'}</dd></div>
      <div><dt>Virages</dt><dd><Etoiles sinuosite={sinuosite} /></dd></div>
    </dl>
  )
}

/** Téléchargement d'un fichier fabriqué dans le navigateur (rien ne passe par un serveur). */
export function telecharger(nom: string, contenu: string, type = 'application/gpx+xml') {
  const url = URL.createObjectURL(new Blob([contenu], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = nom
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
