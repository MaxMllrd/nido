import { dansPortee, euros, type Portee } from '../lib/budget'
import type { Etat } from '../lib/donnees'
import { Icone } from '../icones'
import type { Ecran } from '../contexte'

// Épargne et projets : chaque versement (saisi comme une dépense) remplit la cagnotte vers son objectif.
export function SectionCagnottes({ etat, portee, aller }: { etat: Etat; portee: Portee; aller(e: Ecran): void }) {
  const l = etat.categories.filter((c) => c.genre === 'cagnotte' && !c.archivee && dansPortee(c, portee))
  if (l.length === 0) return null
  return (
    <section className="pile">
      <h2 className="h2">Cagnottes</h2>
      <div className="grille-cartes">
        {l.map((c) => {
          const verse = etat.cagnottes[c.id] ?? 0
          return (
            <button key={c.id} className={`carte c-${c.couleur}`} style={{ flex: 'none', minHeight: 0 }} onClick={() => aller({ nom: 'saisie', categorie: c.id })}>
              <span className="rond"><Icone nom={c.icone} /></span>
              <span className="nom">{c.nom}</span>
              <span className="montant">{euros(verse)}{c.montant > 0 && <small> / {euros(c.montant)}</small>}</span>
              {c.montant > 0 && <span className="barre"><i style={{ width: `${Math.min(100, (verse / c.montant) * 100)}%` }} /></span>}
              <small>Ajouter un versement</small>
            </button>
          )
        })}
      </div>
    </section>
  )
}
