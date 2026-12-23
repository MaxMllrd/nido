import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { jouer, useMusique } from '../../noyau/sons'
import type { Role } from '../../noyau/types'
import { ACTIONS, BESOINS, CATEGORIES, COMPETENCES, ENVIE, GESTES, MEUBLE, MEUBLES, niveauDe, NIVEAU_MAX, PISTE, PISTES, PRIX, SOLS, STATUTS, TRAIT, xpPour, type Meuble } from './catalogue'
import { Createur, Portrait } from './Createur'
import { bordProche, couleurHumeur, dateDe, dessinerMeuble, emojiDe, versEcran, type Cible, type Fantome } from './dessin'
import {
  actionsDe, ambiance, enfant, etape, gestesPour, heureDe, horaires, humeur, JOURS, joueur, jourDe, niveauPromo, PRIX_ENFANT, refus, refusEnfant, refusGeste, saisonDe, SAISONS, vaut, vitesse,
  type Act, type Action, type Etat, type Personne, type Souvenir,
} from './logique'
import { L, rectangle, taille, tour, type Cote } from './maison'
import { Scene, type Touche } from './Scene'
import './nid.css'

export type SouvenirDate = Souvenir & { quand?: string }
type Props = {
  etat: Etat; moi: Role; temps: () => number; agir: (a: Action) => void
  /** Prénoms des deux joueurs : le mien, puis celui de l'autre. */
  noms: [string, string]
  autreLa: boolean
  album: () => Promise<SouvenirDate[]>
  /** À faire quand un moment important vient de se passer. */
  garder: () => void
  tete: ReactNode
}
type Onglet = 'moi' | 'carriere' | 'nous' | 'album' | 'chantier'
type Outil = { type: 'main' } | { type: 'meuble'; id: string; t: number } | { type: 'piece' } | { type: 'sol'; v: string } | { type: 'bord'; v: string }

const plumes = (n: number) => `${n.toLocaleString('fr-FR')} 🪶`
const nomAct = (s: Etat, a: Act) => (a.a === 'marcher' ? 'Se déplacer' : a.a === 'sortir' ? 'Partir' : a.v !== undefined ? `${GESTES[a.a].nom} · ${s.gens[a.v]?.nom ?? ''}` : ACTIONS[a.a].nom)
const emojiAct = (a: Act) => (a.a === 'marcher' ? '👣' : a.a === 'sortir' ? '🚪' : a.v !== undefined ? GESTES[a.a].emoji : ACTIONS[a.a].emoji)

