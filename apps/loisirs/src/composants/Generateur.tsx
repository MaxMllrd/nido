import { useRef, useState } from 'react'
import type { Lieu } from '../lib/geocodage'
import { genererBoucles, type Direction, type Proposition } from '../lib/boucle'
import { calculer, messageIle, noteBalade, REGLAGES_DEFAUT, variantesTrajet, type Reglages, type Routes } from '../lib/routage'
import { enregistrer, type BaladeEnregistree } from '../lib/balades'
import { ChampLieu } from './ChampLieu'
import { Etoiles, Stats } from './Stats'
import { EnvoyerGps } from './EnvoyerGps'
import { formatDistance } from '../lib/geo'
import { pointsAvecArrets, type Arret } from '../lib/arrets'
import { garderDansCarnet } from '../lib/lieux'
import type { LieuOsm } from '../lib/decouvrir'
import { Arrets } from './Arrets'

export type Visee = 'depart' | 'arrivee' | 'etape' | null

type Props = {
  depart: Lieu | null; setDepart: (l: Lieu | null) => void
  arrivee: Lieu | null; setArrivee: (l: Lieu | null) => void
  etapes: Lieu[]; setEtapes: (l: Lieu[]) => void
  mode: 'boucle' | 'trajet'; setMode: (m: 'boucle' | 'trajet') => void
  visee: Visee; setVisee: (v: Visee) => void
  propositions: Proposition[]; setPropositions: (p: Proposition[]) => void
  choisie: number; setChoisie: (i: number) => void
  onEnregistree: (b: BaladeEnregistree) => void
  onArrets: (p: Proposition) => void
  /** Remplace une proposition (route recalculée par les arrêts) sans effacer les arrêts choisis. */
  remplacer: (i: number, prop: Proposition) => void
  arrets: Arret[]; setArrets: (a: Arret[]) => void
  trouves: LieuOsm[]; infoArrets: string
  onVoir: (p: { lon: number; lat: number }) => void
}

const DIRECTIONS: [Direction, string][] = [
  ['hasard', 'Au hasard'], ['N', 'Nord'], ['NE', 'Nord-est'], ['E', 'Est'], ['SE', 'Sud-est'],
  ['S', 'Sud'], ['SO', 'Sud-ouest'], ['O', 'Ouest'], ['NO', 'Nord-ouest'],
]

function lireReglages(): Reglages {
  try { return { ...REGLAGES_DEFAUT, ...JSON.parse(localStorage.getItem('loisirs.reglages') ?? '{}') } } catch { return REGLAGES_DEFAUT }
}

