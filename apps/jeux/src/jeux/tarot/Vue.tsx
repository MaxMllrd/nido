import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { jouer as son, useMusique } from '../../noyau/sons'
import { CarteTarot, Dos, IconeSigne } from './Carte'
import { Choix } from './Choix'
import { EXCUSE, estBout, famille, nomCarte, valeur, type Carte } from './cartes'
import { FORCES } from './ordi'
import { campDe, pointsCamps, type Action, type Vue } from './partie'
import type { Siege as Joueur } from './personnages'
import { CARTES_CHIEN, CARTES_MAIN, CONTRATS, MULTIPLES, POIGNEES, SEUILS, appelables, ecartables, maitre, taillePoignee } from './regles'
import { DELAIS, VITESSES, lenteurChien, type Delai, type Table, type VueTable } from './table'
import './tarot.css'

/** Place d'un siège sur la table, en % du tapis, et d'où vient sa carte. Le premier est moi, puis on tourne vers la droite. */
const PLACES: Record<number, [number, number][]> = {
  3: [[50, 100], [92, 34], [8, 34]],
  4: [[50, 100], [93, 39], [31, 10], [7, 39]],
  5: [[50, 100], [93, 45], [69, 10], [31, 10], [7, 45]],
}
/** Position des cartes du pli, en cqh depuis le centre, avec une légère inclinaison. */
const POSES: Record<number, [number, number, number][]> = {
  3: [[0, 9, 0], [15, -5, 5], [-15, -5, -5]],
  4: [[0, 11, 0], [16, 1, 4], [0, -9, 2], [-16, 1, -4]],
  5: [[0, 11, 0], [18, 4, 5], [10, -9, 3], [-10, -9, -3], [-18, 4, -5]],
}
const css = (o: Record<string, string | number>) => o as CSSProperties
export const points = (demis: number) => `${Math.floor(demis / 2)}${demis % 2 ? ',5' : ''}`
/** Le roi appelé (ou la dame, etc.) en petit : « R ♥ ». */
const Appelee = ({ c }: { c: Carte }) => <span className={`ta-appelee${famille(c) % 2 ? ' rouge' : ''}`} role="img" aria-label={`Carte appelée : ${nomCarte(c)}`}>{'VCDR'[(c % 14) - 10]}<IconeSigne f={famille(c)} /></span>
const PORTRAITS = import.meta.glob<string>('./portraits/*.webp', { eager: true, import: 'default', query: '?url' })
const Visage = ({ s }: { s: Joueur }) => (s.photo ? <img className="ta-visage" src={PORTRAITS[`./portraits/${s.photo}.webp`]} alt="" draggable={false} /> : <span className="ta-visage">{s.avatar || s.nom.charAt(0).toUpperCase()}</span>)
const signe = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')

