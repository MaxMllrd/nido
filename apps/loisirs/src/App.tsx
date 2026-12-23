import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { kit } from './lib/nido'
import { Carte, type Repere, type TraceCarte } from './composants/Carte'
import { Generateur, court, type Visee } from './composants/Generateur'
import { MesBalades } from './composants/MesBalades'
import { Decouvrir } from './composants/Decouvrir'
import type { Lieu } from './lib/geocodage'
import type { Proposition } from './lib/boucle'
import { surveiller, type Surveillance } from './lib/serveur'
import { listerBalades, viderVieilleCorbeille, type BaladeEnregistree } from './lib/balades'
import { CATEGORIES_BALADE, CATEGORIES_LOISIRS, interroger, requeteLeLong, type LieuOsm } from './lib/decouvrir'
import type { Point } from './lib/geo'
import { memeLieu, MAX_ARRETS, depuisOsm, type Arret } from './lib/arrets'
import { emojiArret } from './composants/Arrets'

type Onglet = 'balade' | 'mes' | 'decouvrir'

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [, forceRender] = useState(0)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    const stop = kit()?.onChange(() => forceRender((n) => n + 1))
    return () => { data.subscription.unsubscribe(); stop?.() }
  }, [])

  if (session === undefined) return <p className="attente">Chargement…</p>
  if (session === null) {
    kit()?.login()
    return <p className="attente">Connexion via Nido…</p>
  }
  return <Loisirs moi={session.user.id} />
}

