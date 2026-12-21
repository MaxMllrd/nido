import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { hub } from './auth';
import { MesDurees } from './Conservation';
import { effacerFichiers } from './Documents';
import { surveiller } from '../lib/serveur';

/**
 * Groupes (Nido Core) : couple, famille, amis, motards, projet…
 * Être dans un groupe ne partage rien tout seul : chaque appli propose ensuite
 * de partager une ressource précise avec un groupe (voir docs/nido-core/architecture.md).
 * Toutes les actions passent par des fonctions SQL qui vérifient les droits (core_*).
 */

type Groupe = { id: string; nom: string; type: string; cree_le: string };
type Membre = { user_id: string; nom: string; avatar: string | null; role: string; ajoute_le: string };
type Invitation = { id: string; groupe_id: string; email: string; role: string; statut: string; expire_le: string };
type InvitationRecue = Invitation & { groupe?: string };

const TYPES: { id: string; label: string; emoji: string }[] = [
  { id: 'couple', label: 'Couple', emoji: '💞' },
  { id: 'famille', label: 'Famille', emoji: '🏡' },
  { id: 'amis', label: 'Amis', emoji: '🎉' },
  { id: 'motards', label: 'Motards', emoji: '🏍️' },
  { id: 'projet', label: 'Projet', emoji: '🛠️' },
  { id: 'autre', label: 'Autre', emoji: '✨' },
];
const ROLES: Record<string, string> = { proprietaire: 'Propriétaire', admin: 'Responsable', membre: 'Membre', lecteur: 'Lecteur' };
const emojiType = (t: string) => TYPES.find((x) => x.id === t)?.emoji ?? '✨';

const rpc = async <T,>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await hub().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
};

export function GroupesPage({ userId, email, integre = false }: { userId: string; email: string; integre?: boolean }) {
  const [groupes, setGroupes] = useState<Groupe[] | null>(null);
  const [recues, setRecues] = useState<InvitationRecue[]>([]);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const relire = useCallback(async () => {
    const db = hub();
    const [g, i] = await Promise.all([
      db.from('core_groupes').select('id, nom, type, cree_le').order('cree_le'),
      db.from('core_invitations').select('id, groupe_id, email, role, statut, expire_le').eq('statut', 'en_attente').ilike('email', email),
    ]);
    setGroupes((g.data as Groupe[]) ?? []);
    setRecues(((i.data as Invitation[]) ?? []).filter((x) => new Date(x.expire_le) > new Date()));
  }, [email]);

  // Le serveur a raison : direct sur membres et invitations, plus relecture au retour sur l'appli et toutes les 10 min.
  useEffect(() => {
    const s = surveiller(relire, {
      client: hub(),
      ecoutes: [{ table: 'core_membres' }, { table: 'core_invitations' }],
      sujets: ['core.groupes'],
    });
    return () => s.arreter();
  }, [userId, relire]);

  const agir = async (f: () => Promise<unknown>) => {
    setErr(null);
    try {
      await f();
      await relire();
    } catch (e) {
      setErr(messageErreur((e as Error).message));
    }
  };

  return (
    <div className={integre ? 'p-narrow' : 'p-page p-narrow'}>
      {!integre && (
        <header className="p-page-head">
          <h1>Groupes</h1>
        </header>
      )}
      <p className="p-sub">
        Pour partager avec ton couple, ta famille ou tes amis. Être dans un groupe ne partage rien tout seul : dans chaque appli, tu choisis
        précisément ce que tu partages, et tu peux le retirer à tout moment.
      </p>
      {err && <p className="p-error">{err}</p>}

      {recues.length > 0 && (
        <section className="p-card p-groupe">
          <h2>Invitations reçues</h2>
          {recues.map((i) => (
            <div className="p-row" key={i.id}>
              <span>Invitation à rejoindre un groupe ({ROLES[i.role]?.toLowerCase()})</span>
              <span className="p-groupe-actions">
                <button className="p-btn small" onClick={() => void agir(() => rpc('core_repondre_invitation', { p_invitation: i.id, p_accepter: true }))}>
                  Accepter
                </button>
                <button className="p-btn ghost small" onClick={() => void agir(() => rpc('core_repondre_invitation', { p_invitation: i.id, p_accepter: false }))}>
                  Refuser
                </button>
              </span>
            </div>
          ))}
        </section>
      )}

      {groupes === null ? (
        <div className="p-skeleton" style={{ height: 80 }} />
      ) : groupes.length === 0 ? (
        <div className="p-empty">Aucun groupe pour l’instant.</div>
      ) : (
        groupes.map((g) => (
          <GroupeCarte key={g.id} groupe={g} userId={userId} ouvert={ouvert === g.id} onOuvrir={() => setOuvert(ouvert === g.id ? null : g.id)} agir={agir} />
        ))
      )}

      <NouveauGroupe onCree={(id) => (setOuvert(id), void relire())} onErreur={setErr} />
    </div>
  );
}

