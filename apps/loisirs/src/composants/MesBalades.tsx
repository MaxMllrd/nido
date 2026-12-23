import { useEffect, useRef, useState } from 'react'
import {
  enregistrer, listerCorbeille, mesGroupes, mettreCorbeille, modifier, partager, partagesDe, revoquer, supprimerDefinitivement,
  type BaladeEnregistree, type Groupe, type Partage,
} from '../lib/balades'
import { denivele, formatDistance, longueur, sinuosite } from '../lib/geo'
import { lireGpx } from '../lib/gpx'
import { Etoiles, Stats } from './Stats'
import { EnvoyerGps } from './EnvoyerGps'
import { Arrets } from './Arrets'
import { arretsPourBase } from '../lib/balades'
import { pointsAvecArrets, type Arret } from '../lib/arrets'
import { garderDansCarnet } from '../lib/lieux'
import { calculer, messageIle, REGLAGES_DEFAUT, type Reglages } from '../lib/routage'
import type { LieuOsm } from '../lib/decouvrir'

type Props = {
  balades: BaladeEnregistree[]
  moi: string | null
  active: string | null
  setActive: (id: string | null) => void
  recharger: () => Promise<void>
  erreurChargement: string
  onArrets: (b: BaladeEnregistree) => void
  arrets: Arret[]; setArrets: (a: Arret[]) => void
  trouves: LieuOsm[]; infoArrets: string
  onVoir: (p: { lon: number; lat: number }) => void
}

