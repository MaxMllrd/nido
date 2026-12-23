import { useMemo, useState } from 'react'
import type { Fiche } from '../lib/fiches'
import { recetteDuChoix, type Courses as Etat, type Groupe } from '../lib/listeCourses'
import { ajusterRecette } from '../lib/portions'
import { RAYONS, regrouper, texteCourses } from '../lib/courses'

type Props = {
  fiches: Fiche[] | undefined
  courses: Etat | undefined
  modifier: (f: (c: Etat) => Etat) => void
  /** Ajoute une de mes recettes à la liste affichée. */
  ajouter: (fiche: string) => void
  groupes: Groupe[]
  /** 'perso' ou l'id du groupe dont on affiche la liste. */
  liste: string
  changerListe: (l: string) => void
  allerAuxRecettes: () => void
}

export function Courses({ fiches, courses, modifier, ajouter, groupes, liste, changerListe, allerAuxRecettes }: Props) {
  const [nouveau, setNouveau] = useState('')
  const [copie, setCopie] = useState(false)
  const [ajoutRecette, setAjoutRecette] = useState('')

  const parId = useMemo(() => new Map((fiches ?? []).map((f) => [f.id, f])), [fiches])
  const choisies = (courses?.selection ?? [])
    .map((s) => ({ s, r: recetteDuChoix(s, parId.get(s.fiche)) }))
    .filter((x): x is { s: (typeof x)['s']; r: NonNullable<(typeof x)['r']> } => !!x.r)
  const coches = new Set(courses?.coches ?? [])
  const lignes = useMemo(
    () => regrouper(choisies.map(({ s, r }) => ({ titre: r.titre, ingredients: ajusterRecette(r.recette, r.base, s.personnes).ingredients }))),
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
    if (id) ajouter(id)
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
      await navigator.clipboard.writeText(texteCourses(lignes, coches, courses.ajouts.map((a) => ({ ...a, texte: a.quantite ? `${a.texte} : ${a.quantite}` : a.texte }))))
      setCopie(true)
      setTimeout(() => setCopie(false), 2500)
    } catch {
      /* copie refusée */
    }
  }
  const pasChoisies = fiches.filter((f) => f.genre === 'recette' && !choisies.some(({ s }) => s.fiche === f.id))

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
      {groupes.length > 0 && (
        <div className="choix-liste" role="radiogroup" aria-label="Quelle liste">
          <button role="radio" aria-checked={liste === 'perso'} className={liste === 'perso' ? 'on' : ''} onClick={() => changerListe('perso')}>
            👤 Ma liste
          </button>
          {groupes.map((g) => (
            <button key={g.id} role="radio" aria-checked={liste === g.id} className={liste === g.id ? 'on' : ''} onClick={() => changerListe(g.id)}>
              🏠 {g.nom}
            </button>
          ))}
        </div>
      )}
      {liste !== 'perso' && !courses.indisponible && (
        <p className="discret">Liste partagée : chaque membre du groupe la voit et la modifie en direct.</p>
      )}
      {courses.indisponible && (
        <p className="alerte">La liste partagée sera disponible après la prochaine mise à jour du serveur. En attendant, utilise « Ma liste ».</p>
      )}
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
          {choisies.map(({ s, r }) => {
            const f = parId.get(s.fiche)
            return (
              <li key={s.fiche}>
                {f?.photo ? <img src={f.photo} alt="" /> : <span className="emoji">🍳</span>}
                <b>{r.titre}</b>
                <span className="personnes">
                  <button onClick={() => personnes(s.fiche, s.personnes - 1)} disabled={s.personnes <= 1} aria-label="Une personne de moins">−</button>
                  {s.personnes} pers.
                  <button onClick={() => personnes(s.fiche, s.personnes + 1)} aria-label="Une personne de plus">+</button>
                </span>
                <button className="lien danger" onClick={() => retirer(s.fiche)} aria-label={`Retirer ${r.titre}`}>Retirer</button>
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
                  {a.quantite && <b>{a.quantite}</b>}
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
