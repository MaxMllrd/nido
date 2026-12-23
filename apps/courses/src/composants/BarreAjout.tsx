import { useMemo, useRef, useState } from 'react'
import { rayon, suggerer, type Connu } from '../lib/catalogue'
import type { Article } from '../lib/liste'
import { lireSaisie, type Saisi } from '../lib/saisie'
import { Tuile } from './Tuile'

type Props = { habituels: Connu[]; dansListe: Map<string, Article>; ajouter: (s: Saisi[]) => void }

/** Champ libre : on tape, dicte ou colle ce qu'on veut ; des tuiles proposent les produits connus pendant la frappe. */
export function BarreAjout({ habituels, dansListe, ajouter }: Props) {
  const [texte, setTexte] = useState('')
  const champ = useRef<HTMLInputElement>(null)
  const lus = useMemo(() => lireSaisie(texte), [texte])
  const seul = lus.length === 1 ? lus[0] : null
  const propositions = useMemo(() => (seul ? suggerer(seul.nom, habituels) : []), [seul, habituels])

  const valider = (s: Saisi[]) => {
    if (!s.length) return
    ajouter(s)
    setTexte('')
    champ.current?.focus()
  }

  return (
    <div className="ajout">
      <form onSubmit={(e) => { e.preventDefault(); valider(lus) }}>
        <input
          ref={champ} value={texte} onChange={(e) => setTexte(e.target.value)} maxLength={1000} enterKeyHint="done" autoCapitalize="sentences" autoComplete="off"
          onPaste={(e) => {
            // Une liste collée garde ses retours à la ligne (un champ d'une ligne les perdrait).
            const colle = e.clipboardData.getData('text')
            if (!colle.includes('\n')) return
            e.preventDefault()
            valider(lireSaisie(`${texte} ${colle}`))
          }}
          placeholder="Ajouter : lait, 2 kg de tomates…" aria-label="Ajouter des articles"
        />
        {lus.length > 0 && <button className="principal" aria-label="Ajouter">{lus.length > 1 ? `Ajouter ${lus.length}` : 'Ajouter'}</button>}
      </form>
      {propositions.length > 0 && (
        <div className="tuiles propositions">
          {propositions.map((p) => {
            const a = dansListe.get(p.cle)
            return (
              <Tuile
                key={p.cle} emoji={p.emoji} nom={p.nom} detail={a && !a.coche ? 'dans la liste' : seul!.quantite} teinte={rayon(p.rayon).teinte}
                etat={a && !a.coche ? 'liste' : 'dispo'} action={a && !a.coche ? 'ouvrir' : 'ajouter'} onClick={() => valider([{ nom: p.nom, quantite: seul!.quantite }])}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}
