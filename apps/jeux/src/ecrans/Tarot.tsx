import { useEffect, useRef, useState } from 'react'
import { Choix } from '../jeux/tarot/Choix'
import { FORCES } from '../jeux/tarot/ordi'
import { DUREES } from '../jeux/tarot/partie'
import { penser } from '../jeux/tarot/penseur'
import { DELAIS, nouveauMonde, Table, VITESSES, type Delai, type Monde, type Reglages } from '../jeux/tarot/table'
import { regles, VueTarot } from '../jeux/tarot/Vue'
import { BoutonMusique, BoutonSon } from './BoutonsSon'

/** Tarot contre l'ordinateur, à 3, 4 ou 5. La partie et les réglages sont gardés sur l'appareil. */
const CLE = 'nido.jeux.tarot'
type Garde = { reglages: Reglages; vitesse: number; delai: Delai; monde: Monde | null }
const DEPART: Garde = { reglages: { n: 4, total: 5, force: 1 }, vitesse: 1, delai: 'ordi', monde: null }
function lire(): Garde {
  try {
    const g = JSON.parse(localStorage.getItem(CLE) ?? 'null') as Garde | null
    if (!g || ![3, 4, 5].includes(g.reglages?.n) || !FORCES[g.reglages.force]) return DEPART
    const m = g.monde
    return { ...DEPART, ...g, monde: m?.jeu?.mains?.length === m?.reglages?.n && m?.jeu.phase !== 'fin' ? m : null }
  } catch {
    return DEPART
  }
}
const JOUEURS = [
  { n: 3, titre: '3 joueurs', note: 'Seul contre deux' },
  { n: 4, titre: '4 joueurs', note: 'Le grand classique' },
  { n: 5, titre: '5 joueurs', note: 'Partenaire secret' },
] as const

export function Tarot({ nom, avatar, quitter }: { nom: string; avatar?: string; quitter: () => void }) {
  const [garde, setGarde] = useState(lire)
  const [table, setTable] = useState<Table | null>(null)
  const courant = useRef(garde)
  courant.current = garde
  const ranger = (c: Partial<Garde>) => {
    courant.current = { ...courant.current, ...c }
    setGarde(courant.current)
    try { localStorage.setItem(CLE, JSON.stringify(courant.current)) } catch { /* stockage plein ou interdit : on joue quand même */ }
  }
  useEffect(() => () => table?.detruire(), [table])
  const ouvrir = (monde: Monde) => {
    ranger({ monde })
    const t = new Table({ monde, moi: { nom, avatar: avatar ?? '' }, penser, sauver: (m) => ranger({ monde: m }), vitesse: () => [1.5, 1, 0.45][courant.current.vitesse] ?? 1, delai: () => courant.current.delai })
    if (import.meta.env.DEV) (window as unknown as { __tarot: Table }).__tarot = t // pour les tests automatiques en local
    setTable(t)
  }
  const { reglages: r, monde } = garde
  const regler = (c: Partial<Reglages>) => ranger({ reglages: { ...r, ...c } })

  if (table)
    return <VueTarot table={table} vitesse={garde.vitesse} setVitesse={(vitesse) => ranger({ vitesse })} delai={garde.delai} setDelai={(delai) => { ranger({ delai }); table.relancer() }} quitter={() => { setTable(null); if (table.lire().jeu.phase === 'fin') ranger({ monde: null }) }} reglages={<><BoutonSon /><BoutonMusique /></>} />
  return (
    <main className="salon">
      <header className="salon-tete">
        <button className="btn doux petit" onClick={quitter}>‹ Jeux</button>
        <strong className="salon-jeu">🃏 Tarot</strong>
        <span className="pousse" /><BoutonSon />
      </header>
      {monde && (
        <section className="carte tarot-reprise">
          <p><strong>Ta partie t’attend</strong><small>{monde.reglages.n} joueurs, donne {monde.jeu.donne}{monde.reglages.total > 0 && ` sur ${monde.reglages.total}`}, {FORCES[monde.reglages.force].nom}</small></p>
          <button className="btn" onClick={() => ouvrir(monde)}>Continuer</button>
        </section>
      )}
      <section className="carte regles tarot-choix">
        <p className="ta-reglage-titre"><strong>Combien de joueurs ?</strong></p>
        <div className="tarot-joueurs" role="radiogroup" aria-label="Nombre de joueurs">
          {JOUEURS.map((j) => (
            <button key={j.n} role="radio" aria-checked={r.n === j.n} className={r.n === j.n ? 'on' : ''} onClick={() => regler({ n: j.n })}>
              <svg viewBox="0 0 60 44" aria-hidden="true"><ellipse cx="30" cy="22" rx="17" ry="11" />{Array.from({ length: j.n }, (_, i) => { const a = Math.PI / 2 - (i * 2 * Math.PI) / j.n; return <circle key={i} className={i ? '' : 'moi'} cx={30 + 24 * Math.cos(a)} cy={22 + 17 * Math.sin(a)} r="4.6" /> })}</svg>
              <strong>{j.titre}</strong><small>{j.note}</small>
            </button>
          ))}
        </div>
        <Choix titre="Difficulté" options={FORCES.map((f, i) => ({ id: i, nom: f.nom, emoji: f.emoji, note: f.note }))} valeur={r.force} changer={(force) => regler({ force })} />
        <Choix titre="Durée de la partie" options={DUREES.map((d) => ({ id: d, nom: d ? `${d} donnes` : 'Sans fin' }))} valeur={r.total} changer={(total) => regler({ total })} />
        <Choix titre="Temps pour jouer" note={DELAIS.find((d) => d.id === garde.delai)?.note} options={DELAIS.map((d) => ({ id: d.id, nom: d.nom, note: d.court }))} valeur={garde.delai} changer={(delai) => ranger({ delai })} />
        <Choix titre="Vitesse des animations" options={VITESSES.map((v, i) => ({ id: i, nom: v.nom }))} valeur={garde.vitesse} changer={(vitesse) => ranger({ vitesse })} />
        <p className="aide tarot-tourne">📱 La table est en paysage : tourne ton téléphone.</p>
        <details><summary>Les règles à {r.n}</summary><ul className="liste-regles">{regles(r.n).map((x) => <li key={x}>{x}</li>)}</ul></details>
        <p className="aide">Cartes : jeu de tarot B.-P. Grimaud, 1898. Source <a href="https://gallica.bnf.fr/ark:/12148/btv1b10510159t" target="_blank" rel="noreferrer">gallica.bnf.fr</a> / BnF. Tes adversaires sont inventés : leurs portraits ont été créés par une IA.</p>
      </section>
      <div className="tarot-lancer">
        <button className={`btn grand${monde ? ' doux' : ''}`} onClick={() => ouvrir(nouveauMonde(r, nom))}>{monde ? 'Nouvelle partie' : 'Jouer'}</button>
      </div>
    </main>
  )
}
