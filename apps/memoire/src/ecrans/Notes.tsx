import { useDeferredValue, useMemo, useState } from 'react'
import { nouvelleNote, type Donnees, type Espace } from '../coeur/depot'
import { chercher, extrait } from '../coeur/recherche'
import type { Note } from '../coeur/types'
import { Avatar, NOM } from './Avatar'
import { jour } from './commun'
import type { Ouverte } from './Editeur'

type Base = 'tout' | 'perso' | 'commun'
const PAGE = 100

export function Notes({ donnees, prenom, avis, onOuvrir, onReglages, onDemander, verrouiller }: {
  donnees: Donnees; prenom: string; avis: React.ReactNode
  onOuvrir: (o: Ouverte) => void; onReglages: () => void; onDemander?: () => void; verrouiller: () => void
}) {
  const [base, setBase] = useState<Base>('tout')
  const [etiquette, setEtiquette] = useState<string | null>(null)
  const [saisie, setSaisie] = useState('')
  const [montrees, setMontrees] = useState(PAGE)
  const recherche = useDeferredValue(saisie)
  const { perso, commun } = donnees

  const deLaBase = useMemo(() => {
    const de = (b: { espace: Espace; notes: Note[] } | null, voulue: Base) =>
      b && (base === 'tout' || base === voulue || !commun) ? b.notes.filter((n) => !n.supprimeeLe).map((note) => ({ note, espace: b.espace })) : []
    return [...de(perso, 'perso'), ...de(commun, 'commun')]
      .sort((a, b) => Number(b.note.epinglee ?? false) - Number(a.note.epinglee ?? false) || b.note.modifieLe.localeCompare(a.note.modifieLe))
  }, [perso, commun, base])
  const etiquettes = useMemo(() => {
    const n = new Map<string, number>()
    for (const { note } of deLaBase) for (const e of note.etiquettes) n.set(e, (n.get(e) ?? 0) + 1)
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr')).map(([e]) => e)
  }, [deLaBase])
  const active = etiquette && etiquettes.includes(etiquette) ? etiquette : null
  const trouvees = useMemo(
    () => chercher(active ? deLaBase.filter((x) => x.note.etiquettes.includes(active)) : deLaBase, recherche),
    [deLaBase, active, recherche])

  const creer = () => {
    const note = nouvelleNote(prenom)
    onOuvrir({ cle: note.id, note: { ...note, etiquettes: active ? [active] : [] }, espace: base === 'commun' && commun ? commun.espace : perso.espace, neuve: true })
  }
  return (
    <>
      <header className="mm-tete">
        <h1>{prenom ? `Mémoire de ${prenom}` : 'Ma mémoire'}</h1>
        <div>
          <button type="button" className="mm-lien" onClick={onReglages}>Réglages</button>
          <button type="button" className="mm-lien" onClick={verrouiller}>Fermer</button>
        </div>
      </header>
      <main className="mm-page">
        {avis}
        <input type="search" className="mm-recherche" value={saisie} onChange={(e) => { setSaisie(e.target.value); setMontrees(PAGE) }} placeholder="Chercher dans mes notes" aria-label="Chercher dans mes notes" autoComplete="off" />
        {commun && (
          <div className="mm-bases" role="group" aria-label="Base">
            {([['tout', 'Tout'], ['perso', 'Ma base'], ['commun', 'Commune']] as const).map(([id, nom]) => (
              <button key={id} type="button" aria-pressed={base === id} onClick={() => setBase(id)}>{nom}</button>
            ))}
          </div>
        )}
        {etiquettes.length > 0 && (
          <div className="mm-puces" role="group" aria-label="Étiquettes">
            {etiquettes.map((e) => <button key={e} type="button" aria-pressed={active === e} onClick={() => setEtiquette(active === e ? null : e)}>{e}</button>)}
          </div>
        )}
        {!trouvees.length ? (
          <section className="mm-vide">
            {recherche || active ? <p>Aucune note ne correspond.</p> : (
              <>
                <h2>{base === 'commun' ? 'Rien en commun pour l’instant' : 'Rien ici pour l’instant'}</h2>
                <p>Une idée, un lien, une référence à retrouver : écris-la, tu la chercheras plus tard par ses mots.</p>
              </>
            )}
          </section>
        ) : (
          <ul className="mm-liste">
            {trouvees.slice(0, montrees).map(({ note: n, espace }) => (
              <li key={n.id}>
                <button type="button" onClick={() => onOuvrir({ cle: n.id, note: n, espace, neuve: false })}>
                  <b>{n.titre || extrait(n, '', 60) || n.lien || 'Sans titre'}</b>
                  {n.titre && n.texte && <span>{extrait(n, recherche)}</span>}
                  <small>
                    {[n.epinglee && 'Épinglée', espace !== perso.espace && (n.auteur ? `Commune, par ${n.auteur}` : 'Commune'), jour(n.modifieLe), n.lien && domaine(n.lien), ...n.etiquettes].filter(Boolean).join(' · ')}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        )}
        {trouvees.length > montrees && <button type="button" className="mm-lien" onClick={() => setMontrees((n) => n + PAGE)}>Afficher la suite</button>}
      </main>
      <div className="mm-bas">
        {onDemander && <button type="button" className="mm-bouton second" onClick={onDemander}><Avatar couleur={donnees.ia?.couleur} />Demander à {donnees.ia?.nom ?? NOM}</button>}
        <button type="button" className="mm-bouton" onClick={creer}>Nouvelle note</button>
      </div>
    </>
  )
}

function domaine(lien: string): string {
  try { return new URL(lien).hostname.replace(/^www\./, '') } catch { return '' }
}
