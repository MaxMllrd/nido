import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { PAR_ID } from '../jeux'
import { ambianceDe, sonDe } from '../jeux/sons'
import { NOTRES } from '../jeux/quiz/questions'
import { bilanDuo, insister, messageErreur, SUJET_BILAN, SUJET_QUESTIONS, type MaQuestion, type LigneBilan, type Salon as TypeSalon } from '../lib/salons'
import { apresEcriture, useServeur, type EtatServeur } from '../lib/serveur'
import { supabase } from '../lib/supabase'
import { Etoiles, Oiseau } from '../noyau/outils'
import { roleDansJeu, type Partie } from '../noyau/partie'
import type { Reseau } from '../noyau/reseau'
import { Salle } from '../noyau/salle'
import { jouer, useMusique } from '../noyau/sons'
import type { Role } from '../noyau/types'
import { CartesJeux } from './Accueil'
import { BoutonMusique, BoutonSon } from './BoutonsSon'
import { Papote } from './Papote'
import { Questions, SERVEUR, type SourceQuestions } from './Questions'

type Props = {
  salon: TypeSalon; moi: string
  reseau: () => Reseau
  sauver: (p: Partie) => Promise<unknown>
  terminer: (p: Partie) => Promise<unknown>
  source?: SourceQuestions
  bilan?: (salon: string) => Promise<LigneBilan[]>
  arrive: () => void
  relancer: () => Promise<unknown>
  quitter: () => void
  /** Passer dans « Notre nid » avec la même personne. */
  nid: () => void
}

/** Les réponses du quiz sont intimes : on range la partie sans elles (l'autre appareil a la version complète). */
const sansReponses = (p: Partie): Partie => (p.jeu === 'quiz' && p.etat ? { ...p, v: p.v - 1, phase: 'regles', prets: [false, false], etat: null, bilan: null, pause: null } : p)

export function Salon(props: Props) {
  const p = useRef(props)
  p.current = props
  const [salle, setSalle] = useState<Salle | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  // Les questions du duo : celles de l'hôte servent à lancer la manche, les deux peuvent en écrire.
  const { source = SERVEUR } = props
  const nos = useServeur<MaQuestion[]>(props.salon.id, () => source.lire(props.salon.id), {
    sujets: [SUJET_QUESTIONS], ...(source === SERVEUR && { client: supabase, ecoutes: [{ table: 'jeux_questions' }] }),
  })
  const listeRef = useRef(nos.donnees)
  listeRef.current = nos.donnees
  useEffect(() => {
    const { salon, reseau } = p.current
    const s = new Salle({
      reseau: reseau(), qui: salon.hote ? 0 : 1, jeux: PAR_ID, partie: salon.etat,
      perso: () => ({ quiz: (listeRef.current ?? []).map(({ q, r }) => ({ q, r })) }),
      sauver: (x) => void p.current.sauver({ ...sansReponses(x) }).catch(() => {}), // réessayé au changement suivant
      terminer: (x) => void apresEcriture(() => insister(() => p.current.terminer(x)), SUJET_BILAN)
        .catch((e) => setErreur(`Le résultat n’a pas été enregistré : ${messageErreur(e)}`)),
    })
    if (import.meta.env.DEV) (window as unknown as { __salle: Salle }).__salle = s // pour les tests automatiques en local
    setSalle(s)
    return () => s.fermer()
  }, [])
  if (!salle) return <p className="attente">Ouverture du salon…</p>
  return <Dedans {...props} source={source} nos={nos} salle={salle} erreur={erreur} />
}