export function VueTarot({ table, quitter, vitesse, setVitesse, delai, setDelai, reglages }: {
  table: Table; quitter: () => void; vitesse: number; setVitesse: (v: number) => void; delai: Delai; setDelai: (d: Delai) => void; /** Boutons de son. */ reglages: ReactNode
}) {
  const t = useSyncExternalStore(table.abonner, table.lire)
  const v = t.jeu
  // La page derrière ne doit pas défiler sous le doigt.
  useEffect(() => { document.body.classList.add('ta-plein'); return () => document.body.classList.remove('ta-plein') }, [])
  useMusique(v.phase !== 'fin' ? 'douce' : null)
  useSons(v)
  const [panneau, setPanneau] = useState<'menu' | 'scores' | 'pli' | 'chien' | null>(null)
  // Mon temps ne court pas pendant que je règle ou relis quelque chose, ni téléphone verrouillé.
  useEffect(() => {
    const voir = () => table.suspendre(panneau !== null || document.hidden)
    voir()
    document.addEventListener('visibilitychange', voir)
    return () => document.removeEventListener('visibilitychange', voir)
  }, [table, panneau])
  const nom = (j: number) => (j === t.moi ? 'Toi' : t.sieges[j].nom)
  const place = (j: number) => (j - t.moi + v.n) % v.n
  const k = VITESSES[vitesse].k
  return (
    <div className="ta-scene" style={css({ '--k': k })}>
      <div className="ta-tapis" />
      <header className="ta-haut">
        <button className="ta-rond" onClick={quitter} aria-label="Quitter la table">‹</button>
        <button className="ta-rond" onClick={() => setPanneau('menu')} aria-label="Réglages">⚙︎</button>
        <button className="ta-puce" onClick={() => setPanneau('scores')}>Donne {v.donne}{v.total > 0 && ` / ${v.total}`} · <b>{signe(v.scores[t.moi])}</b></button>
        <span className="ta-pousse" />
        <Contrat v={v} nom={nom} ouvrir={() => setPanneau('scores')} />
      </header>

      <div className="ta-aire">
        {t.sieges.map((_, j) => j !== t.moi && <Siege key={j} t={t} v={v} j={j} pos={PLACES[v.n][place(j)]} />)}
        <Pli v={v} place={place} />
        <Centre v={v} t={t} nom={nom} place={place} table={table} k={lenteurChien(k)} />
        <Revelation v={v} nom={nom} />
        <Secours s={t.secours} />
      </div>
      <Main key={v.donne} v={v} table={table} conseil={t.conseil} limite={t.limite} ouvrir={setPanneau} />

      {v.phase === 'compte' && <Comptes v={v} t={t} nom={nom} pret={() => table.agir({ type: 'pret' })} />}
      {v.phase === 'fin' && <Fin v={v} sieges={t.sieges} nom={nom} rejouer={table.rejouer} quitter={quitter} />}
      {panneau && (
        <div className="ta-voile" onClick={() => setPanneau(null)}>
          <div className={`ta-carton${panneau === 'menu' ? ' menu' : ''}`} role="dialog" aria-modal="true" onClick={(x) => x.stopPropagation()}>
            <button className="ta-fermer" onClick={() => setPanneau(null)} aria-label="Fermer">×</button>
            {panneau === 'scores' && <><h2>Scores</h2>{v.phase === 'jeu' && <Camps v={v} nom={nom} />}<Scores v={v} nom={nom} /></>}
            {panneau === 'pli' && <><h2>Dernier pli, {v.plis.at(-1)?.g === t.moi ? 'pour toi' : `pour ${nom(v.plis.at(-1)?.g ?? 0)}`}</h2><div className="ta-rangee">{v.plis.at(-1)?.cartes.map((p) => <figure key={p.c}><CarteTarot c={p.c} /><figcaption>{nom(p.j)}</figcaption></figure>)}</div></>}
            {panneau === 'chien' && <><h2>Le chien</h2><div className="ta-rangee">{v.chien.map((c) => <figure key={c}><CarteTarot c={c} /></figure>)}</div></>}
            {panneau === 'menu' && <>
              <h2>Réglages</h2>
              <Choix titre="Adversaires" note="Leur force" options={FORCES.map((x, i) => ({ id: i, nom: x.nom, emoji: x.emoji, note: x.note }))} valeur={t.reglages.force} changer={(force) => table.regler({ force })} />
              <Choix titre="Temps pour jouer" note="Une minute pour l’écart" options={DELAIS.map((d) => ({ id: d.id, nom: d.nom, note: d.court }))} valeur={delai} changer={setDelai} />
              <Choix titre="Vitesse" note="Des animations" options={VITESSES.map((x, i) => ({ id: i, nom: x.nom }))} valeur={vitesse} changer={setVitesse} />
              <div className="ta-reglage"><p className="ta-reglage-titre"><strong>Son</strong></p><div className="ta-choix">{reglages}</div></div>
            </>}
          </div>
        </div>
      )}
    </div>
  )
}

/* ---------- Autour de la table ---------- */
function Contrat({ v, nom, ouvrir }: { v: Vue; nom: (j: number) => string; ouvrir: () => void }) {
  if (v.preneur === null || v.phase === 'encheres' || v.phase === 'passee') return null
  const p = v.phase === 'jeu' ? pointsCamps(v) : null
  return (
    <button className="ta-puce ta-contrat" onClick={ouvrir}>
      <span><b>{CONTRATS[v.contrat].replace(' le chien', '')}</b> · {nom(v.preneur)}{v.chelem && ' · chelem annoncé'}</span>
      {p && <span className="ta-camps" aria-label="Points de chaque camp"><i className="attaque">{p.surs ? 'Attaque' : 'Preneur'} <b>{points(p.attaque)}</b></i><i className="defense">{p.surs ? 'Défense' : 'Autres'} <b>{points(p.reste)}</b></i></span>}
    </button>
  )
}

