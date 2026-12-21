import { useState } from 'react'
import { chercherLieu, maPosition, type Lieu } from '../lib/geocodage'

type Props = {
  etiquette: string
  valeur: Lieu | null
  onChoix: (l: Lieu | null) => void
  /** true quand un clic sur la carte remplira ce champ. */
  enAttenteCarte: boolean
  onViserCarte: () => void
}

/** Un lieu : recherche d'adresse (à la validation), « ma position », ou clic sur la carte. */
export function ChampLieu({ etiquette, valeur, onChoix, enAttenteCarte, onViserCarte }: Props) {
  const [texte, setTexte] = useState('')
  const [resultats, setResultats] = useState<Lieu[]>([])
  const [erreur, setErreur] = useState('')
  const [occupe, setOccupe] = useState(false)

  async function chercher(e: React.FormEvent) {
    e.preventDefault()
    setErreur(''); setOccupe(true)
    try {
      const r = await chercherLieu(texte)
      setResultats(r)
      if (!r.length) setErreur('Aucun résultat.')
      if (r.length === 1) { onChoix(r[0]); setResultats([]) }
    } catch (x) { setErreur((x as Error).message) } finally { setOccupe(false) }
  }

  async function position() {
    setErreur(''); setOccupe(true)
    try { onChoix(await maPosition()) } catch (x) { setErreur((x as Error).message) } finally { setOccupe(false) }
  }

  return (
    <div className="champ-lieu">
      <span className="etiquette">{etiquette}</span>
      {valeur ? (
        <div className="lieu-choisi">
          <span title={valeur.nom}>{valeur.nom.split(',').slice(0, 2).join(',')}</span>
          <button type="button" className="lien" onClick={() => onChoix(null)}>Changer</button>
        </div>
      ) : (
        <>
          <form onSubmit={chercher} className="ligne">
            <input value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ville, adresse…" aria-label={etiquette} />
            <button type="submit" disabled={occupe || texte.trim().length < 3}>Chercher</button>
          </form>
          <div className="ligne petits">
            <button type="button" className="lien" onClick={position} disabled={occupe}>📍 Ma position</button>
            <button type="button" className={`lien ${enAttenteCarte ? 'vise' : ''}`} onClick={onViserCarte}>
              {enAttenteCarte ? '👆 Clique sur la carte…' : '🗺️ Choisir sur la carte'}
            </button>
          </div>
          {resultats.length > 1 && (
            <ul className="resultats">
              {resultats.map((r) => (
                <li key={`${r.lon},${r.lat}`}><button type="button" onClick={() => { onChoix(r); setResultats([]) }}>{r.nom}</button></li>
              ))}
            </ul>
          )}
        </>
      )}
      {erreur && <p className="erreur">{erreur}</p>}
    </div>
  )
}
