import { useDeferredValue, useMemo, useState } from 'react'
import { nouvelleNote, type Donnees, type Espace } from '../coeur/depot'
import { chercher, extrait } from '../coeur/recherche'
import type { Note } from '../coeur/types'
import { Avatar, NOM, teinte } from './Avatar'
import { jour, pluriel } from './commun'
import { Icone } from './icones'
import type { Ouverte } from './Editeur'

type Base = 'tout' | 'perso' | 'commun'
type Rangee = { note: Note; espace: Espace }
const PAGE = 100

export function Notes({ donnees, prenom, avis, onOuvrir, onReglages, onDemander, verrouiller, avecFichiers, ouverte }: {
  donnees: Donnees; prenom: string; avis: React.ReactNode
  onOuvrir: (o: Ouverte) => void; onReglages: () => void; onDemander?: () => void; verrouiller: () => void
  avecFichiers: boolean
  /** La note affichée à côté, sur grand écran. */
  ouverte?: string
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

  const creer = (aDeposer?: File[]) => {
    const note = nouvelleNote(prenom)
    onOuvrir({ cle: note.id, note: { ...note, etiquettes: active ? [active] : [] }, espace: base === 'commun' && commun ? commun.espace : perso.espace, neuve: true, aDeposer })
  }
  const ouvrir = ({ note, espace }: Rangee) => onOuvrir({ cle: note.id, note, espace, neuve: false })
  const parAuteur = ({ note, espace }: Rangee) => espace !== perso.espace && (note.auteur ? `Commune, par ${note.auteur}` : 'Commune')
  // Les épinglées ont leurs cartes en haut, sauf pendant une recherche, où l'ordre des résultats compte.
  const cartes = recherche ? [] : trouvees.filter((x) => x.note.epinglee)
  const rangs = recherche ? trouvees : trouvees.filter((x) => !x.note.epinglee)
  return (
    <>
      <header className="mm-tete mm-tete-notes">
        <h1 className="mm-grand">{prenom ? `Mémoire de ${prenom}` : 'Ma mémoire'}</h1>
        <div>
          <button type="button" className="mm-rond" aria-label="Fermer ma mémoire" onClick={verrouiller}><Icone nom="cadenas" /></button>
          <button type="button" className="mm-rond" aria-label="Réglages" onClick={onReglages}><Icone nom="reglages" /></button>
        </div>
      </header>
      <main className="mm-page">
        {avis}
        {onDemander && (
          <button type="button" className={`mm-plume ${teinte(donnees.ia?.couleur)}`} onClick={onDemander}>
            <span><b>Demander à {donnees.ia?.nom ?? NOM}</b><small>Une question, et tes notes répondent.</small></span>
            <Avatar couleur={donnees.ia?.couleur} rond={false} />
          </button>
        )}
        <label className="mm-recherche"><Icone nom="loupe" />
          <input type="search" value={saisie} onChange={(e) => { setSaisie(e.target.value); setMontrees(PAGE) }} placeholder="Chercher dans mes notes" aria-label="Chercher dans mes notes" autoComplete="off" /></label>
        {commun && (
          <div className="mm-bases" role="group" aria-label="Base">
            {([['tout', 'Tout'], ['perso', 'Ma base'], ['commun', 'Commune']] as const).map(([id, nom]) => (
              <button key={id} type="button" aria-pressed={base === id} onClick={() => setBase(id)}>{nom}</button>
            ))}
          </div>
        )}
        {etiquettes.length > 0 && (
          <div className="mm-puces" role="group" aria-label="Étiquettes">
            {etiquettes.map((e) => <button key={e} type="button" className={pastel(e)} aria-pressed={active === e} onClick={() => setEtiquette(active === e ? null : e)}>{e}</button>)}
          </div>
        )}
        {!trouvees.length && (
          <section className="mm-vide">
            {recherche || active ? <p>Aucune note ne correspond.</p> : (
              <>
                {!onDemander && <Avatar rond={false} />}
                <h2>{base === 'commun' ? 'Rien en commun pour l’instant' : 'Rien ici pour l’instant'}</h2>
                <p>Une idée, un lien, une référence à retrouver : écris-la, tu la chercheras plus tard par ses mots.</p>
              </>
            )}
          </section>
        )}
        {cartes.length > 0 && (
          <section className="mm-epinglees" aria-label="Épinglées">
            {cartes.map((x) => (
              <button key={x.note.id} type="button" className={x.note.etiquettes[0] ? pastel(x.note.etiquettes[0]) : 'mm-t-ciel'} onClick={() => ouvrir(x)}>
                <Icone nom="epingle" plein />
                <b>{titre(x.note)}</b>
                <small>{[parAuteur(x), jour(x.note.modifieLe)].filter(Boolean).join(' · ')}</small>
              </button>
            ))}
          </section>
        )}
        {rangs.length > 0 && (
          <ul className="mm-liste">
            {rangs.slice(0, montrees).map((x) => (
              <li key={x.note.id}>
                <button type="button" aria-current={ouverte === x.note.id || undefined} onClick={() => ouvrir(x)}>
                  <b>{titre(x.note)}</b>
                  {x.note.titre && x.note.texte && <span>{extrait(x.note, recherche)}</span>}
                  <small>
                    {[x.note.epinglee && 'Épinglée', parAuteur(x), jour(x.note.modifieLe), x.note.lien && domaine(x.note.lien), x.note.fichiers && pluriel(x.note.fichiers.length, 'document')].filter(Boolean).join(' · ')}
                    {x.note.etiquettes.map((e) => <i key={e} className={pastel(e)}>{e}</i>)}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        )}
        {rangs.length > montrees && <button type="button" className="mm-lien" onClick={() => setMontrees((n) => n + PAGE)}>Afficher la suite</button>}
      </main>
      <div className="mm-bas">
        <button type="button" className="mm-bouton" onClick={() => creer()}><Icone nom="plus" />Nouvelle note</button>
        {avecFichiers && (
          <label className="mm-rond mm-ajout"><Icone nom="document" />
            <input type="file" multiple aria-label="Ajouter un document" onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ''; if (l.length) creer(l) }} /></label>
        )}
      </div>
    </>
  )
}

const titre = (n: Note) => n.titre || extrait(n, '', 60) || n.lien || 'Sans titre'

const PASTELS = ['ciel', 'menthe', 'peche', 'lilas', 'citron', 'rose']
/** Toujours la même couleur pour la même étiquette, sans rien enregistrer. */
function pastel(etiquette: string): string {
  let n = 0
  for (const c of etiquette) n = (n * 31 + c.codePointAt(0)!) >>> 0
  return `mm-t-${PASTELS[n % PASTELS.length]}`
}

function domaine(lien: string): string {
  try { return new URL(lien).hostname.replace(/^www\./, '') } catch { return '' }
}