/** Le détail des points de la donne en cours. */
function Camps({ v, nom }: { v: Vue; nom: (j: number) => string }) {
  const p = pointsCamps(v)
  const equipe = (c: 'attaque' | 'defense') => v.scores.map((_, j) => j).filter((j) => campDe(v, j) === c).map(nom).join(', ')
  const moi = v.moi === v.preneur
  return (
    <div className="ta-equipes">
      <section className="attaque"><small>{p.surs ? 'Attaque' : 'Preneur'}</small><strong>{points(p.attaque)}</strong><span>{p.surs ? equipe('attaque') : nom(v.preneur!)}</span></section>
      <section className="defense"><small>{p.surs ? 'Défense' : 'Autres joueurs'}</small><strong>{points(p.reste)}</strong><span>{p.surs ? equipe('defense') : 'Le partenaire est encore secret'}</span></section>
      <p>{p.bouts ? `${p.bouts} bout${p.bouts > 1 ? 's' : ''} ramassé${p.bouts > 1 ? 's' : ''}` : 'Aucun bout ramassé'} : il faut {SEUILS[p.bouts]} points à l’attaque.{!moi && v.contrat <= 2 && ' L’écart n’est pas compté.'}{v.contrat > 2 && ' Le chien n’est pas compté.'}</p>
    </div>
  )
}

function Siege({ t, v, j, pos }: { t: VueTable; v: Vue; j: number; pos: [number, number] }) {
  const s = t.sieges[j]
  const plis = v.plis.filter((p) => p.g === j).length
  const enchere = v.phase === 'encheres' || v.phase === 'passee' ? v.encheres[j] : null
  const poignee = v.poignees.find((p) => p.j === j)
  const camp = campDe(v, j)
  return (
    <div className={`ta-siege${v.tour === j ? ' joue' : ''}${camp ? ` ${camp}` : ''}`} style={css({ '--x': `${pos[0]}%`, '--y': `${pos[1]}%` })}>
      <div className="ta-eventail" aria-hidden="true">{Array.from({ length: Math.min(6, Math.ceil(v.tailles[j] / 4)) }, (_, i, l = Math.min(6, Math.ceil(v.tailles[j] / 4))) => <i key={i} style={{ transform: `rotate(${(i - (l - 1) / 2) * 11}deg)` }}><Dos /></i>)}</div>
      <span className="ta-avatar"><Visage s={s} />{v.donneur === j && <em title="Donneur">D</em>}{v.preneur === j && v.appelee !== null && <Appelee c={v.appelee} />}</span>
      <span className="ta-nom">{s.nom}<small>{camp && `${v.preneur === j ? 'Preneur' : camp === 'attaque' ? 'Partenaire' : 'Défense'} · `}{v.phase === 'jeu' ? `${plis} pli${plis > 1 ? 's' : ''}` : signe(v.scores[j])}</small></span>
      {enchere !== null && <span className={`ta-bulle${enchere ? ' prend' : ''}`}>{CONTRATS[enchere].replace(' le chien', '')}</span>}
      {poignee && v.plis.length < 2 && <span className="ta-bulle prend">{['', 'Poignée', 'Double poignée', 'Triple poignée'][poignee.taille]}</span>}
    </div>
  )
}

function Pli({ v, place }: { v: Vue; place: (j: number) => number }) {
  const plein = v.pli.length === v.n
  const g = plein ? place(maitre(v.pli).j) : 0
  const fort = v.pli.length > 1 ? maitre(v.pli).c : -1
  return (
    <div className="ta-pli" aria-live="polite">
      {v.pli.map(({ j, c }) => {
        const p = place(j)
        const [x, y, r] = POSES[v.n][p]
        const [sx, sy] = PLACES[v.n][p]
        const [gx, gy] = PLACES[v.n][g]
        return (
          <div key={c} className={`ta-pose${plein ? ' part' : ''}${c === fort ? ' fort' : ''}`} style={css({ '--px': `${x}cqh`, '--py': `${y}cqh`, '--r': `${r}deg`, '--sx': `${(sx - 50) * 0.9}cqw`, '--sy': `${(sy - 44) * 0.62}cqh`, '--gx': `${(gx - 50) * 0.9}cqw`, '--gy': `${(gy - 44) * 0.62}cqh` })}>
            <CarteTarot c={c} />
          </div>
        )
      })}
    </div>
  )
}

