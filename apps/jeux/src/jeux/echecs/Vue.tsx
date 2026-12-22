import { useEffect, useState } from 'react'
import { useTic } from '../../noyau/outils'
import type { PropsVue, Role } from '../../noyau/types'
import { Echiquier, Feuille, minutes, Prises } from './Echiquier'
import { pendule, type Action, type Etat } from './logique'

/** Partie à deux : chacun voit ses pièces en bas. */
export function Vue({ etat, role, agir, actif, temps, noms }: PropsVue<Etat, Action>) {
  const [sur, setSur] = useState(false)
  useTic(250, actif && etat.reste !== null)
  useEffect(() => {
    if (!sur) return
    const i = setTimeout(() => setSur(false), 4000)
    return () => clearTimeout(i)
  }, [sur])
  const lui: Role = role === 0 ? 1 : 0
  const n = etat.coups.length
  const joueur = (r: Role) => {
    const ms = pendule(etat, r, temps())
    return (
      <div className={`ec-joueur${etat.p.t === r && !etat.fin ? ' trait' : ''}`}>
        <i className={r === 0 ? 'blanc' : 'noir'} /><strong>{noms[r]}</strong><Prises b={etat.p.b} qui={r} />
        {ms !== null && <b className={`pendule${ms < 30_000 ? ' presse' : ''}`}>{minutes(ms)}</b>}
      </div>
    )
  }
  return (
    <div className="echecs">
      <div className="ec-plateau">
        {joueur(lui)}
        <Echiquier p={etat.p} bas={role} moi={actif && !etat.fin ? role : null} dernier={etat.coups[n - 1]?.c}
          jouer={(de, vers, promo) => agir({ type: 'jouer', de, vers, promo, n })} />
        {joueur(role)}
      </div>
      <aside className="ec-cote">
        <p className="aide" role="status">{etat.fin ? 'Partie finie.' : etat.p.t === role ? 'À toi de jouer.' : `${noms[lui]} réfléchit…`}</p>
        <Feuille coups={etat.coups} />
        {etat.nulle === lui
          ? <div className="rang"><span>{noms[lui]} propose la nulle.</span><button className="btn petit" disabled={!actif} onClick={() => agir({ type: 'nulle', oui: true })}>Accepter</button><button className="btn doux petit" disabled={!actif} onClick={() => agir({ type: 'nulle', oui: false })}>Refuser</button></div>
          : (
            <div className="rang">
              <button className="btn doux petit" disabled={!actif || etat.nulle === role} onClick={() => agir({ type: 'nulle', oui: true })}>{etat.nulle === role ? 'Nulle proposée' : '½ Proposer nulle'}</button>
              <button className="btn doux petit" disabled={!actif} onClick={() => (sur ? agir({ type: 'abandonner' }) : setSur(true))}>{sur ? 'Sûr ? Abandonner' : '🏳️ Abandonner'}</button>
            </div>
          )}
      </aside>
    </div>
  )
}
