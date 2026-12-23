import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { Donnees } from '../coeur/depot'
import { demander, notesPour } from '../coeur/ia'
import type { Ia, Note } from '../coeur/types'
import { Erreur, pluriel, useAction } from './commun'

/** Une question à la fois. On voit, et on peut retirer, chaque note avant qu'elle parte. */
export function Demander({ utilisateur, donnees, ia, onFermer }: { utilisateur: string; donnees: Donnees; ia: Ia; onFermer: () => void }) {
  const [question, setQuestion] = useState('')
  const [retirees, setRetirees] = useState<ReadonlySet<string>>(new Set())
  const [reponse, setReponse] = useState<{ texte: string; notes: Note[] } | null>(null)
  const { occupe, erreur, lancer } = useAction()
  const arret = useRef<AbortController | null>(null)
  useEffect(() => () => arret.current?.abort(), [])

  const cherchee = useDeferredValue(question)
  const proposees = useMemo(
    () => notesPour([...donnees.perso.notes, ...(donnees.commun?.notes ?? [])].filter((n) => !n.supprimeeLe), cherchee),
    [donnees, cherchee])
  const choisies = proposees.filter((n) => !retirees.has(n.id))
  const communes = new Set(donnees.commun?.notes.map((n) => n.id))

  return (
    <>
      <header className="mm-tete">
        <button type="button" className="mm-lien" onClick={onFermer}>‹ Notes</button>
        <h1>Demander à mon IA</h1>
      </header>
      <main className="mm-page">
        <form onSubmit={(e) => { e.preventDefault(); void lancer(async () => {
          setReponse(null)
          arret.current = new AbortController()
          setReponse({ texte: await demander(utilisateur, ia.motDePasse, question.trim(), choisies, arret.current.signal), notes: choisies })
        }) }}>
          <textarea className="mm-question" value={question} onChange={(e) => { setQuestion(e.target.value); setRetirees(new Set()) }} maxLength={2000} required disabled={occupe}
            aria-label="Ma question" placeholder="Quelle peinture a-t-on prise pour le salon ?" />
          {proposees.length > 0 ? (
            <fieldset className="mm-envoi" disabled={occupe}>
              <legend>{pluriel(choisies.length, 'note')} {choisies.length > 1 ? 'partiront' : 'partira'} vers ton IA</legend>
              {proposees.map((n) => (
                <label key={n.id} className="mm-case">
                  <input type="checkbox" checked={!retirees.has(n.id)} onChange={() => setRetirees((r) => { const s = new Set(r); if (!s.delete(n.id)) s.add(n.id); return s })} />
                  <span>{n.titre || 'Sans titre'}{communes.has(n.id) && <small> · Commune</small>}</span>
                </label>
              ))}
            </fieldset>
          ) : question.trim() && <p className="mm-note">Aucune note ne parle de ça. Essaie avec d’autres mots.</p>}
          {erreur && <Erreur texte={erreur} />}
          <button className="mm-bouton" disabled={occupe || !choisies.length || !question.trim()}>{occupe ? 'Ton IA réfléchit…' : 'Demander'}</button>
        </form>
        {reponse && (
          <section aria-live="polite">
            <p className="mm-reponse">{reponse.texte.split(/\*\*(.+?)\*\*/g).map((t, i) => (i % 2 ? <b key={i}>{t}</b> : t))}</p>
            <ol className="mm-sources">{reponse.notes.map((n) => <li key={n.id}>{n.titre || 'Sans titre'}</li>)}</ol>
            <p className="mm-note">Une IA peut se tromper : vérifie dans la note.</p>
          </section>
        )}
      </main>
    </>
  )
}