/** Le temps qui reste : une barre au-dessus de ma main, et les secondes. */
function Temps({ fin, duree }: { fin: number; duree: number }) {
  const [s, setS] = useState(() => Math.ceil((fin - Date.now()) / 1000))
  useEffect(() => { const i = setInterval(() => setS(Math.max(0, Math.ceil((fin - Date.now()) / 1000))), 200); return () => clearInterval(i) }, [fin])
  useEffect(() => { if (s > 0 && s <= 5) son('clic') }, [s])
  return <div className={`ta-temps${s <= 10 ? ' presse' : ''}`} role="timer" aria-label={`${s} secondes pour jouer`}><i style={{ animationDuration: `${duree}ms` }} /><b>{s}</b></div>
}

/** Dit qu'une carte (ou une annonce) est partie à ma place. */
function Secours({ s }: { s: VueTable['secours'] }) {
  const vu = useRef(s?.n ?? 0)
  const [dit, setDit] = useState<string | null>(null)
  useEffect(() => {
    if (!s || s.n === vu.current) return
    vu.current = s.n
    setDit(s.par === 'ordi' ? 'Temps écoulé : l’ordinateur a joué pour toi' : 'Temps écoulé : choix au hasard')
    const i = setTimeout(() => setDit(null), 3200)
    return () => clearTimeout(i)
  }, [s])
  return dit && <p key={vu.current} className="ta-revele temps" role="status">{dit}</p>
}

/** À cinq : annonce le partenaire au moment où la carte appelée tombe. */
function Revelation({ v, nom }: { v: Vue; nom: (j: number) => string }) {
  const [dit, setDit] = useState<string | null>(null)
  const avant = useRef(v.devoile)
  useEffect(() => {
    const nouveau = v.devoile && !avant.current && v.phase === 'jeu' && v.preneur !== null
    avant.current = v.devoile
    if (!v.devoile) setDit(null)
    if (!nouveau) return
    const [a, p] = [nom(v.preneur!), v.partenaire === null ? null : nom(v.partenaire)]
    setDit(p ? (p === 'Toi' ? `Tu joues avec ${a} !` : a === 'Toi' ? `${p} joue avec toi !` : `${p} joue avec ${a} !`) : a === 'Toi' ? 'Tu joues seul contre tous !' : `${a} joue sans partenaire !`)
    son('plaque')
  }, [v, nom])
  useEffect(() => { if (!dit) return; const i = setTimeout(() => setDit(null), 3200); return () => clearTimeout(i) }, [dit])
  return dit && <p className="ta-revele" role="status">{dit}</p>
}