export function Vue({ etat: s, moi, temps, agir, noms, autreLa, album, garder, tete }: Props) {
  const [onglet, setOnglet] = useState<Onglet | null>(null)
  const [menu, setMenu] = useState<Touche | null>(null)
  const [outil, setOutil] = useState<Outil>({ type: 'main' })
  const [fantome, setFantome] = useState<Fantome | null>(null)
  const [coin, setCoin] = useState<number | null>(null)
  const [relook, setRelook] = useState(false)
  const [bebe, setBebe] = useState(false)
  const p = s.gens[moi]
  const chantier = onglet === 'chantier'
  const autre = (1 - moi) as Role

  /* ---------- Sons ---------- */
  const avant = useRef(s)
  useEffect(() => {
    const a = avant.current
    avant.current = s
    if (a === s || a.sid !== s.sid) return
    if (s.nalbum > a.nalbum) jouer('gagne')
    else if (s.demande && !a.demande && s.demande.v === moi) jouer('cloche')
    else if (s.objets.length !== a.objets.length || s.maison.n !== a.maison.n || s.maison.o !== a.maison.o) jouer('poser')
    else if (s.argent > a.argent) jouer('bon')
    else if (s.infos.at(-1)?.k !== a.infos.at(-1)?.k && [null, moi as number].includes(s.infos.at(-1)?.q ?? null)) jouer('clic')
  }, [s, moi])
  useMusique('douce')

  /* ---------- Messages : les nouveaux restent 6 s ---------- */
  const [vus, setVus] = useState(s.ninfo)
  useEffect(() => {
    if (vus > s.ninfo) { setVus(s.ninfo); return }
    if (vus === s.ninfo) return
    const i = setTimeout(() => setVus((v) => Math.min(s.ninfo, v + 1)), 6000 / Math.min(3, s.ninfo - vus))
    return () => clearTimeout(i)
  }, [s.ninfo, vus])
  const infos = s.infos.filter((i) => i.k > vus && (i.q === null || i.q === moi)).slice(-3)

  /* ---------- Chantier : le temps s'arrête pour tout le monde ---------- */
  const ouvrir = (o: Onglet | null) => {
    if ((o === 'chantier') !== chantier) {
      agir({ type: 'chantier', oui: o === 'chantier' })
      if (o !== 'chantier') garder()
      setFantome(null); setCoin(null); setOutil({ type: 'main' })
    }
    setMenu(null)
    setOnglet(o)
  }
  useEffect(() => { if (chantier && s.la[moi] && !s.chantier[moi]) agir({ type: 'chantier', oui: true }) }, [chantier, s.chantier, s.la, moi, agir]) // après une reprise
  const prendreOutil = (o: Outil) => { setOutil(o); setCoin(null); setFantome(null) }

  const toucher = (t: Touche) => {
    const c = t.x >= 0 && t.y >= 0 && t.x < L && t.y < L ? Math.floor(t.y) * L + Math.floor(t.x) : null
    if (!chantier) {
      if (menu) { setMenu(null); return }
      if (t.cible?.type === 'gens' && t.cible.i === moi) { ouvrir('moi'); return }
      if (t.cible) setMenu(t)
      else if (c !== null) { agir({ type: 'marcher', c }); jouer('pas') }
      return
    }
    if (fantome?.type === 'meuble') { // on déplace le modèle, il se pose avec ✓
      if (c !== null) setFantome({ ...fantome, c: recentrer(MEUBLE[fantome.id], c, fantome.r) })
      return
    }
    if (outil.type === 'main') {
      const o = t.cible?.type === 'objet' && s.objets.find((x) => x.i === (t.cible as { i: number }).i)
      if (o && o.id !== 'flaque') setFantome({ type: 'meuble', id: o.id, c: o.c, r: o.r, t: o.t, sauf: o.i })
    } else if (outil.type === 'bord') {
      const b = bordProche(t.x, t.y)
      if (b) agir({ type: 'bord', k: b[0] as Cote, i: b[1], v: outil.v })
    } else if (c !== null && (outil.type === 'piece' || outil.type === 'sol')) {
      if (coin === null) { setCoin(c); setFantome({ type: 'zone', a: c, b: c }) } else setFantome({ type: 'zone', a: coin, b: c })
    }
  }
  const recentrer = (m: Meuble, c: number, r: number) => {
    const [l, q] = taille(m, r)
    const x = Math.min(L - l, Math.max(0, (c % L) - Math.floor((l - 1) / 2))), y = Math.min(L - q, Math.max(0, Math.floor(c / L) - Math.floor((q - 1) / 2)))
    return y * L + x
  }
  const tournerModele = () => { if (fantome?.type === 'meuble') setFantome({ ...fantome, r: (fantome.r + 1) % 4, c: recentrer(MEUBLE[fantome.id], fantome.c, (fantome.r + 1) % 4) }) }
  const valider = () => {
    if (fantome?.type === 'zone') {
      if (outil.type === 'piece') agir({ type: 'piece', a: fantome.a, b: fantome.b })
      if (outil.type === 'sol') agir({ type: 'sol', a: fantome.a, b: fantome.b, v: outil.v })
      setFantome(null); setCoin(null)
    } else if (fantome?.type === 'meuble') {
      if (fantome.sauf !== undefined) { agir({ type: 'deplacer', o: fantome.sauf, c: fantome.c, r: fantome.r }); setFantome(null) }
      else agir({ type: 'meubler', id: fantome.id, c: fantome.c, r: fantome.r, t: fantome.t })
    }
  }

  if (!p || relook)
    return (
      <div className="foyer foyer-page">{tete}
        <Createur prenom={p?.nom ?? noms[0]} depart={p?.look} traits={!p} age={p?.age ?? 22} titre={p ? 'Changer de style' : 'Qui es-tu dans le nid ?'}
          texte={p ? 'Le caractère, lui, ne change pas.' : 'Tu emménages dans une petite maison meublée. Ce personnage vivra toute sa vie ici.'}
          valider={(nom, look, traits) => { agir({ type: 'perso', nom, look, traits: p ? p.traits : traits }); setRelook(false); setTimeout(garder, 800) }} fermer={p ? () => setRelook(false) : undefined} />
      </div>
    )

  const d = dateDe(s.minute)
  const v = vitesse(s)
  const demande = s.demande?.v === moi ? s.demande : null
  const prixZone = fantome?.type === 'zone' ? (outil.type === 'piece' ? tour(fantome.a, fantome.b).filter(([k, i]) => s.maison[k][i] === '.').length * PRIX.mur : outil.type === 'sol' && outil.v !== '.' ? rectangle(fantome.a, fantome.b).filter((c) => s.maison.sols[c] !== outil.v).length * PRIX.sol : 0) : 0

  return (
    <div className={`foyer${onglet ? ' ouvert' : ''}`}>
      {tete}
      <div className="nid-scene">
        <Scene etat={s} temps={temps} moi={moi} choisi={menu?.cible ?? null} fantome={fantome} grille={chantier} toucher={toucher} />
        <div className="nid-haut">
          <span className="nid-date"><b>{SAISONS[saisonDe(s.minute)].e} {JOURS[jourDe(s.minute) % 7]} {d.heure}</b><small>An {Math.floor(d.jour / 7) + 1}, jour {(d.jour % 7) + 1}</small></span>
          <span className="nid-vitesse" role="radiogroup" aria-label="Vitesse du temps">
            {['⏸', '▶', '▶▶', '▶▶▶'].map((t, i) => <button key={t} type="button" role="radio" aria-checked={s.voeux[moi] === i} className={`${s.voeux[moi] === i ? 'on' : ''}${v === i ? ' vrai-v' : ''}`} aria-label={['Pause', 'Normale', 'Rapide', 'Très rapide'][i]} onClick={() => agir({ type: 'vitesse', v: i })}>{t}</button>)}
          </span>
          <b className="nid-argent">{plumes(s.argent)}</b>
        </div>
        <div className="nid-infos" aria-live="polite">
          {v !== s.voeux[moi] && !chantier && <p>{s.chantier[autre] && s.la[autre] ? `🏗️ ${noms[1]} aménage la maison : le temps est arrêté.` : `⏱️ ${noms[1]} préfère aller moins vite.`}</p>}
          {!s.courant && <p>🔌 Plus de courant. <button className="lien" onClick={() => agir({ type: 'payer' })}>Payer {plumes(s.facture?.montant ?? 0)}</button></p>}
          {s.courant && s.facture && <p>✉️ Facture de {plumes(s.facture.montant)} <button className="lien" onClick={() => agir({ type: 'payer' })}>Payer</button></p>}
          {infos.map((i) => <p key={i.k}>{i.x}</p>)}
        </div>
        {menu && <MenuActions s={s} moi={moi} t={menu} noms={noms} agir={(a) => { agir(a); setMenu(null); jouer('clic') }} fermer={() => setMenu(null)} />}
        {demande && (
          <div className="nid-demande carte" role="alertdialog" aria-label="Une demande">
            <p>{demande.a === 'enfant' ? <>🐣 <b>{s.gens[demande.de]!.nom}</b> aimerait accueillir <b>{demande.nom}</b>, 5 ans, dans la famille.</> : <>{GESTES[demande.a].emoji} <b>{s.gens[demande.de]!.nom}</b> : {GESTES[demande.a].nom.toLowerCase()} ?</>}</p>
            <div className="rang"><button className="btn" onClick={() => agir({ type: 'repondre', oui: true })}>Oui</button><button className="btn doux" onClick={() => agir({ type: 'repondre', oui: false })}>Pas maintenant</button></div>
          </div>
        )}
      </div>

      {!chantier && <Bandeau s={s} p={p} moi={moi} agir={agir} ouvrir={() => ouvrir(onglet === 'moi' ? null : 'moi')} />}
      <nav className="nid-onglets">
        {([['moi', '🙂', 'Moi'], ['carriere', '💼', 'Métier'], ['nous', '💞', 'Nous'], ['album', '📔', 'Album'], ['chantier', '🛋️', 'Maison']] as [Onglet, string, string][]).map(([id, e, n]) => (
          <button key={id} type="button" className={onglet === id ? 'on' : ''} aria-pressed={onglet === id} onClick={() => ouvrir(onglet === id ? null : id)}><span aria-hidden="true">{e}</span>{n}</button>
        ))}
      </nav>
      {onglet && (
        <section className={`nid-panneau p-${onglet}`}>
          {onglet === 'moi' && <Moi s={s} p={p} moi={moi} agir={agir} relook={() => setRelook(true)} />}
          {onglet === 'carriere' && <Carriere s={s} p={p} moi={moi} agir={agir} />}
          {onglet === 'nous' && (bebe
            ? <Createur prenom="" traits={false} age={5} titre="Accueillir un enfant" texte={`L’enfant a 5 ans, grandit avec vous et quitte le nid à 18 ans. ${PRIX_ENFANT} plumes pour l’installer.`} valider={(nom, look) => { agir({ type: 'enfant', nom, look }); setBebe(false) }} fermer={() => setBebe(false)} />
            : <Nous s={s} moi={moi} noms={noms} autreLa={autreLa} accueillir={() => setBebe(true)} />)}
          {onglet === 'album' && <Album s={s} lire={album} vu={p.vu} />}
          {chantier && fantome && (fantome.type === 'zone' || fantome.type === 'meuble') && (
            <div className="nid-pose">
              {fantome.type === 'meuble' && <button className="btn doux petit" onClick={tournerModele}>⟳ Tourner</button>}
              {fantome.type === 'meuble' && fantome.sauf !== undefined && <button className="btn doux petit" onClick={() => { agir({ type: 'vendre', o: fantome.sauf! }); setFantome(null) }}>Vendre {plumes(Math.round(vaut(fantome.id) * 0.7))}</button>}
              <button className="btn petit" onClick={valider}>✓ {fantome.type === 'meuble' ? (fantome.sauf !== undefined ? 'Placer' : `Acheter ${plumes(vaut(fantome.id))}`) : prixZone ? plumes(prixZone) : 'Valider'}</button>
              <button className="btn doux petit" aria-label="Annuler" onClick={() => { setFantome(null); setCoin(null) }}>✕</button>
            </div>
          )}
          {onglet === 'chantier' && <Chantier s={s} outil={outil} prendre={prendreOutil} choisir={(m, t) => { prendreOutil({ type: 'meuble', id: m.id, t }); setFantome({ type: 'meuble', id: m.id, c: recentrer(m, 11 * L + 8, 0), r: 0, t }) }} choisi={fantome?.type === 'meuble' && fantome.sauf === undefined ? fantome : null} />}
        </section>
      )}
    </div>
  )
}

