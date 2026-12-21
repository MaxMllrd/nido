import { useEffect, useState } from 'react'
import { IconArrowLeft, IconChevronRight, IconPlus, IconUsers } from '@tabler/icons-react'
import { euros, lireMontant, type Categorie, type Genre, type Portee } from '../lib/budget'
import { enregistrerCategorie, mesGroupes, partager, renommerFoyer, type Groupe } from '../lib/donnees'
import { COULEURS, ICONES, Icone } from '../icones'
import { type Ctx } from '../contexte'
import { THEMES } from '../themes'

const GENRES: Record<Genre, string> = { variable: 'Budget du mois', fixe: 'Charge fixe', cagnotte: 'Cagnotte' }

export function Reglages({ etat, moi, aller, recharger }: Ctx) {
  const proprio = etat.foyer.user_id === moi.user_id
  const [nom, setNom] = useState(etat.foyer.nom)
  const [groupes, setGroupes] = useState<Groupe[]>([])
  const [groupe, setGroupe] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => { if (proprio) mesGroupes().then((l) => { setGroupes(l); setGroupe(l[0]?.id ?? '') }).catch(() => {}) }, [proprio])

  const agir = async (f: () => Promise<void>, ok: string) => {
    try { await f(); await recharger(); setMessage(ok) } catch (e) { setMessage((e as Error).message) }
  }
  const sections: { portee: Portee; titre: string }[] = [
    { portee: 'commun', titre: 'Commun' },
    ...etat.membres.map((m) => ({ portee: m.user_id, titre: `Perso ${m.nom}` })),
  ]
  const partageNom = groupes.find((g) => g.id === etat.partageGroupe)?.nom

  return (
    <main className="page etroite">
      <div className="ligne">
        <button className="retour" aria-label="Retour au budget" onClick={() => aller({ nom: 'budget' })}><IconArrowLeft size={18} /></button>
        <span className="muted">Budget</span>
        <span style={{ width: 40 }} />
      </div>
      <h1 className="titre">Réglages</h1>

      <h2 className="h2">Foyer</h2>
      {proprio ? (
        <>
          <label className="champ">Nom du foyer
            <input value={nom} maxLength={60} onChange={(e) => setNom(e.target.value)}
              onBlur={() => nom.trim() && nom !== etat.foyer.nom && agir(() => renommerFoyer(etat.foyer.id, nom.trim()), 'Nom enregistré')} />
          </label>
          {etat.partageGroupe ? (
            <p className="muted">Partagé avec {partageNom ? `le groupe « ${partageNom} »` : 'ton groupe'} : tout le monde voit et modifie le budget.
              Pour arrêter, va dans Nido › Réglages › Confidentialité.</p>
          ) : groupes.length ? (
            <div className="vide">
              <span>Partage le foyer avec un groupe Nido : ses membres verront et modifieront tout le budget.</span>
              <select className="pill" value={groupe} onChange={(e) => setGroupe(e.target.value)} aria-label="Groupe">
                {groupes.map((g) => <option key={g.id} value={g.id}>{g.nom}</option>)}
              </select>
              <button className="bouton" onClick={() => agir(() => partager(etat.foyer.id, groupe), 'Foyer partagé')}>Partager le foyer</button>
            </div>
          ) : (
            <p className="muted">Pour partager le budget, crée d'abord un groupe dans <b>Mon groupe</b> ci-dessous et invite-y l'autre personne.</p>
          )}
        </>
      ) : <p className="muted">« {etat.foyer.nom} », partagé avec toi.</p>}
      {message && <p className="muted" role="status">{message}</p>}
      <div className="liste groupe">
        <button className="item" onClick={() => aller({ nom: 'groupe' })}>
          <span className="rond"><IconUsers size={16} /></span>
          <span className="nom">Mon groupe<br /><span className="muted" style={{ fontSize: 13 }}>Membres, invitations, quitter le groupe</span></span>
          <IconChevronRight size={18} className="chevron" />
        </button>
      </div>

      {sections.map((s) => {
        const l = etat.categories.filter((c) => (s.portee === 'commun' ? c.portee === 'commun' : c.personne === s.portee))
        return (
          <section key={s.portee}>
            <h2 className="h2">{s.titre}</h2>
            <div className="liste">
              {l.map((c) => (
                <button key={c.id} className="item" style={{ opacity: c.archivee ? 0.5 : 1 }} onClick={() => aller({ nom: 'editer', id: c.id, portee: s.portee })}>
                  <span className={`av c-${c.couleur}`}><Icone nom={c.icone} size={14} /></span>
                  <span>{c.nom}{c.archivee && ' (archivée)'}<br /><span className="muted" style={{ fontSize: 13 }}>{GENRES[c.genre]}</span></span>
                  <span className="droite muted">{c.montant ? euros(c.montant) : 'à définir'}</span>
                </button>
              ))}
              <button className="item" onClick={() => aller({ nom: 'editer', portee: s.portee })}>
                <span className="rond"><IconPlus size={16} /></span><span>Ajouter une catégorie</span>
              </button>
            </div>
          </section>
        )
      })}
    </main>
  )
}

