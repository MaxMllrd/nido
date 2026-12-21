import { useCallback, useEffect, useState } from 'react'
import { chargerFoyer, creerFoyer, partager, type Membre } from '../lib/donnees'
import { membres as lireMembres, mesGroupesNido, useGroupesEnDirect, type GroupeNido } from '../lib/groupes'
import { InvitationsRecues } from './Groupe'

// Premier passage : pas de foyer à soi, ni partagé par quelqu'un.
// Si la personne est déjà dans un groupe Nido (ou y est invitée), on lui propose de le rejoindre dans Homy.
export function Bienvenue({ moi, recharger }: { moi: Membre; recharger(): Promise<void> }) {
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState('')
  const [groupes, setGroupes] = useState<(GroupeNido & { autres: string[] })[]>([])

  const lireGroupes = useCallback(async () => {
    const l = await mesGroupesNido()
    setGroupes(await Promise.all(l.map(async (g) => ({
      ...g, autres: (await lireMembres(g.id)).filter((m) => m.user_id !== moi.user_id).map((m) => m.nom),
    }))))
  }, [moi.user_id])

  // Mis à jour en direct : un groupe rejoint ailleurs, une invitation reçue, un foyer partagé par l'autre…
  const version = useGroupesEnDirect()
  useEffect(() => { lireGroupes().catch(() => {}) }, [lireGroupes, version])
  useEffect(() => { if (version > 0) recharger() }, [version, recharger])

  // Crée le foyer ; avec un groupe, le partage tout de suite en écriture avec lui.
  const creer = async (groupe?: string) => {
    setEnCours(true)
    setErreur('')
    try {
      await creerFoyer(moi.user_id)
      if (groupe) {
        const f = await chargerFoyer()
        if (f) await partager(f.id, groupe)
      }
      await recharger()
    } catch (e) { setErreur((e as Error).message) } finally { setEnCours(false) }
  }

  return (
    <main className="page etroite" style={{ paddingTop: '12vh' }}>
      <div className="muted">Bonjour {moi.nom}</div>
      <h1 className="titre">Bienvenue dans Homy</h1>

      <InvitationsRecues version={version} apres={async () => { await lireGroupes(); await recharger() }} />

      {groupes.length > 0 ? (
        <>
          <p className="muted" style={{ fontSize: 16, lineHeight: 1.5 }}>
            Tu fais partie {groupes.length > 1 ? 'de groupes Nido' : 'd’un groupe Nido'}. Rejoins-le dans Homy : le foyer du groupe
            rassemble vos catégories de budget communes et les frais perso de chacun, visibles et modifiables par tous ses membres.
          </p>
          {groupes.map((g) => (
            <button key={g.id} className="bouton c-peche" disabled={enCours} onClick={() => creer(g.id)}>
              {enCours ? 'Création…' : `Rejoindre « ${g.nom} »`}{g.autres.length > 0 && !enCours && ` avec ${g.autres.join(', ')}`}
            </button>
          ))}
          <p className="muted" style={{ lineHeight: 1.5 }}>
            Si quelqu'un du groupe a déjà un foyer Homy, il lui suffit de le partager avec le groupe depuis ses réglages : il apparaîtra
            ici automatiquement, sans rien créer.
          </p>
          <button className="bouton discret" style={{ color: 'var(--h-muted)' }} disabled={enCours} onClick={() => creer()}>Créer un foyer rien qu'à moi</button>
        </>
      ) : (
        <>
          <p className="muted" style={{ fontSize: 16, lineHeight: 1.5 }}>
            Crée ton foyer : Homy y range vos catégories de budget communes et tes frais perso.
            Tu pourras ensuite le partager avec ton groupe Nido depuis les réglages.
          </p>
          <p className="muted" style={{ lineHeight: 1.5 }}>
            Si quelqu'un t'a déjà partagé son foyer, il apparaîtra ici automatiquement.
          </p>
          <button className="bouton c-peche" disabled={enCours} onClick={() => creer()}>{enCours ? 'Création…' : 'Créer notre foyer'}</button>
        </>
      )}
      {erreur && <p className="erreur">{erreur}</p>}
    </main>
  )
}
