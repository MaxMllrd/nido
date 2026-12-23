import { useState } from 'react'
import { supprimerFiche, SUJET, tableAbsente, type Fiche } from '../lib/fiches'
import { apresEcriture } from '../lib/serveur'
import { FicheRecette } from './FicheRecette'
import type { PontCourses } from './VersCourses'

type Props = { fiches: Fiche[] | undefined; erreur: unknown; pret: boolean; pont: PontCourses }

export function MesRecettes({ fiches, erreur, pret, pont }: Props) {
  const [ouverte, setOuverte] = useState<string | null>(null)
  const [filtre, setFiltre] = useState('')

  if (!pret) return <p className="discret centre">Chargement…</p>
  if (erreur && !fiches) {
    return (
      <p className="alerte centre">
        {tableAbsente(erreur)
          ? "« Mes recettes » sera disponible dès que la base sera prête. En attendant, tu peux obtenir et télécharger des recettes."
          : 'Impossible de lire tes recettes. Vérifie ta connexion.'}
      </p>
    )
  }
  const liste = (fiches ?? []).filter((f) => {
    const q = filtre.trim().toLowerCase()
    if (!q) return true
    return [f.titre, f.auteur, ...f.contenu.ingredients.map((i) => i.nom)].some((t) => t.toLowerCase().includes(q))
  })
  const fiche = liste.find((f) => f.id === ouverte)

  if (fiche) {
    return (
      <div className="analyser">
        <button className="lien" onClick={() => setOuverte(null)}>← Toutes mes recettes</button>
        <FicheRecette
          key={fiche.id}
          recette={fiche.contenu}
          source={{ ...fiche.source, lien: fiche.lien }}
          ficheId={fiche.id}
          photo={fiche.photo}
          pont={pont}
          documentId={fiche.document_id}
          onSupprimer={async () => {
            if (!confirm(`Supprimer « ${fiche.titre} » ? Le PDF éventuellement rangé reste dans tes documents.`)) return
            await apresEcriture(() => supprimerFiche(fiche.id), SUJET)
            setOuverte(null)
          }}
        />
      </div>
    )
  }

  return (
    <div className="mes-recettes">
      <div className="ligne entre">
        <h1>Mes recettes <small>{fiches?.length ?? 0}</small></h1>
      </div>
      {(fiches?.length ?? 0) > 0 && (
        <input type="search" placeholder="Chercher un plat, un ingrédient…" value={filtre} onChange={(e) => setFiltre(e.target.value)} />
      )}
      {!fiches?.length ? (
        <p className="discret centre">Pas encore de recette. Colle un lien TikTok, YouTube, Instagram ou d'un site de recettes dans « Nouvelle recette ».</p>
      ) : (
        <ul className="grille">
          {liste.map((f) => (
            <li key={f.id}>
              <button className="tuile" onClick={() => setOuverte(f.id)}>
                {f.photo ? <img className="vignette" src={f.photo} alt="" /> : <span className="emoji">{f.genre === 'recette' ? '🍳' : '📌'}</span>}
                <b>{f.titre}</b>
                <span className="discret">
                  {f.genre === 'recette' ? `${f.contenu.ingredients.length} ingrédients` : f.contenu.categorie}
                  {f.auteur ? ` · ${f.auteur}` : ''}
                </span>
                <span className="discret petit">
                  {new Date(f.cree_le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                  {f.document_id ? ' · 🗂️ dans Documents' : ''}
                  {pont.personnes(f.id) ? ' · 🛒 dans Courses' : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
