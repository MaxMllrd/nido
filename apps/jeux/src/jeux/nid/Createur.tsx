import { useEffect, useRef, useState } from 'react'
import { BARBES, BORNES_LOOK, CHEVEUX, COIFFURES, HABITS, PEAUX, TRAITS, type Look } from './catalogue'
import { tete } from './dessin'

/** Portrait en buste. */
export function Portrait({ look, age, taille = 44, content }: { look: Look; age: number; taille?: number; content?: number }) {
  const r = useRef<HTMLCanvasElement>(null)
  const cle = look.join()
  useEffect(() => {
    const c = r.current?.getContext('2d')
    if (!c) return
    const d = 2 * (taille / 34)
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, taille * 2, taille * 2)
    c.setTransform(d, 0, 0, d, taille, taille * 0.98)
    c.fillStyle = HABITS[look[3]]
    c.beginPath(); c.roundRect(-9, 9, 18, 14, 6); c.fill()
    tete(c, look, age, { content })
  }, [cle, age, taille, content]) // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={r} width={taille * 2} height={taille * 2} style={{ width: taille, height: taille }} aria-hidden="true" />
}

const Pastilles = ({ nom, l, v, choisir }: { nom: string; l: string[]; v: number; choisir: (i: number) => void }) => (
  <fieldset className="nid-choix"><legend>{nom}</legend>
    {l.map((c, i) => <button key={c} type="button" className={`pastille${v === i ? ' on' : ''}`} style={{ background: c }} aria-label={`${nom} ${i + 1}`} aria-pressed={v === i} onClick={() => choisir(i)} />)}
  </fieldset>
)
const Mots = ({ nom, l, v, choisir }: { nom: string; l: string[]; v: number; choisir: (i: number) => void }) => (
  <fieldset className="nid-choix"><legend>{nom}</legend>
    {l.map((c, i) => <button key={c} type="button" className={`mot${v === i ? ' on' : ''}`} aria-pressed={v === i} onClick={() => choisir(i)}>{c}</button>)}
  </fieldset>
)
const auHasard = () => BORNES_LOOK.map((n) => Math.floor(Math.random() * n)) as Look

/** Créer quelqu'un : soi-même (avec deux traits de caractère) ou un enfant. */
export function Createur({ prenom, depart, traits: demander, age, titre, texte, valider, fermer }: {
  prenom: string; depart?: Look; traits: boolean; age: number; titre: string; texte: string
  valider: (nom: string, look: Look, traits: string[]) => void; fermer?: () => void
}) {
  const [nom, setNom] = useState(prenom)
  const [look, setLook] = useState<Look>(() => depart ?? (age < 18 ? (auHasard().map((v, i) => (i === 5 ? 0 : v)) as Look) : [1, 0, 1, 4, 9, 0, 0, 0]))
  const [traits, setTraits] = useState<string[]>([])
  const mettre = (i: number) => (v: number) => setLook((l) => l.map((x, k) => (k === i ? v : x)) as Look)
  const pret = nom.trim() && (!demander || traits.length === 2)
  return (
    <form className="carte nid-createur" onSubmit={(e) => { e.preventDefault(); if (pret) valider(nom.trim(), look, traits) }}>
      <header><Portrait look={look} age={age} taille={96} content={80} />
        <div><h2>{titre}</h2><p className="doux-texte">{texte}</p>
          <button type="button" className="btn doux petit" onClick={() => setLook((l) => auHasard().map((v, i) => (i === 5 ? (age < 18 ? 0 : l[5]) : v)) as Look)}>🎲 Au hasard</button></div>
      </header>
      <label className="nid-nom">Prénom<input value={nom} maxLength={16} onChange={(e) => setNom(e.target.value)} /></label>
      <Pastilles nom="Peau" l={PEAUX} v={look[0]} choisir={mettre(0)} />
      <Mots nom="Coiffure" l={COIFFURES} v={look[1]} choisir={mettre(1)} />
      <Pastilles nom="Cheveux" l={CHEVEUX} v={look[2]} choisir={mettre(2)} />
      {age >= 18 && <Mots nom="Barbe" l={BARBES} v={look[5]} choisir={mettre(5)} />}
      <Mots nom="Lunettes" l={['Sans', 'Avec']} v={look[6]} choisir={mettre(6)} />
      <Mots nom="Tenue" l={['Haut et bas', 'Robe']} v={look[7]} choisir={mettre(7)} />
      <Pastilles nom={look[7] ? 'Robe' : 'Haut'} l={HABITS} v={look[3]} choisir={mettre(3)} />
      {!look[7] && <Pastilles nom="Bas" l={HABITS} v={look[4]} choisir={mettre(4)} />}
      {demander && (
        <fieldset className="nid-traits"><legend>Caractère : deux traits, pour la vie ({traits.length}/2)</legend>
          {TRAITS.map((t) => {
            const on = traits.includes(t.id)
            return (
              <button key={t.id} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => setTraits(on ? traits.filter((x) => x !== t.id) : [...traits.slice(-1), t.id])}>
                <strong>{t.emoji} {t.nom}</strong><small>{t.effet}</small>
              </button>
            )
          })}
        </fieldset>
      )}
      <div className="rang">{fermer && <button type="button" className="btn doux" onClick={fermer}>Annuler</button>}<button className="btn" disabled={!pret}>C’est parti</button></div>
    </form>
  )
}
