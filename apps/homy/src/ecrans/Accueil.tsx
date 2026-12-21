import { useState } from 'react'
import { IconCheck, IconChevronLeft, IconChevronRight, IconSettings } from '@tabler/icons-react'
import { Icone } from '../icones'
import { budgetMensuel, dansPortee, depenseCategorie, euros, mois as moisCourant, moisDe, prelevee, resume, type Depense, type Reel } from '../lib/budget'
import { ajouterCategories, CATEGORIES_PERSO } from '../lib/donnees'
import { nomMois, type Ctx } from '../contexte'
import { SectionAnnee } from './Annee'
import { Montant } from '../Montant'
import { SectionCagnottes } from './Cagnottes'

// La page du budget : onglets Commun / Léa / Max, puis l'année (camembert), le mois en détail et les cagnottes.
export function Accueil({ annuel, ...ctx }: Ctx & { annuel?: { depenses: Depense[]; reels: Reel[] } }) {
  const { etat, moi, portee, setPortee, mois, setMois, aller, recharger } = ctx
  const auj = new Date()
  const courant = moisCourant(auj)
  const cats = etat.categories.filter((c) => !c.archivee && dansPortee(c, portee))
  const variables = cats.filter((c) => c.genre === 'variable')
  const fixes = cats.filter((c) => c.genre === 'fixe')
  const r = resume(etat.categories, etat.depenses, portee, mois, auj, etat.reels)
  const joursRestants = new Date(auj.getFullYear(), auj.getMonth() + 1, 0).getDate() - auj.getDate()
  const [enCours, setEnCours] = useState(false)

  const creerPerso = async () => {
    setEnCours(true)
    try { await ajouterCategories(etat.foyer.id, CATEGORIES_PERSO, moi.user_id, 100); await recharger() } finally { setEnCours(false) }
  }

  return (
    <main className="page">
      <div className="ligne onglets">
        <div className="pills segment" role="group" aria-label="Budget affiché">
          <button className="pill" aria-pressed={portee === 'commun'} onClick={() => setPortee('commun')}>Commun</button>
          {etat.membres.map((m) => (
            <button key={m.user_id} className="pill" aria-pressed={portee === m.user_id} onClick={() => setPortee(m.user_id)}>{m.nom}</button>
          ))}
        </div>
        <button className="retour" aria-label="Réglages du budget" onClick={() => aller({ nom: 'reglages' })}><IconSettings size={18} /></button>
      </div>

      {cats.length === 0 && portee === moi.user_id && (
        <div className="vide">
          <span>Tu n'as pas encore de frais perso.</span>
          <button className="bouton" disabled={enCours} onClick={creerPerso}>Créer mes catégories perso</button>
        </div>
      )}
      {cats.length === 0 && portee !== moi.user_id && portee !== 'commun' && <p className="muted">Pas encore de frais perso ici.</p>}

      {cats.length > 0 && <SectionAnnee etat={etat} portee={portee} an={Math.floor(mois / 12)} donnees={annuel} />}

      {cats.length > 0 && (
        <section className="pile mois">
          <div className="vedette vert">
          <div className="ligne">
            <span className="etiquette-vedette">Dépensé en {nomMois(mois).toLowerCase()}</span>
            <span style={{ display: 'flex', gap: 4 }}>
              <button className="retour" aria-label="Mois précédent" onClick={() => setMois(mois - 1)}><IconChevronLeft size={18} /></button>
              {mois < courant && <button className="retour" aria-label="Mois suivant" onClick={() => setMois(mois + 1)}><IconChevronRight size={18} /></button>}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <Montant v={r.depense} className="grand-chiffre" /><span className="sur">/ {euros(r.budget)}</span>
          </div>
          <div className={`barre${r.reste < 0 ? ' depasse' : ''}`}><i style={{ width: `${r.budget ? Math.min(100, (r.depense / r.budget) * 100) : 0}%` }} /></div>
          <div className="muted">
            {r.budget === 0 ? 'Fixe tes montants dans les réglages pour suivre ce budget.'
              : r.reste >= 0 ? `Il reste ${euros(r.reste)}${mois === courant ? ` pour les ${joursRestants} dernier${joursRestants > 1 ? 's' : ''} jour${joursRestants > 1 ? 's' : ''}` : ''}`
              : `Dépassé de ${euros(-r.reste)}`}
          </div>
          </div>

          <div className="colonnes">
            {variables.length > 0 && (
              <section>
                <h2 className="h2">Dépenses du mois</h2>
                <div className="liste groupe">
                  {variables.map((c) => {
                    const d = depenseCategorie(c, etat.depenses, mois, auj, etat.reels)
                    const reste = c.montant - d
                    return (
                      <button key={c.id} className="item suivi" onClick={() => aller({ nom: 'categorie', id: c.id })}>
                        <span className="ligne">
                          <span className={`av c-${c.couleur}`}><Icone nom={c.icone} size={15} /></span>
                          <span className="nom">{c.nom}</span>
                          <span className="droite muted">
                            <span style={{ color: 'var(--h-ink)' }}>{euros(d)}</span>{c.montant > 0 && ` / ${euros(c.montant)}`}
                          </span>
                          <IconChevronRight size={16} className="chevron" aria-hidden />
                        </span>
                        {c.montant > 0 && <span className={`barre c-${c.couleur}${reste < 0 ? ' depasse' : ''}`}><i style={{ width: `${Math.min(100, (d / c.montant) * 100)}%` }} /></span>}
                        <small className="muted" style={reste < 0 ? { color: 'var(--h-danger)' } : undefined}>
                          {c.montant === 0 ? 'budget à définir' : reste >= 0 ? `reste ${euros(reste)}` : `dépassé de ${euros(-reste)}`}
                        </small>
                      </button>
                    )
                  })}
                </div>
              </section>
            )}

            {fixes.length > 0 && (
              <section>
                <h2 className="h2">Charges fixes</h2>
                <div className="liste groupe">
                  {fixes.map((c) => {
                    const ok = prelevee(c, mois, auj)
                    const vrai = etat.reels.find((x) => x.categorie_id === c.id && moisDe(x.mois) === mois)
                    return (
                      <button key={c.id} className="item" onClick={() => aller({ nom: 'reels', id: c.id, an: Math.floor(mois / 12) })}>
                        <span className={`av c-${c.couleur}`}><Icone nom={c.icone} size={15} /></span>
                        <span className="nom">{c.nom}<br />
                          <span className="sous">
                            {c.periodicite === 'annuel' ? 'Un douzième de la somme annuelle'
                              : c.jour ? `${ok && c.montant > 0 ? 'Prélevé' : 'Prélèvement'} le ${c.jour}` : 'Chaque mois'}
                            {ok && c.montant > 0 && c.periodicite === 'mensuel' && <IconCheck size={13} aria-hidden style={{ verticalAlign: -2, marginLeft: 4 }} />}
                          </span>
                        </span>
                        <span className={c.montant || vrai ? 'droite' : 'droite muted'}>{vrai ? euros(vrai.montant) : c.montant ? euros(budgetMensuel(c)) : 'À définir'}</span>
                        <IconChevronRight size={16} className="chevron" aria-hidden />
                      </button>
                    )
                  })}
                </div>
                <p className="muted" style={{ fontSize: 13 }}>Touche une charge pour saisir le vrai montant d'une facture.</p>
              </section>
            )}
          </div>
        </section>
      )}

      <SectionCagnottes etat={etat} portee={portee} aller={aller} />
    </main>
  )
}
