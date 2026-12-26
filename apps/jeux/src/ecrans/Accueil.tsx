import { useEffect, useRef, useState } from 'react'
import { JEUX, PAR_ID } from '../jeux'
import { ecrireFavoris, lireFavoris, SUJET_FAVORIS } from '../lib/favoris'
import { foyers, invitationVue, messageErreur, partenaires, SUJET, type Foyer, type Partenaire } from '../lib/salons'
import { apresEcriture, signaler, useServeur } from '../lib/serveur'
import { supabase } from '../lib/supabase'
import { Oiseau } from '../noyau/outils'
import { Favoris } from './Favoris'

export function Accueil({ uid, erreur, jouer, seul, nid }: { uid: string; erreur: string | null; jouer: (autre: string, jeu?: string) => Promise<void>; seul: (jeu: 'echecs' | 'tarot') => void; nid: (salon: string) => void }) {
  const gens = useServeur<Partenaire[]>(uid, partenaires, {
    client: supabase, ecoutes: [{ table: 'jeux_salons' }, { table: 'social_amities' }], sujets: [SUJET],
  })
  const nids = useServeur<Foyer[]>(uid, foyers, { sujets: [SUJET] })
  const fav = useServeur<string[]>(uid, () => lireFavoris(uid), { sujets: [SUJET_FAVORIS] })
  // Affiché tout de suite, puis réaligné sur le serveur une fois la dernière écriture finie.
  const [voulu, setVoulu] = useState<string[] | null>(null)
  const [refus, setRefus] = useState<string | null>(null)
  const file = useRef<Promise<unknown>>(Promise.resolve())
  const dernier = useRef<string[] | null>(null)
  const changer = (l: string[]) => {
    setVoulu(l)
    setRefus(null)
    dernier.current = l
    file.current = file.current.then(async () => {
      if (dernier.current !== l) return
      await ecrireFavoris(uid, l).catch((e) => { if (dernier.current === l) { setVoulu(null); setRefus(`Tes favoris n’ont pas été enregistrés. ${messageErreur(e)}`) } })
      signaler(SUJET_FAVORIS)
    })
  }
  useEffect(() => { if (voulu && fav.donnees && dernier.current === voulu && fav.donnees.join() === voulu.join()) setVoulu(null) }, [fav.donnees, voulu])
  return <VueAccueil gens={gens.donnees} favoris={voulu ?? fav.donnees} changerFavoris={changer} nids={nids.donnees} nid={nid} erreur={refus ?? erreur ?? (gens.erreur ? messageErreur(gens.erreur) : null)} jouer={jouer} seul={seul}
    decliner={(s) => apresEcriture(() => invitationVue(s), SUJET).catch(() => {})} />
}

