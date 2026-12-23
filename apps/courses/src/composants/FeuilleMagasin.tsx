import { useState } from 'react'
import { rayon } from '../lib/catalogue'
import { libelle, type SourceIa } from '../lib/ia'
import { magasinsAutour, maPosition, nouveauMagasin, situer, type Point, type Trouve } from '../lib/magasins'
import type { Memoire, OpMemoire } from '../lib/memoire'
import { Feuille } from './Feuille'

type Props = {
  memoire: Memoire
  faire: (...ops: OpMemoire[]) => void
  fermer: () => void
  lecteur: boolean
  partage: boolean
  source: SourceIa | null
  sansIa: boolean
  changerIa: (sans: boolean) => void
}

export function FeuilleMagasin({ memoire, faire, fermer, lecteur, partage, source, sansIa, changerIa }: Props) {
  const [texte, setTexte] = useState('')
  const [trouves, setTrouves] = useState<Trouve[] | null>(null)
  const [etat, setEtat] = useState<'' | 'cherche'>('')
  const [erreur, setErreur] = useState('')
  const magasin = memoire.magasins.find((m) => m.id === memoire.actif) ?? null

  async function chercher(ou: () => Promise<Point>) {
    setErreur('')
    setTrouves(null)
    setEtat('cherche')
    try {
      setTrouves(await magasinsAutour(await ou()))
    } catch (e) {
      setErreur((e as Error).message)
    } finally {
      setEtat('')
    }
  }
  const prendre = (m: Trouve['magasin']) => {
    faire({ t: 'magasin', magasin: m })
    setTrouves(null)
    setTexte('')
  }
  const deplacer = (i: number, sens: 1 | -1) => {
    const r = [...magasin!.rayons]
    ;[r[i], r[i + sens]] = [r[i + sens], r[i]]
    faire({ t: 'ordre', id: magasin!.id, rayons: r })
  }

  return (
    <Feuille titre="🏪 Mon magasin" fermer={fermer}>
      {memoire.magasins.length > 0 && (
        <ul className="magasins">
          {memoire.magasins.map((m) => (
            <li key={m.id}>
              <label>
                <input type="radio" name="magasin" disabled={lecteur} checked={m.id === memoire.actif} onChange={() => faire({ t: 'choisir', id: m.id })} />
                <span><b>{m.nom}</b>{m.adresse && <small>{m.adresse}</small>}</span>
              </label>
              {!lecteur && <button className="lien danger" onClick={() => confirm(`Retirer ${m.nom}, l'ordre de ses rayons et les emplacements notés ?`) && faire({ t: 'retirer-magasin', id: m.id })}>Retirer</button>}
            </li>
          ))}
        </ul>
      )}

      {!lecteur && (
        <div className="encart">
          <h3>{memoire.magasins.length ? 'Ajouter un autre magasin' : 'Trouver mon magasin'}</h3>
          <form onSubmit={(e) => { e.preventDefault(); if (texte.trim().length > 1) void chercher(() => situer(texte)) }}>
            <input value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ville ou code postal" aria-label="Ville ou code postal" maxLength={80} />
            <button disabled={!!etat || texte.trim().length < 2}>Chercher</button>
          </form>
          <button onClick={() => void chercher(maPosition)} disabled={!!etat}>📍 Autour de moi</button>
          {etat && <p className="discret">Recherche des magasins…</p>}
          {erreur && <p className="erreur" role="alert">{erreur}</p>}
          {trouves && !trouves.length && <p className="discret">Aucun magasin trouvé à moins de 10 km.</p>}
          {trouves && trouves.length > 0 && (
            <ul className="trouves">
              {trouves.map(({ magasin: m, km }) => (
                <li key={m.id}><button onClick={() => prendre(m)}><span><b>{m.nom}</b>{m.adresse && <small>{m.adresse}</small>}</span><small>{km.toFixed(1).replace('.', ',')} km</small></button></li>
              ))}
            </ul>
          )}
          {(erreur || trouves) && /[a-zà-ÿ]{2}/i.test(texte) && (
            <button className="lien" onClick={() => prendre(nouveauMagasin(texte))}>Pas dans la liste ? Ajouter un magasin nommé « {texte.trim()} »</button>
          )}
          <p className="discret">Magasins : © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>. Ta position ou ta ville sert seulement à cette recherche.</p>
        </div>
      )}

      {magasin && (
        <details className="encart">
          <summary>Ordre des rayons à {magasin.nom}</summary>
          <p className="discret">La liste suit cet ordre. En mode « Au magasin », Nido retient aussi ton trajet et propose de le garder.</p>
          <ol className="ordre">
            {magasin.rayons.map((id, i) => {
              const r = rayon(id)
              return (
                <li key={id}>
                  <span>{r.emoji} {r.nom}</span>
                  {!lecteur && (
                    <>
                      <button onClick={() => deplacer(i, -1)} disabled={i === 0} aria-label={`Monter ${r.nom}`}>↑</button>
                      <button onClick={() => deplacer(i, 1)} disabled={i === magasin.rayons.length - 1} aria-label={`Descendre ${r.nom}`}>↓</button>
                    </>
                  )}
                </li>
              )
            })}
          </ol>
        </details>
      )}

      <div className="encart">
        <h3>Stock et emplacement</h3>
        <p className="discret">
          Les enseignes n'ouvrent ni leur stock ni leur plan de rayons aux applis comme Nido. Sur chaque produit (⋯), tu peux noter où il se trouve
          {partage ? ', et tout le groupe le voit,' : ''} et ouvrir sa page sur le site du magasin pour le prix et la disponibilité.
        </p>
      </div>

      <div className="encart">
        <h3>Orthographe</h3>
        {source ? (
          <label className="oui-non">
            <input type="checkbox" checked={!sansIa} onChange={(e) => changerIa(!e.target.checked)} />
            <span>Vérifier avec l'IA ({libelle(source)}) les mots que le catalogue ne connaît pas</span>
          </label>
        ) : (
          <p className="discret">Les produits courants sont corrigés sans IA. Pour les autres, <a href="/#ia">branche une IA dans Nido</a>.</p>
        )}
      </div>
    </Feuille>
  )
}
