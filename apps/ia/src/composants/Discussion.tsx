import { useEffect, useRef, useState } from 'react'
import { enService } from '../../commun/agents.js'
import { effacerConversation, lireAgents, lireConversations, lireMessages, sujetMessages, SUJET_AGENTS, SUJET_CONVERSATIONS, type Message, type Passage } from '../lib/donnees'
import { kit } from '../lib/nido'
import { arreter, Coupure, poser, type Nouvelle } from '../lib/parler'
import { apresEcriture, signaler, useServeur } from '../lib/serveur'
import { supabase } from '../lib/supabase'
import { Agents } from './Agents'
import { Croix, Fleche, Menu, Plus, Poubelle, Stop } from './icones'
import { Bulle, NomAgent, Passages } from './Bulle'

/** Une question sans réponse depuis moins longtemps que ça : la réponse est sans doute en train d'arriver (4 min au plus). */
const PATIENCE = 5 * 60_000

/** La réponse en train de s'écrire. `question` null : on redemande la réponse à la dernière question. */
type EnCours = { conversation: string | null; question: string | null; texte: string; agent: string | null; session: string | null; reveil: boolean; passages: Passage[]; apres: number }

const IDEES = ['Que cuisiner avec trois fois rien ?', 'Explique-moi un sujet simplement', 'Aide-moi à écrire un message']

const jourDe = (date: string) => {
  const jours = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86_400_000)
  return jours <= 0 ? 'Aujourd’hui' : jours === 1 ? 'Hier' : jours < 7 ? 'Cette semaine' : 'Plus ancien'
}

