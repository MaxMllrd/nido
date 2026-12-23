import { useState } from 'react'
import { cleArticle, RAYONS, type Rayon } from '../lib/catalogue'
import type { Ajout, Article, Op } from '../lib/liste'
import { lienProduit } from '../lib/magasins'
import type { Magasin, OpMemoire } from '../lib/memoire'
import { changerQuantite } from '../lib/quantite'
import { Feuille } from './Feuille'

type Props = {
  article: Article
  /** L'article ajouté à la main derrière la tuile (null : seulement un ingrédient de recette). */
  ajout: Ajout | null
  magasin: Magasin | null
  place: string
  lecteur: boolean
  fermer: () => void
  liste: (...ops: Op[]) => void
  memoire: (...ops: OpMemoire[]) => void
  choisirMagasin: () => void
  voirRecettes: () => void
}

export function FeuilleArticle({ article, ajout, magasin, place, lecteur, fermer, liste, memoire, choisirMagasin, voirRecettes }: Props) {
  const [nom, setNom] = useState(ajout?.texte ?? article.nom)
  const [quantite, setQuantite] = useState(ajout?.quantite ?? '')
  const [note, setNote] = useState(ajout?.note ?? '')
  const [rayon, setRayon] = useState<Rayon>(article.rayon)
  const [ou, setOu] = useState(place)

  // Tout s'enregistre en fermant, une seule fois.
  const enregistrer = () => {
    if (!lecteur) {
      const texte = nom.trim().slice(0, 120) || article.nom
      if (ajout) {
        const champs: Partial<Ajout> = {}
        if (texte !== ajout.texte) champs.texte = texte
        if (quantite.trim() !== (ajout.quantite ?? '')) champs.quantite = quantite.trim().slice(0, 60)
        if (note.trim() !== (ajout.note ?? '')) champs.note = note.trim().slice(0, 200)
        if (rayon !== article.rayon) champs.rayon = rayon
        if (Object.keys(champs).length) liste({ t: 'modifier', id: ajout.id, champs })
        if (champs.texte || champs.rayon) {
          if (champs.texte) memoire({ t: 'oublier', cle: cleArticle(ajout.texte) })
          memoire({ t: 'vu', nom: texte, emoji: article.emoji, rayon, quand: Date.now(), compter: false })
        }
      }
      if (magasin && ou.trim() !== place) memoire({ t: 'place', id: magasin.id, cle: cleArticle(texte), texte: ou })
    }
    fermer()
  }
  const lien = magasin && lienProduit(magasin, nom)

  const modifiable = !!ajout && !lecteur

  return (
    <Feuille titre={`${article.emoji} ${article.nom}`} fermer={enregistrer}>
      {article.recettes.length > 0 && (
        <p className="discret">Pour {article.recettes.join(', ')}{article.quantite && ` : ${article.quantite}`}.{!lecteur && <> <button className="lien" onClick={voirRecettes}>Changer le nombre de personnes</button></>}</p>
      )}
      {modifiable && (
        <>
          <label>Quantité
            <span className="pas">
              <button onClick={() => setQuantite(changerQuantite(quantite, -1))} aria-label="Moins">−</button>
              <input value={quantite} onChange={(e) => setQuantite(e.target.value)} maxLength={60} placeholder="1, 500 g…" />
              <button onClick={() => setQuantite(changerQuantite(quantite, 1))} aria-label="Plus">+</button>
            </span>
          </label>
          <label>Précision<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Marque, bio, bien mûrs…" /></label>
        </>
      )}
      {magasin && lien && (
        <a className="bouton" href={lien.url} target="_blank" rel="noreferrer">
          {lien.direct ? `Voir le prix sur ${lien.site}` : `Chercher sur le web (${lien.site})`} ↗
        </a>
      )}
      {!lecteur && (
        <details className="options">
          <summary>Plus d'options</summary>
          {magasin
            ? <label>Où est-il à {magasin.nom} ?<input value={ou} onChange={(e) => setOu(e.target.value)} maxLength={40} placeholder="Allée 12, au fond à gauche…" /></label>
            : <button className="lien" onClick={choisirMagasin}>Choisir mon magasin, pour noter où il se trouve</button>}
          {modifiable && (
            <>
              <label>Nom<input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} /></label>
              <label>Rayon
                <select value={rayon} onChange={(e) => setRayon(e.target.value as Rayon)}>
                  {RAYONS.map((r) => <option key={r.id} value={r.id}>{r.emoji} {r.nom}</option>)}
                </select>
              </label>
            </>
          )}
        </details>
      )}
      <div className="gestes">
        {modifiable && <button className="doux danger" onClick={() => { liste({ t: 'retirer', ids: article.ids }); fermer() }}>{article.cleRecette ? 'Retirer mon ajout' : 'Retirer'}</button>}
        <button className="principal" onClick={enregistrer}>OK</button>
      </div>
    </Feuille>
  )
}