export function Generateur(p: Props) {
  const [km, setKm] = useState(() => Number(localStorage.getItem('loisirs.km')) || 120)
  const [direction, setDirection] = useState<Direction>('hasard')
  const [reglages, setReglagesEtat] = useState<Reglages>(lireReglages)
  const [occupe, setOccupe] = useState('')
  const [erreur, setErreur] = useState('')
  const [nom, setNom] = useState('')
  const [enreg, setEnreg] = useState<'non' | 'en cours' | 'ok'>('non')
  const [detour, setDetour] = useState(false)
  const annul = useRef<AbortController | null>(null)

  const setReglages = (r: Reglages) => { setReglagesEtat(r); localStorage.setItem('loisirs.reglages', JSON.stringify(r)) }
  const choisie = p.propositions[p.choisie]

  async function generer() {
    if (!p.depart) return setErreur('Choisis un point de départ.')
    if (p.mode === 'trajet' && !p.arrivee) return setErreur('Choisis une arrivée.')
    setErreur(''); setEnreg('non'); p.setPropositions([])
    annul.current?.abort()
    const ac = new AbortController()
    annul.current = ac
    localStorage.setItem('loisirs.km', String(km))
    try {
      let res: Proposition[]
      if (p.mode === 'boucle') {
        setOccupe('Recherche de boucles…')
        res = await genererBoucles([p.depart.lon, p.depart.lat], km, direction, reglages, {
          signal: ac.signal, progres: (f, t) => setOccupe(`Boucle ${Math.min(f + 1, t)} sur ${t}…`),
        })
      } else {
        setOccupe('Recherche d’itinéraires…')
        const pts: [number, number][] = [p.depart, ...p.etapes, p.arrivee!].map((l) => [l.lon, l.lat])
        const noms = ['Le départ', ...p.etapes.map((e, i) => `L’étape ${i + 1}`), 'L’arrivée']
        res = (await variantesTrajet(pts, reglages, { signal: ac.signal }).catch((e) => { throw messageIle(e, noms) }))
          .map((it) => ({ ...it, points: pts, cap: 0 }))
      }
      p.setPropositions(res)
      p.setChoisie(0)
      const a = nomDe(p.depart)
      setNom(p.mode === 'boucle'
        ? `${a ? `Boucle de ${a}` : 'Ma boucle'} · ${Math.round(res[0].distance_m / 1000)} km`
        : `${a ?? 'Départ'} → ${nomDe(p.arrivee!) ?? 'arrivée'}`)
    } catch (e) {
      if (!ac.signal.aborted) setErreur((e as Error).message)
    } finally {
      if (annul.current === ac) setOccupe('')
    }
  }

  /** La route passe par les arrêts : on les glisse dans les points de passage et on recalcule. */
  async function faireDetour() {
    if (!choisie || !p.arrets.length) return
    setDetour(true); setErreur('')
    try {
      const pts = pointsAvecArrets(choisie.points, choisie.trace, p.arrets)
      const it = await calculer(pts, reglages)
      p.remplacer(p.choisie, { ...choisie, ...it, points: pts })
    } catch (e) {
      setErreur(messageIle(e, ['Le départ', ...p.arrets.map((a) => a.nom), 'L’arrivée']).message)
    } finally { setDetour(false) }
  }

  async function sauver() {
    if (!choisie) return
    setEnreg('en cours'); setErreur('')
    try {
      // Les arrêts rejoignent d'abord le carnet de lieux commun (réutilisable par Resto, Sorties…).
      const arrets = p.arrets.length ? await garderDansCarnet(p.arrets) : []
      if (arrets.length) p.setArrets(arrets)
      const b = await enregistrer({ arrets,
        nom: nom || 'Balade', notes: '', genre: p.mode, points: choisie.points, trace: choisie.trace,
        distance_m: choisie.distance_m, duree_s: choisie.duree_s, denivele_m: choisie.denivele_m, sinuosite: choisie.sinuosite,
        options: { ...reglages, ...(p.mode === 'boucle' ? { km, direction } : {}) }, source: choisie.source,
      })
      setEnreg('ok')
      p.onEnregistree(b)
    } catch (e) { setEnreg('non'); setErreur(`Enregistrement impossible : ${(e as Error).message}`) }
  }

  return (
    <div className="panneau-contenu">
      <div className="segments" role="tablist" aria-label="Type de balade">
        <button role="tab" aria-selected={p.mode === 'boucle'} onClick={() => p.setMode('boucle')}>🔁 Boucle</button>
        <button role="tab" aria-selected={p.mode === 'trajet'} onClick={() => p.setMode('trajet')}>➡️ D’un point à un autre</button>
      </div>

      <ChampLieu etiquette={p.mode === 'boucle' ? 'Départ et arrivée' : 'Départ'} valeur={p.depart} onChoix={p.setDepart}
        enAttenteCarte={p.visee === 'depart'} onViserCarte={() => p.setVisee(p.visee === 'depart' ? null : 'depart')} />

      {p.mode === 'boucle' ? (
        <>
          <label className="champ">
            <span className="etiquette">Longueur : <strong>{km} km</strong></span>
            <input type="range" min={30} max={400} step={10} value={km} onChange={(e) => setKm(Number(e.target.value))} />
          </label>
          <label className="champ">
            <span className="etiquette">Partir vers</span>
            <select value={direction} onChange={(e) => setDirection(e.target.value as Direction)}>
              {DIRECTIONS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
        </>
      ) : (
        <>
          <ChampLieu etiquette="Arrivée" valeur={p.arrivee} onChoix={p.setArrivee}
            enAttenteCarte={p.visee === 'arrivee'} onViserCarte={() => p.setVisee(p.visee === 'arrivee' ? null : 'arrivee')} />
          <div className="champ">
            <span className="etiquette">Étapes ({p.etapes.length})</span>
            {p.etapes.map((e, i) => (
              <div className="lieu-choisi" key={i}>
                <span>{i + 1}. {court(e.nom)}</span>
                <button className="lien" onClick={() => p.setEtapes(p.etapes.filter((_, j) => j !== i))}>Retirer</button>
              </div>
            ))}
            {p.etapes.length < 20 && (
              <button className={`lien ${p.visee === 'etape' ? 'vise' : ''}`} onClick={() => p.setVisee(p.visee === 'etape' ? null : 'etape')}>
                {p.visee === 'etape' ? '👆 Clique sur la carte pour ajouter des étapes…' : '+ Ajouter une étape sur la carte'}
              </button>
            )}
          </div>
        </>
      )}

      <details className="reglages">
        <summary>Réglages de la route</summary>
        <label><input type="checkbox" checked={reglages.eviterAutoroutes} onChange={(e) => setReglages({ ...reglages, eviterAutoroutes: e.target.checked })} /> Éviter les autoroutes</label>
        <label><input type="checkbox" checked={reglages.eviterPeages} onChange={(e) => setReglages({ ...reglages, eviterPeages: e.target.checked })} /> Éviter les péages</label>
        <label><input type="checkbox" checked={reglages.eviterNonRevetu} onChange={(e) => setReglages({ ...reglages, eviterNonRevetu: e.target.checked })} /> Éviter les chemins non goudronnés</label>
        <label><input type="checkbox" checked={reglages.contournerVilles} onChange={(e) => setReglages({ ...reglages, contournerVilles: e.target.checked })} /> Éviter les villes et les banlieues</label>
        <span className="etiquette">Style</span>
        <div className="segments petits">
          {([['tranquille', '🌿 Petites routes'], ['equilibre', '⚖️ Équilibré'], ['rapide', '💨 Plus direct']] as const).map(([v, t]) => (
            <button key={v} aria-pressed={reglages.style === v} onClick={() => setReglages({ ...reglages, style: v })}>{t}</button>
          ))}
        </div>
      </details>

      <div className="ligne">
        <button className="principal" onClick={generer} disabled={!!occupe}>{occupe || (p.propositions.length ? '🔄 Générer d’autres' : '🏍️ Générer')}</button>
        {occupe && <button onClick={() => { annul.current?.abort(); setOccupe('') }}>Arrêter</button>}
      </div>
      {erreur && <p className="erreur">{erreur}</p>}

      {p.propositions.length > 0 && (
        <>
          <h3>Propositions <small>(la meilleure balade d’abord)</small></h3>
          <ul className="cartes-balades">
            {p.propositions.map((it, i) => (
              <li key={i}>
                <button className={i === p.choisie ? 'actif' : ''} onClick={() => p.setChoisie(i)}>
                  <strong>{formatDistance(it.distance_m)}</strong>
                  <Etoiles sinuosite={it.sinuosite} />
                  {it.routes && <span className="discret">🌿 {Math.round(it.routes.petites * 100)} % petites routes</span>}
                  {it.denivele_m > 0 && <span className="discret">↗ {it.denivele_m} m</span>}
 {it.source !== 'osrm' && !!it.secours_m && <span className="badge" title="Le serveur BRouter était saturé sur une partie du trajet : ce morceau a été calculé par OSRM, qui peut prendre de plus grandes routes">secours sur {formatDistance(it.secours_m)}</span>}
                  {it.source === 'osrm' && <span className="badge" title="BRouter n'a pas répondu : itinéraire de secours calculé par OSRM, qui peut passer par l'autoroute et les grandes routes">secours</span>}
                </button>
              </li>
            ))}
          </ul>
          {choisie && (
            <div className="detail">
              <Stats {...choisie} />
              {choisie.routes && <DetailRoutes routes={choisie.routes} note={noteBalade(choisie)} />}
              {!!choisie.etapes?.length && <p className="etapes-boucle">Par {choisie.etapes.filter((e) => e !== 'Point de passage').join(', ') || 'des points de passage'}</p>}
              <label className="champ">
                <span className="etiquette">Nom</span>
                <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} />
              </label>
              <div className="ligne enroule">
                <button className="principal" onClick={sauver} disabled={enreg !== 'non'}>
                  {enreg === 'ok' ? '✓ Enregistrée' : enreg === 'en cours' ? 'Enregistrement…' : '💾 Enregistrer'}
                </button>
              </div>
              {enreg === 'ok' && <p className="discret">Balade enregistrée : ses arrêts se modifient maintenant dans « Mes balades ».</p>}
              <Arrets trace={choisie.trace} arrets={p.arrets} setArrets={enreg === 'ok' ? undefined : p.setArrets}
                trouves={p.trouves} info={p.infoArrets} onChercher={() => p.onArrets(choisie)} onVoir={p.onVoir}
                onDetour={faireDetour} detourEnCours={detour} />
              <EnvoyerGps nom={nom} trace={choisie.trace} arrets={p.arrets} />
            </div>
          )}
        </>
      )}
    </div>
  )
}

function DetailRoutes({ routes, note }: { routes: Routes; note: number }) {
  const pc = (x: number) => `${Math.round(x * 100)} %`
  return (
    <p className="routes" title="Part de la distance, d’après les données OpenStreetMap">
      <span>Note balade <strong>{note}/100</strong></span>
      <span>🌿 Petites routes {pc(routes.petites)}</span>
      <span>🛣️ Grandes routes {pc(routes.grandes)}</span>
      <span>🏙️ En ville {pc(routes.urbain)}</span>
    </p>
  )
}

export const court = (nom: string) => nom.split(',')[0].trim().slice(0, 40)

/** Nom proposé : « Boucle de Grenoble · 120 km », ou « Ma boucle · 120 km » depuis sa position ou un clic sur la carte. */
function nomDe(l: Lieu) {
  return l.nom === 'Ma position' || l.nom.startsWith('Point ') ? null : court(l.nom)
}
