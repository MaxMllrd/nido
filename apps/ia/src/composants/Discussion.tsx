import { useEffect, useRef, useState, type ReactNode } from 'react'
import { enService } from '../../commun/agents.js'
import { arreter, demander, effacerConversation, lireAgents, lireConversations, lireMessages, lireReponse, sujetMessages, sujetReponse, SUJET_AGENTS, SUJET_CONVERSATIONS, type Message, type Reponse } from '../lib/donnees'
import { kit } from '../lib/nido'
import { apresEcriture, signaler, useServeur } from '../lib/serveur'
import { supabase } from '../lib/supabase'
import { Agents } from './Agents'
import { Croix, Fleche, Menu, Plus, Poubelle, Stop } from './icones'
import { Bulle, NomAgent, Passages, TourEteinte } from './Bulle'

const IDEES = ['Que cuisiner avec trois fois rien ?', 'Explique-moi un sujet simplement', 'Aide-moi à écrire un message']

const jourDe = (date: string) => {
  const jours = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86_400_000)
  return jours <= 0 ? 'Aujourd’hui' : jours === 1 ? 'Hier' : jours < 7 ? 'Cette semaine' : 'Plus ancien'
}

export function Discussion({ uid, allumee, onglets }: { uid: string; allumee: boolean | undefined; onglets: ReactNode }) {
  const [ouverte, setOuverte] = useState<string | null>(() => location.hash.slice(1) || null)
  const [tiroir, setTiroir] = useState(false)
  const [reglages, setReglages] = useState(false)
  const [envoi, setEnvoi] = useState<{ conversation: string | null; question: string | null } | null>(null)
  const [erreur, setErreur] = useState<{ conversation: string | null; message: string } | null>(null)
  const [brouillon, setBrouillon] = useState('')
  const saisie = useRef<HTMLTextAreaElement>(null)
  const bas = useRef<HTMLDivElement>(null)
  const colle = useRef(true)

  const conversations = useServeur(`ia-conversations:${uid}`, lireConversations, { client: supabase, ecoutes: [{ table: 'ia_conversations', filtre: `user_id=eq.${uid}` }], sujets: [SUJET_CONVERSATIONS] })
  const messages = useServeur<Message[]>(ouverte && `ia-messages:${ouverte}`, () => lireMessages(ouverte!), ouverte ? {
    client: supabase, ecoutes: [{ table: 'ia_messages', filtre: `conversation_id=eq.${ouverte}` }], sujets: [sujetMessages(ouverte)], periode: 60_000,
  } : {})
  const reponse = useServeur<Reponse | null>(ouverte && `ia-reponse:${ouverte}`, () => lireReponse(ouverte!), ouverte ? {
    client: supabase, ecoutes: [{ table: 'ia_reponses', filtre: `conversation_id=eq.${ouverte}` }], sujets: [sujetReponse(ouverte)], periode: 15_000,
  } : {})
  const agents = useServeur(`ia-agents:${uid}`, lireAgents, { sujets: [SUJET_AGENTS] })
  const service = agents.donnees && enService(agents.donnees.choix, agents.donnees.cles)

  const liste = ouverte ? messages.donnees ?? [] : []
  const sansReponse = liste.at(-1)?.auteur === 'moi'
  // Finie, la réponse quitte la file et devient un message : on garde son texte à l'écran le temps de relire les messages.
  const derniere = useRef<{ id: string | null; r: Reponse | null }>({ id: null, r: null })
  if (derniere.current.id !== ouverte) derniere.current = { id: ouverte, r: null }
  if (reponse.donnees) derniere.current.r = reponse.donnees
  const ici = ouverte && sansReponse ? reponse.donnees ?? derniere.current.r : null
  const enCours = ici !== null && ici.statut !== 'echec'
  useEffect(() => { if (ouverte && reponse.pret && !reponse.donnees && derniere.current.r) signaler(sujetMessages(ouverte), SUJET_CONVERSATIONS) }, [reponse.donnees])
  const question = envoi && envoi.conversation === ouverte ? envoi.question : null
  const messageErreur = erreur && erreur.conversation === ouverte ? erreur.message : null

  // On suit la réponse, sauf si la personne est remontée lire.
  useEffect(() => { if (colle.current) bas.current?.scrollIntoView({ block: 'end' }) }, [liste.length, ici?.texte, ici?.passages.length, question, ouverte])
  useEffect(() => {
    const suivre = () => { colle.current = innerHeight + scrollY > document.documentElement.scrollHeight - 80 }
    addEventListener('scroll', suivre, { passive: true })
    return () => removeEventListener('scroll', suivre)
  }, [])
  useEffect(() => {
    const t = saisie.current
    if (t) { t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 180)}px` }
  }, [brouillon])

  const aller = (id: string | null) => {
    history.replaceState(null, '', id ? `#${id}` : location.pathname)
    colle.current = true
    setOuverte(id)
    setErreur(null)
    setTiroir(false)
  }

  const envoyer = async (texte: string | null) => {
    if (envoi || enCours || (texte !== null && !texte.trim())) return
    const avant = ouverte
    colle.current = true
    setErreur(null)
    setBrouillon('')
    derniere.current = { id: ouverte, r: null }
    setEnvoi({ conversation: avant, question: texte })
    try {
      const id = await demander(avant, texte)
      if (avant === null) {
        setEnvoi({ conversation: id, question: texte })
        history.replaceState(null, '', `#${id}`)
        setOuverte((o) => (o === null ? id : o))
      } else {
        const lus = await lireMessages(id).catch(() => null)
        setOuverte((o) => { if (o === id && lus) messages.remplacer(() => lus); return o })
      }
      signaler(SUJET_CONVERSATIONS, sujetReponse(id), sujetMessages(id))
    } catch (e) {
      setErreur({ conversation: avant, message: (e as Error).message })
      if (texte !== null) setBrouillon((b) => b || texte)
      setEnvoi(null)
    }
  }
  // La question envoyée s'affiche tout de suite, puis laisse la place à celle que la base a gardée.
  useEffect(() => { if (envoi?.conversation && envoi.conversation === ouverte && sansReponse) setEnvoi(null) }, [envoi, ouverte, sansReponse])

  const effacer = async (id: string, titre: string) => {
    if (!confirm(`Effacer « ${titre} » ?`)) return
    try {
      await apresEcriture(effacerConversation(id), SUJET_CONVERSATIONS)
      if (id === ouverte) aller(null)
    } catch { setErreur({ conversation: ouverte, message: 'Impossible d’effacer. Réessaie.' }) }
  }

  const groupes = Object.entries(Object.groupBy(conversations.donnees ?? [], (c) => jourDe(c.modifiee_le)))
  const prenom = kit()?.displayName()
  const accueil = !ouverte && !envoi

  return (
    <div className="appli">
      <aside className={tiroir ? 'tiroir ouvert' : 'tiroir'} aria-label="Conversations">
        <div className="tiroir-tete">
          <button className="nouvelle" onClick={() => { aller(null); saisie.current?.focus() }}><Plus /> Nouvelle discussion</button>
          <button className="rond ferme-tiroir" aria-label="Fermer la liste" onClick={() => setTiroir(false)}><Croix /></button>
        </div>
        <nav>
          {groupes.map(([jour, cs]) => (
            <section key={jour}>
              <h2>{jour}</h2>
              {cs!.map((c) => (
                <div key={c.id} className={c.id === ouverte ? 'conversation ouverte' : 'conversation'}>
                  <button aria-current={c.id === ouverte || undefined} onClick={() => aller(c.id)}>{c.titre}</button>
                  <button className="effacer" aria-label={`Effacer ${c.titre}`} onClick={() => void effacer(c.id, c.titre)}><Poubelle /></button>
                </div>
              ))}
            </section>
          ))}
          {conversations.pret && !conversations.donnees?.length && <p className="discret">{conversations.erreur ? 'Liste indisponible pour le moment.' : 'Tes discussions apparaîtront ici.'}</p>}
        </nav>
      </aside>
      {tiroir && <div className="voile" onClick={() => setTiroir(false)} />}

      <main>
        <header>
          <button className="rond menu" aria-label="Mes discussions" onClick={() => setTiroir(true)}><Menu /></button>
          <button className="equipe" onClick={() => setReglages(true)}>
            {service ? service.length ? <><span className="pile" aria-hidden>{service.map((a) => <i key={a.id}>{a.emoji}</i>)}</span> Mes agents</> : 'Choisir un agent' : 'Mes agents'}
          </button>
          <button className="rond" aria-label="Nouvelle discussion" onClick={() => { aller(null); saisie.current?.focus() }}><Plus /></button>
        </header>
        {onglets}

        {accueil && (
          <div className="accueil">
            <h1>{prenom ? `Bonjour ${prenom}` : 'Bonjour'}</h1>
            {allumee === false ? <TourEteinte>Tu peux écrire : la réponse viendra dès qu’elle s’allume.</TourEteinte> : <p className="discret">De quoi as-tu besoin ?</p>}
            <div className="idees">{IDEES.map((i) => <button key={i} onClick={() => { setBrouillon(i); saisie.current?.focus() }}>{i}</button>)}</div>
          </div>
        )}

        <div className="fil" aria-live="polite">
          {ouverte && !messages.pret && question === null && <p className="discret">Chargement…</p>}
          {ouverte && messages.erreur !== undefined && !liste.length && question === null && <p className="erreur">Discussion indisponible. Vérifie ta connexion.</p>}
          {liste.map((m) => <Bulle key={m.id} auteur={m.auteur} texte={m.texte} agent={m.agent} passages={m.passages} />)}
          {question !== null && !sansReponse && <Bulle auteur="moi" texte={question} />}
          {enCours && (ici.texte
            ? <Bulle auteur="ia" texte={ici.texte} agent={ici.agent} passages={ici.passages} />
            : <div className="bulle ia"><Passages passages={ici.passages} />{allumee === false
              ? <TourEteinte>Ta question est gardée : la réponse viendra dès qu’elle s’allume.</TourEteinte>
              : <p className="reflexion"><span className="points"><i /><i /><i /></span> {ici.agent ? <><NomAgent id={ici.agent} /> réfléchit</> : 'L’IA se réveille, quelques secondes…'}</p>}</div>)}
          {ici?.statut === 'echec' && <div className="bulle ia"><Passages passages={ici.passages} /><p className="erreur">{ici.arret ? 'Réponse arrêtée.' : 'Aucun agent n’a pu répondre.'}</p></div>}
          {messageErreur && <p className="erreur">{messageErreur}</p>}
          {sansReponse && !enCours && !envoi && reponse.pret && <button className="doux" onClick={() => void envoyer(null)}>Redemander la réponse</button>}
          <div ref={bas} className="bas" />
        </div>

        <form className="saisie" onSubmit={(e) => { e.preventDefault(); void envoyer(brouillon) }}>
          <textarea
            ref={saisie} rows={1} value={brouillon} placeholder="Écris ton message" aria-label="Ton message" maxLength={30_000}
            onChange={(e) => setBrouillon(e.target.value)}
            onKeyDown={(e) => {
              // Au clavier d'un ordinateur, Entrée envoie. Au téléphone, elle va à la ligne.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); void envoyer(brouillon) }
            }}
          />
          {enCours
            ? <button type="button" className="envoyer" aria-label="Arrêter la réponse" disabled={ici.arret} onClick={() => void apresEcriture(arreter(ouverte!), sujetReponse(ouverte!)).catch(() => {})}><Stop /></button>
            : <button className="envoyer" aria-label="Envoyer" disabled={!brouillon.trim() || !!envoi}><Fleche /></button>}
        </form>
      </main>

      {reglages && <Agents uid={uid} donnees={agents.donnees} fermer={() => setReglages(false)} />}
    </div>
  )
}