/** Ce qui se passe au milieu : enchères, chien, appel, écart, attente. */
function Centre({ v, t, nom, place, table, k }: { v: Vue; t: VueTable; k: number; nom: (j: number) => string; place: (j: number) => number; table: Table }) {
  const [demande, setDemande] = useState(false)
  const aMoi = v.tour === v.moi
  const dit = t.conseil?.type === 'encherir' ? t.conseil.e : null
  if (v.phase === 'encheres')
    return (
      <div className="ta-centre bas">
        {aMoi ? (
          <div className="ta-encheres" role="group" aria-label="Ton annonce">
            <button className={`passe${dit === 0 ? ' dit' : ''}`} onClick={() => table.agir({ type: 'encherir', e: 0 })}>Passe</button>
            {[1, 2, 3, 4].map((x) => <button key={x} className={dit === x ? 'dit' : ''} disabled={x <= v.contrat} onClick={() => table.agir({ type: 'encherir', e: x })}>{CONTRATS[x].replace(' le chien', '')}<small>{['', 'mise × 1', 'mise × 2', 'chien caché, × 4', 'chien adverse, × 6'][x]}</small></button>)}
            <button className="conseil" disabled={demande} aria-label="Conseil" onClick={() => { setDemande(true); void table.conseiller().finally(() => setDemande(false)) }}>{demande ? '…' : '💡'}<small>conseil</small></button>
          </div>
        ) : <p className="ta-info">{nom(v.tour)} réfléchit…</p>}
        {v.encheres[v.moi] !== null && <p className="ta-moi">Tu as dit : {CONTRATS[v.encheres[v.moi]!].toLowerCase()}</p>}
      </div>
    )
  if (v.phase === 'passee') return <div className="ta-centre"><p className="ta-info">Tout le monde passe : on redistribue.</p></div>
  if (v.phase === 'appel')
    return (
      <div className="ta-centre bas">
        {aMoi && <div className="ta-rangee appel">{appelables(v.main).map((c) => <button key={c} onClick={() => table.agir({ type: 'appeler', c })} aria-label={`Appeler ${nomCarte(c)}`}><CarteTarot c={c} />{v.main.includes(c) && <small>à toi</small>}</button>)}</div>}
        <p className="ta-info petit">{aMoi ? 'Appelle une carte : celui qui l’a joue avec toi, en secret.' : `${nom(v.tour)} appelle un roi…`}</p>
      </div>
    )
  if (v.phase === 'chien') {
    const [gx, gy] = PLACES[v.n][place(v.preneur!)]
    const noms = t.sieges.map((_, j) => j).filter((j) => j !== v.preneur).map((j) => (j === v.moi ? 'toi' : nom(j)))
    const contre = `${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}`
    return (
      <div className="ta-centre bas">
        <div className="ta-rangee ta-chien" style={css({ '--k': k, '--gx': `${(gx - 50) * 0.9}cqw`, '--gy': `${(gy - 44) * 0.62}cqh` })}>{v.chien.map((c, i) => <span key={c} className="ta-tourne" style={css({ '--i': i })}><i><CarteTarot c={c} /></i><i><Dos /></i></span>)}</div>
        <p className="ta-info petit">Le chien, pour {v.preneur === v.moi ? 'toi' : nom(v.preneur!)}{v.n < 5 && `, ${v.preneur === v.moi ? 'contre' : 'qui joue contre'} ${contre}`}</p>
      </div>
    )
  }
  if (v.phase === 'ecart' && !aMoi) return <div className="ta-centre"><p className="ta-info">{nom(v.tour)} {v.contrat > 2 ? 'se prépare' : 'fait son écart'}…</p></div>
  if (v.phase === 'jeu' && !v.pli.length && !v.plis.length && v.tour >= 0)
    return <div className="ta-centre"><p className="ta-info">{aMoi ? 'À toi d’entamer.' : `${nom(v.tour)} entame.`}{v.ecart.some((c) => c >= 56) && t.moi !== v.preneur && ` Atout écarté : ${v.ecart.filter((c) => c >= 56).map((c) => c - 55).join(', ')}.`}</p></div>
  return null
}

