import { useMemo, useState } from 'react'
import type { Fiche } from '../lib/fiches'
import type { Courses as Etat } from '../lib/listeCourses'
import { ajusterRecette, personnesDe } from '../lib/portions'
import { RAYONS, regrouper, texteCourses } from '../lib/courses'

type Props = {
  fiches: Fiche[] | undefined
  courses: Etat | undefined
  modifier: (f: (c: Etat) => Etat) => void
  allerAuxRecettes: () => void
}

export function Courses({ fiches, courses, modifier, allerAuxRecettes }: Props) {
  const [nouveau, setNouveau] = useState('')
  const [copie, setCopie] = useState(false)
  const [ajoutRecette, setAjoutRecette] = useState('')

  const parId = useMemo(() => new Map((fiches ?? []).map((f) => [f.id, f])), [fiches])
  const choisies = (courses?.selection ?? []).filter((s) => parId.has(s.fiche))
  const coches = new Set(courses?.coches ?? [])
  const lignes = useMemo(
    () =>
      regrouper(
        choisies.map((s) => {
          const f = parId.get(s.fiche)!
          const base = personnesDe(f.contenu) ?? 2
          return { titre: f.titre, ingredients: ajusterRecette(f.contenu, base, s.personnes).ingredients }
        }),
      ),
    [choisies, parId], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const restantes = lignes.filter((l) => !coches.has(l.cle)).length + (courses?.ajouts ?? []).filter((a) => !a.coche).length

  if (!courses || !fiches) return <p className="discret centre">Chargement…</p>

  const cocher = (cle: string) =>
    modifier((c) => ({ ...c, coches: c.coches.includes(cle) ? c.coches.filter((x) => x !== cle) : [...c.coches, cle] }))
  const personnes = (fiche: string, n: number) =>
    modifier((c) => ({ ...c, selection: c.selection.map((s) => (s.fiche === fiche ? { ...s, personnes: Math.min(50, Math.max(1, n)) } : s)) }))
  const retirer = (fiche: string) => modifier((c) => ({ ...c, selection: c.selection.filter((s) => s.fiche !== fiche) }))
  const ajouterRecette = (id: string) => {
    const f = parId.get(id)
    if (!f) return
    modifier((c) => (c.selection.some((s) => s.fiche === id) ? c : { ...c, selection: [...c.selection, { fiche: id, personnes: personnesDe(f.contenu) ?? 2 }] }))
    setAjoutRecette('')
  }
  const ajouterArticle = () => {
    const texte = nouveau.trim().slice(0, 120)
    if (!texte) return
    modifier((c) => ({ ...c, ajouts: [...c.ajouts, { id: crypto.randomUUID(), texte, coche: false }] }))
    setNouveau('')
  }
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(texteCourses(lignes, coches, courses.ajouts))
      setCopie(true)
      setTimeout(() => setCopie(false), 2500)
    } catch {
      /* copie refusée */
    }
  }
  const pasChoisies = fiches.filter((f) => f.genre === 'recette' && !choisies.some((s) => s.fiche === f.id))

  return (
    <div className="courses">
      <div className="ligne entre enroule">
        <h1>Liste de courses {restantes > 0 && <small>{restantes} à prendre</small>}</h1>
        <div className="ligne">
          <button onClick={copier} disabled={!lignes.length && !courses.ajouts.length}>{copie ? '✓ Copiée' : '📋 Copier la liste'}</button>
          {(courses.coches.length > 0 || courses.ajouts.some((a) => a.coche)) && (
            <button className="lien" onClick={() => modifier((c) => ({ ...c, coches: [], ajouts: c.ajouts.map((a) => ({ ...a, coche: false })) }))}>
              Tout décocher
            </button>
          )}
        </div>
      </div>
      {courses.surAppareil && (
        <p className="alerte">La liste est gardée sur cet appareil en attendant que la base soit prête : elle ne suit pas encore sur tes autres appareils.</p>
      )}

      <section className="carte-saisie">
        <h3>Recettes de la semaine <small>{choisies.length}</small></h3>
        {!choisies.length && (
          <p className="discret">
            Aucune recette choisie. Ajoute-en ici ou avec le bouton « 🛒 Ajouter aux courses » d'une recette.{' '}
            {!fiches.length && <button className="lien" onClick={allerAuxRecettes}>Obtenir une première recette</button>}
          </p>
        )}
        <ul className="choisies">
          {choisies.map((s) => {
            const f = parId.get(s.fiche)!
            return (
              <li key={s.fiche}>
                {f.photo ? <img src={f.photo} alt="" /> : <span className="emoji">🍳</span>}
                <b>{f.titre}</b>
                <span className="personnes">
                  <button onClick={() => personnes(s.fiche, s.personnes - 1)} disabled={s.personnes <= 1} aria-label="Une personne de moins">−</button>
                  {s.personnes} pers.
                  <button onClick={() => personnes(s.fiche, s.personnes + 1)} aria-label="Une personne de plus">+</button>
                </span>
                <button className="lien danger" onClick={() => retirer(s.fiche)} aria-label={`Retirer ${f.titre}`}>Retirer</button>
              </li>
            )
          })}
        </ul>
        {pasChoisies.length > 0 && (
          <select value={ajoutRecette} onChange={(e) => ajouterRecette(e.target.value)} aria-label="Ajouter une recette">
            <option value="">+ Ajouter une recette…</option>
            {pasChoisies.map((f) => <option key={f.id} value={f.id}>{f.titre}</option>)}
          </select>
        )}
      </section>

      {lignes.length > 0 && (
        <section className="carte-saisie">
          <h3>À acheter <small>ingrédients regroupés et additionnés</small></h3>
          {RAYONS.map((r) => {
            const l = lignes.filter((x) => x.rayon === r.id)
            if (!l.length) return null
            return (
              <div key={r.id} className="rayon">
                <h4>{r.emoji} {r.nom}</h4>
                <ul className="ingredients">
                  {l.map((x) => (
                    <li key={x.cle} className={coches.has(x.cle) ? 'coche' : ''}>
                      <label>
                        <input type="checkbox" checked={coches.has(x.cle)} onChange={() => cocher(x.cle)} />
                        <b>{x.quantite}</b> <span>{x.nom}</span>
                        {x.recettes.length > 1 && <small className="sources">{x.recettes.length} recettes</small>}
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </section>
      )}

      <section className="carte-saisie">
        <h3>En plus</h3>
        {courses.ajouts.length > 0 && (
          <ul className="ingredients">
            {courses.ajouts.map((a) => (
              <li key={a.id} className={a.coche ? 'coche' : ''}>
                <label>
                  <input type="checkbox" checked={a.coche} onChange={() => modifier((c) => ({ ...c, ajouts: c.ajouts.map((x) => (x.id === a.id ? { ...x, coche: !x.coche } : x)) }))} />
                  <span>{a.texte}</span>
                  <button className="lien danger retirer" onClick={(e) => { e.preventDefault(); modifier((c) => ({ ...c, ajouts: c.ajouts.filter((x) => x.id !== a.id) })) }} aria-label={`Retirer ${a.texte}`}>✕</button>
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="ligne">
          <input value={nouveau} onChange={(e) => setNouveau(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ajouterArticle()} placeholder="Papier toilette, café, lessive…" aria-label="Article à ajouter" />
          <button onClick={ajouterArticle} disabled={!nouveau.trim()}>Ajouter</button>
        </div>
      </section>
    </div>
  )
}