function Dedans({ salon, moi, salle, erreur, bilan = bilanDuo, arrive, relancer, quitter, nid, source, nos }: Props & { salle: Salle; erreur: string | null; source: SourceQuestions; nos: EtatServeur<MaQuestion[]> }) {
  const { partie, statut, autreLa, mots, ailleurs } = useSyncExternalStore(salle.abonner, salle.lire)
  const qui: Role = salon.hote ? 0 : 1
  const scores = useServeur<LigneBilan[]>(salon.id, () => bilan(salon.id), { sujets: [SUJET_BILAN] })
  const [relance, setRelance] = useState(false)
  const jeu = partie.jeu ? PAR_ID[partie.jeu] : null
  const suivant = !!jeu && !jeu.duel && !!partie.bilan?.gagne && partie.niveau + 1 < jeu.niveaux.length
  const role = roleDansJeu(partie, qui)
  const nomDe = (r: Role) => (r === role ? moi : salon.nom)
  const noms = useMemo<[string, string]>(() => (role === 0 ? [moi, salon.nom] : [salon.nom, moi]), [role, moi, salon.nom])
  const etoilesDe = (id: string, niveau?: number) =>
    (scores.donnees ?? []).filter((l) => l.jeu === id && (niveau === undefined || l.niveau === niveau)).reduce((n, l) => n + l.etoiles, 0)

  // L'invité ne reçoit que l'état : la fin d'une manche lui dit aussi de relire les scores (un peu après l'enregistrement).
  const { phase, manche } = partie
  const { recharger } = scores
  useEffect(() => {
    if (phase !== 'fin') return
    const i = setTimeout(() => void recharger(), 1500)
    return () => clearTimeout(i)
  }, [phase, manche, recharger])
  useEffect(() => { if (autreLa) arrive() }, [autreLa]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { scrollTo({ top: 0 }) }, [phase, partie.jeu])

  const avant = useRef(partie)
  useEffect(() => {
    const s = sonDe(avant.current, partie, role)
    avant.current = partie
    if (s) jouer(s)
  }, [partie, role])
  useMusique(phase === 'jeu' && partie.pause === null && !ailleurs && partie.jeu ? ambianceDe(partie.jeu) : null)

  // Pendant une manche, garder l'écran du téléphone allumé.
  useEffect(() => {
    if (phase !== 'jeu' || !('wakeLock' in navigator)) return
    let verrou: WakeLockSentinel | null = null
    let fini = false
    const demander = () => void navigator.wakeLock.request('screen').then((v) => { if (fini) void v.release(); else verrou = v }).catch(() => {})
    const retour = () => { if (document.visibilityState === 'visible') demander() }
    demander()
    document.addEventListener('visibilitychange', retour)
    return () => { fini = true; document.removeEventListener('visibilitychange', retour); void verrou?.release() }
  }, [phase])

  if (ailleurs)
    return (
      <main className="accueil"><section className="carte centre">
        <h2>Partie ouverte ailleurs</h2><p>Ce salon est ouvert sur un autre appareil ou un autre onglet avec ton compte.</p>
        <button className="btn" onClick={salle.reprendre}>Continuer ici</button> <button className="btn doux" onClick={quitter}>Quitter</button>
      </section></main>
    )

  const hors = statut !== 'ouvert'
  const lien = hors ? (statut === 'connexion' ? 'Connexion…' : 'Reconnexion…') : autreLa ? `${salon.nom} est là` : `${salon.nom} n’est pas encore là`
  return (
    <main className={`salon phase-${partie.phase}`}>
      <header className="salon-tete">
        <button className="btn doux petit" onClick={() => (partie.phase === 'choix' ? quitter() : salle.agir({ type: 'menu' }))}>‹ {partie.phase === 'choix' ? 'Quitter' : 'Jeux'}</button>
        {jeu && partie.phase !== 'choix' && <strong className="salon-jeu">{jeu.emoji} {jeu.nom}{partie.phase !== 'regles' && <small> {jeu.niveaux[partie.niveau]}</small>}</strong>}
        <span className={`presence${!hors && autreLa ? ' la' : ''}`} role="status"><i />{lien}</span>
        <BoutonSon />
        {partie.phase === 'jeu' && <button className="btn doux petit" onClick={() => salle.agir({ type: 'pause', oui: partie.pause === null })}>{partie.pause === null ? '⏸ Pause' : '▶ Reprendre'}</button>}
      </header>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      {!hors && !autreLa && (
        <p className="carte absent">
          {salon.nom} a reçu une invitation dans Nido.{' '}
          <button className="lien" disabled={relance} onClick={() => { setRelance(true); void relancer().catch(() => {}).finally(() => setTimeout(() => setRelance(false), 10_000)) }}>{relance ? 'Invitation renvoyée' : 'Renvoyer l’invitation'}</button>
        </p>
      )}

      {partie.phase === 'choix' && (
        <>
          <section className="carte duo-salon">
            <span><Oiseau role={0} taille={54} dort={qui === 1 && !autreLa} />{salon.hote ? moi : salon.nom}</span><b>+</b>
            <span><Oiseau role={1} taille={54} face={-1} dort={qui === 0 && !autreLa} />{salon.hote ? salon.nom : moi}</span>
          </section>
          <h2 className="titre-jeux">On joue à quoi ?</h2>
          <CartesJeux choisir={(id) => salle.agir({ type: 'choisir', jeu: id })} etoiles={etoilesDe} nid={() => { salle.dire('Je t’attends dans Notre nid 🏡'); setTimeout(nid, 300) }} />
        </>
      )}

      {partie.phase === 'regles' && jeu && (
        <section className="carte regles">
          <h2><span aria-hidden="true">{jeu.emoji}</span> {jeu.nom}</h2>
          <ul className="liste-regles">{jeu.regles.map((r) => <li key={r}>{r}</li>)}</ul>
          <h3>{jeu.duel ? 'Pendule' : 'Niveau'}</h3>
          <div className="niveaux" role="radiogroup" aria-label={jeu.duel ? 'Pendule' : 'Niveau'}>
            {jeu.niveaux.map((n, i) => (
              <button key={n} role="radio" aria-checked={partie.niveau === i} className={partie.niveau === i ? 'on' : ''} onClick={() => salle.agir({ type: 'niveau', niveau: i })}>
                <span>{jeu.duel ? '' : `${i + 1}. `}{n}</span>{!jeu.duel && <Etoiles n={etoilesDe(jeu.id, i)} />}
              </button>
            ))}
          </div>
          {jeu.id === 'quiz' && <Questions source={source} salon={salon.id} liste={nos} noms={[moi, salon.nom]} choisi={partie.niveau === NOTRES} />}
          <h3>Qui fait quoi {jeu.asymetrique && <button className="btn doux petit" onClick={() => salle.agir({ type: 'inverser' })}>⇄ Échanger</button>}</h3>
          <div className="qui">
            {([0, 1] as const).map((r) => (
              <div key={r} className={r === role ? 'moi' : ''}><Oiseau role={r} taille={46} face={r ? -1 : 1} /><strong>{nomDe(r)}</strong><small>{jeu.roles[r]}</small>
                <em>{partie.prets[r === role ? qui : 1 - qui] ? '✓ Prêt' : ' '}</em></div>
            ))}
          </div>
          <div className="rang"><BoutonMusique /></div>
          <button className={`btn grand${partie.prets[qui] ? ' doux' : ''}`} disabled={hors || !autreLa} onClick={() => salle.agir({ type: 'pret', oui: !partie.prets[qui] })}>
            {!autreLa ? `En attente de ${salon.nom}…` : partie.prets[qui] ? `Prêt ! On attend ${salon.nom}…` : 'Je suis prêt(e)'}
          </button>
        </section>
      )}

      {(partie.phase === 'jeu' || partie.phase === 'fin') && jeu && partie.etat !== null && (
        <div className="aire">
          <jeu.Vue key={partie.manche} etat={partie.etat} role={role} agir={(a: unknown) => salle.agir({ type: 'jeu', a })} temps={salle.temps} noms={noms} reel={salle.reel} actif={partie.phase === 'jeu' && partie.pause === null && !hors} />
          {partie.phase === 'jeu' && (partie.pause !== null || hors) && (
            <div className="voile" role="dialog" aria-label="Pause"><div className="carte centre">
              <h2>{hors ? 'Reconnexion…' : 'Pause'}</h2>
              <p>{hors ? 'La partie reprendra là où elle en était.' : autreLa ? 'Le temps est arrêté.' : `${salon.nom} n’est plus là. La partie est gardée.`}</p>
              {!hors && autreLa && <button className="btn" onClick={() => salle.agir({ type: 'pause', oui: false })}>Reprendre</button>}{' '}
              {!hors && <button className="btn doux" onClick={() => salle.agir({ type: 'rejouer' })}>Recommencer</button>}
              <div className="rang"><BoutonMusique /></div>
            </div></div>
          )}
          {partie.phase === 'fin' && partie.bilan && (
            <div className={`voile${jeu.duel ? ' clair' : ''}`} role="dialog" aria-label="Fin de partie"><div className={`carte centre fin${partie.bilan.gagne ? ' gagne' : ''}`}>
              {partie.bilan.gagne && (!jeu.duel || partie.bilan.gagnant === role) && <Confettis />}
              <div className="duo"><Oiseau role={0} taille={60} dort={jeu.duel ? partie.bilan.gagnant === 1 : !partie.bilan.gagne} /><Oiseau role={1} taille={60} face={-1} dort={jeu.duel ? partie.bilan.gagnant === 0 : !partie.bilan.gagne} /></div>
              <h2>{jeu.duel ? (partie.bilan.gagnant == null ? 'Partie nulle' : `${nomDe(partie.bilan.gagnant)} gagne !`) : partie.bilan.gagne ? 'Bravo à vous deux !' : 'Presque !'}</h2>
              {!jeu.duel && <Etoiles n={partie.bilan.etoiles} grand />}
              <p>{partie.bilan.texte}</p>
              <div className="rang">
                {suivant && <button className="btn" disabled={!autreLa} onClick={() => salle.agir({ type: 'suivant' })}>Niveau suivant</button>}
                <button className={`btn${suivant ? ' doux' : ''}`} disabled={!autreLa} onClick={() => salle.agir({ type: 'rejouer' })}>{jeu.duel ? 'Revanche' : 'Rejouer'}</button>
                <button className="btn doux" onClick={() => salle.agir({ type: 'menu' })}>Autre jeu</button>
              </div>
            </div></div>
          )}
        </div>
      )}
      <Papote mots={mots} qui={qui} nom={salon.nom} dire={salle.dire} />
    </main>
  )
}

function Confettis() {
  return <div className="confettis" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ left: `${(i * 41) % 100}%`, background: ['#f59e0b', '#8b5cf6', '#ec4899', '#22c55e', '#38bdf8'][i % 5], animationDelay: `${(i % 7) * 0.12}s` }} />)}</div>
}
