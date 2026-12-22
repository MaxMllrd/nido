import { useState } from 'react'
import { JEUX, PAR_ID } from '../jeux'
import { invitationVue, messageErreur, partenaires, SUJET, type Partenaire } from '../lib/salons'
import { apresEcriture, useServeur } from '../lib/serveur'
import { supabase } from '../lib/supabase'
import { Oiseau } from '../noyau/outils'

export function Accueil({ uid, erreur, jouer, seul }: { uid: string; erreur: string | null; jouer: (autre: string, jeu?: string) => Promise<void>; seul: () => void }) {
  const gens = useServeur<Partenaire[]>(uid, partenaires, {
    client: supabase, ecoutes: [{ table: 'jeux_salons' }, { table: 'social_amities' }], sujets: [SUJET],
  })
  return <VueAccueil gens={gens.donnees} erreur={erreur ?? (gens.erreur ? messageErreur(gens.erreur) : null)} jouer={jouer} seul={seul}
    decliner={(s) => apresEcriture(() => invitationVue(s), SUJET).catch(() => {})} />
}

export function VueAccueil({ gens, erreur, jouer, seul, decliner }: {
  gens: Partenaire[] | undefined; erreur: string | null
  jouer: (autre: string, jeu?: string) => Promise<void>; seul: () => void; decliner: (salon: string) => Promise<void>
}) {
  const [jeu, setJeu] = useState<string | null>(null)
  const [occupe, setOccupe] = useState<string | null>(null)
  const lancer = async (p: Partenaire, j?: string) => {
    setOccupe(p.user_id)
    await jouer(p.user_id, j)
    setOccupe(null)
  }
  const invitations = gens?.filter((g) => g.invitation) ?? []
  const autres = gens?.filter((g) => !g.invitation) ?? []
  return (
    <main className="accueil">
      <header className="hero">
        <div className="duo"><Oiseau role={0} taille={76} /><Oiseau role={1} taille={76} face={-1} /></div>
        <div><h1>Jouer à deux</h1><p>Dix petits jeux où l’on ne gagne qu’ensemble, et les échecs pour se défier. Chacun sur son écran, côte à côte ou à distance.</p></div>
      </header>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}

      {invitations.map((p) => (
        <section key={p.user_id} className="carte invitation" aria-live="polite">
          <span className="avatar">{p.avatar || p.nom.charAt(0).toUpperCase()}</span>
          <p><strong>{p.nom}</strong> t’invite à jouer{p.jeu && PAR_ID[p.jeu] ? <> : {PAR_ID[p.jeu].emoji} {PAR_ID[p.jeu].nom}</> : ''} !</p>
          <button className="btn" disabled={!!occupe} onClick={() => void lancer(p)}>Rejoindre</button>
          <button className="btn doux" onClick={() => p.salon && void decliner(p.salon)}>Plus tard</button>
        </section>
      ))}

      <section className="carte">
        <h2>Avec qui ?{jeu && <small> Pour {PAR_ID[jeu].emoji} {PAR_ID[jeu].nom} <button className="lien" onClick={() => setJeu(null)}>changer</button></small>}</h2>
        {!gens && !erreur && <p className="doux-texte">Chargement…</p>}
        {gens && !gens.length && <p className="doux-texte">Pour jouer, il faut un ami ou un membre d’un de tes groupes. <a href="/#social">Ajouter un ami dans Social</a></p>}
        <ul className="gens">
          {jeu === 'echecs' && (
            <li>
              <span className="avatar">🦉</span>
              <span className="nom">L’ordinateur<small>Seul, quatre forces</small></span>
              <button className="btn" onClick={seul}>Jouer</button>
            </li>
          )}
          {autres.map((p) => (
            <li key={p.user_id}>
              <span className="avatar">{p.avatar || p.nom.charAt(0).toUpperCase()}</span>
              <span className="nom">{p.nom}<small>{p.manches ? `${p.manches} partie${p.manches > 1 ? 's' : ''} ensemble` : p.ami ? 'Ami' : 'Dans un de tes groupes'}</small></span>
              <button className="btn" disabled={!!occupe} onClick={() => void lancer(p, jeu ?? undefined)}>{occupe === p.user_id ? '…' : 'Inviter'}</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="carte echecs-carte">
        <span className="avatar">♟️</span>
        <p><strong>Échecs</strong><small>Seul contre l’ordinateur, ou contre un ami</small></p>
        <button className="btn" onClick={seul}>Jouer seul</button>
        <button className="btn doux" onClick={() => { setJeu('echecs'); scrollTo({ top: 0, behavior: 'smooth' }) }}>À deux</button>
      </section>

      <h2 className="titre-jeux">Les jeux</h2>
      <CartesJeux choisir={(id) => { setJeu(id); scrollTo({ top: 0, behavior: 'smooth' }) }} choisi={jeu} />
    </main>
  )
}

export function CartesJeux({ choisir, choisi, etoiles }: { choisir: (id: string) => void; choisi?: string | null; etoiles?: (id: string) => number }) {
  return (
    <div className="jeux">
      {JEUX.map((j) => {
        const n = etoiles?.(j.id)
        return (
          <button key={j.id} type="button" className={`jeu${choisi === j.id ? ' on' : ''}`} style={{ '--c': j.couleur } as React.CSSProperties} onClick={() => choisir(j.id)}>
            <span className="jeu-emoji" aria-hidden="true">{j.emoji}</span>
            <strong>{j.nom}</strong>
            <span className="jeu-accroche">{j.accroche}</span>
            <span className="jeu-bas"><small>{j.duree}</small>{n !== undefined && !j.duel && <small>★ {n} / {j.niveaux.length * 3}</small>}</span>
          </button>
        )
      })}
    </div>
  )
}
