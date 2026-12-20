import { useState } from 'react'
import { IconCheck, IconChevronLeft, IconChevronRight } from '@tabler/icons-react'
import { budgetMensuel, dansPortee, depenseCategorie, euros, mois as moisDe, prelevee, resume } from '../lib/budget'
import { ajouterCategories, CATEGORIES_PERSO } from '../lib/donnees'
import { Icone } from '../icones'
import { nomMois, type Ctx } from '../contexte'

export function Accueil({ etat, moi, portee, setPortee, mois, setMois, aller, recharger }: Ctx) {
  const auj = new Date()
  const courant = moisDe(auj)
  const cats = etat.categories.filter((c) => !c.archivee && dansPortee(c, portee))
  const variables = cats.filter((c) => c.genre === 'variable')
  const fixes = cats.filter((c) => c.genre === 'fixe')
  const r = resume(etat.categories, etat.depenses, portee, mois, auj)
  const joursRestants = new Date(auj.getFullYear(), auj.getMonth() + 1, 0).getDate() - auj.getDate()
  const [enCours, setEnCours] = useState(false)

  const creerPerso = async () => {
    setEnCours(true)
    try { await ajouterCategories(etat.foyer.id, CATEGORIES_PERSO, moi.user_id, 100); await recharger() } finally { setEnCours(false) }
  }

  return (
    <main className="page">
      <div className="pills" role="group" aria-label="Budget affiché">
        <button className="pill" aria-pressed={portee === 'commun'} onClick={() => setPortee('commun')}>Commun</button>
        {etat.membres.map((m) => (
          <button key={m.user_id} className="pill" aria-pressed={portee === m.user_id} onClick={() => setPortee(m.user_id)}>{m.nom}</button>
        ))}
      </div>

      <div className="muted" style={{ marginTop: 8 }}>Bonjour {moi.nom}</div>
      <div className="ligne">
        <h1 className="titre">{nomMois(mois)}</h1>
        <span style={{ display: 'flex', gap: 4 }}>
          <button className="retour" aria-label="Mois précédent" onClick={() => setMois(mois - 1)}><IconChevronLeft size={18} /></button>
          {mois < courant && <button className="retour" aria-label="Mois suivant" onClick={() => setMois(mois + 1)}><IconChevronRight size={18} /></button>}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <span className="gros">{euros(r.depense)}</span><span className="muted">/ {euros(r.budget)}</span>
      </div>
      <div className={`barre${r.reste < 0 ? ' depasse' : ''}`}><i style={{ width: `${r.budget ? Math.min(100, (r.depense / r.budget) * 100) : 0}%` }} /></div>
      <div className="muted">
        {r.budget === 0 ? 'Fixe tes montants dans les réglages pour suivre ce budget.'
          : r.reste >= 0 ? `Il reste ${euros(r.reste)}${mois === courant ? ` · ${joursRestants} jour${joursRestants > 1 ? 's' : ''}` : ''}`
          : `Dépassé de ${euros(-r.reste)}`}
      </div>

      {cats.length === 0 && portee === moi.user_id && (
        <div className="vide">
          <span>Tu n'as pas encore de frais perso.</span>
          <button className="bouton" disabled={enCours} onClick={creerPerso}>Créer mes catégories perso</button>
        </div>
      )}
      {cats.length === 0 && portee !== moi.user_id && portee !== 'commun' && <p className="muted">Pas encore de frais perso ici.</p>}

      {variables.length > 0 && (
        <div className="cartes">
          {variables.map((c) => {
            const d = depenseCategorie(c, etat.depenses, mois, auj)
            const reste = c.montant - d
            return (
              <button key={c.id} className={`carte c-${c.couleur}`} onClick={() => aller({ nom: 'categorie', id: c.id })}>
                <span className="rond"><Icone nom={c.icone} /></span>
                <span className="nom">{c.nom}</span>
                <span className="montant">{euros(d)}</span>
                {c.montant > 0 && <span className={`barre${reste < 0 ? ' depasse' : ''}`}><i style={{ width: `${Math.min(100, (d / c.montant) * 100)}%` }} /></span>}
                <small>{c.montant === 0 ? 'budget à définir' : reste >= 0 ? `reste ${euros(reste)}` : `dépassé de ${euros(-reste)}`}</small>
              </button>
            )
          })}
        </div>
      )}

      {fixes.length > 0 && (
        <>
          <h2 className="h2">Charges fixes</h2>
          <div className="liste">
            {fixes.map((c) => {
              const ok = prelevee(c, mois, auj)
              return (
                <button key={c.id} className="item" onClick={() => aller({ nom: 'editer', id: c.id, portee })}>
                  <span>{c.nom}</span>
                  <span className="droite muted">
                    {c.periodicite === 'annuel' ? '1/12 · ' : c.jour ? `le ${c.jour} · ` : ''}
                    <span style={{ color: 'var(--h-ink)' }}>{c.montant ? euros(budgetMensuel(c)) : 'à définir'}</span>
                    {' '}{ok && c.montant > 0 && c.periodicite === 'mensuel' && <IconCheck size={14} aria-label="prélevé" style={{ verticalAlign: -2 }} />}
                  </span>
                </button>
              )
            })}
          </div>
        </>
      )}
    </main>
  )
}
