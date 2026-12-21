import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { IconArrowLeft, IconMail, IconUsers } from '@tabler/icons-react'
import {
  annulerInvitation, creerGroupe, invitationsDuGroupe, invitationsRecues, inviter, membres as lireMembres, mesGroupesNido,
  renommerGroupe, repondre, retirer, ROLES, useGroupesEnDirect, type GroupeNido, type Invitation, type MembreGroupe,
} from '../lib/groupes'
import { teinteMembre, type Ctx } from '../contexte'

// Réglages › Mon groupe : le groupe Nido avec qui on partage le foyer (membres, invitations, quitter).
// Les mêmes groupes que dans Nido › Groupes : ce qui change ici change partout.
export function MonGroupe({ etat, moi, aller, recharger }: Ctx) {
  const [groupes, setGroupes] = useState<GroupeNido[] | null>(null)
  const [choix, setChoix] = useState('')
  const [message, setMessage] = useState('')

  const relireGroupes = useCallback(async () => {
    const l = await mesGroupesNido()
    setGroupes(l)
    // Par défaut : le groupe avec qui le foyer est partagé, sinon le premier.
    setChoix((c) => (l.some((g) => g.id === c) ? c : l.find((g) => g.id === etat.partageGroupe)?.id ?? l[0]?.id ?? ''))
  }, [etat.partageGroupe])

  const version = useGroupesEnDirect()
  useEffect(() => { relireGroupes().catch((e) => setMessage((e as Error).message)) }, [relireGroupes, version])
  // Un partage ou un départ peut changer le foyer visible : on relit aussi le budget (sauf au premier affichage).
  useEffect(() => { if (version > 0) recharger() }, [version, recharger])

  const groupe = groupes?.find((g) => g.id === choix)

  return (
    <main className="page etroite">
      <div className="ligne">
        <button className="retour" aria-label="Retour aux réglages" onClick={() => aller({ nom: 'reglages' })}><IconArrowLeft size={18} /></button>
        <span className="muted">Réglages</span>
        <span style={{ width: 40 }} />
      </div>
      <h1 className="titre">Mon groupe</h1>

      <InvitationsRecues version={version} apres={async () => { await relireGroupes(); await recharger() }} />

      {groupes === null ? <p className="muted">Chargement…</p> : groupes.length === 0 ? (
        <NouveauGroupe apres={async (id) => { await relireGroupes(); setChoix(id) }} />
      ) : (
        <>
          {groupes.length > 1 && (
            <div className="pills" role="group" aria-label="Choisir le groupe">
              {groupes.map((g) => (
                <button key={g.id} className="pill" aria-pressed={g.id === choix} onClick={() => { setChoix(g.id); setMessage('') }}>{g.nom}</button>
              ))}
            </div>
          )}
          {groupe && (
            <FicheGroupe key={groupe.id} groupe={groupe} etat={etat} moi={moi.user_id} version={version}
              renomme={relireGroupes}
              quitte={async () => { await relireGroupes(); await recharger(); aller({ nom: 'maison' }) }} />
          )}
        </>
      )}
      {message && <p className="erreur" role="alert">{message}</p>}
    </main>
  )
}

