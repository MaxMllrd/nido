import type { Op, recettesDe } from '../lib/liste'
import { Feuille } from './Feuille'

type Props = { recettes: ReturnType<typeof recettesDe>; faire: (...ops: Op[]) => void; fermer: () => void }

/** Les recettes envoyées par Nido Recettes : pour combien de personnes, ou on les enlève avec leurs ingrédients. */
export function FeuilleRecettes({ recettes, faire, fermer }: Props) {
  return (
    <Feuille titre="Recettes de la liste" fermer={fermer}>
      {!recettes.length && <p className="discret">Plus aucune recette dans la liste.</p>}
      {recettes.map((r) => (
        <div key={r.fiche} className="recette">
          <b>{r.titre}</b>
          <div className="pas">
            <button onClick={() => faire({ t: 'personnes', fiche: r.fiche, n: r.personnes - 1 })} disabled={r.personnes <= 1} aria-label={`${r.titre} : une personne de moins`}>−</button>
            <span>{r.personnes} pers.</span>
            <button onClick={() => faire({ t: 'personnes', fiche: r.fiche, n: r.personnes + 1 })} disabled={r.personnes >= 50} aria-label={`${r.titre} : une personne de plus`}>+</button>
            <button className="retirer" onClick={() => faire({ t: 'retirer-recette', fiche: r.fiche })} aria-label={`Retirer ${r.titre}`}>Retirer</button>
          </div>
        </div>
      ))}
      <a className="bouton" href="/recettes/#mes-recettes">Ajouter une autre recette</a>
    </Feuille>
  )
}