function GroupeCarte({
  groupe,
  userId,
  ouvert,
  onOuvrir,
  agir,
}: {
  groupe: Groupe;
  userId: string;
  ouvert: boolean;
  onOuvrir: () => void;
  agir: (f: () => Promise<unknown>) => Promise<void>;
}) {
  const [membres, setMembres] = useState<Membre[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [mail, setMail] = useState('');
  const [role, setRole] = useState('membre');

  const relire = useCallback(async () => {
    setMembres(await rpc<Membre[]>('core_membres_du_groupe', { p_groupe: groupe.id }));
    const { data } = await hub().from('core_invitations').select('id, groupe_id, email, role, statut, expire_le').eq('groupe_id', groupe.id).eq('statut', 'en_attente');
    setInvitations((data as Invitation[]) ?? []);
  }, [groupe.id]);

  useEffect(() => {
    void relire().catch(() => {});
  }, [relire]);

  const moi = membres.find((m) => m.user_id === userId)?.role ?? 'membre';
  const responsable = moi === 'proprietaire' || moi === 'admin';
  const faire = (f: () => Promise<unknown>) => agir(async () => (await f(), await relire()));

  const inviter = (e: FormEvent) => {
    e.preventDefault();
    void faire(() => rpc('core_inviter', { p_groupe: groupe.id, p_email: mail.trim(), p_role: role })).then(() => setMail(''));
  };

  return (
    <section className="p-card p-groupe">
      <button className="p-groupe-tete" onClick={onOuvrir} aria-expanded={ouvert}>
        <span className="p-groupe-emoji" aria-hidden>
          {emojiType(groupe.type)}
        </span>
        <span className="p-groupe-nom">
          {groupe.nom}
          <small>
            {membres.length} membre{membres.length > 1 ? 's' : ''} · {ROLES[moi]}
          </small>
        </span>
        <span className="p-chev" aria-hidden>
          ›
        </span>
      </button>
      {ouvert && (
        <div className="p-groupe-corps">
          <ul className="p-groupe-membres">
            {membres.map((m) => (
              <li key={m.user_id}>
                <span className="p-avatar">{m.avatar || m.nom.charAt(0).toUpperCase()}</span>
                <span>
                  {m.nom}
                  {m.user_id === userId ? ' (toi)' : ''}
                  <small> · {ROLES[m.role]}</small>
                </span>
                {m.user_id !== userId && responsable && m.role !== 'proprietaire' && (moi === 'proprietaire' || m.role !== 'admin') && (
                  <button
                    className="p-btn ghost small"
                    onClick={() => confirm(`Retirer ${m.nom} du groupe ? Ce qu’il ou elle y avait partagé ne sera plus visible.`) && void faire(() => rpc('core_retirer_membre', { p_groupe: groupe.id, p_user: m.user_id }))}
                  >
                    Retirer
                  </button>
                )}
                {m.user_id !== userId && moi === 'proprietaire' && (
                  <select
                    className="p-select"
                    aria-label={`Rôle de ${m.nom}`}
                    value={m.role}
                    onChange={(e) =>
                      (e.target.value !== 'proprietaire' || confirm(`Donner la propriété du groupe à ${m.nom} ? Tu deviendras responsable.`)) &&
                      void faire(() => rpc('core_changer_role', { p_groupe: groupe.id, p_user: m.user_id, p_role: e.target.value }))
                    }
                  >
                    {Object.entries(ROLES).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                )}
              </li>
            ))}
          </ul>

          {responsable && (
            <form className="p-key-form" onSubmit={inviter}>
              <input type="email" required placeholder="E-mail de la personne à inviter" value={mail} onChange={(e) => setMail(e.target.value)} />
              <select className="p-select" value={role} onChange={(e) => setRole(e.target.value)} aria-label="Rôle">
                <option value="membre">Membre</option>
                <option value="lecteur">Lecteur (ne modifie rien)</option>
                {moi === 'proprietaire' && <option value="admin">Responsable</option>}
              </select>
              <button className="p-btn small">Inviter</button>
            </form>
          )}
          {responsable && invitations.length > 0 && (
            <ul className="p-groupe-invites">
              {invitations.map((i) => (
                <li key={i.id}>
                  <span className="p-muted">
                    {i.email} · en attente jusqu’au {new Date(i.expire_le).toLocaleDateString('fr-FR')}
                  </span>
                  <button className="p-btn ghost small" onClick={() => void faire(() => rpc('core_annuler_invitation', { p_invitation: i.id }))}>
                    Annuler
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="p-muted">La personne invitée voit l’invitation ici, dans Groupes, en se connectant avec cette adresse.</p>

          <div className="p-groupe-actions">
            {moi === 'proprietaire' ? (
              <button
                className="p-btn ghost danger small"
                onClick={() => confirm(`Supprimer le groupe « ${groupe.nom} » ? Tous ses partages seront retirés.`) && void agir(() => rpc('core_supprimer_groupe', { p_groupe: groupe.id }))}
              >
                Supprimer le groupe
              </button>
            ) : (
              <button
                className="p-btn ghost danger small"
                onClick={() => confirm(`Quitter « ${groupe.nom} » ? Ce que tu y partageais ne sera plus visible.`) && void agir(() => rpc('core_retirer_membre', { p_groupe: groupe.id, p_user: userId }))}
              >
                Quitter le groupe
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function NouveauGroupe({ onCree, onErreur }: { onCree: (id: string) => void; onErreur: (m: string) => void }) {
  const [nom, setNom] = useState('');
  const [type, setType] = useState('couple');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const id = await rpc<string>('core_creer_groupe', { p_nom: nom.trim(), p_type: type });
      setNom('');
      onCree(id);
    } catch (err) {
      onErreur(messageErreur((err as Error).message));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="p-card p-groupe p-groupe-nouveau" onSubmit={submit}>
      <h2>Nouveau groupe</h2>
      <div className="p-cats" role="radiogroup" aria-label="Type de groupe">
        {TYPES.map((t) => (
          <button type="button" key={t.id} role="radio" aria-checked={type === t.id} className={type === t.id ? 'on' : ''} onClick={() => setType(t.id)}>
            <span aria-hidden>{t.emoji}</span>
            {t.label}
          </button>
        ))}
      </div>
      <div className="p-key-form">
        <input required maxLength={80} placeholder="Nom du groupe (ex. Nous deux)" value={nom} onChange={(e) => setNom(e.target.value)} />
        <button className="p-btn small" disabled={busy || !nom.trim()}>
          Créer
        </button>
      </div>
    </form>
  );
}

/* ---------- Réglages › Confidentialité ---------- */

type Ligne = { id: number; action: string; ressource_type: string | null; cree_le: string };
const ACTIONS: Record<string, string> = {
  groupe_cree: 'Groupe créé',
  invitation_envoyee: 'Invitation envoyée',
  invitation_acceptee: 'Invitation acceptée',
  invitation_refusee: 'Invitation refusée',
  role_change: 'Rôle modifié',
  membre_retire: 'Membre retiré',
  groupe_quitte: 'Groupe quitté',
  groupe_supprime: 'Groupe supprimé',
  partage: 'Partage',
  partage_revoque: 'Partage retiré',
  export: 'Export de mes données',
  document_ajoute: 'Document ajouté',
  document_version: 'Nouvelle version d’un document',
  document_corbeille: 'Document mis à la corbeille',
  document_restaure: 'Document restauré',
  document_supprime: 'Document supprimé',
  corbeille_videe: 'Corbeille vidée',
};

const TYPES_RESSOURCE: Record<string, string> = { document: 'Document', diay_projet: 'Projet dIAy' };

export function Confidentialite() {
  const [journal, setJournal] = useState<Ligne[]>([]);
  const [partages, setPartages] = useState<{ id: string; ressource_type: string; ressource_id: string; droit: string }[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [supprimer, setSupprimer] = useState('');

  const relire = useCallback(async () => {
    const db = hub();
    const uid = (await db.auth.getUser()).data.user?.id;
    const [j, p] = await Promise.all([
      db.from('core_journal').select('id, action, ressource_type, cree_le').order('cree_le', { ascending: false }).limit(20),
      db.from('core_partages').select('id, ressource_type, ressource_id, droit').eq('proprietaire', uid ?? ''),
    ]);
    setJournal((j.data as Ligne[]) ?? []);
    setPartages((p.data as typeof partages) ?? []);
  }, []);
  useEffect(() => {
    const s = surveiller(relire, { client: hub(), ecoutes: [{ table: 'core_partages' }], sujets: ['core.groupes'] });
    return () => s.arreter();
  }, [relire]);

  const exporter = async () => {
    try {
      const data = await rpc<unknown>('core_exporter_mes_donnees');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `nido-mes-donnees-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      setMsg({ ok: true, t: 'Export téléchargé.' });
      void relire();
    } catch (e) {
      setMsg({ ok: false, t: messageErreur((e as Error).message) });
    }
  };

  const supprimerCompte = async () => {
    try {
      // Supabase interdit d'effacer les fichiers en SQL : on vide d'abord ses documents ici.
      await effacerFichiers(await rpc<string[]>('core_documents_tout_effacer', { p_confirmation: supprimer }));
      await rpc('core_supprimer_mon_compte', { p_confirmation: supprimer });
      await hub().auth.signOut();
      location.href = '/';
    } catch (e) {
      setMsg({ ok: false, t: messageErreur((e as Error).message) });
    }
  };

  return (
    <div className="p-confidentialite">
      <div className="p-row">
        <span className="p-row-label">Mes données</span>
        <button className="p-btn ghost small" onClick={() => void exporter()}>
          Exporter tout (JSON)
        </button>
      </div>
      <div className="p-row">
        <span className="p-row-label">Mes partages actifs</span>
        <span className="p-muted">{partages.length === 0 ? 'Aucun' : `${partages.length}`}</span>
      </div>
      {partages.map((p) => (
        <div className="p-row" key={p.id}>
          <span className="p-muted">
            {TYPES_RESSOURCE[p.ressource_type] ?? p.ressource_type} · {p.ressource_id.slice(0, 8)} ({p.droit === 'ecriture' ? 'voir et modifier' : 'voir'})
          </span>
          <button className="p-btn ghost small" onClick={() => void rpc('core_revoquer_partage', { p_partage: p.id }).then(relire)}>
            Retirer
          </button>
        </div>
      ))}
      {journal.length > 0 && (
        <details>
          <summary>Historique de mes actions ({journal.length})</summary>
          <ul className="p-journal">
            {journal.map((l) => (
              <li key={l.id}>
                <span className="p-journal-date">{new Date(l.cree_le).toLocaleString('fr-FR')}</span> {ACTIONS[l.action] ?? l.action}
              </li>
            ))}
          </ul>
        </details>
      )}
      <MesDurees />
      <details>
        <summary className="p-error">Supprimer mon compte</summary>
        <p className="p-muted">
          Définitif : ton compte, tes projets, tes documents, tes réglages, tes clés API et tes partages sont effacés. Exporte d’abord tes données si tu veux les
          garder. Écris SUPPRIMER pour confirmer.
        </p>
        <div className="p-key-form">
          <input value={supprimer} onChange={(e) => setSupprimer(e.target.value)} placeholder="SUPPRIMER" aria-label="Confirmation" />
          <button className="p-btn small danger" disabled={supprimer !== 'SUPPRIMER'} onClick={() => void supprimerCompte()}>
            Supprimer définitivement
          </button>
        </div>
      </details>
      {msg && <p className={msg.ok ? 'p-ok' : 'p-error'}>{msg.t}</p>}
    </div>
  );
}

function messageErreur(raw: string): string {
  if (/duplicate key|core_invitations_unique/i.test(raw)) return 'Une invitation est déjà en attente pour cette adresse.';
  if (/fetch|network/i.test(raw)) return 'Pas de connexion internet.';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}
