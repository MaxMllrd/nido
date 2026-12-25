import type { ReactNode } from 'react'

export type Option<T> = { id: T; nom: string; emoji?: string; note?: string }
/** Un réglage : son titre, ce qu'il fait, puis ses choix en gros boutons. Sert sur la page de réglages et à table. */
export function Choix<T extends string | number>({ titre, note, options, valeur, changer }: { titre: string; note?: ReactNode; options: readonly Option<T>[]; valeur: T; changer: (v: T) => void }) {
  return (
    <div className="ta-reglage">
      <p className="ta-reglage-titre"><strong>{titre}</strong>{note && <small>{note}</small>}</p>
      <div className="ta-segment" role="radiogroup" aria-label={titre} style={{ '--nb': options.length } as React.CSSProperties}>
        {options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={o.id === valeur} className={o.id === valeur ? 'on' : ''} onClick={() => changer(o.id)}>
            {o.emoji && <span aria-hidden="true">{o.emoji}</span>}<b>{o.nom}</b>{o.note && <small>{o.note}</small>}
          </button>
        ))}
      </div>
    </div>
  )
}