export function VueAccueil({ favoris, changerFavoris, gens, nids, nid, erreur, jouer, seul, decliner }: {
  favoris: string[] | undefined; changerFavoris: (l: string[]) => void
  gens: Partenaire[] | undefined; nids: Foyer[] | undefined; nid: (salon: string) => void; erreur: string | null
  jouer: (autre: string, jeu?: string) => Promise<void>; seul: (jeu: 'echecs' | 'tarot') => void; decliner: (salon: string) => Promise<void>
}) {
  const [jeu, setJeu] = useState<string | null>(null)
  const [occupe, setOccupe] = useState<string | null>(null)
  const avecQui = useRef<HTMLElement>(null)
  const choisir = (id: string) => { setJeu(id); avecQui.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }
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
        <div><h1>Jouer à deux</h1><p>Dix petits jeux où l’on ne gagne qu’ensemble, les échecs pour se défier, un nid à faire vivre, et le tarot quand on est seul. Chacun sur son écran, côte à côte ou à distance.</p></div>
      </header>
      <Favoris favoris={favoris} changer={changerFavoris} ouvrir={(id) => (id === 'tarot' ? seul('tarot') : choisir(id))} />
      {erreur && <p className="erreur" role="alert">{erreur}</p>}

      {invitations.map((p) => (
        <section key={p.user_id} className="carte invitation" aria-live="polite">
          <span className="avatar">{p.avatar || p.nom.charAt(0).toUpperCase()}</span>
          <p><strong>{p.nom}</strong> t’invite {p.jeu === 'nid' ? <>dans Notre nid 🏡</> : 'à jouer'}{p.jeu && PAR_ID[p.jeu] ? <> : {PAR_ID[p.jeu].emoji} {PAR_ID[p.jeu].nom}</> : ''} !</p>
          <button className="btn" disabled={!!occupe} onClick={() => void lancer(p, p.jeu === 'nid' ? 'nid' : undefined)}>Rejoindre</button>
          <button className="btn doux" onClick={() => p.salon && void decliner(p.salon)}>Plus tard</button>
        </section>
      ))}

      {!!nids?.length && (
        <section className="carte nid-foyer">
          <h2>🏡 Notre nid</h2>
          <ul className="gens">
            {nids.map((f) => (
              <li key={f.salon}>
                <span className="avatar">{f.avatar || f.nom.charAt(0).toUpperCase()}</span>
                <span className="nom">Votre foyer avec {f.nom}<small>An {Math.floor(f.minute / 10080) + 1}, jour {(Math.floor(f.minute / 1440) % 7) + 1}. Il t’attend, même seul.</small></span>
                <button className="btn" onClick={() => nid(f.salon)}>Continuer</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="carte" ref={avecQui}>
        <h2>Avec qui ?{jeu && <small> Pour {jeu === 'nid' ? '🏡 Notre nid' : `${PAR_ID[jeu].emoji} ${PAR_ID[jeu].nom}`} <button className="lien" onClick={() => setJeu(null)}>changer</button></small>}</h2>
        {!gens && !erreur && <p className="doux-texte">Chargement…</p>}
        {gens && !gens.length && <p className="doux-texte">Pour jouer, il faut un ami ou un membre d’un de tes groupes. <a href="/#social">Ajouter un ami dans Social</a></p>}
        <ul className="gens">
          {jeu === 'echecs' && (
            <li>
              <span className="avatar">🦉</span>
              <span className="nom">L’ordinateur<small>Seul, quatre forces</small></span>
              <button className="btn" onClick={() => seul('echecs')}>Jouer</button>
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
        <span className="avatar">🃏</span>
        <p><strong>Tarot</strong><small>Contre l’ordinateur, à 3, 4 ou 5 joueurs</small></p>
        <button className="btn" onClick={() => seul('tarot')}>Jouer</button>
      </section>

      <section className="carte echecs-carte">
        <span className="avatar">♟️</span>
        <p><strong>Échecs</strong><small>Seul contre l’ordinateur, ou contre un ami</small></p>
        <button className="btn" onClick={() => seul('echecs')}>Jouer seul</button>
        <button className="btn doux" onClick={() => choisir('echecs')}>À deux</button>
      </section>

      <h2 className="titre-jeux">Les jeux</h2>
      <CartesJeux choisir={choisir} choisi={jeu} nid={() => choisir('nid')} />
    </main>
  )
}

export function CartesJeux({ choisir, choisi, etoiles, nid }: { choisir: (id: string) => void; choisi?: string | null; etoiles?: (id: string) => number; nid: () => void }) {
  return (
    <div className="jeux">
      <button type="button" className={`jeu${choisi === 'nid' ? ' on' : ''}`} style={{ '--c': '#e2638f' } as React.CSSProperties} onClick={nid}>
        <span className="jeu-emoji" aria-hidden="true">🏡</span>
        <strong>Notre nid</strong>
        <span className="jeu-accroche">Vos personnages, votre maison, toute une vie à deux.</span>
        <span className="jeu-bas"><small>Sans fin, sauvegardé</small></span>
      </button>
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
