import { useState } from 'react'
import type { Recette, Source } from '../lib/recette'
import { nomFichier, texteRecette } from '../lib/recette'
import { ajusterRecette, personnesDe } from '../lib/portions'
import { rangerDansDocuments, SUJET } from '../lib/fiches'
import { apresEcriture } from '../lib/serveur'

type Props = {
  recette: Recette
  source: Source
  ficheId: string | null
  /** Photo du plat tirée de la vidéo (data URL JPEG). */
  photo: string | null
  documentId: string | null
  /** Pour « Mes recettes » : supprimer la fiche. */
  onSupprimer?: () => void
} & AuxCourses

/** Lien avec la liste de courses : nombre de personnes si la recette y est déjà (null sinon). */
export type AuxCourses = {
  dansCourses?: (fiche: string | null) => number | null
  ajouterAuxCourses?: (fiche: string, personnes: number) => void
}

export function FicheRecette({ recette: origine, source: s, ficheId, photo, documentId, onSupprimer, dansCourses, ajouterAuxCourses }: Props) {
  // Nombre de personnes : la recette affichée, le PDF et le texte copié sont recalculés (règle de 3 arrondie).
  const connu = personnesDe(origine)
  const base = connu ?? 2
  const [cible, setCible] = useState(base)
  const r = ajusterRecette(origine, base, cible)
  const ajustee = cible !== base
  const [rangement, setRangement] = useState<'' | 'en-cours' | 'fait'>(documentId ? 'fait' : '')
  const [erreur, setErreur] = useState('')
  const [copie, setCopie] = useState(false)
  const [coches, setCoches] = useState<Set<number>>(new Set())
  const auteur = s.auteur || (s.pseudo ? '@' + s.pseudo : '')

  // jsPDF est chargé seulement au premier PDF (il est lourd).
  const pdf = async () => (await import('../lib/pdf')).fabriquerPdf(r, s, photo)
  const telecharger = async () => (await pdf()).save(nomFichier(r.titre))
  const ranger = async () => {
    setErreur('')
    setRangement('en-cours')
    try {
      const fichier = (await pdf()).output('blob')
      await apresEcriture(() => rangerDansDocuments(fichier, r.titre, ficheId), SUJET)
      setRangement('fait')
    } catch (e) {
      setErreur((e as Error).message)
      setRangement('')
    }
  }
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(texteRecette(r, s.lien))
      setCopie(true)
      setTimeout(() => setCopie(false), 2500)
    } catch {
      setErreur('Copie refusée par le navigateur.')
    }
  }
  const cocher = (i: number) =>
    setCoches((c) => {
      const n = new Set(c)
      if (n.has(i)) n.delete(i)
      else n.add(i)
      return n
    })

  return (
    <article className="fiche">
      <header className={`fiche-tete ${photo ? 'avec-photo' : ''}`}>
        {photo && <img className="photo" src={photo} alt={`Photo du plat : ${r.titre}`} />}
        <span className={`pastille ${r.genre}`}>{r.genre === 'recette' ? '🍳 Recette' : `📌 ${r.categorie}`}</span>
        <h2>{r.titre}</h2>
        {r.resume && <p className="resume">{r.resume}</p>}
        <div className="infos">
          {origine.genre === 'recette' ? (
            <span className="personnes" aria-label="Nombre de personnes">
              <button onClick={() => setCible((c) => Math.max(1, c - 1))} disabled={cible <= 1} aria-label="Une personne de moins">−</button>
              👥 {cible} pers.
              <button onClick={() => setCible((c) => Math.min(50, c + 1))} disabled={cible >= 50} aria-label="Une personne de plus">+</button>
            </span>
          ) : r.portions && <span>👥 {r.portions}</span>}
          {r.preparation && <span>🔪 {r.preparation}</span>}
          {r.cuisson && <span>🔥 {r.cuisson}</span>}
        </div>
        <p className="discret">
          D'après{' '}
          <a href={s.lien} target="_blank" rel="noopener noreferrer">
            {auteur ? `la vidéo de ${auteur}` : 'la vidéo TikTok'}
          </a>
        </p>
      </header>

      {r.genre === 'recette' ? (
        <div className="fiche-corps">
          {r.ingredients.length > 0 && (
            <section>
              <h3>
                Ingrédients <small>{r.ingredients.length}</small>
                {ajustee && (
                  <small className="recalcul">
                    {' '}· recalculés pour {cible} (recette pour {base}{connu ? '' : ', supposé'}){' '}
                    <button className="lien" onClick={() => setCible(base)}>revenir</button>
                  </small>
                )}
              </h3>
              <ul className="ingredients">
                {r.ingredients.map((i, k) => (
                  <li key={k} className={coches.has(k) ? 'coche' : ''}>
                    <label>
                      <input type="checkbox" checked={coches.has(k)} onChange={() => cocher(k)} />
                      {i.quantite && <b>{i.quantite}</b>} <span>{i.nom}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {r.etapes.length > 0 && (
            <section>
              <h3>Étapes</h3>
              <ol className="etapes">
                {r.etapes.map((e, k) => (
                  <li key={k}>{e}</li>
                ))}
              </ol>
            </section>
          )}
          {r.astuces.length > 0 && (
            <section className="astuces">
              <h3>Astuces</h3>
              <ul>{r.astuces.map((a, k) => <li key={k}>{a}</li>)}</ul>
            </section>
          )}
        </div>
      ) : (
        r.points.length > 0 && (
          <section className="fiche-corps">
            <h3>À retenir</h3>
            <ul>{r.points.map((p, k) => <li key={k}>{p}</li>)}</ul>
          </section>
        )
      )}
      {r.manques && <p className="a-verifier">⚠️ À vérifier : {r.manques}</p>}

      <footer className="actions">
        <button className="principal" onClick={telecharger}>⬇️ Télécharger le PDF</button>
        {ficheId && ajouterAuxCourses && origine.genre === 'recette' && (() => {
          const deja = dansCourses?.(ficheId) ?? null
          return (
            <button onClick={() => ajouterAuxCourses(ficheId, cible)} disabled={deja === cible}>
              {deja === cible ? `✓ Dans les courses (${cible} pers.)` : deja ? `🛒 Passer à ${cible} pers. dans les courses` : '🛒 Ajouter aux courses'}
            </button>
          )
        })()}
        <button onClick={copier}>{copie ? '✓ Texte copié' : '📋 Copier le texte'}</button>
        <button onClick={ranger} disabled={rangement !== ''}>
          {rangement === 'fait' ? '✓ Rangé dans Documents' : rangement === 'en-cours' ? 'Rangement…' : '🗂️ Ranger dans mes documents'}
        </button>
        {onSupprimer && <button className="lien danger" onClick={onSupprimer}>Supprimer</button>}
      </footer>
      {erreur && <p className="erreur">{erreur}</p>}
    </article>
  )
}