function FicheGroupe({ groupe, etat, moi, version, renomme, quitte }: {
  groupe: GroupeNido; etat: Ctx['etat']; moi: string; version: number; renomme(): Promise<void>; quitte(): Promise<void>
}) {
  const [membres, setMembres] = useState<MembreGroupe[]>([])
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [nom, setNom] = useState(groupe.nom)
  const [mail, setMail] = useState('')
  const [confirmer, setConfirmer] = useState<string | null>(null) // user_id en attente de confirmation (retrait ou départ)
  const [message, setMessage] = useState('')
  const [erreur, setErreur] = useState('')

  const role = membres.find((m) => m.user_id === moi)?.role
  const responsable = role === 'proprietaire' || role === 'admin'

  const relire = useCallback(async () => {
    const l = await lireMembres(groupe.id)
    setMembres(l)
    const r = l.find((m) => m.user_id === moi)?.role
    setInvitations(r === 'proprietaire' || r === 'admin' ? await invitationsDuGroupe(groupe.id) : [])
  }, [groupe.id, moi])

  useEffect(() => { relire().catch((e) => setErreur((e as Error).message)) }, [relire, version])
  // Nom changé ailleurs : on suit, sauf si on est en train de le modifier ici.
  useEffect(() => { if (document.activeElement?.getAttribute('name') !== 'nom-groupe') setNom(groupe.nom) }, [groupe.nom])

  const agir = async (f: () => Promise<unknown>, ok: string) => {
    setErreur(''); setMessage('')
    try { await f(); await relire(); setMessage(ok) } catch (e) { setErreur((e as Error).message) }
  }

  const envoyer = (e: FormEvent) => {
    e.preventDefault()
    const m = mail.trim()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) return setErreur('Adresse e-mail invalide.')
    agir(() => inviter(groupe.id, m), `Invitation envoyée à ${m}. La personne la verra en ouvrant Nido ou Homy.`).then(() => setMail(''))
  }

  const partageIci = etat.partageGroupe === groupe.id
  const proprioFoyer = etat.foyer.user_id === moi
  const avertissementDepart = !partageIci ? 'Tu quitteras ce groupe dans toutes les applis Nido.'
    : proprioFoyer ? 'Le foyer ne sera plus partagé avec ce groupe : les autres ne verront plus le budget.'
    : `Tu n'auras plus accès au budget « ${etat.foyer.nom} ».`

  return (
    <>
      {responsable ? (
        <label className="champ">Nom du groupe
          <input name="nom-groupe" value={nom} maxLength={80} onChange={(e) => setNom(e.target.value)}
            onBlur={() => nom.trim() && nom.trim() !== groupe.nom && agir(async () => { await renommerGroupe(groupe.id, nom.trim()); await renomme() }, 'Nom enregistré')} />
        </label>
      ) : <h2 className="h2">{groupe.nom}</h2>}
      <p className="muted" style={{ margin: 0 }}>
        {partageIci ? 'Le budget du foyer est partagé avec ce groupe.' : 'Le foyer n’est pas partagé avec ce groupe.'}
        {!partageIci && proprioFoyer && ' Tu peux le partager depuis les réglages.'}
      </p>

      <h2 className="h2">Membres</h2>
      <div className="liste groupe">
        {membres.map((m) => {
          const peutRetirer = m.user_id !== moi && responsable && m.role !== 'proprietaire' && !(m.role === 'admin' && role !== 'proprietaire')
          return (
            <div key={m.user_id} className="item">
              <span className={`av c-${teinteMembre(etat, m.user_id)}`}>{m.nom.slice(0, 1).toUpperCase()}</span>
              <span className="nom">{m.nom}{m.user_id === moi && ' (toi)'}<br /><span className="muted" style={{ fontSize: 13 }}>{ROLES[m.role]}</span></span>
              {peutRetirer && (confirmer === m.user_id ? (
                <span className="droite" style={{ display: 'flex', gap: 6 }}>
                  <button className="pill" onClick={() => setConfirmer(null)}>Non</button>
                  <button className="pill" style={{ color: 'var(--h-danger)' }}
                    onClick={() => { setConfirmer(null); agir(() => retirer(groupe.id, m.user_id), `${m.nom} a été retiré(e) du groupe.`) }}>Retirer</button>
                </span>
              ) : <button className="pill droite" aria-label={`Retirer ${m.nom} du groupe`} onClick={() => setConfirmer(m.user_id)}>Retirer</button>)}
            </div>
          )
        })}
        {invitations.map((i) => (
          <div key={i.id} className="item">
            <span className="av c-sable"><IconMail size={14} /></span>
            <span className="nom">{i.email}<br /><span className="muted" style={{ fontSize: 13 }}>Invitation en attente</span></span>
            <button className="pill droite" onClick={() => agir(() => annulerInvitation(i.id), 'Invitation annulée')}>Annuler</button>
          </div>
        ))}
      </div>

      {responsable && (
        <form className="champ" onSubmit={envoyer}>Inviter quelqu'un (son adresse e-mail Nido)
          <input type="email" inputMode="email" autoComplete="off" placeholder="prenom@exemple.fr" value={mail} onChange={(e) => { setMail(e.target.value); setErreur('') }} />
          <button className="bouton" type="submit" disabled={!mail.trim()}>Envoyer l'invitation</button>
        </form>
      )}

      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      {message && <p className="muted" role="status">{message}</p>}

      {role && role !== 'proprietaire' && (confirmer === moi ? (
        <div className="vide">
          <span>Quitter « {groupe.nom} » ? {avertissementDepart}</span>
          <button className="bouton" onClick={() => setConfirmer(null)}>Rester dans le groupe</button>
          <button className="bouton discret" onClick={async () => {
            setErreur('')
            try { await retirer(groupe.id, moi); await quitte() } catch (e) { setErreur((e as Error).message); setConfirmer(null) }
          }}>Oui, quitter le groupe</button>
        </div>
      ) : <button className="bouton discret" onClick={() => setConfirmer(moi)}>Quitter le groupe</button>)}
      {role === 'proprietaire' && (
        <p className="muted" style={{ fontSize: 13 }}>Tu es propriétaire du groupe. Pour le quitter, transfère d'abord la propriété
          ou supprime le groupe dans <a href="/#groupes">Nido › Groupes</a>.</p>
      )}
    </>
  )
}