/* ---------- Menu d'un meuble ou d'une personne ---------- */
function MenuActions({ s, moi, t, noms, agir, fermer }: { s: Etat; moi: Role; t: Touche; noms: [string, string]; agir: (a: Action) => void; fermer: () => void }) {
  const cible = t.cible as Cible
  const occupe = !!s.gens[moi]!.act && s.gens[moi]!.act!.a !== 'marcher'
  const o = cible.type === 'objet' ? s.objets.find((x) => x.i === cible.i) : undefined
  const q = cible.type === 'gens' ? s.gens[cible.i] : undefined
  if (!o && !q) return null
  const l = o
    ? actionsDe(s, o).map((a) => ({ a, d: ACTIONS[a], non: refus(s, moi, a, o), act: { type: 'faire', a, o: o.i } as Action }))
    : gestesPour(s, moi, cible.i).map((a) => ({ a, d: GESTES[a], non: refusGeste(s, moi, a, cible.i), act: { type: 'faire', a, v: cible.i } as Action }))
  return (
    <div className="nid-menu carte" role="menu" style={{ '--px': `${t.px}px`, '--py': `${t.py}px` } as React.CSSProperties}>
      <header><strong>{o ? `${MEUBLE[o.id].emoji} ${MEUBLE[o.id].nom}` : q!.nom}</strong><button type="button" className="lien" aria-label="Fermer" onClick={fermer}>✕</button></header>
      {q && <small>{etape(q.age)}, {q.age} ans{joueur(cible.i) && !s.la[cible.i as Role] ? `. ${noms[1]} n’est pas là : ${q.nom} vit sa vie.` : ''}</small>}
      {o?.plat && <small>Un plat, {o.plat.parts} part{o.plat.parts > 1 ? 's' : ''}</small>}
      {o?.pousse !== undefined && <small>Pousse : {Math.round(o.pousse)} %</small>}
      {!l.length && <small>Joli, tout simplement.</small>}
      {l.map(({ a, d, non, act }) => (
        <button key={a} type="button" role="menuitem" disabled={!!non} onClick={() => agir(act)}>
          <span aria-hidden="true">{d.emoji}</span><span>{d.nom}{non && <small>{non}</small>}</span>{'cout' in d && d.cout ? <small>{d.cout} 🪶</small> : null}
        </button>
      ))}
      {occupe && l.length > 0 && <small>S’ajoute à la suite de ce que tu fais.</small>}
    </div>
  )
}

