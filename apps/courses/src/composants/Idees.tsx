import { useState } from 'react'
import { CATALOGUE, rayon, RAYONS, type Connu, type Rayon } from '../lib/catalogue'
import type { Article } from '../lib/liste'
import { Tuile } from './Tuile'

type Props = { habituels: Connu[]; dansListe: Map<string, Article>; basculer: (p: Connu) => void; oublier: (cle: string) => void }
const AU_DEBUT = 9

/** Produits à ajouter d'une touche : les habituels d'abord, puis un rayon à la fois. */
export function Idees({ habituels, dansListe, basculer, oublier }: Props) {
  const [choix, setChoix] = useState<Rayon | 'habituels' | null>(null)
  const [tout, setTout] = useState(false)
  const [tri, setTri] = useState(false)
  const onglet = choix === 'habituels' && !habituels.length ? RAYONS[0].id : choix ?? (habituels.length ? 'habituels' : RAYONS[0].id)
  const produits: Connu[] = onglet === 'habituels' ? habituels : CATALOGUE.filter((p) => p.rayon === onglet)
  const oubli = tri && onglet === 'habituels'
  const ouvrir = (o: Rayon | 'habituels') => { setChoix(o); setTout(false); setTri(false) }

  return (
    <section className="bloc idees" aria-label="Idées">
      <div className="titre">
        <h2>Ajouter d'une touche</h2>
        {onglet === 'habituels' && <button className="lien" onClick={() => setTri(!tri)}>{tri ? 'Terminé' : 'Modifier'}</button>}
      </div>
      <div className="onglets" role="tablist" aria-label="Rayons">
        {habituels.length > 0 && <button role="tab" aria-selected={onglet === 'habituels'} onClick={() => ouvrir('habituels')}>⭐ Habituels</button>}
        {RAYONS.map((r) => <button key={r.id} role="tab" aria-selected={onglet === r.id} onClick={() => ouvrir(r.id)}>{r.emoji} {r.court}</button>)}
      </div>
      {oubli && <p className="discret">Touche un produit pour ne plus le voir ici.</p>}
      <div className="tuiles">
        {produits.slice(0, tout ? undefined : AU_DEBUT).map((p) => {
          const a = dansListe.get(p.cle)
          const dedans = !!a && !a.coche
          return (
            <Tuile
              key={p.cle} emoji={p.emoji} nom={p.nom} teinte={rayon(p.rayon).teinte} etat={dedans ? 'liste' : 'dispo'}
              action={oubli ? 'oublier' : dedans ? 'enlever' : 'ajouter'} onClick={() => { setChoix(onglet); if (oubli) oublier(p.cle); else basculer(p) }}
            />
          )
        })}
      </div>
      {produits.length > AU_DEBUT && <button className="doux" onClick={() => setTout(!tout)}>{tout ? 'Voir moins' : `Voir les ${produits.length} produits`}</button>}
    </section>
  )
}
