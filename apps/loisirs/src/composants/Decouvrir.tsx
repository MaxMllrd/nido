import { useState } from 'react'
import { CATEGORIES_LOISIRS, interroger, lienOsm, requeteAutour, type LieuOsm } from '../lib/decouvrir'
import { distance, formatDistance } from '../lib/geo'

type Props = {
  centre: [number, number] | null
  rayonCarte: number
  lieux: LieuOsm[]
  setLieux: (l: LieuOsm[]) => void
  onVoir: (l: LieuOsm) => void
  onY_aller: (l: LieuOsm) => void
}

/** Découverte de loisirs autour du centre de la carte (OpenStreetMap / Overpass). */
export function Decouvrir({ centre, rayonCarte, lieux, setLieux, onVoir, onY_aller }: Props) {
  const [cats, setCats] = useState<string[]>(['visite', 'nature'])
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState('')
  const [cherche, setCherche] = useState<[number, number] | null>(null)

  async function chercher() {
    if (!centre) return
    const choisies = CATEGORIES_LOISIRS.filter((c) => cats.includes(c.id))
    if (!choisies.length) return setErreur('Choisis au moins une catégorie.')
    setErreur(''); setOccupe(true)
    try {
      const rayon = Math.min(30000, Math.max(2000, rayonCarte))
      const r = await interroger(requeteAutour(choisies, centre[0], centre[1], rayon), choisies)
      r.sort((a, b) => distance(centre, [a.lon, a.lat]) - distance(centre, [b.lon, b.lat]))
      setLieux(r.slice(0, 150))
      setCherche(centre)
      if (!r.length) setErreur('Rien trouvé ici : élargis la carte (dézoome) ou change de catégories.')
    } catch (e) { setErreur((e as Error).message) } finally { setOccupe(false) }
  }

  return (
    <div className="panneau-contenu">
      <p className="discret">Déplace la carte sur la zone qui t’intéresse, choisis ce que tu cherches, puis lance la recherche (rayon de 30 km au plus).</p>
      <div className="puces">
        {CATEGORIES_LOISIRS.map((c) => (
          <button key={c.id} aria-pressed={cats.includes(c.id)}
            onClick={() => setCats(cats.includes(c.id) ? cats.filter((x) => x !== c.id) : [...cats, c.id])}>
            {c.emoji} {c.nom}
          </button>
        ))}
      </div>
      <button className="principal" onClick={chercher} disabled={occupe || !centre}>{occupe ? 'Recherche…' : '🔎 Chercher ici'}</button>
      {erreur && <p className="erreur">{erreur}</p>}
      {lieux.length > 0 && cherche && (
        <>
          <h3>{lieux.length} lieu{lieux.length > 1 ? 'x' : ''}</h3>
          <ul className="liste lieux">
            {lieux.map((l) => {
              const c = CATEGORIES_LOISIRS.find((x) => x.id === l.categorie)
              return (
                <li key={l.id}>
                  <button className="lieu" onClick={() => onVoir(l)}>
                    <span>{c?.emoji} {l.nom}</span>
                    <span className="discret">{formatDistance(distance(cherche, [l.lon, l.lat]))}</span>
                  </button>
                  <span className="ligne petits">
                    <button className="lien" onClick={() => onY_aller(l)}>🏍️ Y aller à moto</button>
                    {/^https:\/\//.test(l.tags.website ?? '') && <a href={l.tags.website} target="_blank" rel="noopener noreferrer">Site</a>}
                    <a href={lienOsm(l.id)} target="_blank" rel="noopener noreferrer">Fiche</a>
                  </span>
                </li>
              )
            })}
          </ul>
        </>
      )}
      <p className="discret source">Lieux : © contributeurs OpenStreetMap (ODbL). Les horaires et avis ne sont pas fournis : vérifie sur place ou sur le site du lieu.</p>
    </div>
  )
}