const Jauge = ({ v, c }: { v: number; c: string }) => <i className="jauge"><i style={{ width: `${v}%`, background: c }} /></i>

/** Toujours visible : soi, ses besoins, et ce qui est en train. */
function Bandeau({ s, p, moi, agir, ouvrir }: { s: Etat; p: Personne; moi: Role; agir: (a: Action) => void; ouvrir: () => void }) {
  const h = humeur(s, moi)
  const l: [Act, number][] = [...(p.act ? [[p.act, -1] as [Act, number]] : []), ...p.file.map((a, i) => [a, i] as [Act, number])]
  return (
    <div className="nid-bandeau">
      <button type="button" className="nid-visage" style={{ '--h': couleurHumeur(h) } as React.CSSProperties} onClick={ouvrir} aria-label={`${p.nom}, humeur ${h} sur 100`}><Portrait look={p.look} age={p.age} taille={50} content={h} /></button>
      <div className="nid-besoins">{BESOINS.map((b, i) => <span key={b.nom} title={`${b.nom} : ${Math.round(p.b[i])} %`} aria-label={`${b.nom} ${Math.round(p.b[i])} %`}><em aria-hidden="true">{b.emoji}</em><Jauge v={p.b[i]} c={couleurHumeur(p.b[i])} /></span>)}</div>
      <div className="nid-file">
        {p.ou === 'ailleurs' ? <span className="vide">{p.metier ? PISTE[p.metier.p].emoji : '🚪'} Au travail jusqu’à {Math.round(heureDe(p.retour ?? s.minute))} h</span>
          : !l.length ? <span className="vide">Touche un meuble, quelqu’un ou le sol.</span>
            : l.map(([a, i]) => <button key={`${i}${a.a}`} type="button" className={i < 0 ? 'en-cours' : ''} disabled={a.a === 'sortir'} title={`${nomAct(s, a)} : toucher pour annuler`} onClick={() => agir({ type: 'annuler', i })}><span>{emojiAct(a)}</span>{i < 0 && <small>{nomAct(s, a)}</small>} ✕</button>)}
      </div>
    </div>
  )
}

