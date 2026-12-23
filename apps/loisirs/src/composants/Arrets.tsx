import { useMemo, useState } from 'react'
import type { Point } from '../lib/geo'
import { CATEGORIES_BALADE, lienOsm, type LieuOsm } from '../lib/decouvrir'
import { depuisOsm, MAX_ARRETS, memeLieu, placer, plusLongSansEssence, type Arret } from '../lib/arrets'

export const emojiArret = (c: string) => CATEGORIES_BALADE.find((x) => x.id === c)?.emoji ?? '📍'

type Props = {
  trace: Point[]
  arrets: Arret[]
  setArrets?: (a: Arret[]) => void
  /** Lieux trouvés le long de la route (vide tant qu'on n'a pas cherché). */
  trouves: LieuOsm[]
  info: string
  onChercher: () => void
  onVoir: (a: { lon: number; lat: number }) => void
  /** Faire passer la route par les arrêts (absent si ce n'est pas possible, ex. GPX importé). */
  onDetour?: () => void
  detourEnCours?: boolean
}

/**
 * Arrêts d'une balade : chercher essence, restos, cafés, points de vue et cols le long de la route,
 * en ajouter, les voir dans l'ordre du trajet, et faire passer la route par eux.
 */
export function Arrets({ trace, arrets, setArrets, trouves, info, onChercher, onVoir, onDetour, detourEnCours }: Props) {
  const [cat, setCat] = useState('essence')
  const places = useMemo(() => placer(trace, arrets), [trace, arrets])
  const listeTrouves = useMemo(
    () => placer(trace, trouves.filter((l) => l.categorie === cat).map(depuisOsm)).slice(0, 40),
    [trace, trouves, cat],
  )
  const sansEssence = plusLongSansEssence(trace, places)
  const ajoute = (a: Arret) => arrets.some((x) => memeLieu(x, a))
  const basculer = (a: Arret) => {
    if (!setArrets) return
    if (ajoute(a)) setArrets(arrets.filter((x) => !memeLieu(x, a)))
    else if (arrets.length < MAX_ARRETS) setArrets([...arrets, a])
  }

  return (
    <section className="arrets">
      <h3>Arrêts {places.length > 0 && <small>({places.length})</small>}</h3>
      {places.length > 0 ? (
        <ol className="liste-arrets">
          {places.map((a, i) => (
            <li key={`${a.osm_id ?? a.nom}-${i}`}>
              <button className="lien-lieu" onClick={() => onVoir(a)} title="Voir sur la carte">
                <span className="emoji">{emojiArret(a.categorie)}</span>
                <span><strong>{a.nom}</strong><span className="discret"> · km {Math.round(a.km)}{a.ecart_m > 150 ? ` · à ${a.ecart_m < 1000 ? `${Math.round(a.ecart_m / 50) * 50} m` : `${(a.ecart_m / 1000).toFixed(1)} km`} de la route` : ''}</span>
                  {a.infos?.horaires && <span className="discret petit"> · 🕒 {a.infos.horaires}</span>}</span>
              </button>
              {setArrets && <button className="lien" onClick={() => setArrets(arrets.filter((x) => !memeLieu(x, a)))} aria-label={`Retirer ${a.nom}`}>Retirer</button>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="discret">{setArrets ? 'Aucun arrêt prévu. Cherche une station-service, un resto ou un café le long de la route.' : 'Aucun arrêt prévu.'}</p>
      )}
      {trace.length > 1 && sansEssence >= 150 && (
        <p className="alerte">⛽ Jusqu’à {sansEssence} km sans station-service prévue{places.some((a) => a.categorie === 'essence') ? ' entre deux pleins' : ''} : pense à ton autonomie.</p>
      )}

      <div className="ligne enroule">
        <button onClick={onChercher}>🔎 {trouves.length ? 'Chercher à nouveau' : 'Trouver des arrêts le long de la route'}</button>
        {onDetour && setArrets && places.length > 0 && (
          <button onClick={onDetour} disabled={detourEnCours}>{detourEnCours ? 'Calcul…' : '↪️ Faire passer la route par les arrêts'}</button>
        )}
      </div>
      {info && !trouves.length && <p className="discret" role="status">{info}</p>}

      {trouves.length > 0 && (
        <div className="trouves">
          <div className="puces" role="tablist" aria-label="Type d’arrêt">
            {CATEGORIES_BALADE.map((c) => {
              const n = trouves.filter((l) => l.categorie === c.id).length
              return <button key={c.id} role="tab" aria-pressed={cat === c.id} aria-selected={cat === c.id} disabled={!n} onClick={() => setCat(c.id)}>{c.emoji} {c.nom} ({n})</button>
            })}
          </div>
          {setArrets && <p className="discret petit">Ajoute-les ici, ou touche leur icône sur la carte.</p>}
          <ul className="liste-arrets">
            {listeTrouves.map((a) => (
              <li key={a.osm_id}>
                <button className="lien-lieu" onClick={() => onVoir(a)} title="Voir sur la carte">
                  <span className="emoji">{emojiArret(a.categorie)}</span>
                  <span><strong>{a.nom}</strong><span className="discret"> · km {Math.round(a.km)}</span>
                    {a.infos?.marque && a.infos.marque !== a.nom && <span className="discret petit"> · {a.infos.marque}</span>}
                    {a.infos?.cuisine && <span className="discret petit"> · {a.infos.cuisine.replace(/_/g, ' ').replace(/;/g, ', ')}</span>}
                    {a.infos?.horaires && <span className="discret petit"> · 🕒 {a.infos.horaires}</span>}</span>
                </button>
                <span className="ligne">
                  {a.osm_id && <a className="lien petit" href={lienOsm(a.osm_id)} target="_blank" rel="noreferrer" title="Fiche OpenStreetMap">Fiche</a>}
                  {setArrets && (
                    <button className={ajoute(a) ? 'ajoute' : 'principal petit'} onClick={() => basculer(a)} disabled={!ajoute(a) && arrets.length >= MAX_ARRETS}>
                      {ajoute(a) ? '✓ Ajouté' : '+ Ajouter'}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
