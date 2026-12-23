import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { APPLIS } from '../../commun/applis.js'
import { direChantier, gesteChantier, lireChantier, lireChantiers, ouvrirChantier, SUJET_CHANTIERS, type Chantier, type MessageChantier, type Resume, type Statut } from '../lib/donnees'
import { apresEcriture, useServeur } from '../lib/serveur'
import { supabase } from '../lib/supabase'
import { Bulle, NomAgent, TourEteinte } from './Bulle'
import { Fleche, Retour, Stop } from './icones'

const MOTS: Record<Statut, string> = {
  attente: 'En attente', travail: 'Au travail', pause: 'En pause', pret: 'À regarder', echec: 'Bloqué', envoi: 'Envoi en cours', envoye: 'Pull request ouverte', effacement: 'Effacement',
}
const nomAppli = (id: string) => APPLIS.find((a) => a.id === id)?.nom ?? id
const sujet = (id: string) => `ia-chantier:${id}`
type Props = { uid: string; allumee: boolean | undefined; doubleAuth: boolean; onglets: ReactNode }

/** L'atelier de code : une demande = une branche, travaillée dans un espace fermé de la tour. Rien ne sort sans « Valider ». */
export function Atelier({ uid, allumee, doubleAuth, onglets }: Props) {
  const [ouvert, setOuvert] = useState<string | null>(() => /^#code-([0-9a-f-]{36})$/.exec(location.hash)?.[1] ?? null)
  const aller = (id: string | null) => { history.replaceState(null, '', id ? `#code-${id}` : '#code'); setOuvert(id); scrollTo(0, 0) }
  if (!doubleAuth) {
    return (
      <main className="atelier">
        {onglets}
        <p>L’atelier de code demande ton code à 6 chiffres.</p>
        <a className="principal" href="/#admin">Ouvrir Admin pour le taper</a>
      </main>
    )
  }
  return ouvert
    ? <UnChantier key={ouvert} id={ouvert} allumee={allumee} fermer={() => aller(null)} />
    : <Liste uid={uid} allumee={allumee} onglets={onglets} ouvrir={aller} />
}

function Liste({ uid, allumee, onglets, ouvrir }: { uid: string; allumee: boolean | undefined; onglets: ReactNode; ouvrir: (id: string) => void }) {
  const chantiers = useServeur<Resume[]>(`ia-chantiers:${uid}`, lireChantiers, { client: supabase, ecoutes: [{ table: 'ia_chantiers', filtre: `user_id=eq.${uid}` }], sujets: [SUJET_CHANTIERS], periode: 30_000 })
  const [appli, setAppli] = useState(APPLIS[0].id)
  const [texte, setTexte] = useState('')
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)

  const demander = async (e: FormEvent) => {
    e.preventDefault()
    setEnvoi(true)
    setErreur('')
    try { ouvrir(await apresEcriture(ouvrirChantier(appli, texte), SUJET_CHANTIERS)) } catch (x) { setErreur((x as Error).message); setEnvoi(false) }
  }
  return (
    <main className="atelier">
      {onglets}
      {allumee === false && <TourEteinte>Ta demande partira dès qu’elle s’allume.</TourEteinte>}
      <form className="demande" onSubmit={(e) => void demander(e)}>
        <label>Quelle appli ?
          <select value={appli} onChange={(e) => setAppli(e.target.value)}>{APPLIS.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select>
        </label>
        <label>Que veux-tu changer ?
          <textarea rows={4} value={texte} maxLength={30_000} onChange={(e) => setTexte(e.target.value)} placeholder="Décris ce que tu veux voir à l’écran" />
        </label>
        <button className="principal" disabled={envoi || !texte.trim()}>Lancer</button>
        {erreur && <p className="erreur">{erreur}</p>}
      </form>
      {chantiers.erreur !== undefined && !chantiers.donnees && <p className="erreur">Chantiers indisponibles. Vérifie ta connexion.</p>}
      {!!chantiers.donnees?.length && <h2>Chantiers</h2>}
      <ul className="chantiers">
        {chantiers.donnees?.map((c) => (
          <li key={c.id}><button onClick={() => ouvrir(c.id)}><b>{c.titre}</b><small>{nomAppli(c.appli)}, <span className={`statut ${c.statut}`}>{MOTS[c.statut].toLowerCase()}</span></small></button></li>
        ))}
      </ul>
    </main>
  )
}

function UnChantier({ id, allumee, fermer }: { id: string; allumee: boolean | undefined; fermer: () => void }) {
  const lu = useServeur<{ chantier: Chantier; messages: MessageChantier[] } | null>(sujet(id), () => lireChantier(id), {
    client: supabase, ecoutes: [{ table: 'ia_chantiers', filtre: `id=eq.${id}` }], sujets: [sujet(id)], periode: 15_000,
  })
  const [texte, setTexte] = useState('')
  const [erreur, setErreur] = useState('')
  const [occupe, setOccupe] = useState(false)
  const bas = useRef<HTMLDivElement>(null)
  const c = lu.donnees?.chantier
  const nombre = lu.donnees?.messages.length
  useEffect(() => { if (nombre && nombre > 1) bas.current?.scrollIntoView({ block: 'end' }) }, [nombre])
  // Effacé par la tour : il n'y a plus rien à voir ici.
  useEffect(() => { if (lu.pret && lu.donnees === null) fermer() }, [lu.pret, lu.donnees])

  const faire = async (travail: () => Promise<unknown>) => {
    setOccupe(true)
    setErreur('')
    try { await apresEcriture(travail, sujet(id), SUJET_CHANTIERS) } catch (e) { setErreur((e as Error).message) }
    setOccupe(false)
  }
  const jeter = () => {
    const question = c?.pr_url ? 'Effacer la copie de la tour ? La pull request reste sur GitHub.' : 'Tout effacer ? Le travail de l’IA sera perdu.'
    if (confirm(question)) void faire(async () => { await gesteChantier(id, 'jeter'); fermer() })
  }
  if (!c) return <main className="atelier"><p className="discret">{lu.erreur !== undefined ? 'Chantier indisponible. Vérifie ta connexion.' : 'Chargement…'}</p></main>

  const actif = c.statut === 'attente' || c.statut === 'travail' || c.statut === 'envoi'
  const parler = ['pret', 'envoye', 'echec', 'pause'].includes(c.statut)
  return (
    <main className="atelier">
      <div className="tete">
        <button className="rond" aria-label="Tous les chantiers" onClick={fermer}><Retour /></button>
        <div><h1>{c.titre}</h1><p className="discret">{nomAppli(c.appli)}, {MOTS[c.statut].toLowerCase()}</p></div>
      </div>
      <div className="fil">
        {lu.donnees!.messages.map((m) => m.auteur === 'tour' ? <p key={m.id} className="discret">{m.texte}</p> : <Bulle key={m.id} auteur={m.auteur} texte={m.texte} agent={m.agent} passages={m.passages} />)}
        {actif && (allumee === false
          ? <TourEteinte>Le travail reprendra dès qu’elle s’allume.</TourEteinte>
          : <p className="reflexion" aria-live="polite"><span className="points"><i /><i /><i /></span> <span>{c.agent && c.statut === 'travail' && <><NomAgent id={c.agent} /> : </>}{c.statut === 'envoi' ? 'Envoi vers GitHub' : c.arret ? 'Arrêt' : c.etape ?? 'En attente de la tour'}</span></p>)}
      </div>

      {!actif && c.fichiers.length > 0 && (
        <section className="bilan">
          <h2>Ce qui change</h2>
          <ul className="fichiers">
            {c.fichiers.map((f) => <li key={f.chemin}><code>{f.chemin}</code> <small>{f.etat === 'A' ? 'nouveau' : f.etat === 'D' ? 'supprimé' : ''} <ins>+{f.plus}</ins> <del>−{f.moins}</del></small></li>)}
          </ul>
          {c.verif && <details><summary>{c.verif.ok ? '✅ Tests et compilation bons' : '⚠️ Tests ou compilation en échec'}</summary><pre>{c.verif.texte}</pre></details>}
          {c.diff && <details><summary>Voir le code</summary><Differences diff={c.diff} /></details>}
          {c.refus.length > 0 && (
            <div className="erreur">
              <p>Impossible à valider, l’IA est sortie de son périmètre :</p>
              <ul>{c.refus.map((r) => <li key={r.chemin}><code>{r.chemin}</code> ({r.raison})</li>)}</ul>
              <button className="doux" disabled={occupe} onClick={() => void faire(() => direChantier(id, `Annule tes changements dans : ${c.refus.map((r) => r.chemin).join(', ')}. Ils sont hors du périmètre.`))}>Demander de corriger</button>
            </div>
          )}
        </section>
      )}
      {c.pr_url && <a className="lien-pr" href={c.pr_url} target="_blank" rel="noopener noreferrer">Voir la pull request {c.pr_url.split('/').at(-1)}</a>}
      {erreur && <p className="erreur">{erreur}</p>}

      <div className="gestes">
        {c.statut === 'pret' && c.fichiers.length > 0 && !c.refus.length && <button className="principal" disabled={occupe} onClick={() => void faire(() => gesteChantier(id, 'valider'))}>Valider</button>}
        {(c.statut === 'pause' || c.statut === 'echec') && <button className="principal" disabled={occupe} onClick={() => void faire(() => gesteChantier(id, 'reprendre'))}>Reprendre maintenant</button>}
        {c.statut === 'travail' && <button className="doux" disabled={occupe || c.arret} onClick={() => void faire(() => gesteChantier(id, 'arreter'))}><Stop /> Arrêter</button>}
        {c.statut !== 'effacement' && c.statut !== 'envoi' && <button className="danger" disabled={occupe} onClick={jeter}>{c.pr_url ? 'Ranger' : 'Jeter'}</button>}
      </div>
      {parler && (
        <form className="saisie" onSubmit={(e) => { e.preventDefault(); const t = texte; setTexte(''); void faire(() => direChantier(id, t).catch((x) => { setTexte(t); throw x })) }}>
          <textarea rows={1} value={texte} maxLength={30_000} placeholder="Demander une retouche" aria-label="Demander une retouche" onChange={(e) => setTexte(e.target.value)} />
          <button className="envoyer" aria-label="Envoyer" disabled={occupe || !texte.trim()}><Fleche /></button>
        </form>
      )}
      <div ref={bas} />
    </main>
  )
}

const Differences = ({ diff }: { diff: string }) => (
  <pre className="diff">{diff.split('\n').map((l, i) => {
    const genre = l.startsWith('diff ') ? 'fichier' : /^(index|---|\+\+\+|new file|deleted file|similarity|old mode|new mode) ?/.test(l) ? 'entete' : l[0] === '+' ? 'plus' : l[0] === '-' ? 'moins' : ''
    return genre === 'entete' ? null : <span key={i} className={genre}>{genre === 'fichier' ? l.split(' b/').at(-1) : l}{'\n'}</span>
  })}</pre>
)