function Moi({ s, p, moi, agir, relook }: { s: Etat; p: Personne; moi: Role; agir: (a: Action) => void; relook: () => void }) {
  const h = humeur(s, moi)
  const deco = Math.round(ambiance(s)) - 2
  const effets = [...p.bonus.map((b) => ({ n: b.n, v: b.v })), ...(deco ? [{ n: deco > 0 ? 'Jolie maison' : 'Maison un peu vide', v: deco }] : [])]
  return (
    <>
      <header className="nid-tete"><h2>{p.nom}</h2><small>{etape(p.age)}, {p.age} ans. {p.traits.map((t) => `${TRAIT[t].emoji} ${TRAIT[t].nom}`).join(', ')}</small><button className="btn doux petit" onClick={relook}>Changer de style</button></header>
      <h3>Humeur <b style={{ color: couleurHumeur(h) }}>{h}</b></h3>
      {effets.length > 0 && <p className="nid-puces">{effets.map((e) => <span key={e.n} className={e.v < 0 ? 'mal' : ''}>{e.n} {e.v > 0 ? '+' : ''}{e.v}</span>)}</p>}
      <div className="nid-grille">{BESOINS.map((b, i) => <div key={b.nom}><span>{b.emoji} {b.nom}</span><Jauge v={p.b[i]} c={couleurHumeur(p.b[i])} /></div>)}</div>
      <h3>Mes envies</h3>
      <ul className="nid-liste">{p.envies.map((e) => <li key={e}><span>✨ {ENVIE[e].texte}</span><small>+{ENVIE[e].gain} 🪶</small></li>)}{!p.envies.length && <li><small>De nouvelles envies viendront demain.</small></li>}</ul>
      <h3>Compétences</h3>
      <div className="nid-grille">{COMPETENCES.map((c, i) => { const n = niveauDe(p.xp[i]); return <div key={c.nom}><span>{c.emoji} {c.nom} <b>{n}</b></span><Jauge v={n >= NIVEAU_MAX ? 100 : ((p.xp[i] - xpPour(n)) / (xpPour(n + 1) - xpPour(n))) * 100} c="var(--a-accent, #6d5efc)" /></div> })}</div>
      <label className="nid-auto"><input type="checkbox" checked={p.auto} onChange={(e) => agir({ type: 'auto', oui: e.target.checked })} /> Se débrouille quand un besoin devient urgent</label>
    </>
  )
}

