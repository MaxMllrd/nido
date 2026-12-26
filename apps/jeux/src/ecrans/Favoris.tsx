import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { JEUX } from '../jeux'

/** Tout ce qui peut être mis en favori. */
export const CATALOGUE: { id: string; nom: string; emoji: string; couleur: string; note: string }[] = [
  { id: 'tarot', nom: 'Tarot', emoji: '🃏', couleur: '#1f7a5f', note: 'Contre l’ordinateur' },
  { id: 'nid', nom: 'Notre nid', emoji: '🏡', couleur: '#e2638f', note: 'Toute une vie à deux' },
  ...JEUX.map((j) => ({ id: j.id, nom: j.nom, emoji: j.emoji, couleur: j.couleur, note: j.accroche })),
]

export function Favoris({ favoris, changer, ouvrir }: { favoris: string[] | undefined; changer: (l: string[]) => void; ouvrir: (id: string) => void }) {
  const [choix, setChoix] = useState(false)
  const liste = (favoris ?? []).flatMap((id) => CATALOGUE.find((j) => j.id === id) ?? [])
  return (
    <section className="carte favoris" aria-label="Jeux favoris">
      <div className="favoris-tete"><h2>⭐ Jeux favoris</h2>{liste.length > 0 && <button className="lien" onClick={() => setChoix(true)}>Modifier</button>}</div>
      <div className="favoris-liste">
        {liste.map((j) => (
          <button key={j.id} className="favori" style={{ '--c': j.couleur } as CSSProperties} onClick={() => ouvrir(j.id)}><span aria-hidden="true">{j.emoji}</span><strong>{j.nom}</strong></button>
        ))}
        <button className="favori ajouter" disabled={!favoris} onClick={() => setChoix(true)}><span aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg></span><strong>Ajouter</strong></button>
        {favoris && !liste.length && <p className="doux-texte">Garde ici les jeux que tu préfères, pour les lancer tout de suite.</p>}
      </div>
      {choix && <Choisir favoris={favoris ?? []} changer={changer} fermer={() => setChoix(false)} />}
    </section>
  )
}

function Choisir({ favoris, changer, fermer }: { favoris: string[]; changer: (l: string[]) => void; fermer: () => void }) {
  const boite = useRef<HTMLDialogElement>(null)
  useEffect(() => { boite.current?.showModal() }, [])
  return (
    <dialog ref={boite} className="choisir" aria-labelledby="choisir-titre" onClose={fermer} onClick={(e) => { if (e.target === boite.current) boite.current.close() }}>
      <div className="choisir-corps">
        <header><h2 id="choisir-titre">Tes jeux favoris</h2><button className="btn petit" onClick={() => boite.current?.close()}>Terminé</button></header>
        <ul>
          {CATALOGUE.map((j) => {
            const oui = favoris.includes(j.id)
            return (
              <li key={j.id}>
                <button aria-pressed={oui} className={oui ? 'on' : ''} style={{ '--c': j.couleur } as CSSProperties} onClick={() => changer(oui ? favoris.filter((x) => x !== j.id) : [...favoris, j.id])}>
                  <span className="choisir-emoji" aria-hidden="true">{j.emoji}</span>
                  <span className="nom">{j.nom}<small>{j.note}</small></span>
                  <i aria-hidden="true"><svg viewBox="0 0 24 24"><path d={oui ? 'M5 12.500l4.500 4.500L19 7.500' : 'M12 5v14M5 12h14'} /></svg></i>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </dialog>
  )
}
