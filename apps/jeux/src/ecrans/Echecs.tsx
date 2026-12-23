import { useEffect, useRef, useState } from 'react'
import { Echiquier, Feuille, Prises } from '../jeux/echecs/Echiquier'
import { agir, appliquer, creer, type Etat } from '../jeux/echecs/logique'
import type { Coup } from '../jeux/echecs/moteur'
import { FORCES } from '../jeux/echecs/ordi'
import { jouer, useMusique } from '../noyau/sons'
import { BoutonMusique, BoutonSon } from './BoutonsSon'
import OrdiWorker from '../jeux/echecs/ordi.worker?worker'

/** Échecs contre l'ordinateur. La partie est gardée sur l'appareil, on la retrouve en revenant. */
type Partie = { force: number; moi: 0 | 1; s: Etat }
const CLE = 'nido.jeux.echecs'
const lire = (): Partie | null => {
  try {
    const p = JSON.parse(localStorage.getItem(CLE) ?? 'null') as Partie | null
    return p && FORCES[p.force] && p.s?.p?.b?.length === 64 ? p : null
  } catch {
    return null
  }
}

export function Echecs({ nom, quitter }: { nom: string; quitter: () => void }) {
  const [partie, setPartie] = useState<Partie | null>(lire)
  const [force, setForce] = useState(partie?.force ?? 1)
  const [camp, setCamp] = useState<0 | 1 | null>(0)
  const [sur, setSur] = useState(false)
  const ouvrier = useRef<Worker | null>(null)
  const [panne, setPanne] = useState(false)

  useEffect(() => {
    try {
      if (partie) localStorage.setItem(CLE, JSON.stringify(partie))
      else localStorage.removeItem(CLE)
    } catch { /* stockage plein ou interdit : on joue quand même */ }
  }, [partie])

  // À l'ordinateur de jouer. Un nouveau coup, une annulation ou un départ arrête la réflexion en cours.
  const aLui = !!partie && !partie.s.fin && partie.s.p.t !== partie.moi
  const n = partie?.s.coups.length ?? 0
  const fin = partie?.s.fin
  const vu = useRef(n)
  useEffect(() => {
    if (n > vu.current) jouer(!fin ? 'poser' : fin.gagnant === null ? 'depart' : fin.gagnant === partie?.moi ? 'gagne' : 'perdu')
    vu.current = n
  }, [n]) // eslint-disable-line react-hooks/exhaustive-deps
  useMusique(partie && !fin ? 'douce' : null)
  useEffect(() => {
    if (!aLui || !partie) return
    const w = ouvrier.current ?? new OrdiWorker()
    ouvrier.current = w
    let vivant = true
    const debut = Date.now()
    w.onmessage = (e: MessageEvent<{ id: number; coup: Coup | null }>) => {
      if (!vivant || e.data.id !== n || e.data.coup === null) return
      const c = e.data.coup
      // Un petit délai : une réponse instantanée est désagréable.
      setTimeout(() => vivant && setPartie((q) => (q && q.s.coups.length === n && !q.s.fin ? { ...q, s: appliquer(q.s, c, 0) } : q)), Math.max(0, 500 - (Date.now() - debut)))
    }
    w.onerror = () => setPanne(true)
    w.postMessage({ id: n, p: partie.s.p, force: partie.force, vues: partie.s.cles })
    return () => {
      vivant = false
      w.terminate()
      ouvrier.current = null
    }
  }, [aLui, n]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!sur) return
    const i = setTimeout(() => setSur(false), 4000)
    return () => clearTimeout(i)
  }, [sur])

  const commencer = () => {
    setPanne(false)
    setPartie({ force, moi: camp ?? (Math.random() < 0.5 ? 0 : 1), s: creer(0) })
  }
  /** Reprend mon dernier coup (et la réponse de l'ordinateur) en rejouant la partie depuis le début. */
  const annuler = () => setPartie((q) => {
    if (!q) return q
    const garder = q.s.coups.length - (q.s.p.t === q.moi ? 2 : 1)
    if (garder < 0) return q
    return { ...q, s: q.s.coups.slice(0, garder).reduce((s, c) => appliquer(s, c.c, 0), creer(0)) }
  })

  const tete = (
    <header className="salon-tete">
      <button className="btn doux petit" onClick={quitter}>‹ Jeux</button>
      <strong className="salon-jeu">♟️ Échecs{partie && <small> contre {FORCES[partie.force].nom}</small>}</strong>
      <span className="pousse" /><BoutonSon />
    </header>
  )
  if (!partie)
    return (
      <main className="salon">
        {tete}
        <section className="carte regles">
          <h2>Seul contre l’ordinateur</h2>
          <h3>Adversaire</h3>
          <div className="niveaux" role="radiogroup" aria-label="Adversaire">
            {FORCES.map((f, i) => <button key={f.nom} role="radio" aria-checked={force === i} className={force === i ? 'on' : ''} onClick={() => setForce(i)}><span>{f.nom}</span><small>{f.note}</small></button>)}
          </div>
          <h3>Tes pièces</h3>
          <div className="niveaux trois" role="radiogroup" aria-label="Tes pièces">
            {([[0, '♔ Blancs'], [1, '♚ Noirs'], [null, '🎲 Au hasard']] as const).map(([c, t]) => <button key={t} role="radio" aria-checked={camp === c} className={camp === c ? 'on' : ''} onClick={() => setCamp(c)}><span>{t}</span></button>)}
          </div>
          <button className="btn grand" onClick={commencer}>Jouer</button>
        </section>
      </main>
    )

  const { s, moi } = partie
  const lui = moi === 0 ? 1 : 0
  const joueur = (r: 0 | 1) => (
    <div className={`ec-joueur${s.p.t === r && !s.fin ? ' trait' : ''}`}>
      <i className={r === 0 ? 'blanc' : 'noir'} /><strong>{r === moi ? nom : FORCES[partie.force].nom}</strong><Prises b={s.p.b} qui={r} />
    </div>
  )
  const peutAnnuler = n > (moi === 0 ? 0 : 1)
  return (
    <main className="salon">
      {tete}
      <div className="echecs">
        <div className="ec-plateau">
          {joueur(lui)}
          <Echiquier p={s.p} bas={moi} moi={s.fin ? null : moi} dernier={s.coups[n - 1]?.c}
            jouer={(de, vers, promo) => setPartie((q) => q && { ...q, s: agir(q.s, { type: 'jouer', de, vers, promo, n }, q.moi, 0) })} />
          {joueur(moi)}
        </div>
        <aside className="ec-cote">
          {s.fin
            ? <div className="carte centre ec-fin" role="status"><h2>{s.fin.gagnant === null ? 'Partie nulle' : s.fin.gagnant === moi ? 'Gagné, bravo !' : 'Perdu…'}</h2><p>{s.fin.raison}.</p></div>
            : <p className="aide" role="status">{panne ? 'L’ordinateur ne répond plus. Recharge la page, ta partie est gardée.' : aLui ? `${FORCES[partie.force].nom} réfléchit…` : 'À toi de jouer.'}</p>}
          <Feuille coups={s.coups} />
          <div className="rang">
            <button className="btn doux petit" disabled={!peutAnnuler} onClick={annuler}>↺ Reprendre mon coup</button>
            <button className={`btn petit${s.fin ? '' : ' doux'}`} onClick={() => (s.fin || !n || sur ? (setSur(false), setPartie(null)) : setSur(true))}>{sur ? 'Sûr ? Tout effacer' : 'Nouvelle partie'}</button>
            <BoutonMusique />
          </div>
        </aside>
      </div>
    </main>
  )
}
