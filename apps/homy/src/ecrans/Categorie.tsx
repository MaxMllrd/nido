import { IconArrowLeft, IconPencil, IconPlus } from '@tabler/icons-react'
import { depenseCategorie, euros, moisDe } from '../lib/budget'
import { dateCourte, nomMembre, nomMois, teinteMembre, type Ctx } from '../contexte'

export function Categorie({ etat, mois, aller, id }: Ctx & { id: string }) {
  const c = etat.categories.find((x) => x.id === id)
  if (!c) return <p className="page muted">Cette catégorie n'existe plus.</p>
  const auj = new Date()
  const d = depenseCategorie(c, etat.depenses, mois, auj, etat.reels)
  const avant = depenseCategorie(c, etat.depenses, mois - 1, auj, etat.reels)
  const reste = c.montant - d
  const lignes = etat.depenses.filter((x) => x.categorie_id === c.id && moisDe(x.le) === mois)
  const quoi = c.portee === 'commun' ? 'Commun' : nomMembre(etat, c.personne)

  return (
    <div className={`plein c-${c.couleur}`}>
      <main className="page etroite">
        <div className="ligne">
          <button className="retour" aria-label="Retour" onClick={() => aller({ nom: 'budget' })}><IconArrowLeft size={18} /></button>
          <span className="muted">{quoi} en {nomMois(mois).toLowerCase()}</span>
          <button className="retour" aria-label="Modifier la catégorie" onClick={() => aller({ nom: 'editer', id: c.id, portee: c.personne ?? 'commun' })}><IconPencil size={18} /></button>
        </div>
        <h1 className="titre" style={{ marginTop: 10 }}>{c.nom}</h1>
        <div className="gros" style={{ fontSize: 'clamp(52px, 15vw, 72px)' }}>{euros(d)}</div>
        <div className="muted">
          {c.montant === 0 ? 'Pas encore de budget' : `sur ${euros(c.montant)}, ${reste >= 0 ? `il reste ${euros(reste)}` : `dépassé de ${euros(-reste)}`}`}
        </div>
        {c.montant > 0 && <div className={`barre${reste < 0 ? ' depasse' : ''}`}><i style={{ width: `${Math.min(100, (d / c.montant) * 100)}%` }} /></div>}

        <div className="feuille" style={{ marginTop: 10 }}>
          <div className="liste">
            {lignes.map((x) => (
              <button key={x.id} className="item" onClick={() => aller({ nom: 'saisie', depense: x })}>
                <span className={`av c-${teinteMembre(etat, x.paye_par)}`} aria-label={`Payé par ${nomMembre(etat, x.paye_par)}`}>
                  {nomMembre(etat, x.paye_par).slice(0, 1).toUpperCase()}
                </span>
                <span>{x.note || c.nom}<br /><span className="muted" style={{ fontSize: 13 }}>{dateCourte(x.le)}</span></span>
                <span className="droite">{euros(x.montant)}</span>
              </button>
            ))}
            {lignes.length === 0 && <p className="muted">Aucune dépense ce mois-ci.</p>}
            <button className="item" onClick={() => aller({ nom: 'saisie', categorie: c.id })}>
              <span className="rond"><IconPlus size={16} /></span><span>Ajouter une dépense</span>
            </button>
          </div>
          <p className="muted" style={{ textAlign: 'center' }}>
            {nomMois(mois - 1)} : {euros(avant)}{c.montant ? ` sur ${euros(c.montant)}` : ''}
          </p>
        </div>
      </main>
    </div>
  )
}
