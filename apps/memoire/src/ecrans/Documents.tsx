import { useEffect, useState } from 'react'
import type { Espace } from '../coeur/depot'
import { ouvrirFichier } from '../coeur/fichiers'
import type { Fichier } from '../coeur/types'
import { Erreur, useAction } from './commun'
import { Icone } from './icones'

export const taille = (o: number) => (o < 1_000_000 ? `${Math.max(1, Math.round(o / 1000))} Ko` : `${(o / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`)
/** Affichées telles quelles. Jamais de SVG ni de page web : un document partagé ne doit rien pouvoir lancer ici. */
const IMAGES = /^image\/(png|jpeg|webp|gif|avif|heic|heif)$/

/** Les documents d'une note : on les ouvre à la demande, ils ne restent pas sur l'appareil. */
type Lire = {
  /** Textes déjà lus, par identifiant de document. */
  lus?: ReadonlyMap<string, string>; occupe: boolean; onLire: (f: Fichier) => Promise<void>
}
export function Documents({ fichiers, ...reste }: { fichiers: Fichier[]; espace: Espace; onRetirer: (f: Fichier) => Promise<void> } & Lire) {
  return <ul className="mm-documents" aria-label="Documents">{fichiers.map((f) => <Document key={f.id} f={f} {...reste} />)}</ul>
}

const LECTURES = { rien: 'aucun texte trouvé dedans', impossible: 'format sans texte lisible', coupee: 'texte lu en partie' }

function Document({ f, espace, onRetirer, lus, occupe: enLecture, onLire }: { f: Fichier; espace: Espace; onRetirer: (f: Fichier) => Promise<void> } & Lire) {
  const [ouvert, setOuvert] = useState<{ adresse: string; contenu: File } | null>(null)
  const [aConfirmer, setAConfirmer] = useState(false)
  const { occupe, erreur, lancer } = useAction()
  useEffect(() => () => { if (ouvert) URL.revokeObjectURL(ouvert.adresse) }, [ouvert])
  const ouvrir = () => lancer(async () => {
    const contenu = new File([await ouvrirFichier(espace, f)], f.nom, { type: f.type })
    setOuvert({ adresse: URL.createObjectURL(contenu), contenu })
  })
  // Sur téléphone, la feuille de partage sait lire, imprimer et ranger ; un simple téléchargement s'y perd.
  const partageable = ouvert && matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [ouvert.contenu] })
  return (
    <li>
      <button type="button" className="mm-document" disabled={occupe} aria-expanded={ouvert !== null} onClick={() => (ouvert ? setOuvert(null) : void ouvrir())}>
        <Icone nom="document" /><span><b>{f.nom}</b><small>{occupe ? 'Ouverture…' : [taille(f.taille), f.lecture ? LECTURES[f.lecture] : lus?.has(f.id) ? 'texte lu' : 'pas encore lu'].join(' · ')}</small></span>
      </button>
      {ouvert && (
        <div>
          {IMAGES.test(f.type) && <img src={ouvert.adresse} alt={f.nom} />}
          {partageable
            ? <button type="button" className="mm-lien" onClick={() => void navigator.share({ files: [ouvert.contenu] }).catch(() => {})}>Ouvrir ou partager</button>
            : <a className="mm-lien" href={ouvert.adresse} download={f.nom}>Enregistrer sur cet appareil</a>}
          {!lus?.has(f.id) && f.lecture !== 'impossible' && <button type="button" className="mm-lien" disabled={enLecture} onClick={() => void onLire(f)}>{f.lecture ? 'Relire le texte' : 'Lire le texte'}</button>}
          <button type="button" className="mm-lien danger" disabled={occupe} onClick={() => (aConfirmer ? void lancer(() => onRetirer(f)) : setAConfirmer(true))}>{aConfirmer ? 'Confirmer : effacer ce document' : 'Retirer de la note'}</button>
        </div>
      )}
      {erreur && <Erreur texte={erreur} />}
    </li>
  )
}
