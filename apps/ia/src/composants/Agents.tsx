import { useEffect, useRef, useState } from 'react'
import { ranger } from '../../commun/agents.js'
import { garderAgents, SUJET_AGENTS, type Choix } from '../lib/donnees'
import { apresEcriture } from '../lib/serveur'
import { Croix, Haut } from './icones'

/** L'équipe : qui répond d'abord, qui prend le relais. Chaque geste est enregistré tout de suite. */
export function Agents({ uid, donnees, fermer }: { uid: string; donnees: { choix: Choix[]; cles: string[] } | undefined; fermer: () => void }) {
  const fenetre = useRef<HTMLDialogElement>(null)
  const [local, setLocal] = useState<Choix[] | null>(null)
  const [erreur, setErreur] = useState(false)
  useEffect(() => { fenetre.current?.showModal() }, [])
  const equipe = ranger(local ?? donnees?.choix)

  const changer = async (suite: typeof equipe) => {
    const choix = suite.map(({ id, actif }) => ({ id, actif }))
    setLocal(choix)
    setErreur(false)
    try { await apresEcriture(garderAgents(uid, choix), SUJET_AGENTS) } catch { setErreur(true); setLocal(null) }
  }
  const monter = (i: number) => void changer(equipe.with(i - 1, equipe[i]).with(i, equipe[i - 1]))

  return (
    <dialog ref={fenetre} className="feuille" onClose={fermer} onClick={(e) => { if (e.target === fenetre.current) fenetre.current.close() }}>
      <div className="feuille-corps">
        <div className="titre"><h2>Mes agents</h2><button className="rond" aria-label="Fermer" onClick={() => fenetre.current?.close()}><Croix /></button></div>
        <p className="discret">Le premier répond. S’il n’a plus de quota, le suivant continue la même discussion.</p>
        {!donnees ? <p className="discret">Chargement…</p> : (
          <ol className="agents">
            {equipe.map((a, i) => {
              const manque = a.cle !== null && !donnees.cles.includes(a.cle)
              return (
                <li key={a.id} className={manque ? 'manque' : ''}>
                  <span className="emoji" aria-hidden>{a.emoji}</span>
                  <span className="mots"><b>{a.nom}</b><small>{a.detail}</small></span>
                  {manque ? <a className="ajouter" href="/#ia-cles">Ajouter la clé</a> : <>
                    {i > 0 && <button className="rond" aria-label={`Faire passer ${a.nom} avant`} onClick={() => monter(i)}><Haut /></button>}
                    <input type="checkbox" role="switch" className="bascule" aria-label={a.nom} checked={a.actif} onChange={() => void changer(equipe.with(i, { ...a, actif: !a.actif }))} />
                  </>}
                </li>
              )
            })}
          </ol>
        )}
        {erreur && <p className="erreur">Pas enregistré. Vérifie ta connexion et réessaie.</p>}
        <p className="discret petit">Tes messages partent chez l’agent qui répond. Évite les mots de passe et les données bancaires.</p>
      </div>
    </dialog>
  )
}
