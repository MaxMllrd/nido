import { useState, type FormEvent } from 'react'
import { poser } from '../jeux/quiz/Vue'
import { ajouterQuestion, messageErreur, questions, retirerQuestion, SUJET_QUESTIONS, type MaQuestion } from '../lib/salons'
import { apresEcriture, type EtatServeur } from '../lib/serveur'

export type SourceQuestions = {
  lire(salon: string): Promise<MaQuestion[]>
  ajouter(salon: string, q: string, r: string[]): Promise<unknown>
  retirer(id: string): Promise<unknown>
}
export const SERVEUR: SourceQuestions = { lire: questions, ajouter: ajouterQuestion, retirer: retirerQuestion }

const VIDES = ['', '', '', '']
/** « ... » tapé au clavier devient « … », la place du prénom. */
export const mettreEnForme = (q: string) => q.replace(/\.{3,}/g, '…').replace(/\s+/g, ' ').trim()

/** Les questions écrites par le duo : les voir, en ajouter, retirer les siennes. */
export function Questions({ source, salon, liste, noms, choisi }: { source: SourceQuestions; salon: string; liste: EtatServeur<MaQuestion[]>; noms: [string, string]; choisi: boolean }) {
  const [q, setQ] = useState('')
  const [r, setR] = useState(VIDES)
  const [erreur, setErreur] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)
  const [ouvert, setOuvert] = useState(false)
  const l = liste.donnees ?? []
  const question = mettreEnForme(q)
  const reponses = r.map((x) => x.trim()).filter(Boolean)
  const doublon = new Set(reponses.map((x) => x.toLowerCase())).size < reponses.length
  const faire = async (f: () => Promise<unknown>) => {
    setOccupe(true)
    setErreur(null)
    try {
      await apresEcriture(f, SUJET_QUESTIONS)
      return true
    } catch (e) {
      setErreur(messageErreur(e))
      return false
    } finally {
      setOccupe(false)
    }
  }
  const envoyer = async (e: FormEvent) => {
    e.preventDefault()
    if (await faire(() => source.ajouter(salon, question, reponses))) { setQ(''); setR(VIDES) }
  }
  if (liste.erreur && !liste.donnees) return choisi ? <p className="doux-texte">Vos questions ne sont pas disponibles pour le moment : la partie se jouera avec celles de Nido.</p> : null
  return (
    <details className="nos" open={ouvert || choisi} onToggle={(e) => setOuvert(e.currentTarget.open)}>
      <summary>✍️ Nos questions ({l.length})</summary>
      <p>Écrivez vos propres questions, puis jouez avec le niveau « Nos questions ». S’il y en a moins de 10, Nido complète avec les siennes.</p>
      <form onSubmit={(e) => void envoyer(e)}>
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={160} aria-label="Question" placeholder="Où est-ce que … rêve de partir ?" />
        <p>Mets « ... » à la place du prénom : {question.includes('…') ? <>« {poser(question, noms[0])} »</> : 'Nido le remplace par le tien ou celui de l’autre.'}</p>
        {r.map((x, i) => (
          <input key={i} value={x} onChange={(e) => setR(r.map((y, k) => (k === i ? e.target.value : y)))} maxLength={60} aria-label={`Réponse ${i + 1}`} placeholder={`Réponse ${i + 1}${i > 1 ? ' (facultative)' : ''}`} />
        ))}
        {doublon && <p>Deux réponses sont identiques.</p>}
        <button className="btn" disabled={occupe || question.length < 3 || reponses.length < 2 || doublon}>Ajouter la question</button>
      </form>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      {l.length > 0 && (
        <ul>
          {l.map((x) => (
            <li key={x.id}>
              <span>{x.q}<small>{x.r.join(' · ')}</small></span>
              {x.mienne ? <button type="button" className="btn doux petit" disabled={occupe} aria-label={`Retirer : ${x.q}`} onClick={() => void faire(() => source.retirer(x.id))}>Retirer</button> : <small>de {noms[1]}</small>}
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}
