import { useMemo, useState } from 'react'
import type { Donnees, Session } from '../coeur/depot'
import type { Relais } from '../coeur/relais'
import { Actualiser } from './Banques'
import { euros, jourLong, nomMois } from './commun'

const simple = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const MAX_RECHERCHE = 200

export function Operations({ session, donnees, relais, onImporter, onConnecter }: {
  session: Session; donnees: Donnees; relais?: Relais; onImporter: () => void; onConnecter?: () => void
}) {
  const [compte, setCompte] = useState('')
  const [choisi, setChoisi] = useState<string | null>(null)
  const [recherche, setRecherche] = useState('')

  const toutes = useMemo(() => {
    const l = donnees.mois
      .filter((m) => !compte || m.contenu.compte === compte)
      .flatMap((m) => m.contenu.operations.map((o) => ({ ...o, compte: m.contenu.compte })))
    return l.sort((a, b) => b.date.localeCompare(a.date))
  }, [donnees, compte])
  const mois = useMemo(() => [...new Set(toutes.map((o) => o.date.slice(0, 7)))], [toutes])
  const courant = choisi && mois.includes(choisi) ? choisi : mois[0]
  const noms = Object.fromEntries(donnees.comptes.map((c) => [c.id, c.nom]))

  if (!donnees.mois.length) {
    return (
      <section className="bq-vide">
        <h2>Ton coffre est prêt</h2>
        <p>{relais ? 'Connecte ta banque, ou importe un fichier, pour voir tes opérations ici.' : 'Importe un premier fichier de ta banque pour voir tes opérations ici.'}</p>
        {relais && <button type="button" className="bq-bouton" onClick={onConnecter}>Connecter ma banque</button>}
        <button type="button" className={relais ? 'bq-lien' : 'bq-bouton'} onClick={onImporter}>Importer un fichier</button>
      </section>
    )
  }

  const q = simple(recherche.trim())
  const trouvees = q ? toutes.filter((o) => simple(`${o.libelle} ${o.detail ?? ''} ${o.categorie ?? ''}`).includes(q)) : toutes.filter((o) => o.date.startsWith(courant))
  const visibles = q ? trouvees.slice(0, MAX_RECHERCHE) : trouvees
  const somme = (f: (n: number) => boolean) => trouvees.reduce((t, o) => (f(o.montant) ? t + o.montant : t), 0)
  const jours = [...new Set(visibles.map((o) => o.date))]
  const i = mois.indexOf(courant)

  return (
    <section>
      {relais && <Actualiser session={session} donnees={donnees} relais={relais} />}
      {donnees.comptes.length > 1 && (
        <div className="bq-puces" role="group" aria-label="Compte">
          {[{ id: '', nom: 'Tous' }, ...donnees.comptes].map((c) => (
            <button key={c.id} type="button" aria-pressed={compte === c.id} onClick={() => setCompte(c.id)}>{c.nom}</button>
          ))}
        </div>
      )}
      <label className="bq-champ">
        <span className="bq-invisible">Chercher une opération</span>
        <input type="search" placeholder="Chercher dans tout l’historique" value={recherche} onChange={(e) => setRecherche(e.target.value)} autoComplete="off" />
      </label>
      {!q && courant && (
        <div className="bq-mois">
          <button type="button" aria-label="Mois précédent" disabled={i >= mois.length - 1} onClick={() => setChoisi(mois[i + 1])}>‹</button>
          <h2>{nomMois(courant)}</h2>
          <button type="button" aria-label="Mois suivant" disabled={i <= 0} onClick={() => setChoisi(mois[i - 1])}>›</button>
        </div>
      )}
      <dl className="bq-totaux">
        <div><dt>Reçu</dt><dd className="plus">{euros(somme((n) => n > 0))}</dd></div>
        <div><dt>Dépensé</dt><dd>{euros(-somme((n) => n < 0))}</dd></div>
        <div><dt>Différence</dt><dd>{euros(somme(() => true), true)}</dd></div>
      </dl>
      {q && <p className="bq-note">{trouvees.length} résultat{trouvees.length > 1 ? 's' : ''}{trouvees.length > MAX_RECHERCHE ? `, les ${MAX_RECHERCHE} plus récents sont affichés` : ''}</p>}
      {jours.map((j) => (
        <div key={j}>
          <h3 className="bq-jour">{jourLong(j)}{q ? ` ${j.slice(0, 4)}` : ''}</h3>
          <ul className="bq-liste">
            {visibles.filter((o) => o.date === j).map((o) => (
              <li key={o.id}>
                <span>
                  <b>{o.libelle}</b>
                  {(o.detail || o.categorie) && <small>{[o.categorie, o.detail].filter(Boolean).join(' · ')}</small>}
                  {!compte && donnees.comptes.length > 1 && <small>{noms[o.compte]}</small>}
                </span>
                <span className={o.montant > 0 ? 'plus' : ''}>{euros(o.montant, true)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