function NouveauGroupe({ apres }: { apres(id: string): Promise<void> }) {
  const [nom, setNom] = useState('Notre foyer')
  const [erreur, setErreur] = useState('')
  const creer = async (e: FormEvent) => {
    e.preventDefault()
    if (!nom.trim()) return setErreur('Donne un nom au groupe.')
    try { await apres(await creerGroupe(nom.trim())) } catch (er) { setErreur((er as Error).message) }
  }
  return (
    <form className="vide" onSubmit={creer}>
      <span>Tu n'as pas encore de groupe. Crée-le, puis invite l'autre personne : vous pourrez partager le budget du foyer.</span>
      <label className="champ">Nom du groupe<input value={nom} maxLength={80} onChange={(e) => setNom(e.target.value)} /></label>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      <button className="bouton" type="submit">Créer le groupe</button>
    </form>
  )
}

// Invitations reçues à rejoindre un groupe Nido. Rien n'est affiché s'il n'y en a pas.
export function InvitationsRecues({ apres, version }: { apres(): Promise<void>; version: number }) {
  const [liste, setListe] = useState<Invitation[]>([])
  const [erreur, setErreur] = useState('')

  useEffect(() => { invitationsRecues().then(setListe).catch(() => {}) }, [version])

  const choisir = async (i: Invitation, accepter: boolean) => {
    setErreur('')
    try {
      await repondre(i.id, accepter)
      setListe((l) => l.filter((x) => x.id !== i.id))
      await apres()
    } catch (e) { setErreur((e as Error).message) }
  }

  if (!liste.length) return null
  return (
    <div className="vide">
      {liste.map((i) => (
        <div key={i.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <span className="rond"><IconUsers size={16} /></span>
            <span>On t'invite à rejoindre un groupe Nido ({ROLES[i.role].toLowerCase()}). Si ce groupe partage déjà son foyer, tu le retrouveras ici.</span>
          </span>
          <button className="bouton" onClick={() => choisir(i, true)}>Rejoindre le groupe</button>
          <button className="bouton discret" style={{ color: 'var(--h-muted)' }} onClick={() => choisir(i, false)}>Refuser</button>
        </div>
      ))}
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
    </div>
  )
}
