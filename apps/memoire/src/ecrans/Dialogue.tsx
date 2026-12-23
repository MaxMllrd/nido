import { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { effacer, rangerDiscussion, reglerIa, type Donnees, type Session } from '../coeur/depot'
import { accesDe, citees, Conversation, jointes, lireModeles, ordre, PLACE, type Demande, type Offre } from '../coeur/ia'
import { choisir, clePassage, relire, sommaire, suiteDe, tousLesPassages, type Passage } from '../coeur/passages'
import type { Discussion, Ia, NoteJointe } from '../coeur/types'
import { Avatar, COULEURS, NOM, teinte } from './Avatar'
import { Erreur, jour, useAction } from './commun'
import { Icone } from './icones'

/** Au-delà, elle ne tiendrait plus dans un bloc de la base. */
const PLEINE = 200_000
const neuve = (): Discussion => {
  const t = new Date().toISOString()
  return { id: crypto.randomUUID(), titre: '', creeLe: t, modifieLe: t, echanges: [] }
}
const nombre = (n: number) => new Intl.NumberFormat('fr-FR').format(n)

/** L'onglet de son assistant. On voit, et on peut retirer, chaque note ou document avant qu'il parte. Les conversations sont rangées, chiffrées, dans sa base. */
export function Dialogue({ session, donnees, ia, visible, onChange, onOuvrir }: {
  session: Session; donnees: Donnees; ia: Ia; visible: boolean; onChange: () => Promise<void>; onOuvrir: (idNote: string) => void
}) {
  const nom = ia.nom ?? NOM
  const [discussion, setDiscussion] = useState(neuve)
  const [enCours, setEnCours] = useState<{ texte: string; notes: string; etape: string } | null>(null)
  const [aConfirmer, setAConfirmer] = useState<string | null>(null)
  const [question, setQuestion] = useState('')
  /** Sources écartées, jusqu'à la fin de cette conversation : l'assistant ne peut pas non plus les retrouver seul. */
  const [retirees, setRetirees] = useState<ReadonlySet<string>>(new Set())
  const [tokens, setTokens] = useState(0)
  const [offre, setOffre] = useState<Offre | null>(null)
  const [panneau, setPanneau] = useState<'assistant' | 'tokens' | null>(null)
  const envoi = useAction()
  const reglage = useAction()
  const conversation = useRef<Conversation | null>(null)
  const bas = useRef<HTMLDivElement>(null)

  useEffect(() => () => { conversation.current?.fermer(); conversation.current = null }, [])
  // Le mot de passe seul : changer de couleur ne relit pas les modèles.
  useEffect(() => {
    let vivant = true
    lireModeles(accesDe(session, ia.motDePasse)).then((o) => { if (vivant) setOffre(o) }, () => {})
    return () => { vivant = false }
  }, [session, ia.motDePasse, visible]) // eslint-disable-line react-hooks/exhaustive-deps
  // Accolades voulues : scrollIntoView renvoie une promesse dans les navigateurs récents, que React prendrait pour un nettoyage.
  useEffect(() => { void bas.current?.scrollIntoView({ block: 'end' }) }, [discussion, enCours, envoi.erreur, visible])

  const { echanges } = discussion
  const modeles = ordre(ia, offre)
  const nomDe = (id?: string) => offre?.modeles.find((m) => m.id === id)?.nom ?? id ?? 'Mon OpenCode'
  // L'anneau parle du modèle qui a répondu en dernier.
  const actuel = offre?.modeles.find((m) => m.id === (echanges.at(-1)?.modele ?? modeles[0]))
  const choisi = offre?.modeles.find((m) => m.id === modeles[0])
  const cherchee = useDeferredValue(question)
  const passages = useMemo(() => tousLesPassages(donnees), [donnees])
  const proposer = useCallback((q: string) => {
    const deja = new Set(jointes(discussion.echanges).map(clePassage))
    return choisir(passages.filter((p) => !deja.has(clePassage(p.ref))), q, PLACE)
  }, [passages, discussion])
  const proposes = useMemo(() => proposer(cherchee), [proposer, cherchee])
  const sources = [...new Map(proposes.map((p) => [p.source, nomSource(p.ref)]))]
  const regler = (v: Partial<Ia>) => reglage.lancer(async () => { await reglerIa(session, { ...ia, ...v }); await onChange() })

  const envoyer = () => envoi.lancer(async () => {
    const texte = question.trim()
    if (!texte) return
    if (JSON.stringify(echanges).length > PLEINE) throw new Error('Cette conversation est pleine. Commences-en une nouvelle : celle-ci reste rangée.')
    // Seulement des passages déjà montrés : la liste a pu prendre un temps de retard sur la dernière lettre tapée.
    const joints = proposes.filter((p) => !retirees.has(p.source))
    const c = (conversation.current ??= new Conversation(accesDe(session, ia.motDePasse)))
    const permis = passages.filter((p) => !retirees.has(p.source))
    const dire = (etape: string) => { if (conversation.current === c) setEnCours((v) => v && { ...v, etape }) }
    const trouver: Demande['trouver'] = (r, dejaJointes) => {
      if (r.quoi === 'sommaire') {
        dire(`${nom} regarde tes titres…`)
        return { joints: [], texte: `Titres de ma mémoire :\n${sommaire(donnees, retirees)}` }
      }
      const deja = new Set(dejaJointes.map(clePassage))
      const libres = permis.filter((p) => !deja.has(clePassage(p.ref)))
      let trouves: Passage[] = []
      if (r.quoi === 'chercher') { dire(`${nom} cherche « ${r.mots} »…`); trouves = choisir(libres, r.mots, PLACE) }
      else {
        const ref = dejaJointes[r.numero - 1]
        if (ref) { dire(`${nom} lit la suite de « ${nomSource(ref)} »…`); trouves = suiteDe(libres, ref, PLACE) }
      }
      return { joints: trouves }
    }
    setEnCours({ texte, notes: nomsDe(joints.map((p) => p.ref)), etape: `${nom} réfléchit…` })
    setQuestion('')
    try {
      const r = await c.demander(discussion, { question: texte, joints, nom, modeles, offre, relire: (n) => relire(donnees, n), ...(ia.autonome !== false && { trouver }) })
      // Rangée même si on est sorti pendant la réponse.
      const suite = await rangerDiscussion(session, {
        ...discussion, titre: discussion.titre || titreDe(texte), modifieLe: new Date().toISOString(), echanges: [...echanges, r.echange],
      }, echanges.length ? discussion.modifieLe : null)
      await onChange()
      if (conversation.current !== c) return
      setDiscussion(suite)
      setTokens(r.tokens)
    } catch (e) {
      if (conversation.current !== c) return
      // La question revient dans la saisie : rien à retaper.
      setQuestion((q) => q || texte)
      throw e
    } finally {
      if (conversation.current === c) setEnCours(null)
    }
  })
  const passerA = (d: Discussion) => {
    conversation.current?.fermer()
    conversation.current = null
    setDiscussion(d)
    setEnCours(null)
    setAConfirmer(null)
    setTokens(0)
    setPanneau(null)
    setRetirees(new Set())
  }
  const basculer = (p: 'assistant' | 'tokens') => setPanneau((v) => (v === p ? null : p))

  return (
    <div className={`mm-dialogue ${teinte(ia.couleur)}`}>
      <header className="mm-tete">
        <button type="button" className="mm-qui" aria-expanded={panneau === 'assistant'} aria-label={`${nom} : personnaliser`} onClick={() => basculer('assistant')}>
          <Avatar couleur={ia.couleur} occupe={envoi.occupe} />
          <span><b>{nom}</b><small>{nomDe(echanges.at(-1)?.modele ?? modeles[0])}</small></span>
        </button>
        <div className="mm-droite">
          {(echanges.length > 0 || enCours) && <button type="button" className="mm-rond" aria-label="Nouvelle conversation" onClick={() => passerA(neuve())}><Icone nom="plus" /></button>}
          <Anneau tokens={tokens} contexte={actuel?.contexte ?? 0} ouvert={panneau === 'tokens'} onClick={() => basculer('tokens')} />
        </div>
      </header>

      {panneau === 'assistant' && (
        <section className="mm-panneau">
          <label className="mm-champ"><span>Modèle</span>
            <select value={modeles[0] ?? ''} disabled={!offre || reglage.occupe} onChange={(e) => void regler({ modele: e.target.value === offre?.defauts[0] ? undefined : e.target.value })}>
              {!offre && <option value={ia.modele ?? ''}>{ia.modele ?? 'Liste indisponible'}</option>}
              {offre && ia.modele && !choisi && <option value={ia.modele}>{ia.modele} (plus proposé)</option>}
              {offre?.modeles.map((m) => <option key={m.id} value={m.id}>{m.nom}{m.gratuit ? ' (gratuit)' : ''}</option>)}
            </select></label>
          {choisi?.gratuit && <p className="mm-note">Un modèle gratuit peut s’entraîner avec ce qu’il reçoit : regarde ses conditions avant d’envoyer des notes privées.</p>}
          {offre && (
            <label className="mm-champ"><span>Si son quota est épuisé</span>
              <select value={ia.secours ?? 'auto'} disabled={reglage.occupe} onChange={(e) => void regler({ secours: e.target.value === 'auto' ? undefined : e.target.value })}>
                <option value="auto">{ordre({ ...ia, secours: undefined }, offre)[1] ? `Continuer avec ${nomDe(ordre({ ...ia, secours: undefined }, offre)[1])}` : 'Continuer avec un autre fournisseur (il manque sa clé)'}</option>
                <option value="">M’arrêter là</option>
                {offre.modeles.filter((m) => m.id !== modeles[0]).map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
              </select></label>
          )}
          {modeles[1] && <p className="mm-note">Il reçoit alors toute la conversation, avec les notes déjà envoyées.</p>}
          <label className="mm-case"><input type="checkbox" checked={ia.autonome !== false} disabled={reglage.occupe} onChange={(e) => void regler({ autonome: e.target.checked ? undefined : false })} /><span>Chercher seul dans ma mémoire</span></label>
          <p className="mm-note">S’il lui manque une information, {nom} demande d’autres passages à l’appli, sans te solliciter. Tu vois ensuite tout ce qui est parti. Les notes privées et celles que tu écartes n’en font jamais partie.</p>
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
          <p>{!tokens ? 'L’anneau se remplira avec la conversation.' : actuel?.contexte
            ? `${nombre(tokens)} tokens sur ${nombre(actuel.contexte)}, soit ${part(tokens, actuel.contexte)} % de ce que ${actuel.nom} peut garder en tête. Quand il déborde, ${nom} garde surtout la fin.`
            : `${nombre(tokens)} tokens. Ce modèle ne dit pas combien il peut en garder.`}</p>
          <p className="mm-note">C’est la place prise par cette conversation, pas ton quota ni ta facture : ceux-là se voient chez ton fournisseur d’IA.</p>
        </section>
      )}

      <main className="mm-fil" aria-live="polite">
        {!echanges.length && !enCours && (
          <div className="mm-accueil">
            <Avatar couleur={ia.couleur} rond={false} />
            <h2 className="mm-grand">Que veux‑tu retrouver ?</h2>
            <p>{nom} répond à partir de tes notes et de tes documents, et cite ses sources.</p>
          </div>
        )}
        {!echanges.length && !enCours && donnees.discussions.length > 0 && (
          <section className="mm-passees" aria-label="Conversations">
            <h3>Reprendre</h3>
            <ul className="mm-rangs">
              {donnees.discussions.map((d) => (
                <li key={d.id}>
                  <button type="button" onClick={() => passerA(d)}><b>{d.titre}</b><small>{jour(d.modifieLe)}</small></button>
                  <button type="button" className="mm-lien danger" aria-label={`${aConfirmer === d.id ? 'Confirmer : effacer' : 'Effacer'} « ${d.titre} »`} disabled={reglage.occupe} onClick={() => aConfirmer === d.id
                    ? void reglage.lancer(async () => { await effacer(session, donnees.perso.espace, d.id); await onChange() })
                    : setAConfirmer(d.id)}>{aConfirmer === d.id ? 'Confirmer' : 'Effacer'}</button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {echanges.map((e, i) => (
          <Fragment key={i}>
            <div className="mm-bulle moi"><p>{e.question}</p>{e.notes.length > 0 && <small>Avec : {nomsDe(e.notes)}</small>}</div>
            {e.relais && !echanges[i - 1]?.relais && <p className="mm-note mm-relais">Quota épuisé : {nomDe(e.modele)} prend la suite.</p>}
            <div className="mm-bulle">
              <p>{e.reponse.split(/\*\*(.+?)\*\*/g).map((t, k) => (k % 2 ? <b key={k}>{t}</b> : t))}</p>
              {citees(e.reponse, jointes(echanges.slice(0, i + 1))).map(({ numero, note }) => (
                <details key={numero}><summary>[{numero}] {nomSource(note)}</summary>
                  <p>{relire(donnees, note)?.texte || 'Pas de texte à montrer ici.'}</p>
                  {relire(donnees, note) && <button type="button" className="mm-lien" onClick={() => onOuvrir(note.id)}>Ouvrir la note</button>}</details>
              ))}
            </div>
          </Fragment>
        ))}
        {enCours && <div className="mm-bulle moi"><p>{enCours.texte}</p>{enCours.notes && <small>Avec : {enCours.notes}</small>}</div>}
        {enCours && <p className="mm-note" role="status">{enCours.etape}</p>}
        {envoi.erreur && <Erreur texte={envoi.erreur} />}
        <div ref={bas} />
      </main>

      <form className="mm-saisie" onSubmit={(e) => { e.preventDefault(); void envoyer() }}>
        {question.trim() && (sources.length > 0 ? (
          <div className="mm-puces" role="group" aria-label="Ce qui partira avec ta question">
            {sources.map(([id, titre]) => (
              <button key={id} type="button" aria-pressed={!retirees.has(id)} onClick={() => setRetirees((r) => { const s = new Set(r); if (!s.delete(id)) s.add(id); return s })}>
                {retirees.has(id) ? '' : '✓ '}{titre}
              </button>
            ))}
          </div>
        ) : ia.autonome === false && <p className="mm-note">Aucun {echanges.length ? 'nouveau ' : ''}passage ne partira. Pour en trouver, essaie avec d’autres mots.</p>)}
        <div>
          <textarea value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={2000} rows={1} aria-label="Ma question" placeholder={`Demande à ${nom}`}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); void envoyer() } }} />
          <button className="mm-envoi" aria-label="Envoyer" disabled={envoi.occupe || !question.trim()}><Icone nom="envoyer" /></button>
        </div>
      </form>
    </div>
  )
}

const nomSource = (n: NoteJointe) => n.nom ?? (n.titre || 'Sans titre')
const nomsDe = (l: NoteJointe[]) => [...new Set(l.map(nomSource))].join(', ')
const titreDe = (question: string) => (question.length > 60 ? `${question.slice(0, 60).replace(/\s+\S*$/, '')}…` : question).replace(/\s+/g, ' ')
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