/* ---------- Ma main ---------- */
function Main({ v, table, conseil, limite, ouvrir }: { v: Vue; table: Table; conseil: Action | null; limite: VueTable['limite']; ouvrir: (p: 'pli' | 'chien') => void }) {
  const [levee, setLevee] = useState<Carte | null>(null)
  const [choix, setChoix] = useState<Carte[]>([])
  const [chelem, setChelem] = useState(false)
  const [montre, setMontre] = useState(false)
  const [demande, setDemande] = useState(false)
  const [refus, setRefus] = useState<Carte | null>(null)
  const zone = useRef<HTMLDivElement>(null)
  const doigt = useRef<{ id: number; c: Carte } | null>(null)
  const aMoi = v.tour === v.moi
  const ecart = v.phase === 'ecart' && aMoi && v.contrat <= 2
  const jeu = v.phase === 'jeu' && aMoi
  const possible = useMemo(() => {
    if (jeu) return new Set(v.ok)
    if (!ecart) return null
    const x = ecartables(v.main, v.chien.length, v.appelee)
    return new Set([...x.libres, ...x.atouts])
  }, [jeu, ecart, v.ok, v.main, v.chien.length, v.appelee])
  const x = ecart ? ecartables(v.main, v.chien.length, v.appelee) : null
  const atoutsChoisis = choix.filter((c) => c >= 56).length
  const complet = !!x && choix.length === v.chien.length && atoutsChoisis === x.atoutsRequis
  const taille = v.phase === 'jeu' && !v.plis.length && !v.pli.some((p) => p.j === v.moi) ? taillePoignee(v.main, v.n) : 0
  useEffect(() => { if (!jeu) setLevee(null) }, [jeu])
  useEffect(() => { if (!conseil) return; setDemande(false); if (conseil.type === 'jouer') setLevee(conseil.c); else if (conseil.type === 'ecarter') setChoix(conseil.cartes) }, [conseil])
  useEffect(() => { setDemande(false) }, [v.phase, v.tour, v.plis.length])
  useEffect(() => { if (refus === null) return; const i = setTimeout(() => setRefus(null), 350); return () => clearTimeout(i) }, [refus])

  const poser = useCallback((c: Carte) => { if (v.ok.includes(c)) { setLevee(null); table.agir({ type: 'jouer', c, poignee: montre }) } else setRefus(c) }, [v.ok, table, montre])
  // Dernière carte : elle se joue toute seule.
  useEffect(() => { if (!jeu || v.main.length !== 1) return; const i = setTimeout(() => poser(v.main[0]), 700); return () => clearTimeout(i) }, [jeu, v.main, poser])
  const basculer = (c: Carte) => {
    if (!possible?.has(c)) return setRefus(c)
    if (choix.includes(c)) setChoix(choix.filter((y) => y !== c))
    else if (choix.length < v.chien.length && (c < 56 || atoutsChoisis < x!.atoutsRequis)) { setChoix([...choix, c]); son('clic') } else setRefus(c)
  }
  const sous = (e: PointerEvent): Carte | null => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-c]')
    return el && zone.current?.contains(el) ? Number(el.dataset.c) : null
  }
  /* Un toucher ou un clic joue la carte. Doigt posé, la carte se lève ; glisser le long de la main en change avant de lâcher. */
  const bas = (e: PointerEvent) => {
    const c = sous(e)
    if (c === null || e.button || !(jeu || ecart)) return
    doigt.current = { id: e.pointerId, c }
    if (jeu) setLevee(c)
  }
  const glisse = (e: PointerEvent) => {
    const d = doigt.current
    if (!d || d.id !== e.pointerId || !jeu) return
    const c = sous(e)
    if (c !== null && c !== d.c) { d.c = c; setLevee(c) }
  }
  const haut = (e: PointerEvent) => {
    const d = doigt.current
    doigt.current = null
    if (!d || d.id !== e.pointerId) return
    if (jeu) { setLevee(null); poser(d.c) } else if (ecart && sous(e) === d.c) basculer(d.c)
  }
  const n = v.main.length
  const camp = campDe(v, v.moi)
  const preneur = v.preneur !== null ? table.lire().sieges[v.preneur].nom : ''
  return (
    <div className="ta-bas">
      {limite && <Temps key={limite.fin} {...limite} />}
      <div className="ta-actions">
        {ecart && <><span className="ta-info petit">{x!.atoutsRequis ? `Écarte ${v.chien.length} cartes, dont ${x!.atoutsRequis} atout${x!.atoutsRequis > 1 ? 's' : ''}` : `Écarte ${v.chien.length} cartes, sans roi ni atout`} ({choix.length} / {v.chien.length})</span>
          <button className="ta-btn" disabled={!complet} onClick={() => table.agir({ type: 'ecarter', cartes: choix, chelem })}>Valider</button></>}
        {v.phase === 'ecart' && aMoi && !ecart && <button className="ta-btn" onClick={() => table.agir({ type: 'ecarter', cartes: [], chelem })}>Commencer</button>}
        {v.phase === 'ecart' && aMoi && <button className={`ta-btn doux${chelem ? ' on' : ''}`} aria-pressed={chelem} onClick={() => setChelem(!chelem)}>{chelem ? '✓ ' : ''}Annoncer le chelem</button>}
        {taille > 0 && <button className={`ta-btn doux${montre ? ' on' : ''}`} aria-pressed={montre} onClick={() => setMontre(!montre)}>{montre ? '✓ ' : ''}{['', 'Montrer ma poignée', 'Montrer ma double poignée', 'Montrer ma triple poignée'][taille]}</button>}
        {(jeu || ecart) && <button className="ta-btn doux" disabled={demande} onClick={() => { setDemande(true); void table.conseiller() }}>{demande ? '…' : '💡 Conseil'}</button>}
        {v.phase === 'jeu' && v.plis.length > 0 && <button className="ta-btn doux" onClick={() => ouvrir('pli')}>Dernier pli</button>}
        {v.phase === 'jeu' && v.chien.length > 0 && <button className="ta-btn doux" onClick={() => ouvrir('chien')}>Chien</button>}
        {jeu && v.pli.length > 0 && <span className="ta-info petit">À toi de jouer</span>}
        {camp && v.phase !== 'chien' && !ecart && <b className={`ta-role ${camp}`}>{v.preneur === v.moi ? 'Tu prends' : camp === 'attaque' ? `Avec ${preneur}` : `Contre ${preneur}`}{v.preneur === v.moi && v.appelee !== null && <Appelee c={v.appelee} />}</b>}
      </div>
      <div ref={zone} className={`ta-main${aMoi && (jeu || ecart) ? ' active' : ''}`} style={css({ '--n': Math.max(n, 9), '--t': CARTES_MAIN[v.n] + (v.preneur === v.moi && v.contrat <= 2 ? CARTES_CHIEN[v.n] : 0) })}
        onPointerDown={bas} onPointerMove={glisse} onPointerUp={haut} onPointerCancel={() => { doigt.current = null; setLevee(null) }}>
        {v.main.map((c, i) => (
          <button key={c} type="button" data-c={c} aria-label={nomCarte(c)} aria-pressed={ecart ? choix.includes(c) : undefined}
            className={`ta-carte${levee === c || choix.includes(c) ? ' levee' : ''}${possible && !possible.has(c) ? ' non' : ''}${refus === c ? ' refus' : ''}`}
            style={css({ '--i': i - (n - 1) / 2, '--d': i })}
            onClick={(e) => { if (e.detail === 0) { if (ecart) basculer(c); else if (jeu) poser(c) } }}>
            <CarteTarot c={c} />
          </button>
        ))}
      </div>
    </div>
  )
}

