import { useState } from 'react'
import { IconX } from '@tabler/icons-react'
import { dansPortee, lireMontant, type Depense, type Portee } from '../lib/budget'
import { enregistrerDepense, supprimerDepense } from '../lib/donnees'
import { type Ctx } from '../contexte'

const aujourdhui = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function Saisie({ etat, moi, portee: porteeAccueil, aller, recharger, categorie, depense }: Ctx & { categorie?: string; depense?: Depense }) {
  const depart = etat.categories.find((c) => c.id === (depense?.categorie_id ?? categorie))
  const [portee, setPortee] = useState<Portee>(depart ? (depart.personne ?? 'commun') : porteeAccueil)
  const [montant, setMontant] = useState(depense ? String(depense.montant).replace('.', ',') : '')
  const [cat, setCat] = useState(depart?.id ?? '')
  const [payePar, setPayePar] = useState(depense?.paye_par ?? moi.user_id)
  const [le, setLe] = useState(depense?.le ?? aujourdhui())
  const [note, setNote] = useState(depense?.note ?? '')
  const [erreur, setErreur] = useState('')
  const [enCours, setEnCours] = useState(false)

  // Les charges fixes se comptent toutes seules : on ne saisit que les dépenses variables et les versements en cagnotte.
  const choix = etat.categories.filter((c) => !c.archivee && c.genre !== 'fixe' && dansPortee(c, portee))
  const retour = () => aller(depense || categorie ? { nom: 'categorie', id: depart!.id } : { nom: 'budget' })

  const valider = async () => {
    const n = lireMontant(montant)
    if (n === null) return setErreur('Indique un montant, par exemple 42,50.')
    if (!choix.some((c) => c.id === cat)) return setErreur('Choisis une catégorie.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(le)) return setErreur('Choisis une date.')
    setEnCours(true)
    try {
      await enregistrerDepense({
        id: depense?.id, foyer_id: etat.foyer.id, categorie_id: cat, montant: n, le,
        paye_par: portee === 'commun' ? payePar : portee, note: note.trim() || null,
      })
      await recharger()
      aller(depense ? { nom: 'categorie', id: cat } : { nom: 'budget' })
    } catch (e) {
      setErreur(`Pas enregistré : ${(e as Error).message}`)
      setEnCours(false)
    }
  }

  const supprimer = async () => {
    if (!depense || !confirm('Supprimer cette dépense ?')) return
    setEnCours(true)
    try { await supprimerDepense(depense.id); await recharger(); aller({ nom: 'categorie', id: depense.categorie_id }) }
    catch (e) { setErreur((e as Error).message); setEnCours(false) }
  }

  return (
    <main className="page etroite">
      <div className="ligne">
        <span className="muted">{depense ? 'Modifier la dépense' : 'Nouvelle dépense'}</span>
        <button className="retour" aria-label="Fermer" onClick={retour}><IconX size={18} /></button>
      </div>

      <label>
        <span className="sr-only" style={{ position: 'absolute', left: -9999 }}>Montant en euros</span>
        <input className="saisie-montant" inputMode="decimal" placeholder="0 €" autoFocus value={montant}
          onChange={(e) => { setMontant(e.target.value); setErreur('') }} />
      </label>

      <div className="pills" style={{ justifyContent: 'center' }} role="group" aria-label="Budget">
        <button className="pill" aria-pressed={portee === 'commun'} onClick={() => { setPortee('commun'); setCat('') }}>Commun</button>
        {etat.membres.map((m) => (
          <button key={m.user_id} className="pill" aria-pressed={portee === m.user_id} onClick={() => { setPortee(m.user_id); setCat('') }}>
            Perso {m.nom}
          </button>
        ))}
      </div>

      <div className="champ">Catégorie
        <div className="pills" role="group" aria-label="Catégorie">
          {choix.map((c) => (
            <button key={c.id} className={`pill c-${c.couleur}`} aria-pressed={cat === c.id} onClick={() => { setCat(c.id); setErreur('') }}
              style={cat === c.id ? { background: 'var(--c)', color: 'var(--ci)', borderColor: 'var(--ci)' } : undefined}>
              {c.nom}
            </button>
          ))}
          {choix.length === 0 && <span className="muted">Aucune catégorie : ajoute-en dans les réglages.</span>}
        </div>
      </div>

      {portee === 'commun' && (
        <div className="champ">Payé par
          <div className="pills" role="group" aria-label="Payé par">
            {etat.membres.map((m) => (
              <button key={m.user_id} className="pill" aria-pressed={payePar === m.user_id} onClick={() => setPayePar(m.user_id)}>{m.nom}</button>
            ))}
          </div>
        </div>
      )}

      <label className="champ">Date<input type="date" value={le} onChange={(e) => setLe(e.target.value)} /></label>
      <label className="champ">Note (facultatif)<input maxLength={120} placeholder="Carrefour" value={note} onChange={(e) => setNote(e.target.value)} /></label>

      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      <button className="bouton" disabled={enCours} onClick={valider}>{depense ? 'Enregistrer' : 'Ajouter'}</button>
      {depense && <button className="bouton discret" disabled={enCours} onClick={supprimer}>Supprimer</button>}
    </main>
  )
}