export function EditerCategorie({ etat, aller, recharger, id, pour }: Ctx & { id?: string; pour: Portee }) {
  const c = etat.categories.find((x) => x.id === id)
  const [f, setF] = useState<Partial<Categorie>>(c ?? {
    nom: '', genre: 'variable', montant: 0, periodicite: 'mensuel', jour: null, couleur: 'peche', icone: 'circle', theme: 'autres',
    portee: pour === 'commun' ? 'commun' : 'perso', personne: pour === 'commun' ? null : pour, archivee: false,
    ordre: etat.categories.length,
  })
  const [montant, setMontant] = useState(c?.montant ? String(c.montant).replace('.', ',') : '')
  const [erreur, setErreur] = useState('')
  const maj = (o: Partial<Categorie>) => { setF({ ...f, ...o }); setErreur('') }

  const etiquette = f.genre === 'fixe' ? (f.periodicite === 'annuel' ? 'Montant par an' : 'Montant par mois')
    : f.genre === 'cagnotte' ? 'Objectif' : 'Budget par mois'

  const valider = async () => {
    if (!f.nom?.trim()) return setErreur('Donne un nom à la catégorie.')
    const n = montant.trim() === '' ? 0 : lireMontant(montant)
    if (n === null) return setErreur('Montant invalide, par exemple 400 ou 29,99.')
    if (f.genre === 'fixe' && f.periodicite === 'mensuel' && f.jour != null && (f.jour < 1 || f.jour > 31)) return setErreur('Le jour va de 1 à 31.')
    const { nom, portee, personne, genre, periodicite, jour, couleur, icone, theme, ordre, archivee } = f
    try {
      await enregistrerCategorie({ id: c?.id, foyer_id: etat.foyer.id, nom: nom.trim(), portee, personne, genre, montant: n,
        periodicite, jour: genre === 'fixe' && periodicite === 'mensuel' ? jour : null, couleur, icone, theme, ordre, archivee })
      await recharger()
      aller({ nom: 'reglages' })
    } catch (e) { setErreur((e as Error).message) }
  }

  return (
    <main className="page etroite">
      <div className="ligne">
        <button className="retour" aria-label="Retour" onClick={() => aller({ nom: 'reglages' })}><IconArrowLeft size={18} /></button>
        <span className="muted">{c ? 'Modifier' : 'Nouvelle catégorie'}</span>
        <span style={{ width: 40 }} />
      </div>
      <div className={`carte c-${f.couleur}`} style={{ flex: 'none', minHeight: 0 }}>
        <span className="rond"><Icone nom={f.icone ?? 'circle'} /></span>
        <span className="nom">{f.nom || 'Nom'}</span>
      </div>

      <label className="champ">Nom<input maxLength={40} value={f.nom ?? ''} onChange={(e) => maj({ nom: e.target.value })} /></label>
      <div className="champ">Type
        <div className="pills">
          {(Object.keys(GENRES) as Genre[]).map((g) => (
            <button key={g} className="pill" aria-pressed={f.genre === g} onClick={() => maj({ genre: g })}>{GENRES[g]}</button>
          ))}
        </div>
      </div>
      {f.genre === 'fixe' && (
        <div className="champ">Fréquence
          <div className="pills">
            <button className="pill" aria-pressed={f.periodicite === 'mensuel'} onClick={() => maj({ periodicite: 'mensuel' })}>Chaque mois</button>
            <button className="pill" aria-pressed={f.periodicite === 'annuel'} onClick={() => maj({ periodicite: 'annuel' })}>Une fois par an (compté 1/12 par mois)</button>
          </div>
        </div>
      )}
      <label className="champ">{etiquette} (€)
        <input inputMode="decimal" placeholder="0" value={montant} onChange={(e) => { setMontant(e.target.value); setErreur('') }} />
      </label>
      {f.genre === 'fixe' && f.periodicite === 'mensuel' && (
        <label className="champ">Jour du prélèvement
          <input type="number" min={1} max={31} value={f.jour ?? ''} onChange={(e) => maj({ jour: e.target.value ? Number(e.target.value) : null })} />
        </label>
      )}
      <div className="champ">Thème (pour la répartition de l'année)
        <div className="pills">
          {Object.entries(THEMES).map(([k, t]) => (
            <button key={k} className="pill" aria-pressed={f.theme === k} onClick={() => maj({ theme: k })}>{t.nom}</button>
          ))}
        </div>
      </div>
      <div className="champ">Couleur
        <div className="pills">
          {COULEURS.map((k) => (
            <button key={k} className={`pill c-${k}`} aria-pressed={f.couleur === k} aria-label={k} onClick={() => maj({ couleur: k })}
              style={{ background: 'var(--c)', width: 36, height: 36, padding: 0, outline: f.couleur === k ? '2px solid var(--h-noir)' : undefined }} />
          ))}
        </div>
      </div>
      <div className="champ">Icône
        <div className="pills">
          {Object.keys(ICONES).map((k) => (
            <button key={k} className="pill" aria-pressed={f.icone === k} aria-label={k} onClick={() => maj({ icone: k })} style={{ padding: 8 }}>
              <Icone nom={k} size={18} />
            </button>
          ))}
        </div>
      </div>

      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      <button className="bouton" onClick={valider}>Enregistrer</button>
      {c && (
        <button className="bouton discret" onClick={() => maj({ archivee: !f.archivee })}>
          {f.archivee ? 'Réactiver (puis enregistrer)' : 'Archiver (puis enregistrer)'}
        </button>
      )}
    </main>
  )
}