export function Discussion({ uid }: { uid: string }) {
  const [ouverte, setOuverte] = useState<string | null>(() => location.hash.slice(1) || null)
  const [tiroir, setTiroir] = useState(false)
  const [reglages, setReglages] = useState(false)
  const [enCours, setEnCours] = useState<EnCours | null>(null)
  const [erreur, setErreur] = useState<{ conversation: string | null; message: string } | null>(null)
  const [brouillon, setBrouillon] = useState('')
  const saisie = useRef<HTMLTextAreaElement>(null)
  const bas = useRef<HTMLDivElement>(null)
  const colle = useRef(true)

  const conversations = useServeur(`ia-conversations:${uid}`, lireConversations, { client: supabase, ecoutes: [{ table: 'ia_conversations', filtre: `user_id=eq.${uid}` }], sujets: [SUJET_CONVERSATIONS] })
  const messages = useServeur<Message[]>(ouverte && `ia-messages:${ouverte}`, () => lireMessages(ouverte!), ouverte ? {
    client: supabase, ecoutes: [{ table: 'ia_messages', filtre: `conversation_id=eq.${ouverte}` }], sujets: [sujetMessages(ouverte)], periode: 60_000,
  } : {})
  const agents = useServeur(`ia-agents:${uid}`, lireAgents, { sujets: [SUJET_AGENTS] })
  const service = agents.donnees && enService(agents.donnees.choix, agents.donnees.cles)

  const liste = ouverte ? messages.donnees ?? [] : []
  const ici = enCours && enCours.conversation === ouverte ? enCours : null
  // La question envoyée s'affiche tout de suite, puis laisse la place à celle que la base a gardée.
  const questionVisible = ici?.question != null && !liste.some((m) => m.auteur === 'moi' && m.id > ici.apres)
  const reponseRecue = ici !== null && liste.some((m) => m.auteur === 'ia' && m.id > ici.apres)
  const derniere = liste.at(-1)
  const sansReponse = !ici && derniere?.auteur === 'moi'
  const [maintenant, setMaintenant] = useState(Date.now)
  useEffect(() => {
    if (!sansReponse) return
    setMaintenant(Date.now())
    const t = setInterval(() => setMaintenant(Date.now()), 5_000)
    return () => clearInterval(t)
  }, [sansReponse, ouverte])
  const messageErreur = erreur && erreur.conversation === ouverte ? erreur.message : null
  const arriveBientot = sansReponse && !messageErreur && maintenant - Date.parse(derniere!.cree_le) < PATIENCE

  // On suit la réponse, sauf si la personne est remontée lire.
  useEffect(() => { if (colle.current) bas.current?.scrollIntoView({ block: 'end' }) }, [liste.length, ici?.texte, ici?.passages.length, questionVisible, ouverte])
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

  const demander = async (question: string | null) => {
    if (enCours || (question !== null && !question.trim())) return
    let conversation = ouverte
    colle.current = true
    setErreur(null)
    setBrouillon('')
    setEnCours({ conversation, question, texte: '', agent: null, session: null, reveil: false, passages: [], apres: liste.at(-1)?.id ?? 0 })
    const changer = (f: (e: EnCours) => Partial<EnCours>) => setEnCours((e) => e && { ...e, ...f(e) })
    const entendre = (n: Nouvelle) => {
      if (n.quoi === 'conversation') {
        const neuve = conversation === null
        const avant = conversation
        conversation = n.id
        changer(() => ({ conversation: n.id }))
        if (neuve) {
          history.replaceState(null, '', `#${n.id}`)
          setOuverte((o) => (o === avant ? n.id : o))
        }
        signaler(SUJET_CONVERSATIONS, sujetMessages(n.id))
      } else if (n.quoi === 'reveil') changer(() => ({ reveil: true }))
      // Un autre agent reprend : ce que le précédent avait commencé s'efface.
      else if (n.quoi === 'agent') changer(() => ({ agent: n.agent, session: n.session, texte: '', reveil: false }))
      else if (n.quoi === 'texte') changer((e) => ({ texte: e.texte + n.texte }))
      else if (n.quoi === 'passage') changer((e) => ({ passages: [...e.passages, { agent: n.agent, raison: n.raison }], agent: null, session: null, texte: '' }))
      else if (n.quoi === 'erreur') setErreur({ conversation, message: n.message })
    }
    try {
      await poser(conversation, question, entendre)
    } catch (e) {
      if (!(e instanceof Coupure)) {
        setErreur({ conversation, message: (e as Error).message })
        if (question !== null) setBrouillon((b) => b || question)
      }
    }
    // La réponse gardée par la base remplace celle qui s'écrivait, sans clignoter.
    if (conversation) {
      const id = conversation
      const lus = await lireMessages(id).catch(() => null)
      setOuverte((o) => { if (o === id && lus) messages.remplacer(() => lus); return o })
      signaler(SUJET_CONVERSATIONS, sujetMessages(id))
      await new Promise((r) => setTimeout(r, 50))
    }
    setEnCours(null)
  }

  const effacer = async (id: string, titre: string) => {
    if (!confirm(`Effacer « ${titre} » ?`)) return
    try {
      await apresEcriture(effacerConversation(id), SUJET_CONVERSATIONS)
      if (id === ouverte) aller(null)
    } catch { setErreur({ conversation: ouverte, message: 'Impossible d’effacer. Réessaie.' }) }
  }

  const groupes = Object.entries(Object.groupBy(conversations.donnees ?? [], (c) => jourDe(c.modifiee_le)))
  const prenom = kit()?.displayName()
  const accueil = !ouverte && !ici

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

        {accueil && (
          <div className="accueil">
            <h1>{prenom ? `Bonjour ${prenom}` : 'Bonjour'}</h1>
            <p className="discret">De quoi as-tu besoin ?</p>
            <div className="idees">{IDEES.map((i) => <button key={i} onClick={() => { setBrouillon(i); saisie.current?.focus() }}>{i}</button>)}</div>
          </div>
        )}

        <div className="fil" aria-live="polite">
          {ouverte && !messages.pret && !ici && <p className="discret">Chargement…</p>}
          {ouverte && messages.erreur !== undefined && !liste.length && !ici && <p className="erreur">Discussion indisponible. Vérifie ta connexion.</p>}
          {liste.map((m) => <Bulle key={m.id} auteur={m.auteur} texte={m.texte} agent={m.agent} passages={m.passages} />)}
          {questionVisible && <Bulle auteur="moi" texte={ici.question!} />}
          {ici && !reponseRecue && (ici.texte
            ? <Bulle auteur="ia" texte={ici.texte} agent={ici.agent} passages={ici.passages} />
            : <div className="bulle ia"><Passages passages={ici.passages} /><p className="reflexion"><span className="points"><i /><i /><i /></span> {ici.reveil && !ici.agent ? 'L’IA se réveille, quelques secondes…' : ici.agent ? <><NomAgent id={ici.agent} /> réfléchit</> : null}</p></div>)}
          {arriveBientot && <div className="bulle ia"><p className="reflexion"><span className="points"><i /><i /><i /></span> La réponse arrive…</p></div>}
          {messageErreur && <p className="erreur">{messageErreur}</p>}
          {sansReponse && !arriveBientot && <button className="doux" onClick={() => void demander(null)}>Redemander la réponse</button>}
          <div ref={bas} className="bas" />
        </div>

        <form className="saisie" onSubmit={(e) => { e.preventDefault(); void demander(brouillon) }}>
          <textarea
            ref={saisie} rows={1} value={brouillon} placeholder="Écris ton message" aria-label="Ton message" maxLength={30_000}
            onChange={(e) => setBrouillon(e.target.value)}
            onKeyDown={(e) => {
              // Au clavier d'un ordinateur, Entrée envoie. Au téléphone, elle va à la ligne.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); void demander(brouillon) }
            }}
          />
          {enCours
            ? <button type="button" className="envoyer" aria-label="Arrêter la réponse" disabled={!enCours.session} onClick={() => void arreter(enCours.session!).catch(() => {})}><Stop /></button>
            : <button className="envoyer" aria-label="Envoyer" disabled={!brouillon.trim()}><Fleche /></button>}
        </form>
      </main>

      {reglages && <Agents uid={uid} donnees={agents.donnees} fermer={() => setReglages(false)} />}
    </div>
  )
}