function Carriere({ s, p, moi, agir }: { s: Etat; p: Personne; moi: Role; agir: (a: Action) => void }) {
  const [changer, setChanger] = useState(false)
  const m = p.metier
  const piste = m && PISTE[m.p]
  const hor = horaires(s, moi)
  if (m && piste && !changer) {
    const max = m.n >= piste.postes.length - 1
    const il = niveauPromo(m.n)
    return (
      <>
        <header className="nid-tete"><h2>{piste.emoji} {piste.postes[m.n][0]}</h2><small>{piste.nom}, {piste.debut} h à {piste.fin} h du lundi au vendredi, {piste.postes[m.n][1]} 🪶 par jour</small></header>
        <h3>Performance</h3><Jauge v={m.perf} c={couleurHumeur(m.perf)} />
        <p className="doux-texte">{max ? 'Le sommet du métier !' : `Prochain poste : ${piste.postes[m.n + 1][0]}. Il faut 100 de performance et ${COMPETENCES[piste.comp].nom} niveau ${il} (tu es au niveau ${niveauDe(p.xp[piste.comp])}).`} Partir de bonne humeur aide beaucoup.</p>
        <div className="rang"><button className="btn doux petit" disabled={!hor || p.ou !== 'maison'} onClick={() => agir({ type: 'conge' })}>Rester à la maison aujourd’hui</button><button className="btn doux petit" onClick={() => setChanger(true)}>Changer de métier</button>
          {p.age >= 60 && <button className="btn petit" onClick={() => agir({ type: 'metier', p: 'retraite' })}>🏖️ Prendre ma retraite</button>}</div>
      </>
    )
  }
  return (
    <>
      <header className="nid-tete"><h2>Choisir un métier</h2><small>{p.pension ? `Tu touches ${p.pension} plumes de retraite par jour ouvré. ` : ''}On commence en bas de l’échelle, du lundi au vendredi.</small>{m && <button className="btn doux petit" onClick={() => setChanger(false)}>Garder le mien</button>}</header>
      <ul className="nid-metiers">{PISTES.map((x) => (
        <li key={x.id}><button type="button" disabled={p.ou !== 'maison' || m?.p === x.id} onClick={() => { agir({ type: 'metier', p: x.id }); setChanger(false) }}>
          <span aria-hidden="true">{x.emoji}</span><strong>{x.nom}</strong><small>{x.debut} h à {x.fin} h, {x.postes[0][1]} 🪶 pour commencer</small><small>{COMPETENCES[x.comp].emoji} {COMPETENCES[x.comp].nom} pour monter</small></button></li>
      ))}</ul>
    </>
  )
}

