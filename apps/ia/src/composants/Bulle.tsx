import { memo, useState, type ReactNode } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { AGENTS, RAISONS } from '../../commun/agents.js'
import type { Passage } from '../lib/donnees'

const agentDe = (id: string) => AGENTS.find((a) => a.id === id)
export const NomAgent = ({ id }: { id: string }) => <>{agentDe(id)?.nom ?? id}</>

export const Passages = ({ passages }: { passages: Passage[] }) => <>
  {passages.map((p) => <p key={p.agent} className="passage"><NomAgent id={p.agent} /> {RAISONS[p.raison] ?? RAISONS.panne}, relais passé</p>)}
</>

/** L'IA tourne sur la tour : éteinte, tout attend. */
export const TourEteinte = ({ children }: { children: ReactNode }) => <p className="eteinte"><b>La tour est éteinte.</b> {children} <a href="/#serveur">Ouvrir Serveur</a></p>

type Props = { auteur: 'moi' | 'ia'; texte: string; agent?: string | null; passages?: Passage[] }

export const Bulle = memo(function Bulle({ auteur, texte, agent, passages = [] }: Props) {
  const [copie, setCopie] = useState(false)
  if (auteur === 'moi') return <div className="bulle moi selectionnable">{texte}</div>
  const copier = async () => {
    try { await navigator.clipboard.writeText(texte); setCopie(true); setTimeout(() => setCopie(false), 1500) } catch { /* refusé par le navigateur */ }
  }
  return (
    <div className="bulle ia">
      <Passages passages={passages} />
      {/* Ni HTML ni image : une réponse ne peut rien charger ni rien exécuter. */}
      <div className="texte selectionnable">
        <Markdown remarkPlugins={[remarkGfm]} disallowedElements={['img']} components={{
          a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
          table: ({ children }) => <div className="tableau"><table>{children}</table></div>,
        }}>{texte}</Markdown>
      </div>
      <p className="signature">{agent && <span>{agentDe(agent)?.emoji} <NomAgent id={agent} /></span>}<button onClick={() => void copier()}>{copie ? 'Copié' : 'Copier'}</button></p>
    </div>
  )
})