function Loisirs({ moi }: { moi: string }) {
  const [onglet, setOnglet] = useState<Onglet>('balade')
  // Générateur
  const [mode, setMode] = useState<'boucle' | 'trajet'>('boucle')
  const [depart, setDepart] = useState<Lieu | null>(null)
  const [arrivee, setArrivee] = useState<Lieu | null>(null)
  const [etapes, setEtapes] = useState<Lieu[]>([])
  const [visee, setVisee] = useState<Visee>(null)
  const [propositions, setPropositions] = useState<Proposition[]>([])
  const [choisie, setChoisie] = useState(0)
  // Balades enregistrées
  const [balades, setBalades] = useState<BaladeEnregistree[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [erreurChargement, setErreurChargement] = useState('')
  // Lieux (découverte, ou arrêts le long d'une balade)
  const [lieux, setLieux] = useState<LieuOsm[]>([])
  const [arretsDe, setArretsDe] = useState<string | null>(null)
  const [infoArrets, setInfoArrets] = useState('')
  // Arrêts choisis : ceux de la proposition affichée, et ceux de la balade ouverte dans « Mes balades ».
  const [arretsBalade, setArretsBalade] = useState<Arret[]>([])
  const [arretsMes, setArretsMes] = useState<Arret[]>([])
  const [baladeEnregistree, setBaladeEnregistree] = useState(false)
  // Carte
  const [cadrage, setCadrage] = useState(0)
  const [centre, setCentre] = useState<[number, number] | null>(null)
  const [rayon, setRayon] = useState(10000)
  const [focus, setFocus] = useState<{ lon: number; lat: number; n: number } | null>(null)
  const recadrer = () => setCadrage((n) => n + 1)

  const recharger = useCallback(async () => {
    try { setBalades(await listerBalades()); setErreurChargement('') } catch (e) { setErreurChargement((e as Error).message) }
  }, [])
  // Le serveur a raison : la liste est relue au retour sur l'appli, toutes les 3 min (appli visible) et après chaque changement.
  useEffect(() => {
    let s: Surveillance | undefined
    let fini = false
    void viderVieilleCorbeille().finally(() => {
      if (!fini) s = surveiller(recharger, { sujets: ['loisirs.balades'] })
    })
    return () => { fini = true; s?.arreter() }
  }, [recharger])

  function changerOnglet(o: Onglet) {
    setOnglet(o); setVisee(null)
    if (o !== 'decouvrir' || arretsDe) { setLieux([]); setArretsDe(null); setInfoArrets('') }
    recadrer()
  }

  function clicCarte(lon: number, lat: number) {
    if (onglet !== 'balade' || !visee) return
    const l: Lieu = { nom: `Point ${lat.toFixed(4)}, ${lon.toFixed(4)}`, lon, lat }
    if (visee === 'depart') { setDepart(l); setVisee(null) }
    else if (visee === 'arrivee') { setArrivee(l); setVisee(null) }
    else if (etapes.length < 20) setEtapes([...etapes, l])
    setPropositions([])
  }

  async function chercherArrets(id: string, trace: Point[]) {
    setArretsDe(id); setLieux([]); setInfoArrets('Recherche des arrêts le long de la route…')
    try {
      const r = await interroger(requeteLeLong(CATEGORIES_BALADE, trace), CATEGORIES_BALADE)
      setLieux(r.slice(0, 300))
      const n = (c: string) => r.filter((x) => x.categorie === c).length
      setInfoArrets(r.length
        ? CATEGORIES_BALADE.map((c) => `${c.emoji} ${n(c.id)}`).join('  ·  ') + ' à moins de 800 m de la route'
        : 'Aucun arrêt trouvé à moins de 800 m de la route.')
    } catch (e) { setInfoArrets((e as Error).message) }
  }

  // Ce que montre la carte selon l'onglet.
  const { traces, reperes } = useMemo(() => {
    const traces: TraceCarte[] = []
    const reperes: Repere[] = []
    if (onglet === 'balade') {
      propositions.forEach((p, i) => traces.push({ id: `p${i}`, trace: p.trace, actif: i === choisie }))
      if (depart) reperes.push({ id: 'depart', genre: 'depart', lon: depart.lon, lat: depart.lat, texte: depart.nom })
      if (mode === 'trajet') {
        etapes.forEach((e, i) => reperes.push({ id: `e${i}`, genre: 'etape', lon: e.lon, lat: e.lat, texte: `Étape ${i + 1}` }))
        if (arrivee) reperes.push({ id: 'arrivee', genre: 'arrivee', lon: arrivee.lon, lat: arrivee.lat, texte: arrivee.nom })
      }
    } else if (onglet === 'mes') {
      const montrees = active ? balades.filter((b) => b.id === active) : balades.slice(0, 30)
      montrees.forEach((b) => traces.push({ id: b.id, trace: b.trace, actif: b.id === active }))
    }
    const arrets = onglet === 'balade' ? (propositions.length ? arretsBalade : []) : onglet === 'mes' && active ? arretsMes : []
    arrets.forEach((a, i) => reperes.push({ id: `arret-${i}`, genre: 'arret', lon: a.lon, lat: a.lat, texte: a.nom, emoji: emojiArret(a.categorie) }))
    const cats = arretsDe ? CATEGORIES_BALADE : CATEGORIES_LOISIRS
    for (const l of lieux) {
      if (arretsDe && arrets.some((a) => a.osm_id === l.id)) continue
      reperes.push({ id: l.id, genre: 'lieu', lon: l.lon, lat: l.lat, texte: l.nom, emoji: cats.find((c) => c.id === l.categorie)?.emoji })
    }
    return { traces, reperes }
  }, [onglet, propositions, choisie, depart, arrivee, etapes, mode, balades, active, lieux, arretsDe, arretsBalade, arretsMes])

  // Arrêts modifiables là où on est : proposition pas encore enregistrée, ou balade à moi ouverte.
  const baladeOuverte = balades.find((b) => b.id === active)
  const arretsModifiables: [Arret[], (a: Arret[]) => void] | null =
    onglet === 'balade' && propositions.length && !baladeEnregistree ? [arretsBalade, setArretsBalade]
      : onglet === 'mes' && baladeOuverte && baladeOuverte.user_id === moi ? [arretsMes, setArretsMes] : null

  /** Toucher une icône d'arrêt sur la carte : l'ajoute à la balade, ou la retire si elle y est déjà. */
  function toucherRepere(id: string) {
    const arret = id.startsWith('arret-') ? (onglet === 'balade' ? arretsBalade : arretsMes)[Number(id.slice(6))] : undefined
    const lieu = lieux.find((x) => x.id === id)
    const p = arret ?? lieu
    if (p) setFocus({ lon: p.lon, lat: p.lat, n: Date.now() })
    if (!arretsDe || !arretsModifiables) return
    const [liste, changer] = arretsModifiables
    if (arret) changer(liste.filter((x) => !memeLieu(x, arret)))
    else if (lieu && liste.length < MAX_ARRETS) changer([...liste, depuisOsm(lieu)])
  }

  return (
    <div className="appli">
      <aside className="panneau">
        <header>
          <h1>Nido Loisirs</h1>
          <nav className="onglets" role="tablist">
            <button role="tab" aria-selected={onglet === 'balade'} onClick={() => changerOnglet('balade')}>🏍️ Balade moto</button>
            <button role="tab" aria-selected={onglet === 'mes'} onClick={() => changerOnglet('mes')}>⭐ Mes balades</button>
            <button role="tab" aria-selected={onglet === 'decouvrir'} onClick={() => changerOnglet('decouvrir')}>🧭 Découvrir</button>
          </nav>
        </header>
        {onglet === 'balade' && (
          <Generateur
            depart={depart} setDepart={(l) => { setDepart(l); setPropositions([]); if (l) recadrer() }}
            arrivee={arrivee} setArrivee={(l) => { setArrivee(l); setPropositions([]); if (l) recadrer() }}
            etapes={etapes} setEtapes={(e) => { setEtapes(e); setPropositions([]) }}
            mode={mode} setMode={(m) => { setMode(m); setPropositions([]); setVisee(null) }}
            visee={visee} setVisee={setVisee}
            propositions={propositions} setPropositions={(p) => { setPropositions(p); setLieux([]); setArretsDe(null); setInfoArrets(''); setArretsBalade([]); setBaladeEnregistree(false); if (p.length) recadrer() }}
            choisie={choisie} setChoisie={(i) => { if (i !== choisie) { setArretsBalade([]); setBaladeEnregistree(false) } setChoisie(i); setLieux([]); setArretsDe(null); setInfoArrets('') }}
            remplacer={(i, prop) => setPropositions((ps) => ps.map((x, j) => (j === i ? prop : x)))}
            arrets={arretsBalade} setArrets={setArretsBalade}
            trouves={arretsDe === `p${choisie}` ? lieux : []} infoArrets={arretsDe === `p${choisie}` ? infoArrets : ''}
            onVoir={(l) => setFocus({ lon: l.lon, lat: l.lat, n: Date.now() })}
            onEnregistree={() => { setBaladeEnregistree(true); void recharger() }}
            onArrets={(p) => void chercherArrets(`p${choisie}`, p.trace)}
          />
        )}
        {onglet === 'mes' && (
          <MesBalades balades={balades} moi={moi} active={active}
            setActive={(id) => { setActive(id); setLieux([]); setArretsDe(null); setInfoArrets(''); setArretsMes(balades.find((b) => b.id === id)?.arrets ?? []); recadrer() }}
            recharger={recharger} erreurChargement={erreurChargement}
            arrets={arretsMes} setArrets={setArretsMes}
            trouves={active && arretsDe === active ? lieux : []} infoArrets={active && arretsDe === active ? infoArrets : ''}
            onVoir={(l) => setFocus({ lon: l.lon, lat: l.lat, n: Date.now() })}
            onArrets={(b) => void chercherArrets(b.id, b.trace)} />
        )}
        {onglet === 'decouvrir' && (
          <Decouvrir centre={centre} rayonCarte={rayon} lieux={arretsDe ? [] : lieux} setLieux={(l) => { setArretsDe(null); setLieux(l) }}
            onVoir={(l) => setFocus({ lon: l.lon, lat: l.lat, n: Date.now() })}
            onY_aller={(l) => {
              setArrivee({ nom: l.nom, lon: l.lon, lat: l.lat }); setMode('trajet'); setPropositions([])
              setOnglet('balade'); setLieux([])
            }} />
        )}
      </aside>
      <main className={`zone-carte ${visee ? 'visee' : ''}`}>
        <Carte traces={traces} reperes={reperes} cadrage={cadrage} onClic={clicCarte}
          onTrace={(id) => {
            if (onglet === 'balade' && id.startsWith('p')) setChoisie(Number(id.slice(1)))
            else if (onglet === 'mes') setActive(id)
          }}
          onBouge={(c, r) => { setCentre(c); setRayon(r) }} focus={focus}
          onRepere={toucherRepere} />
        {infoArrets && <div className="info-arrets" role="status">{infoArrets}{arretsDe && arretsModifiables && lieux.length > 0 ? ' · touche une icône pour l’ajouter' : ''}</div>}
        {visee && <div className="bandeau-visee">👆 Clique sur la carte pour placer {visee === 'depart' ? 'le départ' : visee === 'arrivee' ? 'l’arrivée' : 'une étape'}</div>}
        {onglet === 'balade' && depart && !propositions.length && mode === 'trajet' && arrivee && (
          <div className="bandeau-visee discret-bas">{court(depart.nom)} → {court(arrivee.nom)} : clique sur « Générer »</div>
        )}
      </main>
    </div>
  )
}