export function MesBalades({ balades, moi, active, setActive, recharger, erreurChargement, onArrets, ...arr }: Props) {
  const [erreur, setErreur] = useState('')
  const [corbeille, setCorbeille] = useState<BaladeEnregistree[] | null>(null)
  const fichier = useRef<HTMLInputElement>(null)
  const b = balades.find((x) => x.id === active)

  async function importer(f: File) {
    setErreur('')
    try {
      if (f.size > 15_000_000) throw new Error('Fichier trop gros (15 Mo maximum).')
      const g = lireGpx(await f.text())
      const nouvelle = await enregistrer({
        nom: g.nom, notes: '', genre: 'import', points: g.points ?? [], trace: g.trace,
        distance_m: Math.round(longueur(g.trace)), duree_s: 0, denivele_m: denivele(g.trace), sinuosite: sinuosite(g.trace),
        options: {}, source: 'gpx', arrets: g.arrets ?? [],
      })
      await recharger()
      setActive(nouvelle.id)
    } catch (e) { setErreur((e as Error).message) }
  }

  async function agir(f: () => Promise<unknown>) {
    setErreur('')
    try { await f(); await recharger() } catch (e) { setErreur((e as Error).message) }
  }

  const miennes = balades.filter((x) => x.user_id === moi)
  const partagees = balades.filter((x) => x.user_id !== moi)

  return (
    <div className="panneau-contenu">
      <div className="ligne enroule">
        <button onClick={() => fichier.current?.click()}>📂 Importer un GPX</button>
        <button className="lien" onClick={async () => {
          if (corbeille) return setCorbeille(null)
          try { setCorbeille(await listerCorbeille()) } catch (e) { setErreur((e as Error).message) }
        }}>{corbeille ? '← Mes balades' : '🗑️ Corbeille'}</button>
        <input ref={fichier} type="file" accept=".gpx,application/gpx+xml" hidden
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importer(f) }} />
      </div>
      {(erreur || erreurChargement) && <p className="erreur">{erreur || erreurChargement}</p>}

      {corbeille ? (
        <>
          <p className="discret">Les balades de la corbeille sont effacées au bout de 30 jours.</p>
          {!corbeille.length && <p className="discret">La corbeille est vide.</p>}
          <ul className="liste">
            {corbeille.map((x) => (
              <li key={x.id} className="ligne entre">
                <span>{x.nom}</span>
                <span className="ligne">
                  <button className="lien" onClick={() => agir(async () => { await mettreCorbeille(x.id, false); setCorbeille(await listerCorbeille()) })}>Remettre</button>
                  <button className="lien danger" onClick={() => { if (confirm(`Effacer définitivement « ${x.nom} » ?`)) void agir(async () => { await supprimerDefinitivement(x.id); setCorbeille(await listerCorbeille()) }) }}>Effacer</button>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : b ? (
        <Detail b={b} aMoi={b.user_id === moi} retour={() => setActive(null)} agir={agir} onArrets={() => onArrets(b)} {...arr} />
      ) : (
        <>
          {!balades.length && !erreurChargement && <p className="discret">Aucune balade pour l’instant. Génère-en une dans « Balade moto » ou importe un fichier GPX.</p>}
          {miennes.length > 0 && <Liste titre="Mes balades" items={miennes} setActive={setActive} />}
          {partagees.length > 0 && <Liste titre="Partagées avec moi" items={partagees} setActive={setActive} />}
        </>
      )}
    </div>
  )
}

function Liste({ titre, items, setActive }: { titre: string; items: BaladeEnregistree[]; setActive: (id: string) => void }) {
  return (
    <>
      <h3>{titre}</h3>
      <ul className="cartes-balades">
        {items.map((x) => (
          <li key={x.id}>
            <button onClick={() => setActive(x.id)}>
              <strong>{x.nom}</strong>
              <span className="discret">{formatDistance(x.distance_m)} · {new Date(x.cree_le).toLocaleDateString('fr-FR')}</span>
              <Etoiles sinuosite={x.sinuosite} />
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function Detail({ b, aMoi, retour, agir, onArrets, arrets, setArrets, trouves, infoArrets, onVoir }: {
  b: BaladeEnregistree; aMoi: boolean; retour: () => void; agir: (f: () => Promise<unknown>) => Promise<void>; onArrets: () => void
  arrets: Arret[]; setArrets: (a: Arret[]) => void; trouves: LieuOsm[]; infoArrets: string; onVoir: (p: { lon: number; lat: number }) => void
}) {
  const [detour, setDetour] = useState(false)
  const arretsModifies = JSON.stringify(arretsPourBase(arrets)) !== JSON.stringify(arretsPourBase(b.arrets ?? []))
  // Une balade importée (GPX) n'a pas de points de passage calculés : on ne peut pas refaire sa route.
  const peutDetour = aMoi && b.source !== 'gpx' && b.points.length >= 2

  async function faireDetour() {
    if (!confirm('La route de cette balade va être recalculée pour passer par les arrêts. Continuer ?')) return
    setDetour(true)
    await agir(async () => {
      try {
        const pts = pointsAvecArrets(b.points, b.trace, arrets)
        const it = await calculer(pts, { ...REGLAGES_DEFAUT, ...(b.options as Partial<Reglages>) })
        const a = await garderDansCarnet(arrets)
        setArrets(a)
        await modifier(b.id, { arrets: a, points: pts, trace: it.trace, distance_m: it.distance_m, duree_s: it.duree_s, denivele_m: it.denivele_m, sinuosite: it.sinuosite })
      } catch (e) {
        throw messageIle(e, ['Le départ', ...arrets.map((x) => x.nom), 'L’arrivée'])
      } finally { setDetour(false) }
    })
  }

  const [nom, setNom] = useState(b.nom)
  const [notes, setNotes] = useState(b.notes)
  const [groupes, setGroupes] = useState<Groupe[]>([])
  const [partages, setPartages] = useState<Partage[]>([])
  const [groupe, setGroupe] = useState('')
  const [erreur, setErreur] = useState('')

  useEffect(() => {
    setNom(b.nom); setNotes(b.notes)
    if (!aMoi) return
    Promise.all([mesGroupes(), partagesDe(b.id)])
      .then(([g, s]) => { setGroupes(g); setPartages(s); setGroupe((x) => x || g[0]?.id || '') })
      .catch((e) => setErreur((e as Error).message))
  }, [b.id, b.nom, b.notes, aMoi])

  const rechargerPartages = async () => setPartages(await partagesDe(b.id))
  const modifie = nom.trim() !== b.nom || notes !== b.notes

  return (
    <div className="detail">
      <button className="lien" onClick={retour}>← Toutes les balades</button>
      {aMoi ? (
        <>
          <label className="champ"><span className="etiquette">Nom</span>
            <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} /></label>
          <label className="champ"><span className="etiquette">Notes</span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={3} placeholder="Pause café à…, attention aux gravillons…" /></label>
          {modifie && <button className="principal" disabled={!nom.trim()} onClick={() => agir(() => modifier(b.id, { nom: nom.trim(), notes }))}>Enregistrer les changements</button>}
        </>
      ) : (
        <>
          <h3>{b.nom}</h3>
          <p className="discret">Partagée avec toi (lecture seule).</p>
          {b.notes && <p className="notes">{b.notes}</p>}
        </>
      )}
      <Stats {...b} />
      <Arrets trace={b.trace} arrets={arrets} setArrets={aMoi ? setArrets : undefined} trouves={trouves} info={infoArrets}
        onChercher={onArrets} onVoir={onVoir} onDetour={peutDetour ? faireDetour : undefined} detourEnCours={detour} />
      {aMoi && arretsModifies && (
        <div className="ligne enroule">
          <button className="principal" onClick={() => agir(async () => { const a = await garderDansCarnet(arrets); setArrets(a); await modifier(b.id, { arrets: a }) })}>💾 Enregistrer les arrêts</button>
          <button className="lien" onClick={() => setArrets(b.arrets ?? [])}>Annuler</button>
        </div>
      )}
      <EnvoyerGps nom={b.nom} trace={b.trace} notes={b.notes} arrets={arrets} />

      {aMoi && (
        <section className="partage">
          <h3>Partager</h3>
          {!groupes.length ? (
            <p className="discret">Crée d’abord un groupe (couple, amis, motards…) dans le portail Nido, rubrique Groupes.</p>
          ) : (
            <div className="ligne">
              <select value={groupe} onChange={(e) => setGroupe(e.target.value)} aria-label="Groupe">
                {groupes.map((g) => <option key={g.id} value={g.id}>{g.nom}</option>)}
              </select>
              <button disabled={!groupe} onClick={async () => {
                setErreur('')
                try { await partager(b.id, groupe); await rechargerPartages() } catch (e) { setErreur((e as Error).message) }
              }}>Partager</button>
            </div>
          )}
          <p className="discret">Les membres du groupe pourront voir et exporter cette balade, pas la modifier. Tes autres balades restent privées.</p>
          {partages.length > 0 && (
            <ul className="liste">
              {partages.map((s) => (
                <li key={s.id} className="ligne entre">
                  <span>👥 {groupes.find((g) => g.id === s.groupe_id)?.nom ?? 'Personne'}</span>
                  <button className="lien" onClick={async () => {
                    try { await revoquer(s.id); await rechargerPartages() } catch (e) { setErreur((e as Error).message) }
                  }}>Retirer</button>
                </li>
              ))}
            </ul>
          )}
          {erreur && <p className="erreur">{erreur}</p>}
          <button className="lien danger" onClick={() => agir(async () => { await mettreCorbeille(b.id); retour() })}>🗑️ Mettre à la corbeille</button>
        </section>
      )}
    </div>
  )
}
