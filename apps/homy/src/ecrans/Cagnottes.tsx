import { euros } from '../lib/budget'
import { Icone } from '../icones'
import { nomMembre, type Ctx } from '../contexte'

// Épargne et projets : chaque versement (saisi comme une dépense) remplit la cagnotte vers son objectif.
export function Cagnottes({ etat, aller }: Ctx) {
  const l = etat.categories.filter((c) => c.genre === 'cagnotte' && !c.archivee)
  return (
    <main className="page">
      <div className="muted">Épargne</div>
      <h1 className="titre">Cagnottes</h1>
      {l.length === 0 && <p className="muted">Aucune cagnotte : crée une catégorie « Cagnotte » dans les réglages.</p>}
      {l.map((c) => {
        const verse = etat.cagnottes[c.id] ?? 0
        return (
          <button key={c.id} className={`carte c-${c.couleur}`} style={{ flex: 'none', minHeight: 0 }} onClick={() => aller({ nom: 'saisie', categorie: c.id })}>
            <span className="ligne"><span className="rond"><Icone nom={c.icone} /></span>
              <small>{c.portee === 'commun' ? 'Commun' : nomMembre(etat, c.personne)}</small></span>
            <span className="nom">{c.nom}</span>
            <span className="montant">{euros(verse)}{c.montant > 0 && <small> / {euros(c.montant)}</small>}</span>
            {c.montant > 0 && <span className="barre"><i style={{ width: `${Math.min(100, (verse / c.montant) * 100)}%` }} /></span>}
            <small>Ajouter un versement</small>
          </button>
        )
      })}
    </main>
  )
}
