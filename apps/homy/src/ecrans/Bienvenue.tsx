import { useState } from 'react'
import { creerFoyer, type Membre } from '../lib/donnees'

// Premier passage : pas de foyer à soi, ni partagé par quelqu'un.
export function Bienvenue({ moi, recharger }: { moi: Membre; recharger(): Promise<void> }) {
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState('')

  const creer = async () => {
    setEnCours(true)
    setErreur('')
    try { await creerFoyer(moi.user_id); await recharger() } catch (e) { setErreur((e as Error).message) } finally { setEnCours(false) }
  }

  return (
    <main className="page etroite" style={{ paddingTop: '12vh' }}>
      <div className="muted">Bonjour {moi.nom}</div>
      <h1 className="titre">Bienvenue dans Homy</h1>
      <p className="muted" style={{ fontSize: 16, lineHeight: 1.5 }}>
        Crée ton foyer : Homy y range vos catégories de budget communes et tes frais perso.
        Tu pourras ensuite le partager avec ton groupe Nido depuis les réglages.
      </p>
      <p className="muted" style={{ lineHeight: 1.5 }}>
        Si quelqu'un t'a déjà partagé son foyer, il apparaîtra ici automatiquement.
      </p>
      {erreur && <p className="erreur">{erreur}</p>}
      <button className="bouton c-peche" disabled={enCours} onClick={creer}>{enCours ? 'Création…' : 'Créer notre foyer'}</button>
    </main>
  )
}