function Nous({ s, moi, noms, autreLa, accueillir }: { s: Etat; moi: Role; noms: [string, string]; autreLa: boolean; accueillir: () => void }) {
  const lui = s.gens[1 - moi]
  const non = refusEnfant(s)
  return (
    <>
      <header className="nid-tete"><h2>{lui ? STATUTS[s.rel.st] : 'La famille'}</h2>{!lui && <small>{autreLa ? `${noms[1]} est en train de créer son personnage.` : `${noms[1]} créera son personnage en arrivant. En attendant, la maison est à toi.`}</small>}</header>
      {lui && <div className="nid-grille"><div><span>🤝 Complicité <b>{Math.round(s.rel.ami)}</b></span><Jauge v={s.rel.ami} c="#4a9cc9" /></div><div><span>💗 Tendresse <b>{Math.round(s.rel.amour)}</b></span><Jauge v={s.rel.amour} c="#e2638f" /></div></div>}
      <ul className="nid-liste">
        {s.gens.map((g, i) => g && (
          <li key={i}><Portrait look={g.look} age={g.age} taille={44} content={humeur(s, i)} />
            <span><strong>{g.nom}</strong> <small>{etape(g.age)}, {g.age} ans</small><small>{g.ou === 'ailleurs' ? (enfant(g) ? 'À l’école' : 'Au travail') : `${emojiDe(s, i) ?? '🏡'} ${g.act ? nomAct(s, g.act) : 'À la maison'}`}{g.metier && !enfant(g) ? `, ${PISTE[g.metier.p].postes[g.metier.n][0].toLowerCase()}` : ''}{g.lien ? `, lien avec toi ${Math.round(g.lien[moi])}` : ''}</small></span></li>
        ))}
      </ul>
      {s.partis.length > 0 && <p className="doux-texte">🕊️ Partis vivre leur vie : {s.partis.join(', ')}. Ils écrivent chaque semaine.</p>}
      <h3>Agrandir la famille</h3>
      <p className="doux-texte">{non ?? 'Vous êtes prêts à accueillir un enfant.'}</p>
      <button className="btn doux petit" disabled={!!non} onClick={accueillir}>🐣 Accueillir un enfant</button>
      <p className="doux-texte">Une semaine dans le nid compte pour un an. Le temps ne passe que quand l’un de vous joue ; si l’autre n’est pas là, son personnage se débrouille seul.</p>
    </>
  )
}

