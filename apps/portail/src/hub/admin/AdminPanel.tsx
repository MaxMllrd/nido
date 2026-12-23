import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { loadOverview, watchAdmin, type AdminOverview, type AdminSession, type App } from '../portail';
import { ReglageDurees } from '../Conservation';
import { Avatar, Segmented, Toggle, depuis, duree, fmtDate } from '../ui';
import { AppsTab } from './AppsTab';
import {
  RAISONS,
  banIp,
  csv,
  exportUser,
  fermerSession,
  saveNote,
  telecharger,
  loadAnnoncesAdmin,
  loadBans,
  loadJournal,
  loadUser,
  loadUsers,
  publishAnnonce,
  unban,
  userAction,
  withdrawAnnonce,
  type Action,
  type AdminUser,
  type Annonce,
  type BanRow,
  type JournalRow,
  type UserDetail,
} from './data';
import { surveiller } from '../../lib/serveur';
import { SignalementsTab } from './Signalements';
import { InscriptionsTab, useInscriptions } from './Inscriptions';

/**
 * Panel d'administration : vue d'ensemble (connexions, applis), utilisateurs
 * (fiche, suspension, bannissement compte / IP, droits, accès aux applis),
 * annonces (fenêtre chez les utilisateurs) et sécurité (IP bannies, journal).
 */
type Onglet = 'vue' | 'utilisateurs' | 'inscriptions' | 'applis' | 'annonces' | 'signalements' | 'securite';
const ONGLETS: { v: Onglet; l: string }[] = [
  { v: 'vue', l: 'Vue d’ensemble' },
  { v: 'utilisateurs', l: 'Utilisateurs' },
  { v: 'inscriptions', l: 'Inscriptions' },
  { v: 'applis', l: 'Applis' },
  { v: 'annonces', l: 'Annonces' },
  { v: 'signalements', l: 'Signalements' },
  { v: 'securite', l: 'Sécurité' },
];

export function AdminPanel({ apps, meId }: { apps: App[]; meId: string }) {
  const [onglet, setOnglet] = useState<Onglet>(() => (sessionStorage.getItem('portail.admin.onglet') as Onglet) || 'vue');
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [ciblesAnnonce, setCiblesAnnonce] = useState<string[] | null>(null);
  const inscriptions = useInscriptions();
  const enAttente = inscriptions.donnees?.demandes.filter((d) => d.statut === 'en_attente').length ?? 0;
  const refreshUsers = useCallback(() => loadUsers().then(setUsers, () => setUsers([])), []);
  useEffect(() => {
    void refreshUsers();
    return watchAdmin((w) => w === 'sessions' && void refreshUsers());
  }, [refreshUsers]);
  const go = (o: Onglet) => {
    setOnglet(o);
    sessionStorage.setItem('portail.admin.onglet', o);
  };

  return (
    <div className="p-page p-admin">
      <header className="p-page-head">
        <h1>Admin</h1>
        <a className="p-btn small ghost" href="#analytics">
          📊 Analytics
        </a>
      </header>
      <nav className="p-admin-tabs" aria-label="Sections du panel admin">
        {ONGLETS.map((o) => (
          <button key={o.v} className={onglet === o.v ? 'on' : ''} aria-current={onglet === o.v ? 'page' : undefined} onClick={() => go(o.v)}>
            {o.l}
            {o.v === 'utilisateurs' && users && <span className="p-count">{users.length}</span>}
            {o.v === 'inscriptions' && enAttente > 0 && <span className="p-count p-count-alerte">{enAttente}</span>}
          </button>
        ))}
      </nav>
      {onglet === 'vue' && <Overview apps={apps} />}
      {onglet === 'utilisateurs' && (
        <UsersTab
          users={users}
          apps={apps}
          meId={meId}
          onChanged={refreshUsers}
          onAnnonce={(ids) => (setCiblesAnnonce(ids), go('annonces'))}
        />
      )}
      {onglet === 'inscriptions' && <InscriptionsTab etat={inscriptions} />}
      {onglet === 'applis' && <AppsTab />}
      {onglet === 'annonces' && <AnnoncesTab users={users ?? []} cibles={ciblesAnnonce} onCibles={setCiblesAnnonce} />}
      {onglet === 'signalements' && <SignalementsTab />}
      {onglet === 'securite' && <SecuriteTab onChanged={refreshUsers} />}
    </div>
  );
}

/* =========================================================================
   Admin : connexions et usage des applis
   ========================================================================= */

const PLATEFORMES: Record<string, string> = { web: 'Navigateur', 'appli-mere': 'Appli Nido', 'appli-ecran-accueil': 'Écran d’accueil' };

