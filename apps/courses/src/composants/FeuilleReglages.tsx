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
  /** null : rien à partager. */
  partager: (() => void) | null
  source: SourceIa | null
  iaLue: boolean
  sansIa: boolean
  changerIa: (sans: boolean) => void
}

export function FeuilleReglages({ memoire, faire, fermer, lecteur, partager, source, iaLue, sansIa, changerIa }: Props) {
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
    <Feuille titre="Réglages" fermer={fermer}>
      {partager && <button className="doux" onClick={partager}>Envoyer la liste à quelqu'un</button>}
      <h3>Mon magasin</h3>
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
        <details className="options" open={!memoire.magasins.length || undefined} key={memoire.magasins.length}>
          <summary>{memoire.magasins.length ? 'Ajouter un autre magasin' : 'Trouver mon magasin'}</summary>
          <form onSubmit={(e) => { e.preventDefault(); if (texte.trim().length > 1) void chercher(() => situer(texte)) }}>
            <input value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ville ou code postal" aria-label="Ville ou code postal" maxLength={80} />
            <button className="principal" disabled={!!etat || texte.trim().length < 2}>Chercher</button>
          </form>
          <button className="doux" onClick={() => void chercher(maPosition)} disabled={!!etat}>📍 Autour de moi</button>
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
        </details>
      )}

      {magasin && (
        <details className="options">
          <summary>Ordre des rayons</summary>
          <p className="discret">Ta liste suit cet ordre à {magasin.nom}. Après tes courses, Nido te propose aussi de garder ton trajet.</p>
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

      {magasin && <p className="discret">Nido n'a pas accès au stock du magasin. Touche un produit pour ouvrir sa page sur le site, ou noter son allée.</p>}

      <h3>Orthographe</h3>
      {source ? (
        <label className="oui-non">
          <span>Vérifier les mots inconnus avec l'IA<small>{libelle(source)}</small></span>
          <input type="checkbox" checked={!sansIa} onChange={(e) => changerIa(!e.target.checked)} />
        </label>
      ) : (
        <p className="discret">Les produits courants sont corrigés tout seuls.{iaLue && <> Pour les autres, <a href="/#ia">branche une IA dans Nido</a>.</>}</p>
      )}
    </Feuille>
  )
}