function Album({ s, lire, vu }: { s: Etat; lire: () => Promise<SouvenirDate[]>; vu?: number }) {
  const [serveur, setServeur] = useState<SouvenirDate[]>([])
  const [erreur, setErreur] = useState(false)
  useEffect(() => {
    let la = true
    lire().then((l) => la && setServeur(l), () => la && setErreur(true))
    return () => { la = false }
  }, [lire, s.nalbum])
  // Les derniers viennent du jeu en cours, le reste de l'album rangé sur le serveur.
  const tous = useMemo(() => [...new Map<number, SouvenirDate>([...s.album.map((a) => [a.k, a] as const), ...serveur.map((a) => [a.k, a] as const)]).values()].sort((a, b) => b.k - a.k), [s.album, serveur])
  const nouveaux = vu !== undefined ? tous.filter((a) => a.k > vu).length : 0
  return (
    <>
      <header className="nid-tete"><h2>Album de votre vie</h2><small>{tous.length} souvenir{tous.length > 1 ? 's' : ''}{nouveaux ? `, dont ${nouveaux} depuis ta dernière visite` : ''}</small></header>
      {erreur && <p className="doux-texte">Les souvenirs plus anciens n’ont pas pu être lus pour l’instant.</p>}
      <ol className="nid-album">{tous.map((a) => (
        <li key={a.k} className={vu !== undefined && a.k > vu ? 'neuf' : ''}><span aria-hidden="true">{a.e}</span><p>{a.x}<small>An {Math.floor(jourDe(a.m) / 7) + 1}, {SAISONS[saisonDe(a.m)].nom.toLowerCase()}{a.quand ? `. Joué le ${new Date(a.quand).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}</small></p></li>
      ))}</ol>
    </>
  )
}

/* ---------- Construire et meubler ---------- */
function Vignette({ m, t }: { m: Meuble; t: number }) {
  const r = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = r.current?.getContext('2d')
    if (!c) return
    const haut = Math.max(...m.boites.map((b) => b[2] + b[5]))
    const l = (m.l + m.p) * 32, h = (m.l + m.p) * 16 + haut * 36
    const z = Math.min(1.5, 118 / l, 82 / h)
    const [cx, cy] = versEcran(m.l / 2, m.p / 2, haut / 2)
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, 128, 92)
    c.setTransform(z, 0, 0, z, 64 - cx * z, 46 - cy * z)
    dessinerMeuble(c, { i: 0, id: m.id, c: 0, r: 0, t, pousse: 100 })
  }, [m, t])
  return <canvas ref={r} width={128} height={92} aria-hidden="true" />
}
function Chantier({ s, outil, prendre, choisir, choisi }: { s: Etat; outil: Outil; prendre: (o: Outil) => void; choisir: (m: Meuble, t: number) => void; choisi: { id: string; t?: number } | null }) {
  const [cat, setCat] = useState('Confort')
  const m = choisi && MEUBLE[choisi.id]
  const bouton = (o: Outil, e: string, nom: string, prix?: number) => {
    const on = JSON.stringify(o) === JSON.stringify(outil)
    return <button key={nom} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => prendre(o)}><span aria-hidden="true">{e}</span>{nom}{prix ? <small>{prix} 🪶</small> : null}</button>
  }
  const aide = m ? 'Touche la maison pour choisir la place, puis achète.' : { main: 'Touche un meuble pour le déplacer, le tourner ou le vendre.', piece: 'Touche deux coins opposés, puis valide.', sol: 'Touche deux coins opposés, puis valide.', bord: 'Touche le bord d’une case.', meuble: '' }[outil.type]
  return (
    <>
      <div className="nid-cats" role="tablist">
        {['Murs et sols', ...CATEGORIES].map((c) => <button key={c} type="button" role="tab" aria-selected={cat === c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{c}</button>)}
      </div>
      <p className="nid-aide">{aide}{m?.teintes && <span className="nid-teintes">{m.teintes.map((c, i) => <button key={c} type="button" className={`pastille${(choisi!.t ?? 0) === i ? ' on' : ''}`} style={{ background: c }} aria-label={`Couleur ${i + 1}`} onClick={() => choisir(m, i)} />)}</span>}</p>
      {cat === 'Murs et sols' ? (
        <div className="nid-outils">
          {bouton({ type: 'main' }, '✋', 'Déplacer')}{bouton({ type: 'piece' }, '⬜', 'Pièce', PRIX.mur)}{bouton({ type: 'bord', v: '#' }, '🧱', 'Mur', PRIX.mur)}{bouton({ type: 'bord', v: 'P' }, '🚪', 'Porte', PRIX.porte)}{bouton({ type: 'bord', v: 'F' }, '🪟', 'Fenêtre', PRIX.fenetre)}{bouton({ type: 'bord', v: '.' }, '🔨', 'Abattre')}
          {Object.entries(SOLS).map(([v, x]) => { const on = outil.type === 'sol' && outil.v === v; return <button key={v} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => prendre({ type: 'sol', v })}><i style={{ background: `repeating-conic-gradient(${x.c} 0 25%, ${x.d} 0 50%) 0 0 / 14px 14px` }} />{x.nom}{v !== '.' && <small>{PRIX.sol} 🪶</small>}</button> })}
        </div>
      ) : (
        <div className="nid-boutique">
          {MEUBLES.filter((x) => x.cat === cat).map((x) => (
            <button key={x.id} type="button" className={choisi?.id === x.id ? 'on' : ''} disabled={s.argent < x.prix} onClick={() => choisir(x, 0)}><Vignette m={x} t={choisi?.id === x.id ? (choisi.t ?? 0) : 0} /><strong>{x.nom}</strong><small>{plumes(x.prix)}{x.deco && x.deco > 0 ? `, ambiance +${x.deco}` : ''}</small></button>
          ))}
        </div>
      )}
    </>
  )
}
