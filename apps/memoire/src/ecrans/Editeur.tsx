import { useCallback, useEffect, useRef, useState } from 'react'
import { enregistrer, envoyerVers, type Donnees, type Espace, type Session } from '../coeur/depot'
import type { Note } from '../coeur/types'
import { Erreur, useAction } from './commun'
import { Icone } from './icones'

export type Ouverte = { cle: string; note: Note; espace: Espace; neuve: boolean }
type Brouillon = { titre: string; texte: string; lien: string; etiquettes: string }

const enBrouillon = (n: Note): Brouillon => ({ titre: n.titre, texte: n.texte, lien: n.lien ?? '', etiquettes: n.etiquettes.join(', ') })
const enNote = (n: Note, b: Brouillon): Note => {
  const { lien: _, ...reste } = n
  const lien = b.lien.trim()
  return {
    ...reste, titre: b.titre.trim(), texte: b.texte, ...(lien && { lien }),
    etiquettes: [...new Set(b.etiquettes.split(',').map((e) => e.trim().replace(/^#/, '')).filter(Boolean))],
  }
}
const pareil = (a: Brouillon, b: Brouillon) => a.titre === b.titre && a.texte === b.texte && a.lien === b.lien && a.etiquettes === b.etiquettes
const estVide = (b: Brouillon) => !b.titre.trim() && !b.texte.trim() && !b.lien.trim()

/** Seulement http(s) : un lien « javascript: » enregistré dans la base commune ne doit jamais devenir cliquable. */
const liensDe = (b: Brouillon) => {
  const bruts = [b.lien.trim(), ...(b.texte.match(/https?:\/\/[^\s<>"')\]]+/g) ?? [])].filter(Boolean)
  return [...new Set(bruts.flatMap((l) => {
    try {
      const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(l) ? l : `https://${l}`)
      return u.protocol === 'https:' || u.protocol === 'http:' ? [u.href] : []
    } catch { return [] }
  }))]
}

/** Écrit tout seul : une seconde après la dernière touche, et dès qu'on quitte la note ou l'appli. */
export function Editeur({ session, donnees, ouverte, prenom, avis, onChange, onFermer }: {
  session: Session; donnees: Donnees; ouverte: Ouverte; prenom: string; avis: React.ReactNode
  onChange: () => Promise<void>; onFermer: () => void
}) {
  const [espace, setEspace] = useState(ouverte.espace)
  const [note, setNote] = useState(ouverte.note)
  const [neuve, setNeuve] = useState(ouverte.neuve)
  const [b, setB] = useState(() => enBrouillon(ouverte.note))
  const [copie, setCopie] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const geste = useAction()

  // Ce qui est rangé sur l'appareil et ce qui est à l'écran, lisibles même quand l'écran a déjà disparu.
  const etat = useRef({ note: ouverte.note, range: enBrouillon(ouverte.note), ecran: enBrouillon(ouverte.note), espace: ouverte.espace, neuve: ouverte.neuve })
  const file = useRef<Promise<unknown>>(Promise.resolve())
  const ranger = useCallback((change?: Partial<Note>): Promise<void> => {
    const suite = file.current.then(async () => {
      const e = etat.current
      const ecran = e.ecran
      if ((pareil(ecran, e.range) && !change) || (e.neuve && estVide(ecran))) return
      const r = await enregistrer(session, e.espace, { ...enNote(e.note, ecran), ...change })
      etat.current = { ...e, note: r.note, range: ecran, ecran: etat.current.ecran, neuve: false }
      setNote(r.note)
      setNeuve(false)
      setErreur(null)
      if (r.copie) setCopie(true)
      await onChange()
    })
    file.current = suite.catch((x) => setErreur((x as Error).message))
    return suite
  }, [session, onChange])

  const ecrire = (champ: keyof Brouillon) => (ev: { target: { value: string } }) => {
    const ecran = { ...etat.current.ecran, [champ]: ev.target.value }
    etat.current.ecran = ecran
    setB(ecran)
  }
  useEffect(() => {
    if (pareil(b, etat.current.range)) return
    const t = setTimeout(() => void ranger().catch(() => {}), 1000)
    return () => clearTimeout(t)
  }, [b, ranger])
  useEffect(() => {
    const vite = () => { if (document.visibilityState === 'hidden') void ranger().catch(() => {}) }
    document.addEventListener('visibilitychange', vite)
    return () => {
      document.removeEventListener('visibilitychange', vite)
      void ranger().catch(() => {})
    }
  }, [ranger])

  // La note a changé ailleurs : on suit, sauf si on est en train d'écrire (l'enregistrement fera alors une copie).
  const base = espace === donnees.perso.espace ? donnees.perso : donnees.commun
  useEffect(() => {
    const e = etat.current
    if (e.neuve || !pareil(e.ecran, e.range)) return
    const notes = base?.notes ?? []
    const la = notes.find((n) => n.version === e.note.version) ?? notes.find((n) => n.id === e.note.id)
    if (!la || (la.version === e.note.version && la.id === e.note.id)) return
    const vu = enBrouillon(la)
    etat.current = { ...e, note: la, range: vu, ecran: vu }
    setNote(la)
    setB(vu)
  }, [base])

  const autre = donnees.commun && (espace === donnees.perso.espace ? donnees.commun.espace : donnees.perso.espace)
  const nomAutre = autre === donnees.perso.espace ? 'ma base' : 'la base commune'
  const envoyer = (deplacer: boolean) => geste.lancer(async () => {
    await ranger()
    await envoyerVers(session, espace, autre!, { ...etat.current.note, ...(prenom && { auteur: etat.current.note.auteur ?? prenom }) }, deplacer)
    await onChange()
    onFermer()
  })
  const jeter = () => geste.lancer(async () => {
    await ranger({ supprimeeLe: new Date().toISOString() })
    onFermer()
  })
  const liens = liensDe(b)

  return (
    <>
      <header className="mm-tete">
        <button type="button" className="mm-rond" aria-label="Retour aux notes" onClick={onFermer}><Icone nom="retour" /></button>
        {!neuve && <button type="button" className="mm-rond" aria-label={note.epinglee ? 'Désépingler' : 'Épingler'} aria-pressed={note.epinglee ?? false} onClick={() => void geste.lancer(() => ranger({ epinglee: note.epinglee ? undefined : true }))}><Icone nom="epingle" plein={note.epinglee} /></button>}
      </header>
      <main className="mm-page mm-editeur">
        {avis}
        {copie && <p className="mm-etat" role="status">Cette note a été modifiée ailleurs en même temps. Ta version est rangée à part, dans cette copie.</p>}
        {erreur && <Erreur texte={`Pas encore enregistrée : ${erreur}`} onReessayer={() => ranger().catch(() => {})} />}
        {donnees.commun && (neuve ? (
          <div className="mm-bases" role="group" aria-label="Ranger dans">
            {([[donnees.perso.espace, 'Ma base'], [donnees.commun.espace, 'Commune']] as const).map(([e, nom]) => (
              <button key={e.nom} type="button" aria-pressed={espace === e} onClick={() => { etat.current.espace = e; setEspace(e) }}>{nom}</button>
            ))}
          </div>
        ) : <p className="mm-note">{espace === donnees.perso.espace ? 'Dans ma base, visible par moi seulement' : `Dans la base commune${note.auteur ? `, écrite par ${note.auteur}` : ''}`}</p>)}
        <input className="mm-titre" value={b.titre} onChange={ecrire('titre')} placeholder="Titre" aria-label="Titre" maxLength={200} />
        <textarea className="mm-texte" value={b.texte} onChange={ecrire('texte')} placeholder="Écris ici…" aria-label="Texte" maxLength={140_000} autoFocus={ouverte.neuve} />
        {liens.length > 0 && <ul className="mm-liens">{liens.map((l) => <li key={l}><a href={l} target="_blank" rel="noopener noreferrer">{l}</a></li>)}</ul>}
        <div className="mm-groupe">
        <label className="mm-champ"><span>Lien</span>
          <input type="url" inputMode="url" value={b.lien} onChange={ecrire('lien')} placeholder="https://" autoCapitalize="none" autoCorrect="off" maxLength={2000} /></label>
        <label className="mm-champ"><span>Étiquettes</span>
          <input value={b.etiquettes} onChange={ecrire('etiquettes')} placeholder="maison, travaux" aria-description="Séparées par des virgules" autoCapitalize="none" maxLength={300} /></label>
        </div>
        {geste.erreur && <Erreur texte={geste.erreur} />}
        {!neuve && (
          <div className="mm-gestes">
            {autre && <button type="button" className="mm-lien" disabled={geste.occupe} onClick={() => void envoyer(false)}>Copier dans {nomAutre}</button>}
            {autre && <button type="button" className="mm-lien" disabled={geste.occupe} onClick={() => void envoyer(true)}>Déplacer dans {nomAutre}</button>}
            <button type="button" className="mm-lien danger" disabled={geste.occupe} onClick={() => void jeter()}>Mettre à la corbeille</button>
          </div>
        )}
      </main>
    </>
  )
}