function Overview({ apps }: { apps: App[] }) {
  const [jours, setJours] = useState<'1' | '7' | '30'>('7');
  const [data, setData] = useState<AdminOverview | null>(null);
  const [err, setErr] = useState(false);
  const [userFilter, setUserFilter] = useState<string>('');

  const refresh = useCallback(() => loadOverview(Number(jours)).then((d) => (setData(d), setErr(false)), () => setErr(true)), [jours]);
  useEffect(() => {
    // Relu toutes les 30 s seulement quand l'onglet est visible, et dès qu'une connexion bouge.
    const s = surveiller(refresh, { periode: 30_000 });
    const stop = watchAdmin((w) => w === 'sessions' && void s.recharger());
    return () => (s.arreter(), stop());
  }, [refresh]);

  const appName = (id: string | null) => (id ? (apps.find((a) => a.id === id)?.nom ?? id) : 'Accueil du portail');
  const appIcon = (id: string | null) => (id ? (apps.find((a) => a.id === id)?.icone ?? '▫️') : '🏠');
  const sessions = (data?.sessions ?? []).filter((s) => !userFilter || s.user_id === userFilter);
  const live = sessions.filter((s) => s.en_ligne);
  const past = sessions.filter((s) => !s.en_ligne);
  const totalSec = sessions.reduce((t, s) => t + s.secondes, 0);
  const maxApp = Math.max(1, ...(data?.applis ?? []).map((a) => a.secondes));

  return (
    <div>
      <header className="p-page-head p-sub-head">
        <Segmented
          value={jours}
          onChange={setJours}
          options={[
            { v: '1', l: '24 h' },
            { v: '7', l: '7 jours' },
            { v: '30', l: '30 jours' },
          ]}
        />
        {sessions.length > 0 && (
          <button
            className="p-btn small ghost"
            onClick={() =>
              telecharger(
                `nido-connexions-${jours}j.csv`,
                csv(
                  sessions.map((s) => ({
                    utilisateur: s.nom,
                    email: s.email,
                    debut: s.debut,
                    fin: s.fin ?? '',
                    secondes: s.secondes,
                    fin_raison: s.en_ligne ? 'en_cours' : (s.raison ?? ''),
                    plateforme: s.plateforme ?? '',
                    appareil: s.appareil ?? '',
                    ip: s.ip ?? '',
                    applis: s.applis.map((a) => `${appName(a.app_id)} ${a.secondes}s`).join(', '),
                  })),
                ),
                'text/csv',
              )
            }
          >
            ⬇︎ CSV
          </button>
        )}
        {data && data.utilisateurs.length > 1 && (
          <select className="p-select" value={userFilter} onChange={(e) => setUserFilter(e.target.value)} aria-label="Filtrer par utilisateur">
            <option value="">Tous les utilisateurs</option>
            {data.utilisateurs.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nom}
              </option>
            ))}
          </select>
        )}
      </header>
      {err && <p className="p-error">Impossible de charger les statistiques.</p>}

      <div className="p-stats">
        <Stat label="En ligne maintenant" value={String(live.length)} live={live.length > 0} />
        <Stat label="Connexions" value={String(sessions.length)} />
        <Stat label="Temps total" value={duree(totalSec)} />
        <Stat label="Utilisateurs" value={String(data?.utilisateurs.length ?? '–')} />
      </div>

      <div className="p-admin-grid">
        <section className="p-section">
          <div className="p-section-head">
            <h2>Connexions en cours</h2>
            <p>Mis à jour en direct. Une connexion se termine à la déconnexion, à la fermeture, en arrière-plan ou après 5 min sans action.</p>
          </div>
          <ul className="p-sessions">
            {live.length === 0 && <li className="p-muted">Personne pour l’instant.</li>}
            {live.map((s) => (
              <SessionRow key={s.id} s={s} appName={appName} appIcon={appIcon} onFermer={() => void fermerSession(s.id).then(refresh)} />
            ))}
          </ul>
        </section>

        <section className="p-section">
          <div className="p-section-head">
            <h2>Applis les plus utilisées</h2>
            <p>Temps passé et nombre d’ouvertures.</p>
          </div>
          <ul className="p-bars">
            {(data?.applis ?? []).length === 0 && <li className="p-muted">Pas encore de données.</li>}
            {(data?.applis ?? []).map((a) => (
              <li key={a.app_id}>
                <span className="p-bar-label">
                  <span aria-hidden>{appIcon(a.app_id)}</span> {appName(a.app_id)}
                </span>
                <span className="p-bar">
                  <span style={{ width: `${(a.secondes / maxApp) * 100}%` }} />
                </span>
                <span className="p-bar-val">
                  {duree(a.secondes)} · {a.ouvertures}×
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="p-section">
        <div className="p-section-head">
          <h2>Connexions passées</h2>
        </div>
        <ul className="p-sessions">
          {data && past.length === 0 && <li className="p-muted">Aucune connexion sur la période.</li>}
          {past.map((s) => (
            <SessionRow key={s.id} s={s} appName={appName} appIcon={appIcon} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function Stat({ label, value, live }: { label: string; value: string; live?: boolean }) {
  return (
    <div className="p-stat">
      <small>
        {live && <span className="p-dot on" aria-hidden />} {label}
      </small>
      <strong>{value}</strong>
    </div>
  );
}

function SessionRow({
  s,
  appName,
  appIcon,
  onFermer,
}: {
  s: AdminSession;
  appName: (id: string | null) => string;
  appIcon: (id: string | null) => string;
  onFermer?: () => void;
}) {
  return (
    <li className="p-session">
      <Avatar emoji={s.avatar ?? ''} name={s.nom} />
      <div className="p-session-main">
        <div className="p-session-top">
          <strong>{s.nom}</strong>
          {s.en_ligne ? (
            <span className="p-live">
              <span className="p-dot on" aria-hidden /> {appIcon(s.app_courante)} {appName(s.app_courante)}
            </span>
          ) : (
            <small className="p-muted">{depuis(s.fin ?? s.dernier)}</small>
          )}
          {s.en_ligne && onFermer && (
            <button className="p-btn small ghost" onClick={onFermer} title="Clore cette connexion dans les statistiques (ne déconnecte pas le compte)">
              Clore
            </button>
          )}
        </div>
        <small className="p-muted">
          {fmtDate(s.debut)}
          {s.fin ? ` → ${new Date(s.fin).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''} · {duree(s.secondes)}
          {!s.en_ligne && s.raison ? ` · ${RAISONS[s.raison] ?? s.raison}` : ''} · {PLATEFORMES[s.plateforme ?? ''] ?? s.plateforme ?? 'Navigateur'}
          {s.appareil ? ` · ${s.appareil}` : ''}
        </small>
        {s.applis.length > 0 && (
          <div className="p-session-apps">
            {s.applis.map((a) => (
              <span key={a.app_id} className="p-tag">
                {appIcon(a.app_id)} {appName(a.app_id)} · {duree(a.secondes)}
              </span>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}


/* =========================================================================
   Utilisateurs
   ========================================================================= */

type Filtre = 'tous' | 'nouveaux' | 'en-ligne' | 'admins' | 'bloques';
const SEMAINE = 7 * 86400000;
const estNouveau = (u: AdminUser) => Date.now() - new Date(u.inscrit).getTime() < SEMAINE;

function UsersTab({
  users,
  apps,
  meId,
  onChanged,
  onAnnonce,
}: {
  users: AdminUser[] | null;
  apps: App[];
  meId: string;
  onChanged: () => void;
  onAnnonce: (ids: string[]) => void;
}) {
  const [filtre, setFiltre] = useState<Filtre>('tous');
  const [q, setQ] = useState('');
  const [ouvert, setOuvert] = useState<string | null>(null);
  const list = users ?? [];
  const counts = {
    tous: list.length,
    nouveaux: list.filter(estNouveau).length,
    'en-ligne': list.filter((u) => u.en_ligne).length,
    admins: list.filter((u) => u.admin).length,
    bloques: list.filter((u) => u.ban).length,
  };
  const shown = list
    .filter((u) =>
      filtre === 'nouveaux' ? estNouveau(u) : filtre === 'en-ligne' ? u.en_ligne : filtre === 'admins' ? u.admin : filtre === 'bloques' ? !!u.ban : true,
    )
    .filter((u) => !q || `${u.nom} ${u.email} ${u.surnom ?? ''} ${u.derniere_ip ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  const selected = list.find((u) => u.id === ouvert) ?? null;

  return (
    <div>
      <div className="p-stats">
        <StatBox label="Utilisateurs" value={counts.tous} />
        <StatBox label="Nouveaux (7 j)" value={counts.nouveaux} />
        <StatBox label="En ligne" value={counts['en-ligne']} live={counts['en-ligne'] > 0} />
        <StatBox label="Bloqués" value={counts.bloques} />
      </div>
      <div className="p-toolbar">
        <div className="p-chips">
          {(
            [
              ['tous', 'Tous'],
              ['nouveaux', 'Nouveaux'],
              ['en-ligne', 'En ligne'],
              ['admins', 'Admins'],
              ['bloques', 'Bloqués'],
            ] as [Filtre, string][]
          ).map(([v, l]) => (
            <button key={v} className={`p-chip ${filtre === v ? 'on' : ''}`} onClick={() => setFiltre(v)}>
              {l} <span className="p-count">{counts[v]}</span>
            </button>
          ))}
        </div>
        <input className="p-search" type="search" placeholder="Nom, e-mail ou IP…" value={q} onChange={(e) => setQ(e.target.value)} />
        {shown.length > 0 && (
          <button className="p-btn small ghost" onClick={() => onAnnonce(shown.map((u) => u.id))}>
            📣 Annonce à ces {shown.length}
          </button>
        )}
      </div>

      <ul className="p-users">
        {users === null && <li className="p-card-skeleton p-inbox-skel" />}
        {users !== null && shown.length === 0 && <li className="p-empty">Personne ne correspond.</li>}
        {shown.map((u) => (
          <li key={u.id}>
            <button className={`p-user ${u.ban ? 'banned' : ''}`} onClick={() => setOuvert(u.id)}>
              <span className="p-user-avatar">
                <Avatar emoji={u.avatar ?? ''} name={u.nom} />
                {u.en_ligne && <span className="p-dot on" aria-label="en ligne" />}
              </span>
              <span className="p-user-main">
                <span className="p-user-top">
                  <strong>{u.nom}</strong>
                  <Badges u={u} meId={meId} />
                </span>
                <small className="p-muted">{u.email}</small>
              </span>
              <span className="p-user-cols">
                <span>
                  <small>Inscrit</small>
                  {new Date(u.inscrit).toLocaleDateString('fr-FR')}
                </span>
                <span>
                  <small>Dernière activité</small>
                  {u.dernier_signe ? depuis(u.dernier_signe) : u.derniere_connexion ? depuis(u.derniere_connexion) : 'jamais'}
                </span>
                <span>
                  <small>Temps 7 j · total</small>
                  {duree(u.secondes_7j ?? 0)} · {duree(u.secondes)}
                </span>
                <span>
                  <small>IP</small>
                  {u.derniere_ip ?? '–'}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {selected && (
        <UserSheet
          u={selected}
          apps={apps}
          isMe={selected.id === meId}
          onClose={() => setOuvert(null)}
          onChanged={onChanged}
          onAnnonce={() => onAnnonce([selected.id])}
        />
      )}
    </div>
  );
}

function Badges({ u, meId }: { u: AdminUser; meId: string }) {
  return (
    <span className="p-badges">
      {u.id === meId && <span className="p-pill-tag">Toi</span>}
      {u.admin && <span className="p-pill-tag t-accent">Admin</span>}
      {u.en_ligne && <span className="p-pill-tag t-ok">En ligne</span>}
      {estNouveau(u) && <span className="p-pill-tag t-new">Nouveau</span>}
      {!u.confirme && <span className="p-pill-tag">E-mail non confirmé</span>}
      {u.ban && <span className="p-pill-tag t-danger">{u.ban.expire_le ? `Suspendu → ${new Date(u.ban.expire_le).toLocaleDateString('fr-FR')}` : 'Banni'}</span>}
      {u.applis_bloquees.length > 0 && <span className="p-pill-tag t-warn">{u.applis_bloquees.length} appli(s) bloquée(s)</span>}
    </span>
  );
}

function StatBox({ label, value, live }: { label: string; value: number | string; live?: boolean }) {
  return (
    <div className="p-stat">
      <small>
        {live && <span className="p-dot on" aria-hidden />} {label}
      </small>
      <strong>{value}</strong>
    </div>
  );
}

const PLAT: Record<string, string> = { web: 'Navigateur', 'appli-mere': 'Appli Nido', 'appli-ecran-accueil': 'Écran d’accueil' };

function UserSheet({
  u,
  apps,
  isMe,
  onClose,
  onChanged,
  onAnnonce,
}: {
  u: AdminUser;
  apps: App[];
  isMe: boolean;
  onClose: () => void;
  onChanged: () => void;
  onAnnonce: () => void;
}) {
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [confirm, setConfirm] = useState<ConfirmSpec | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const refresh = useCallback(() => loadUser(u.id).then(setDetail, () => {}), [u.id]);
  useEffect(() => {
    const s = surveiller(refresh);
    return () => s.arreter();
  }, [refresh]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !confirm && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, confirm]);

  const run = async (action: Action, param: Record<string, unknown> = {}, ok = 'C’est fait.') => {
    setMsg(null);
    try {
      await userAction(u.id, action, param);
      setMsg({ ok: true, t: ok });
      onChanged();
      void refresh();
      if (action === 'supprimer') onClose();
    } catch (e) {
      setMsg({ ok: false, t: (e as Error).message });
    }
  };
  const appName = (id: string) => apps.find((a) => a.id === id)?.nom ?? id;
  const appIcon = (id: string) => apps.find((a) => a.id === id)?.icone ?? '▫️';

  return createPortal(
    <div className="p-sheet-back" onClick={onClose} role="presentation">
      <aside className="p-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`Fiche de ${u.nom}`}>
        <header className="p-sheet-head">
          <Avatar emoji={u.avatar ?? ''} name={u.nom} />
          <div className="p-sheet-title">
            <h2>{u.nom}</h2>
            <small className="p-muted">{u.email}</small>
          </div>
          <button className="p-icon-btn" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </header>
        <Badges u={u} meId={isMe ? u.id : ''} />

        <dl className="p-kv">
          <dt>Inscrit le</dt>
          <dd>{fmtDate(u.inscrit)}</dd>
          <dt>Dernière connexion</dt>
          <dd>{u.derniere_connexion ? fmtDate(u.derniere_connexion) : 'jamais'}</dd>
          <dt>Connexions</dt>
          <dd>{u.connexions}</dd>
          <dt>Temps total</dt>
          <dd>{duree(u.secondes)}</dd>
          <dt>Temps sur 7 jours</dt>
          <dd>{duree(u.secondes_7j ?? 0)}</dd>
          <dt>Jours actifs (30 j)</dt>
          <dd>{u.jours_actifs_30j ?? 0}</dd>
          <dt>Appli favorite</dt>
          <dd>{u.appli_favorite ? `${appIcon(u.appli_favorite)} ${appName(u.appli_favorite)}` : '–'}</dd>
          <dt>Double authentification</dt>
          <dd>{u.double_auth ? 'activée' : 'non'}</dd>
          <dt>Messages envoyés</dt>
          <dd>{u.messages}</dd>
          <dt>Adresses IP</dt>
          <dd>{detail?.ips.length ? detail.ips.join(', ') : '–'}</dd>
          <dt>Applis masquées</dt>
          <dd>{u.applis_masquees.length ? u.applis_masquees.map(appName).join(', ') : 'aucune'}</dd>
        </dl>

        {msg && <p className={msg.ok ? 'p-ok' : 'p-error'}>{msg.t}</p>}

        <NoteAdmin key={u.id} userId={u.id} initiale={detail?.note?.note ?? u.note ?? ''} modifie={detail?.note?.modifie_le ?? null} onSaved={() => (onChanged(), void refresh())} />

        <Identite key={`id-${u.id}`} u={u} onSave={(p) => void run('renommer', p, 'Nom enregistré.')} />

        <h3>Actions</h3>
        <div className="p-actions">
          <button className="p-btn small ghost" onClick={onAnnonce}>
            📣 Lui envoyer une annonce
          </button>
          <a className="p-btn small ghost" href={`#analytics?u=${u.id}`} onClick={onClose}>
            📊 Son analytics
          </a>
          <button
            className="p-btn small ghost"
            onClick={async () => {
              try {
                const data = await exportUser(u.id);
                telecharger(`nido-donnees-${u.email.split('@')[0]}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2));
                setMsg({ ok: true, t: 'Export téléchargé (tracé dans le journal).' });
              } catch (e) {
                setMsg({ ok: false, t: (e as Error).message });
              }
            }}
          >
            ⬇︎ Exporter ses données
          </button>
          {!u.confirme && (
            <button className="p-btn small ghost" onClick={() => void run('confirmer_email', {}, 'Adresse e-mail confirmée.')}>
              Confirmer son e-mail
            </button>
          )}
          {u.en_ligne && (
            <button className="p-btn small ghost" onClick={() => void run('fermer_connexions', {}, 'Connexions closes dans les statistiques.')}>
              Clore ses connexions
            </button>
          )}
          {!isMe && u.double_auth && (
            <button
              className="p-btn small ghost t-warn-text"
              onClick={() =>
                setConfirm({
                  titre: `Réinitialiser la double authentification de ${u.nom} ?`,
                  texte: 'À utiliser si son téléphone est perdu : ses codes actuels ne marcheront plus, il ou elle est déconnecté et devra en configurer de nouveaux.',
                  bouton: 'Réinitialiser',
                  run: () => run('reinitialiser_double_auth', {}, 'Double authentification réinitialisée.'),
                })
              }
            >
              Réinitialiser la double auth…
            </button>
          )}
          {!isMe && (
            <button className="p-btn small ghost" onClick={() => void run('deconnecter', {}, 'Déconnecté de tous ses appareils.')}>
              Déconnecter partout
            </button>
          )}
          {u.admin ? (
            !isMe && (
              <button
                className="p-btn small ghost"
                onClick={() => setConfirm({ titre: `Retirer les droits d’admin de ${u.nom} ?`, bouton: 'Retirer', run: () => run('retrograder', {}, 'N’est plus administrateur.') })}
              >
                Retirer les droits d’admin
              </button>
            )
          ) : (
            <button
              className="p-btn small ghost"
              onClick={() =>
                setConfirm({
                  titre: `Donner les droits d’admin à ${u.nom} ?`,
                  texte: 'Il ou elle verra tous les utilisateurs, les messages et pourra bannir.',
                  bouton: 'Donner les droits',
                  run: () => run('promouvoir', {}, 'Est maintenant administrateur.'),
                })
              }
            >
              Nommer admin
            </button>
          )}
          {u.ban ? (
            <button className="p-btn small" onClick={() => void run('reactiver', {}, 'Compte réactivé.')}>
              Réactiver le compte
            </button>
          ) : (
            !isMe && (
              <>
                <button
                  className="p-btn small ghost t-warn-text"
                  onClick={() =>
                    setConfirm({
                      titre: `Suspendre ${u.nom}`,
                      texte: 'Le compte est déconnecté tout de suite et ne peut plus se connecter pendant la durée choisie.',
                      bouton: 'Suspendre',
                      jours: true,
                      motif: true,
                      run: (p) => run('suspendre', p, 'Compte suspendu.'),
                    })
                  }
                >
                  Suspendre…
                </button>
                <button
                  className="p-btn small ghost danger"
                  onClick={() =>
                    setConfirm({
                      titre: `Bannir ${u.nom} définitivement ?`,
                      texte: 'Le compte est déconnecté et ne peut plus se connecter, jusqu’à une réactivation manuelle.',
                      bouton: 'Bannir',
                      motif: true,
                      danger: true,
                      run: (p) => run('bannir', p, 'Compte banni.'),
                    })
                  }
                >
                  Bannir…
                </button>
              </>
            )
          )}
          {!isMe && u.derniere_ip && (
            <button
              className="p-btn small ghost danger"
              onClick={() =>
                setConfirm({
                  titre: `Bannir l’adresse IP ${u.derniere_ip} ?`,
                  texte: 'Toute personne qui se connecte depuis ce réseau sera bloquée (attention : une box partagée bloque tout le foyer).',
                  bouton: 'Bannir l’IP',
                  motif: true,
                  jours: true,
                  sansFin: true,
                  danger: true,
                  run: async (p) => {
                    try {
                      await banIp(u.derniere_ip!, String(p.motif ?? ''), (p.jours as number | null) ?? null);
                      setMsg({ ok: true, t: 'Adresse IP bannie.' });
                      onChanged();
                    } catch (e) {
                      setMsg({ ok: false, t: (e as Error).message });
                    }
                  },
                })
              }
            >
              Bannir son IP…
            </button>
          )}
          {!isMe && (
            <button
              className="p-btn small ghost danger"
              onClick={() =>
                setConfirm({
                  titre: `Supprimer le compte de ${u.nom} ?`,
                  texte: 'Toutes ses données (profil, projets, messages, historique) sont effacées. C’est définitif.',
                  bouton: 'Supprimer définitivement',
                  taper: u.email,
                  danger: true,
                  run: () => run('supprimer', {}, 'Compte supprimé.'),
                })
              }
            >
              Supprimer le compte…
            </button>
          )}
        </div>

        <h3>Accès aux applis</h3>
        <p className="p-muted p-small">L’interrupteur retire l’accès ; « Masquer » cache seulement l’appli de son accueil (il ou elle peut la réafficher).</p>
        <ul className="p-order">
          {apps.map((a) => {
            const bloquee = u.applis_bloquees.includes(a.id);
            const masquee = u.applis_masquees.includes(a.id);
            return (
              <li key={a.id} className={bloquee ? 'off' : ''}>
                <span className="p-order-icon" style={{ background: a.couleurClaire, color: a.couleur }} aria-hidden>
                  {a.icone}
                </span>
                <span className="p-order-name">
                  <strong>{a.nom}</strong>
                  <small>{bloquee ? 'Accès retiré' : masquee ? 'Autorisée, masquée de son accueil' : 'Autorisée'}</small>
                </span>
                {!bloquee && (
                  <button
                    className="p-btn small ghost"
                    onClick={() => void run(masquee ? 'afficher_app' : 'masquer_app', { app_id: a.id }, masquee ? `${a.nom} réaffichée.` : `${a.nom} masquée.`)}
                  >
                    {masquee ? 'Réafficher' : 'Masquer'}
                  </button>
                )}
                <Toggle
                  checked={!bloquee}
                  label={`Accès à ${a.nom}`}
                  onChange={(on) => void run(on ? 'debloquer_app' : 'bloquer_app', { app_id: a.id }, on ? `Accès à ${a.nom} rendu.` : `Accès à ${a.nom} retiré.`)}
                />
              </li>
            );
          })}
        </ul>

        <h3>Temps par appli</h3>
        {detail?.applis.length ? (
          <ul className="p-session-apps">
            {detail.applis.map((a) => (
              <li key={a.app_id} className="p-tag" title={a.derniere ? `Dernière utilisation : ${fmtDate(a.derniere)}` : undefined}>
                {appIcon(a.app_id)} {appName(a.app_id)} · {duree(a.secondes)} · {a.ouvertures}×
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-muted">Pas encore de données.</p>
        )}

        <h3>Dernières connexions</h3>
        <ul className="p-sessions">
          {detail?.sessions.length === 0 && <li className="p-muted">Aucune connexion enregistrée.</li>}
          {detail?.sessions.map((s) => (
            <li key={s.id} className="p-session compact">
              <div className="p-session-main">
                <div className="p-session-top">
                  <strong>{fmtDate(s.debut)}</strong>
                  {s.en_ligne ? (
                    <span className="p-live">
                      <span className="p-dot on" aria-hidden /> en ligne · {duree(s.secondes)}
                      <button className="p-btn small ghost" onClick={() => void fermerSession(s.id).then(refresh)}>
                        Clore
                      </button>
                    </span>
                  ) : (
                    <small className="p-muted">
                      {duree(s.secondes)}
                      {s.fin ? ` · jusqu’à ${new Date(s.fin).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}
                    </small>
                  )}
                </div>
                <small className="p-muted">
                  {!s.en_ligne && s.raison ? `${RAISONS[s.raison] ?? s.raison} · ` : ''}
                  {PLAT[s.plateforme ?? ''] ?? s.plateforme ?? 'Navigateur'}
                  {s.appareil ? ` · ${s.appareil}` : ''}
                  {s.ip ? ` · IP ${s.ip}` : ''}
                </small>
                {s.applis && s.applis.length > 0 && (
                  <div className="p-session-apps">
                    {s.applis.map((a) => (
                      <span key={a.app_id} className="p-tag">
                        {appIcon(a.app_id)} {appName(a.app_id)} · {duree(a.secondes)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>

        {detail && detail.bans.length > 0 && (
          <>
            <h3>Historique des sanctions</h3>
            <ul className="p-sessions">
              {detail.bans.map((b) => (
                <li key={b.id} className="p-session compact">
                  <div className="p-session-main">
                    <strong>{b.expire_le ? `Suspension jusqu’au ${fmtDate(b.expire_le)}` : 'Bannissement'}</strong>
                    <small className="p-muted">
                      {fmtDate(b.cree_le)}
                      {b.motif ? ` · ${b.motif}` : ''}
                      {b.leve_le ? ` · levé le ${fmtDate(b.leve_le)}` : ''}
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        {detail?.journal && detail.journal.length > 0 && (
          <>
            <h3>Actions de l’admin sur ce compte</h3>
            <ul className="p-sessions">
              {detail.journal.map((j, i) => (
                <li key={i} className="p-session compact">
                  <div className="p-session-main">
                    <strong>{j.action.replace(/_/g, ' ')}</strong>
                    <small className="p-muted">{fmtDate(j.cree_le)}</small>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </aside>
      {confirm && <ConfirmDialog spec={confirm} onClose={() => setConfirm(null)} />}
    </div>,
    document.body,
  );
}

/* ---------- Note privée et identité ---------- */

function NoteAdmin({ userId, initiale, modifie, onSaved }: { userId: string; initiale: string; modifie: string | null; onSaved: () => void }) {
  const [note, setNote] = useState(initiale);
  const [etat, setEtat] = useState<'' | 'enregistre' | 'erreur'>('');
  useEffect(() => setNote(initiale), [initiale]);
  const changed = note !== initiale;
  return (
    <div className="p-note-admin">
      <label>
        <span>
          Note privée <small className="p-muted">(visible par les admins seulement{modifie ? ` · modifiée ${depuis(modifie)}` : ''})</small>
        </span>
        <textarea rows={2} maxLength={4000} value={note} placeholder="Ex. : compte de test, a demandé l’accès à Parley…" onChange={(e) => (setNote(e.target.value), setEtat(''))} />
      </label>
      {(changed || etat) && (
        <div className="p-note-actions">
          {etat === 'enregistre' && <small className="p-ok">Enregistrée.</small>}
          {etat === 'erreur' && <small className="p-error">Échec de l’enregistrement.</small>}
          {changed && (
            <button className="p-btn small" onClick={() => void saveNote(userId, note).then(() => (setEtat('enregistre'), onSaved()), () => setEtat('erreur'))}>
              Enregistrer la note
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Identite({ u, onSave }: { u: AdminUser; onSave: (p: { prenom: string; nom: string; surnom: string }) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [prenom, setPrenom] = useState(u.prenom ?? '');
  const [nom, setNom] = useState(u.nom_famille ?? '');
  const [surnom, setSurnom] = useState(u.surnom ?? '');
  if (!ouvert)
    return (
      <button className="p-link-btn" onClick={() => setOuvert(true)}>
        ✏️ Modifier son nom affiché
      </button>
    );
  return (
    <form
      className="p-identite"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ prenom, nom, surnom });
        setOuvert(false);
      }}
    >
      <input className="p-input" placeholder="Prénom" value={prenom} maxLength={60} onChange={(e) => setPrenom(e.target.value)} />
      <input className="p-input" placeholder="Nom" value={nom} maxLength={60} onChange={(e) => setNom(e.target.value)} />
      <input className="p-input" placeholder="Surnom" value={surnom} maxLength={40} onChange={(e) => setSurnom(e.target.value)} />
      <button className="p-btn small" type="submit">
        Enregistrer
      </button>
      <button className="p-btn small ghost" type="button" onClick={() => setOuvert(false)}>
        Annuler
      </button>
    </form>
  );
}

/* ---------- Confirmation ---------- */

type ConfirmSpec = {
  titre: string;
  texte?: string;
  bouton: string;
  danger?: boolean;
  motif?: boolean;
  jours?: boolean;
  sansFin?: boolean;
  taper?: string;
  run: (p: Record<string, unknown>) => unknown;
};

function ConfirmDialog({ spec, onClose }: { spec: ConfirmSpec; onClose: () => void }) {
  const [motif, setMotif] = useState('');
  const [jours, setJours] = useState(spec.sansFin ? '0' : '7');
  const [tape, setTape] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = !spec.taper || tape.trim().toLowerCase() === spec.taper.toLowerCase();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    setBusy(true);
    await spec.run({ motif: motif.trim(), jours: spec.jours ? (jours === '0' ? null : Number(jours)) : undefined });
    setBusy(false);
    onClose();
  };
  return (
    <div className="p-modal-back" onClick={(e) => (e.stopPropagation(), onClose())} role="presentation">
      <form className="p-modal" onClick={(e) => e.stopPropagation()} onSubmit={submit} role="dialog" aria-modal="true" aria-label={spec.titre}>
        <h2>{spec.titre}</h2>
        {spec.texte && <p className="p-muted">{spec.texte}</p>}
        {spec.jours && (
          <label className="p-field">
            <span>Durée</span>
            <select className="p-select" value={jours} onChange={(e) => setJours(e.target.value)}>
              <option value="1">1 jour</option>
              <option value="7">7 jours</option>
              <option value="30">30 jours</option>
              <option value="90">3 mois</option>
              {spec.sansFin && <option value="0">Sans limite</option>}
            </select>
          </label>
        )}
        {spec.motif && (
          <label className="p-field">
            <span>Motif (affiché à la personne)</span>
            <input value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={200} placeholder="Facultatif" />
          </label>
        )}
        {spec.taper && (
          <label className="p-field">
            <span>
              Tape <b>{spec.taper}</b> pour confirmer
            </span>
            <input value={tape} onChange={(e) => setTape(e.target.value)} autoComplete="off" />
          </label>
        )}
        <div className="p-modal-actions">
          <button type="button" className="p-btn ghost" onClick={onClose}>
            Annuler
          </button>
          <button className={`p-btn ${spec.danger ? 'danger-fill' : ''}`} disabled={!ok || busy}>
            {busy ? <span className="p-spin" /> : spec.bouton}
          </button>
        </div>
      </form>
    </div>
  );
}

/* =========================================================================
   Annonces
   ========================================================================= */

function AnnoncesTab({ users, cibles, onCibles }: { users: AdminUser[]; cibles: string[] | null; onCibles: (c: string[] | null) => void }) {
  const [list, setList] = useState<Annonce[] | null>(null);
  const [titre, setTitre] = useState('');
  const [message, setMessage] = useState('');
  const [niveau, setNiveau] = useState<Annonce['niveau']>('info');
  const [jours, setJours] = useState('0');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const refresh = useCallback(() => loadAnnoncesAdmin().then(setList, () => setList([])), []);
  useEffect(() => {
    const s = surveiller(refresh);
    return () => s.arreter();
  }, [refresh]);
  const enLigne = useMemo(() => users.filter((u) => u.en_ligne && (!cibles || cibles.includes(u.id))).length, [users, cibles]);
  const nb = cibles ? cibles.length : users.length;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await publishAnnonce({ titre: titre.trim(), message: message.trim(), niveau, cible: cibles, jours: jours === '0' ? null : Number(jours) });
      setMsg({ ok: true, t: `Annonce publiée : ${enLigne} personne(s) en ligne la voient maintenant, les autres à leur prochaine connexion.` });
      setTitre('');
      setMessage('');
      onCibles(null);
      void refresh();
    } catch (x) {
      setMsg({ ok: false, t: (x as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const toggleCible = (id: string) => {
    const cur = cibles ?? [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    onCibles(next.length ? next : []);
  };

  return (
    <div className="p-admin-grid">
      <form className="p-section p-annonce-form" onSubmit={submit}>
        <div className="p-section-head">
          <h2>Nouvelle annonce</h2>
          <p>Une fenêtre s’ouvre tout de suite chez les personnes connectées, et à la prochaine connexion chez les autres.</p>
        </div>
        <label className="p-field">
          <span>Titre</span>
          <input required maxLength={140} value={titre} onChange={(e) => setTitre(e.target.value)} placeholder="Nouvelle appli disponible !" />
        </label>
        <label className="p-field">
          <span>Message</span>
          <textarea required rows={5} maxLength={4000} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
        <div className="p-row">
          <span className="p-row-label">Ton</span>
          <Segmented
            value={niveau}
            onChange={setNiveau}
            options={[
              { v: 'info', l: '📣 Info' },
              { v: 'important', l: '⚠️ Important' },
              { v: 'urgent', l: '🚨 Urgent' },
            ]}
          />
        </div>
        <div className="p-row">
          <span className="p-row-label">Visible</span>
          <select className="p-select" value={jours} onChange={(e) => setJours(e.target.value)}>
            <option value="0">Jusqu’à ce que je la retire</option>
            <option value="1">24 heures</option>
            <option value="7">7 jours</option>
            <option value="30">30 jours</option>
          </select>
        </div>
        <div className="p-row">
          <span className="p-row-label">Pour</span>
          <Segmented
            value={cibles ? 'choix' : 'tous'}
            onChange={(v) => onCibles(v === 'tous' ? null : [])}
            options={[
              { v: 'tous', l: 'Tout le monde' },
              { v: 'choix', l: 'Choisir' },
            ]}
          />
        </div>
        {cibles && (
          <div className="p-chips">
            {users.map((u) => (
              <button type="button" key={u.id} className={`p-chip ${cibles.includes(u.id) ? 'on' : ''}`} onClick={() => toggleCible(u.id)}>
                {u.avatar || '👤'} {u.nom}
                {u.en_ligne && <span className="p-dot on" aria-label="en ligne" />}
              </button>
            ))}
          </div>
        )}
        <button className="p-btn big" disabled={busy || !titre.trim() || !message.trim() || (cibles !== null && cibles.length === 0)}>
          {busy ? <span className="p-spin" /> : `Publier pour ${nb} personne${nb > 1 ? 's' : ''}`}
        </button>
        {msg && <p className={msg.ok ? 'p-ok' : 'p-error'}>{msg.t}</p>}
      </form>

      <section className="p-section">
        <div className="p-section-head">
          <h2>Annonces publiées</h2>
        </div>
        <ul className="p-sessions">
          {list?.length === 0 && <li className="p-muted">Aucune annonce pour l’instant.</li>}
          {list?.map((a) => {
            const expiree = a.expire_le && new Date(a.expire_le).getTime() < Date.now();
            const etat = !a.actif ? 'Retirée' : expiree ? 'Expirée' : 'Active';
            return (
              <li key={a.id} className="p-session compact">
                <div className="p-session-main">
                  <div className="p-session-top">
                    <strong>{a.titre}</strong>
                    <span className={`p-pill-tag ${etat === 'Active' ? 't-ok' : ''}`}>{etat}</span>
                  </div>
                  <small className="p-muted">
                    {fmtDate(a.cree_le)} · {a.cible ? `${a.cible.length} destinataire(s)` : 'tout le monde'} · lue par {a.vues ?? 0}/{a.destinataires ?? '?'}
                    {a.expire_le ? ` · jusqu’au ${fmtDate(a.expire_le)}` : ''}
                  </small>
                  <p className="p-annonce-apercu">{a.message}</p>
                  {etat === 'Active' && (
                    <div>
                      <button className="p-btn small ghost danger" onClick={() => void withdrawAnnonce(a.id).then(refresh)}>
                        Retirer
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/* =========================================================================
   Sécurité : IP bannies et journal
   ========================================================================= */

const ACTIONS: Record<string, string> = {
  suspendre: 'Suspension',
  bannir: 'Bannissement',
  reactiver: 'Réactivation',
  deconnecter: 'Déconnexion forcée',
  promouvoir: 'Nommé admin',
  retrograder: 'Droits d’admin retirés',
  bloquer_app: 'Accès à une appli retiré',
  debloquer_app: 'Accès à une appli rendu',
  supprimer: 'Compte supprimé',
  bannir_ip: 'IP bannie',
  lever_ban: 'Sanction levée',
  annonce: 'Annonce publiée',
  annonce_retiree: 'Annonce retirée',
};

function SecuriteTab({ onChanged }: { onChanged: () => void }) {
  const [bans, setBans] = useState<BanRow[] | null>(null);
  const [journal, setJournal] = useState<JournalRow[] | null>(null);
  const [ip, setIp] = useState('');
  const [motif, setMotif] = useState('');
  const [jours, setJours] = useState('0');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const refresh = useCallback(() => {
    void loadBans().then(setBans, () => setBans([]));
    void loadJournal().then(setJournal, () => setJournal([]));
  }, []);
  useEffect(() => {
    const s = surveiller(refresh);
    return () => s.arreter();
  }, [refresh]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await banIp(ip.trim(), motif.trim(), jours === '0' ? null : Number(jours));
      setMsg({ ok: true, t: `${ip.trim()} est bannie.` });
      setIp('');
      setMotif('');
      refresh();
      onChanged();
    } catch (x) {
      setMsg({ ok: false, t: (x as Error).message });
    }
  };
  const lever = async (id: number) => {
    await unban(id).catch(() => {});
    refresh();
    onChanged();
  };
  const actifs = (bans ?? []).filter((b) => b.actif);
  const anciens = (bans ?? []).filter((b) => !b.actif);

  return (
    <div className="p-admin-grid">
      <div>
        <form className="p-section" onSubmit={submit}>
          <div className="p-section-head">
            <h2>Bannir une adresse IP</h2>
            <p>Bloque toute connexion depuis ce réseau. Les adresses vues sont dans la fiche de chaque utilisateur.</p>
          </div>
          <div className="p-fields">
            <label className="p-field">
              <span>Adresse IP</span>
              <input required value={ip} onChange={(e) => setIp(e.target.value)} placeholder="ex. 203.0.113.42" />
            </label>
            <label className="p-field">
              <span>Durée</span>
              <select className="p-select" value={jours} onChange={(e) => setJours(e.target.value)}>
                <option value="1">1 jour</option>
                <option value="7">7 jours</option>
                <option value="30">30 jours</option>
                <option value="0">Sans limite</option>
              </select>
            </label>
          </div>
          <label className="p-field">
            <span>Motif</span>
            <input value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={200} placeholder="Facultatif" />
          </label>
          <button className="p-btn danger-fill" disabled={!ip.trim()}>
            Bannir cette IP
          </button>
          {msg && <p className={msg.ok ? 'p-ok' : 'p-error'}>{msg.t}</p>}
        </form>

        <section className="p-section">
          <div className="p-section-head">
            <h2>Sanctions en cours</h2>
          </div>
          <ul className="p-sessions">
            {bans && actifs.length === 0 && <li className="p-muted">Aucune.</li>}
            {actifs.map((b) => (
              <BanItem key={b.id} b={b} onLever={() => void lever(b.id)} />
            ))}
          </ul>
          {anciens.length > 0 && (
            <details className="p-details-inline">
              <summary>Historique ({anciens.length})</summary>
              <ul className="p-sessions">
                {anciens.map((b) => (
                  <BanItem key={b.id} b={b} />
                ))}
              </ul>
            </details>
          )}
        </section>
        <ReglageDurees />
      </div>

      <section className="p-section">
        <div className="p-section-head">
          <h2>Journal d’administration</h2>
          <p>Qui a fait quoi, et quand.</p>
        </div>
        <ul className="p-journal">
          {journal?.length === 0 && <li className="p-muted">Rien pour l’instant.</li>}
          {journal?.map((j) => (
            <li key={j.id}>
              <span className="p-journal-date">{fmtDate(j.cree_le)}</span>
              <span>
                <strong>{ACTIONS[j.action] ?? j.action}</strong>
                {j.cible_email && <span className="p-muted"> · {j.cible_email}</span>}
                {typeof j.details.ip === 'string' && <span className="p-muted"> · {j.details.ip}</span>}
                {typeof j.details.titre === 'string' && <span className="p-muted"> · « {j.details.titre} »</span>}
                {typeof j.details.motif === 'string' && j.details.motif && <span className="p-muted"> · {j.details.motif}</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function BanItem({ b, onLever }: { b: BanRow; onLever?: () => void }): ReactNode {
  return (
    <li className="p-session compact">
      <div className="p-session-main">
        <div className="p-session-top">
          <strong>{b.ip ? `IP ${b.ip}` : (b.email ?? 'Compte supprimé')}</strong>
          {onLever && (
            <button className="p-btn small ghost" onClick={onLever}>
              Lever
            </button>
          )}
        </div>
        <small className="p-muted">
          {fmtDate(b.cree_le)} · {b.expire_le ? `jusqu’au ${fmtDate(b.expire_le)}` : 'sans limite'}
          {b.motif ? ` · ${b.motif}` : ''}
          {b.leve_le ? ` · levée le ${fmtDate(b.leve_le)}` : ''}
        </small>
      </div>
    </li>
  );
}
