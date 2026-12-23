import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { reglerIa, type Donnees, type Session } from '../coeur/depot'
import { citees, Conversation, lireModeles, notesPour, type Modele } from '../coeur/ia'
import type { Ia, Note } from '../coeur/types'
import { Avatar, COULEURS, NOM, teinte } from './Avatar'
import { Erreur, useAction } from './commun'
import { Icone } from './icones'

type Bulle = { de: 'moi'; texte: string; notes: Note[] } | { de: 'ia'; texte: string; sources: { numero: number; note: Note }[] }
const nombre = (n: number) => new Intl.NumberFormat('fr-FR').format(n)

/** La fenêtre de son assistant. On voit, et on peut retirer, chaque note avant qu'elle parte. Tout s'efface en sortant. */
export function Dialogue({ session, donnees, ia, onChange, onFermer }: {
  session: Session; donnees: Donnees; ia: Ia; onChange: () => Promise<void>; onFermer: () => void
}) {
  const { utilisateur } = session
  const nom = ia.nom ?? NOM
  const [fil, setFil] = useState<Bulle[]>([])
  const [question, setQuestion] = useState('')
  const [retirees, setRetirees] = useState<ReadonlySet<string>>(new Set())
  const [tokens, setTokens] = useState(0)
  const [offre, setOffre] = useState<{ defaut: string; modeles: Modele[] } | null>(null)
  const [panneau, setPanneau] = useState<'assistant' | 'tokens' | null>(null)
  const envoi = useAction()
  const reglage = useAction()
  const conversation = useRef<Conversation | null>(null)
  const bas = useRef<HTMLDivElement>(null)

  useEffect(() => () => { conversation.current?.fermer(); conversation.current = null }, [])
  // Le mot de passe seul : changer de couleur ne relit pas les modèles.
  useEffect(() => {
    let vivant = true
    lireModeles(utilisateur, ia).then((o) => { if (vivant) setOffre(o) }, () => {})
    return () => { vivant = false }
  }, [utilisateur, ia.motDePasse]) // eslint-disable-line react-hooks/exhaustive-deps
  // Accolades voulues : scrollIntoView renvoie une promesse dans les navigateurs récents, que React prendrait pour un nettoyage.
  useEffect(() => { void bas.current?.scrollIntoView({ block: 'end' }) }, [fil, envoi.occupe, envoi.erreur])

  const choisi = offre?.modeles.find((m) => m.id === (ia.modele ?? offre.defaut))
  const cherchee = useDeferredValue(question)
  const proposer = useCallback((q: string) => {
    const deja = new Set(fil.flatMap((b) => (b.de === 'moi' ? b.notes.map((n) => n.version) : [])))
    return notesPour([...donnees.perso.notes, ...(donnees.commun?.notes ?? [])].filter((n) => !n.supprimeeLe && !deja.has(n.version)), q)
  }, [donnees, fil])
  const proposees = useMemo(() => proposer(cherchee), [proposer, cherchee])
  const regler = (v: Partial<Ia>) => reglage.lancer(async () => { await reglerIa(session, { ...ia, ...v }); await onChange() })

  const envoyer = () => envoi.lancer(async () => {
    const texte = question.trim()
    if (!texte) return
    // Seulement des notes déjà montrées : la liste a pu prendre un temps de retard sur la dernière lettre tapée.
    const notes = proposees.filter((n) => !retirees.has(n.id))
    const c = (conversation.current ??= new Conversation(utilisateur, ia.motDePasse))
    setFil((f) => [...f, { de: 'moi', texte, notes }])
    setQuestion('')
    setRetirees(new Set())
    try {
      const r = await c.demander(texte, notes, nom, ia.modele)
      if (conversation.current !== c) return
      setFil((f) => [...f, { de: 'ia', texte: r.texte, sources: citees(r.texte, c.envoyees) }])
      setTokens(r.tokens)
    } catch (e) {
      if (conversation.current === c) throw e
    }
  })
  const recommencer = () => {
    conversation.current?.fermer()
    conversation.current = null
    setFil([])
    setTokens(0)
    setPanneau(null)
  }
  const basculer = (p: 'assistant' | 'tokens') => setPanneau((v) => (v === p ? null : p))

  return (
    <div className={`mm-dialogue ${teinte(ia.couleur)}`}>
      <header className="mm-tete">
        <button type="button" className="mm-rond" aria-label="Retour aux notes" onClick={onFermer}><Icone nom="retour" /></button>
        <button type="button" className="mm-qui" aria-expanded={panneau === 'assistant'} aria-label={`${nom} : personnaliser`} onClick={() => basculer('assistant')}>
          <Avatar couleur={ia.couleur} occupe={envoi.occupe} />
          <span><b>{nom}</b><small>{choisi?.nom ?? (ia.modele ?? 'Mon OpenCode')}</small></span>
        </button>
        <Anneau tokens={tokens} contexte={choisi?.contexte ?? 0} ouvert={panneau === 'tokens'} onClick={() => basculer('tokens')} />
      </header>

      {panneau === 'assistant' && (
        <section className="mm-panneau">
          <label className="mm-champ"><span>Modèle</span>
            <select value={ia.modele ?? offre?.defaut ?? ''} disabled={!offre || reglage.occupe} onChange={(e) => void regler({ modele: e.target.value === offre?.defaut ? undefined : e.target.value })}>
              {!offre && <option value={ia.modele ?? ''}>{ia.modele ?? 'Liste indisponible'}</option>}
              {offre && ia.modele && !choisi && <option value={ia.modele}>{ia.modele} (plus proposé)</option>}
              {offre?.modeles.map((m) => <option key={m.id} value={m.id}>{m.nom}{m.gratuit ? ' (gratuit)' : ''}</option>)}
            </select></label>
          {choisi?.gratuit && <p className="mm-note">Un modèle gratuit peut s’entraîner avec ce qu’il reçoit : regarde ses conditions avant d’envoyer des notes privées.</p>}
          <label className="mm-champ"><span>Nom</span>
            <input defaultValue={nom} maxLength={20} autoComplete="off" onBlur={(e) => { const v = e.target.value.trim(); if (v !== nom) void regler({ nom: v && v !== NOM ? v : undefined }) }} /></label>
          <div className="mm-couleurs" role="group" aria-label="Couleur">
            {COULEURS.map(([id, libelle]) => (
              <button key={id} type="button" aria-label={libelle} aria-pressed={teinte(ia.couleur) === `mm-t-${id}`} disabled={reglage.occupe} onClick={() => void regler({ couleur: id })}><Avatar couleur={id} /></button>
            ))}
          </div>
          {reglage.erreur && <Erreur texte={reglage.erreur} />}
        </section>
      )}
      {panneau === 'tokens' && (
        <section className="mm-panneau">
          <p>{!tokens ? 'L’anneau se remplira avec la conversation.' : choisi?.contexte
            ? `${nombre(tokens)} tokens sur ${nombre(choisi.contexte)}, soit ${part(tokens, choisi.contexte)} % de ce que ${choisi.nom} peut garder en tête.`
            : `${nombre(tokens)} tokens. Ce modèle ne dit pas combien il peut en garder.`}</p>
          <p className="mm-note">C’est la place prise par cette conversation, pas ton quota ni ta facture : ceux-là se voient chez ton fournisseur d’IA.</p>
          {fil.length > 0 && <button type="button" className="mm-lien" onClick={recommencer}>Nouvelle conversation</button>}
        </section>
      )}

      <main className="mm-fil" aria-live="polite">
        {!fil.length && (
          <div className="mm-accueil">
            <Avatar couleur={ia.couleur} rond={false} />
            <h2 className="mm-grand">Que veux‑tu retrouver ?</h2>
            <p>{nom} répond avec les notes que tu lui envoies. La conversation s’efface quand tu sors.</p>
          </div>
        )}
        {fil.map((b, i) => b.de === 'moi' ? (
          <div key={i} className="mm-bulle moi"><p>{b.texte}</p>{b.notes.length > 0 && <small>Avec : {b.notes.map((n) => n.titre || 'Sans titre').join(', ')}</small>}</div>
        ) : (
          <div key={i} className="mm-bulle">
            <p>{b.texte.split(/\*\*(.+?)\*\*/g).map((t, k) => (k % 2 ? <b key={k}>{t}</b> : t))}</p>
            {b.sources.map(({ numero, note }) => <details key={numero}><summary>[{numero}] {note.titre || 'Sans titre'}</summary><p>{note.texte || note.lien}</p></details>)}
          </div>
        ))}
        {envoi.occupe && <p className="mm-note" role="status">{nom} réfléchit…</p>}
        {envoi.erreur && <Erreur texte={envoi.erreur} />}
        <div ref={bas} />
      </main>

      <form className="mm-saisie" onSubmit={(e) => { e.preventDefault(); void envoyer() }}>
        {question.trim() && (proposees.length > 0 ? (
          <div className="mm-puces" role="group" aria-label="Notes qui partiront avec ta question">
            {proposees.map((n) => (
              <button key={n.id} type="button" aria-pressed={!retirees.has(n.id)} onClick={() => setRetirees((r) => { const s = new Set(r); if (!s.delete(n.id)) s.add(n.id); return s })}>
                {retirees.has(n.id) ? '' : '✓ '}{n.titre || 'Sans titre'}
              </button>
            ))}
          </div>
        ) : <p className="mm-note">Aucune {fil.length ? 'nouvelle ' : ''}note ne partira. Pour en trouver, essaie avec d’autres mots.</p>)}
        <div>
          <textarea value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={2000} rows={1} aria-label="Ma question" placeholder={`Demande à ${nom}`}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); void envoyer() } }} />
          <button className="mm-envoi" aria-label="Envoyer" disabled={envoi.occupe || !question.trim()}><Icone nom="envoyer" /></button>
        </div>
      </form>
    </div>
  )
}

const part = (tokens: number, contexte: number) => Math.min(100, Math.max(tokens ? 1 : 0, Math.round((tokens / contexte) * 100)))

/** Part de la mémoire du modèle prise par la conversation. */
function Anneau({ tokens, contexte, ouvert, onClick }: { tokens: number; contexte: number; ouvert: boolean; onClick: () => void }) {
  const p = contexte ? part(tokens, contexte) : 0
  return (
    <button type="button" className={`mm-anneau${p >= 80 ? ' plein' : ''}`} aria-expanded={ouvert} aria-label={`Tokens de la conversation : ${contexte ? `${p} %` : nombre(tokens)}`} onClick={onClick}>
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15" />
        {p > 0 && <circle cx="18" cy="18" r="15" className="rempli" pathLength={100} strokeDasharray={`${p} 100`} />}
      </svg>
      <span>{contexte ? p : '–'}{contexte > 0 && <small>%</small>}</span>
    </button>
  )
}