/* ---------- Comptes ---------- */
function Comptes({ v, t, nom, pret }: { v: Vue; t: VueTable; nom: (j: number) => string; pret: () => void }) {
  const c = v.comptes.at(-1)!
  const moi = c.gains[t.moi]
  const [vu, setVu] = useState(false)
  const attend = v.prets.includes(t.moi)
  const lignes: [string, string][] = [
    [`${points(c.demis)} points avec ${c.bouts} bout${c.bouts > 1 ? 's' : ''}`, `il en fallait ${SEUILS[c.bouts]}`],
    ['Contrat', `${c.reussi ? '+' : '−'} (25 + ${c.ecart})${c.petit ? ` ${c.petit > 0 ? '+' : '−'} 10 de Petit au bout` : ''}, × ${MULTIPLES[c.contrat]}`],
    ...(c.poignee ? [['Poignée', signe(c.poignee)] as [string, string]] : []),
    ...(c.chelem ? [['Chelem', signe(c.chelem)] as [string, string]] : []),
  ]
  return (
    <div className="ta-voile">
      <div className="ta-carton" role="dialog" aria-modal="true" aria-label="Comptes de la donne">
        <h2 className={c.reussi ? 'ok' : 'non'}>{c.preneur === t.moi ? 'Tu' : nom(c.preneur)} {c.preneur === t.moi ? (c.reussi ? 'réussis' : 'chutes') : c.reussi ? 'réussit' : 'chute'} : {CONTRATS[c.contrat].toLowerCase()}{c.partenaire !== null && <small> avec {c.partenaire === t.moi ? 'toi' : nom(c.partenaire)}</small>}</h2>
        {vu ? <div className="ta-rangee mini">{(c.contrat > 2 ? v.chien : v.ecart).map((x) => <CarteTarot key={x} c={x} />)}<small>{c.contrat > 2 ? 'Le chien' : 'L’écart'}</small></div> : <dl>{lignes.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>}
        <ul className="ta-gains">{c.gains.map((g, j) => <li key={j} className={g > 0 ? 'plus' : g < 0 ? 'moins' : ''}><Visage s={t.sieges[j]} /><span>{nom(j)}</span><b>{signe(g)}</b><small>{signe(v.scores[j])}</small></li>)}</ul>
        <div className="ta-choix">
          <button className="ta-btn doux" onClick={() => setVu(!vu)}>{vu ? 'Voir les comptes' : c.contrat > 2 ? 'Voir le chien' : 'Voir l’écart'}</button>
          <button className="ta-btn" autoFocus disabled={attend} onClick={pret}>{v.total && v.donne >= v.total ? 'Résultat final' : 'Donne suivante'}</button>
        </div>
        <span className="cache-visuel" role="status">{moi >= 0 ? `Tu gagnes ${moi}` : `Tu perds ${-moi}`}</span>
      </div>
    </div>
  )
}

function Scores({ v, nom }: { v: Vue; nom: (j: number) => string }) {
  return (
    <div className="ta-tableau"><table>
      <thead><tr><th>Donne</th>{v.scores.map((_, j) => <th key={j}>{nom(j)}</th>)}</tr></thead>
      <tbody>{v.comptes.map((c, i) => <tr key={i}><td>{CONTRATS[c.contrat].replace(' le chien', '')} · {nom(c.preneur)}</td>{c.gains.map((g, j) => <td key={j}>{signe(g)}</td>)}</tr>)}</tbody>
      <tfoot><tr><th>Total</th>{v.scores.map((s, j) => <th key={j}>{signe(s)}</th>)}</tr></tfoot>
    </table></div>
  )
}

function Fin({ v, sieges, nom, rejouer, quitter }: { v: Vue; sieges: Joueur[]; nom: (j: number) => string; rejouer: () => void; quitter: () => void }) {
  const ordre = v.scores.map((s, j) => ({ s, j })).sort((a, b) => b.s - a.s)
  return (
    <div className="ta-voile">
      <div className="ta-carton" role="dialog" aria-modal="true">
        <h2>{ordre[0].j === v.moi ? 'Tu gagnes la partie, bravo !' : `${nom(ordre[0].j)} gagne la partie`}</h2>
        <ol className="ta-podium">{ordre.map(({ s, j }, i) => <li key={j} className={j === v.moi ? 'moi' : ''}><span>{['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`}</span><Visage s={sieges[j]} /><span>{nom(j)}</span><b>{signe(s)}</b></li>)}</ol>
        <div className="ta-choix"><button className="ta-btn doux" onClick={quitter}>Quitter</button><button className="ta-btn" onClick={rejouer}>Rejouer</button></div>
      </div>
    </div>
  )
}

/** Sons d'après ce qui change sur la table. */
function useSons(v: Vue) {
  const avant = useRef<Vue | null>(null)
  useEffect(() => {
    const a = avant.current
    avant.current = v
    if (!a || a === v) return
    const camp = (j: number) => j === v.preneur || j === v.partenaire
    if (v.donne !== a.donne || v.phase === 'encheres' && a.phase === 'passee') son('depart')
    else if (v.phase === 'compte' && a.phase !== 'compte') son(v.comptes.at(-1)!.gains[v.moi] > 0 ? 'gagne' : 'perdu')
    else if (v.phase === 'fin' && a.phase !== 'fin') son(v.scores[v.moi] === Math.max(...v.scores) ? 'gagne' : 'depart')
    else if (v.pli.length > a.pli.length) son(v.pli.at(-1)!.c === EXCUSE || estBout(v.pli.at(-1)!.c) ? 'pelote' : 'poser')
    else if (v.plis.length > a.plis.length) { const p = v.plis.at(-1)!; if (camp(p.g) === camp(v.moi) && p.cartes.reduce((s, x) => s + valeur(x.c), 0) >= 12) son('bon') }
    else if (v.phase === 'encheres' && v.contrat > a.contrat) son('plaque')
    else if (v.phase === 'chien' && a.phase !== 'chien') son('cloche')
  }, [v])
}

/** Rappel des règles, selon le nombre de joueurs. */
export function regles(n: 3 | 4 | 5): string[] {
  const [s, d, t] = POIGNEES[n]
  return [
    n === 3 ? '24 cartes chacun, 6 au chien. Le preneur joue seul contre deux.' : n === 4 ? '18 cartes chacun, 6 au chien. Le preneur joue seul contre trois.' : '15 cartes chacun, 3 au chien. Le preneur appelle un roi : celui qui l’a devient son partenaire secret.',
    'Points à faire : 56 sans bout, 51 avec un, 41 avec deux, 36 avec trois. Les bouts sont le 1, le 21 d’atout et l’Excuse.',
    'On fournit la couleur demandée, sinon on coupe, en montant à l’atout si l’on peut.',
    `Poignée : ${s}, ${d} ou ${t} atouts, pour 20, 30 ou 40 points.`,
    ...(n === 5 ? ['Au premier pli, on n’entame pas dans la couleur du roi appelé, sauf avec ce roi.'] : []),
  ]
}
