import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { App as Menuiserie } from '../ui/App';
import { LogicielAppliMere, logicielsAppliMere } from './LogicielAppliMere';
import { PortalBar } from './PortalBar';
import { authMessage, hubAuth, latestDownloads, visitorPlatform, type Download, type Platform, type Session } from './auth';
import { openAtelier } from './apps';
import {
  shareWithApps,
  ACCENTS,
  CATEGORIES,
  PROVIDERS,
  applyPrefs,
  IA_OUTILS,
  arrange,
  cachedPrefs,
  checkAdmin,
  deleteApiKey,
  deleteMessage,
  endPresence,
  loadMessages,
  loadOverview,
  markRead,
  setPresence,
  testLocalAi,
  watchAdmin,
  type AdminOverview,
  type AdminSession,
  type Message,
  loadApiKeys,
  loadAppPrefs,
  loadApps,
  loadProfile,
  saveAppPrefs,
  saveProfile,
  sendSuggestion,
  setApiKey,
  watch,
  type ApiKey,
  type App,
  type AppPref,
  type Preferences,
  type Profile,
} from './portail';
import './hub.css';

/**
 * Portail « Nido » : connexion ou création de compte dès l'arrivée,
 * puis l'espace perso avec ses applis, ses réglages (profil, apparence, applis
 * masquées, clés API) et un onglet suggestion. Tout est stocké dans Supabase,
 * donc identique sur le site, le mobile, Windows et Mac.
 */
const MENUISERIE_HASH = '#menuiserie';
type Page = 'applis' | 'reglages' | 'suggestion' | 'tutoriel' | 'messages' | 'admin';
const PAGES: Page[] = ['reglages', 'suggestion', 'tutoriel', 'messages', 'admin'];
const pageFromHash = (): Page => PAGES.find((p) => location.hash === `#${p}`) ?? 'applis';

/** Déconnexion : clôt la connexion dans l'onglet Admin, puis Supabase. */
async function signOut() {
  await endPresence().catch(() => {});
  await hubAuth().signOut();
}

/** Ouvre une appli et la note comme « en cours d'utilisation ». */
function openApp(a: App) {
  setPresence(a.id);
  openAtelier(a);
}

applyPrefs(cachedPrefs());

/** Renvoie vers l'adresse ?retour= (même site uniquement). Vrai si on part. */
function goBackAfterLogin(): boolean {
  const retour = new URLSearchParams(location.search).get('retour');
  if (!retour || !/^\/(?![/\\])/.test(retour) || retour.startsWith('/?')) return false;
  location.replace(retour);
  return true;
}

export function Hub() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [hash, setHash] = useState(location.hash);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    const auth = hubAuth();
    void auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = auth.onAuthStateChange((e, s) => {
      setSession(s);
      if (e === 'PASSWORD_RECOVERY') setRecovering(true);
    });
    const onHash = () => setHash(location.hash);
    window.addEventListener('hashchange', onHash);
    // Thème « système » : suit le changement clair / sombre de l'appareil.
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => applyPrefs(cachedPrefs());
    mq.addEventListener('change', onScheme);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener('hashchange', onHash);
      mq.removeEventListener('change', onScheme);
    };
  }, []);

  // Présence : l'appli ouverte (menuiserie) ou l'accueil du portail.
  useEffect(() => {
    if (session) setPresence(hash === MENUISERIE_HASH ? 'menuiserie' : null);
  }, [session, hash]);

  if (session === undefined) return <div className="p-boot" aria-busy="true" />;
  if (!session) return <Login />;
  // Connexion demandée par une sous-appli (/?retour=/anglais/) : on y retourne.
  if (!recovering && goBackAfterLogin()) return <div className="p-boot" aria-busy="true" />;
  if (recovering) return <NewPassword onDone={() => setRecovering(false)} />;

  if (hash === MENUISERIE_HASH) {
    return (
      <>
        <PortalBar app="menuiserie" />
        <Menuiserie />
      </>
    );
  }

  return <Shell session={session} page={pageFromHash()} />;
}

/* =========================================================================
   Coquille : menu adaptatif (latéral sur grand écran, en bas sur mobile)
   ========================================================================= */

function Shell({ session, page }: { session: Session; page: Page }) {
  const userId = session.user.id;
  const [apps, setApps] = useState<App[]>([]);
  const [appPrefs, setAppPrefs] = useState<AppPref[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [saved, setSaved] = useState<'idle' | 'saving' | 'ok' | 'error'>('idle');
  const [isAdmin, setIsAdmin] = useState(false);
  const [unread, setUnread] = useState(0);
  const lastLocalWrite = useRef(0);
  const saveTimer = useRef<number | undefined>(undefined);

  const refreshProfile = useCallback(() => loadProfile().then((p) => (setProfile(p), applyPrefs(p.preferences))), []);
  const refreshAppPrefs = useCallback(() => loadAppPrefs().then(setAppPrefs), []);
  const refreshKeys = useCallback(() => loadApiKeys().then(setKeys), []);

  useEffect(() => {
    void loadApps().then(setApps);
    void refreshProfile().catch(() => setProfile({ prenom: '', nom: '', surnom: '', avatar: '', preferences: cachedPrefs() }));
    void refreshAppPrefs().catch(() => {});
    void refreshKeys().catch(() => {});
    // Un changement fait sur un autre appareil arrive ici en direct.
    return watch(userId, (t) => {
      if (Date.now() - lastLocalWrite.current < 2500) return;
      if (t === 'profil') void refreshProfile();
      if (t === 'applis') void refreshAppPrefs();
      if (t === 'cles') void refreshKeys();
    });
  }, [userId, refreshProfile, refreshAppPrefs, refreshKeys]);

  // Administrateur : onglets Messages et Admin, avec le nombre de messages non lus.
  useEffect(() => {
    let stop = () => {};
    void checkAdmin().then((ok) => {
      setIsAdmin(ok);
      if (!ok) return;
      const count = () => loadMessages().then((m) => setUnread(m.filter((x) => !x.lu_at).length), () => {});
      void count();
      stop = watchAdmin((w) => w === 'messages' && void count());
    });
    return () => stop();
  }, [userId]);

  useEffect(() => {
    document.title = page === 'reglages' ? 'Réglages · Nido' : page === 'suggestion' ? 'Suggestion · Nido' : 'Nido';
  }, [page]);

  /** Modifie le profil tout de suite à l'écran, puis l'enregistre (regroupé). */
  const updateProfile = (patch: Partial<Profile>) => {
    setProfile((old) => {
      const next = { ...(old as Profile), ...patch };
      if (patch.preferences) applyPrefs(next.preferences);
      window.clearTimeout(saveTimer.current);
      setSaved('saving');
      saveTimer.current = window.setTimeout(() => {
        lastLocalWrite.current = Date.now();
        saveProfile(userId, next).then(
          () => setSaved('ok'),
          () => setSaved('error'),
        );
      }, 500);
      return next;
    });
  };
  const updatePrefs = (patch: Partial<Preferences>) => profile && updateProfile({ preferences: { ...profile.preferences, ...patch } });

  const updateApps = (changes: AppPref[]) => {
    const merged = new Map(appPrefs.map((p) => [p.app_id, p]));
    for (const c of changes) merged.set(c.app_id, c);
    setAppPrefs([...merged.values()]);
    lastLocalWrite.current = Date.now();
    void saveAppPrefs(userId, changes).catch(() => setSaved('error'));
  };

  const arranged = useMemo(() => arrange(apps, appPrefs), [apps, appPrefs]);
  const prefFor = (id: string): AppPref => appPrefs.find((p) => p.app_id === id) ?? { app_id: id, masquee: false, position: null };
  const setHidden = (id: string, masquee: boolean) => updateApps([{ ...prefFor(id), masquee }]);

  const name = profile?.surnom || profile?.prenom || session.user.email?.split('@')[0] || '';
  // Menu adaptatif partout (l'ancien réglage « Menu » a été retiré pour simplifier).
  const menu = 'auto';

  // Les sous-applis (Parley, Auto dIAg, menuiserie) lisent ces copies tout de suite.
  useEffect(() => shareWithApps({ profile }), [profile]);
  useEffect(() => shareWithApps({ apps: arranged }), [arranged]);

  return (
    <div className="p-shell" data-menu={menu}>
      <Nav page={page} name={name} avatar={profile?.avatar ?? ''} email={session.user.email ?? ''} isAdmin={isAdmin} unread={unread} />
      <main className="p-main" key={page}>
        {page === 'applis' && <AppsPage apps={arranged} name={name} profile={profile} onHide={setHidden} />}
        {page === 'reglages' && profile && (
          <SettingsPage
            email={session.user.email ?? ''}
            profile={profile}
            saved={saved}
            onProfile={updateProfile}
            onPrefs={updatePrefs}
            apps={arranged}
            onApps={updateApps}
            keys={keys}
            onKeysChanged={() => void refreshKeys()}
          />
        )}
        {page === 'reglages' && !profile && <div className="p-skeleton" />}
        {page === 'suggestion' && <SuggestionPage />}
        {page === 'tutoriel' && <TutorielPage prefs={profile?.preferences ?? cachedPrefs()} onPrefs={updatePrefs} />}
        {page === 'messages' && (isAdmin ? <MessagesPage onUnread={setUnread} /> : <NotAllowed />)}
        {page === 'admin' && (isAdmin ? <AdminPage apps={apps} /> : <NotAllowed />)}
      </main>
    </div>
  );
}

const NAV: { id: Page; label: string; icon: ReactNode; admin?: boolean }[] = [
  { id: 'applis', label: 'Mes applis', icon: <IconGrid /> },
  { id: 'tutoriel', label: 'Tutoriel', icon: <IconBook /> },
  { id: 'suggestion', label: 'Suggestion', icon: <IconSpark /> },
  { id: 'messages', label: 'Messages', icon: <IconInbox />, admin: true },
  { id: 'admin', label: 'Admin', icon: <IconChart />, admin: true },
  { id: 'reglages', label: 'Réglages', icon: <IconGear /> },
];

function Nav({ page, name, avatar, email, isAdmin, unread }: { page: Page; name: string; avatar: string; email: string; isAdmin: boolean; unread: number }) {
  return (
    <nav className="p-nav" aria-label="Menu principal">
      <a className="p-brand" href="#">
        <Logo />
        <span>Nido</span>
      </a>
      <ul>
        {NAV.filter((n) => !n.admin || isAdmin).map((n) => (
          <li key={n.id} className={n.admin ? 'p-nav-admin' : undefined}>
            <a href={n.id === 'applis' ? '#' : `#${n.id}`} className={page === n.id ? 'on' : ''} aria-current={page === n.id ? 'page' : undefined}>
              <span className="p-nav-icon">
                {n.icon}
                {n.id === 'messages' && unread > 0 && <span className="p-badge">{unread > 99 ? '99+' : unread}</span>}
              </span>
              <span>{n.label}</span>
            </a>
          </li>
        ))}
      </ul>
      <div className="p-me">
        <Avatar emoji={avatar} name={name} />
        <div className="p-me-text">
          <strong>{name}</strong>
          <small>{email}</small>
        </div>
        <button className="p-icon-btn" onClick={() => void signOut()} title="Se déconnecter" aria-label="Se déconnecter">
          <IconLogout />
        </button>
      </div>
    </nav>
  );
}

/* =========================================================================
   Mes applis
   ========================================================================= */

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
}

function AppsPage({
  apps,
  name,
  profile,
  onHide,
}: {
  apps: (App & { masquee: boolean })[];
  name: string;
  profile: Profile | null;
  onHide: (id: string, hidden: boolean) => void;
}) {
  const visible = apps.filter((a) => !a.masquee);
  const hidden = apps.filter((a) => a.masquee);
  const [showHidden, setShowHidden] = useState(false);
  const [q, setQ] = useState('');
  const shown = q ? visible.filter((a) => `${a.nom} ${a.atelier} ${a.description}`.toLowerCase().includes(q.toLowerCase())) : visible;
  const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="p-page">
      <header className="p-hero">
        <p className="p-date">{today}</p>
        <h1>
          {greeting()}
          {name && (
            <>
              , <span className="p-grad">{name}</span>
            </>
          )}{' '}
          {profile?.avatar || '👋'}
        </h1>
        <p className="p-sub">Que veux-tu ouvrir aujourd’hui ?</p>
      </header>

      {visible.length > 4 && (
        <input className="p-search" type="search" placeholder="Rechercher une appli…" value={q} onChange={(e) => setQ(e.target.value)} />
      )}

      {apps.length === 0 ? (
        <div className="p-grid">
          {[0, 1, 2].map((i) => (
            <div key={i} className="p-card p-card-skeleton" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="p-empty">
          <p>Toutes tes applis sont masquées.</p>
          <button className="p-btn" onClick={() => setShowHidden(true)}>
            Voir les applis masquées
          </button>
        </div>
      ) : (
        <div className="p-grid">
          {shown.map((a, i) => (
            <AppCard key={a.id} app={a} index={i} onHide={() => onHide(a.id, true)} />
          ))}
        </div>
      )}

      {hidden.length > 0 && (
        <section className="p-hidden">
          <button className="p-hidden-toggle" onClick={() => setShowHidden(!showHidden)} aria-expanded={showHidden}>
            <IconEyeOff /> {hidden.length} appli{hidden.length > 1 ? 's' : ''} masquée{hidden.length > 1 ? 's' : ''}
            <span className={`p-chev ${showHidden ? 'up' : ''}`} aria-hidden>
              ›
            </span>
          </button>
          {showHidden && (
            <div className="p-chips">
              {hidden.map((a) => (
                <button key={a.id} className="p-chip" onClick={() => onHide(a.id, false)} title="Réafficher cette appli">
                  <span aria-hidden>{a.icone}</span> {a.nom} <span className="p-chip-add">+ Réafficher</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/** « dIAy » -> d<b>IA</b>y : le « IA » des noms est mis en valeur. */
function AppName({ name }: { name: string }) {
  const i = name.indexOf('IA');
  if (i < 0) return <>{name}</>;
  return (
    <>
      {name.slice(0, i)}
      <b>IA</b>
      {name.slice(i + 2)}
    </>
  );
}

const PLATFORM_LABEL: Record<Platform, string> = { windows: 'Windows', mac: 'Mac' };

function AppCard({ app, index, onHide }: { app: App; index: number; onHide: () => void }) {
  const folder = app.logiciel ?? undefined;
  const mine = visitorPlatform();
  const [dls, setDls] = useState<Partial<Record<Platform, Download>> | undefined>(undefined);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (folder) latestDownloads(folder).then(setDls, () => setDls({}));
  }, [folder]);

  // Le lien signé expire : on en redemande un au moment du clic.
  const download = async (platform: Platform) => {
    try {
      const fresh = folder ? (await latestDownloads(folder))[platform] : undefined;
      if (fresh) location.assign(fresh.url);
    } catch {
      /* indisponible */
    }
  };
  const offered = (mine ? [mine] : (['windows', 'mac'] as Platform[])).filter((p) => dls?.[p]);

  return (
    <article className="p-card" style={{ '--c': app.couleur, '--cl': app.couleurClaire, '--i': index } as CSSProperties}>
      <button className="p-card-hit" onClick={() => openApp(app)} aria-label={`Ouvrir ${app.nom}`} />
      <div className="p-card-media">
        {app.miniature ? <img src={app.miniature} alt="" loading="lazy" /> : <span className="p-card-big-icon">{app.icone}</span>}
      </div>
      <div className="p-card-body">
        <div className="p-card-title">
          <span className="p-card-icon" aria-hidden>
            {app.icone}
          </span>
          <div>
            <h2>
              <AppName name={app.nom} />
            </h2>
            <small>{app.atelier}</small>
          </div>
          <span className="p-card-go" aria-hidden>
            ↗
          </span>
        </div>
        <p>{app.description}</p>
        {folder && mine && logicielsAppliMere() ? (
          // Appli mère : installer / ouvrir / mettre à jour dans le dossier choisi.
          <LogicielAppliMere dossierStockage={folder} plateforme={mine} dernier={dls?.[mine]} />
        ) : offered.length > 0 && (
          <div className="p-card-dl">
            {offered.map((p) => (
              <button key={p} className="p-pill" onClick={() => void download(p)}>
                ⬇ {PLATFORM_LABEL[p]}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="p-card-more">
        <button className="p-icon-btn" onClick={() => setMenu(!menu)} aria-label="Options" aria-expanded={menu}>
          ⋯
        </button>
        {menu && (
          <div className="p-pop" onMouseLeave={() => setMenu(false)}>
            <button onClick={() => (setMenu(false), onHide())}>
              <IconEyeOff /> Masquer cette appli
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

/* =========================================================================
   Réglages
   ========================================================================= */

const AVATARS = ['😀', '😎', '🦊', '🐼', '🐱', '🦄', '🌸', '🌿', '🔥', '⚡', '🎧', '🚀', '🛠️', '🎨', '☕', '🍀'];

function SettingsPage(props: {
  email: string;
  profile: Profile;
  saved: 'idle' | 'saving' | 'ok' | 'error';
  onProfile: (p: Partial<Profile>) => void;
  onPrefs: (p: Partial<Preferences>) => void;
  apps: (App & { masquee: boolean })[];
  onApps: (changes: AppPref[]) => void;
  keys: ApiKey[];
  onKeysChanged: () => void;
}) {
  const { profile, onProfile, onPrefs, saved } = props;
  const p = profile.preferences;
  return (
    <div className="p-page p-settings">
      <header className="p-page-head">
        <h1>Réglages</h1>
        <span className={`p-saved ${saved}`} role="status">
          {saved === 'saving' ? 'Enregistrement…' : saved === 'ok' ? '✓ Synchronisé sur tous tes appareils' : saved === 'error' ? 'Pas enregistré, vérifie ta connexion' : ''}
        </span>
      </header>

      <nav className="p-settings-toc" aria-label="Sections des réglages">
        {['Profil', 'Apparence', 'Mes applis', 'Clés API', 'Compte'].map((t) => (
          <a key={t} href={`#reglages`} onClick={(e) => (e.preventDefault(), document.getElementById(sectionId(t))?.scrollIntoView({ behavior: 'smooth', block: 'start' }))}>
            {t}
          </a>
        ))}
      </nav>

      <Section title="Profil" hint="Pour personnaliser ton espace.">
        <div className="p-avatars" role="radiogroup" aria-label="Avatar">
          {AVATARS.map((a) => (
            <button key={a} role="radio" aria-checked={profile.avatar === a} className={profile.avatar === a ? 'on' : ''} onClick={() => onProfile({ avatar: a })}>
              {a}
            </button>
          ))}
        </div>
        <div className="p-fields">
          <Field label="Prénom" value={profile.prenom} onChange={(v) => onProfile({ prenom: v })} autoComplete="given-name" />
          <Field label="Nom" value={profile.nom} onChange={(v) => onProfile({ nom: v })} autoComplete="family-name" />
          <Field label="Comment veux-tu qu’on t’appelle ?" value={profile.surnom} onChange={(v) => onProfile({ surnom: v })} placeholder={profile.prenom || 'Un surnom'} />
        </div>
      </Section>

      <Section title="Apparence" hint="Retrouvée à l’identique sur mobile, PC et Mac.">
        <Row label="Thème">
          <Segmented
            value={p.theme}
            onChange={(theme) => onPrefs({ theme })}
            options={[
              { v: 'systeme', l: 'Auto' },
              { v: 'clair', l: '☀ Clair' },
              { v: 'sombre', l: '☾ Sombre' },
            ]}
          />
        </Row>
        <Row label="Couleur">
          <div className="p-swatches" role="radiogroup" aria-label="Couleur d'accent">
            {ACCENTS.map((c) => (
              <button key={c} role="radio" aria-checked={p.accent === c} aria-label={c} className={p.accent === c ? 'on' : ''} style={{ '--sw': c } as CSSProperties} onClick={() => onPrefs({ accent: c })} />
            ))}
          </div>
        </Row>
        <Row label="Densité">
          <Segmented
            value={p.densite}
            onChange={(densite) => onPrefs({ densite })}
            options={[
              { v: 'confort', l: 'Aéré' },
              { v: 'compact', l: 'Compact' },
            ]}
          />
        </Row>
        <Row label="Animations">
          <Toggle checked={p.animations} onChange={(animations) => onPrefs({ animations })} label="Animations" />
        </Row>
      </Section>

      <Section title="Mes applis" hint="Masque celles qui ne te servent pas et range-les dans ton ordre.">
        <AppsOrder apps={props.apps} onApps={props.onApps} />
      </Section>

      <Section title="Clés API" hint="Chiffrées dans le coffre-fort Supabase et transmises aux applis qui en ont besoin (IA), sur tous tes appareils.">
        <ApiKeys keys={props.keys} onChanged={props.onKeysChanged} />
      </Section>

      <Section title="Compte">
        <Row label="E-mail">
          <span className="p-muted">{props.email}</span>
        </Row>
        <ChangePassword />
        <button className="p-btn ghost danger" onClick={() => void signOut()}>
          <IconLogout /> Se déconnecter
        </button>
      </Section>
    </div>
  );
}

function AppsOrder({ apps, onApps }: { apps: (App & { masquee: boolean })[]; onApps: (c: AppPref[]) => void }) {
  const move = (i: number, d: -1 | 1) => {
    const list = [...apps];
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    onApps(list.map((a, k) => ({ app_id: a.id, masquee: a.masquee, position: k * 10 })));
  };
  return (
    <ul className="p-order">
      {apps.map((a, i) => (
        <li key={a.id} className={a.masquee ? 'off' : ''}>
          <span className="p-order-icon" style={{ background: a.couleurClaire, color: a.couleur }} aria-hidden>
            {a.icone}
          </span>
          <span className="p-order-name">
            <strong>{a.nom}</strong>
            <small>{a.masquee ? 'Masquée' : a.atelier}</small>
          </span>
          <button className="p-icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Monter ${a.nom}`}>
            ↑
          </button>
          <button className="p-icon-btn" onClick={() => move(i, 1)} disabled={i === apps.length - 1} aria-label={`Descendre ${a.nom}`}>
            ↓
          </button>
          <Toggle
            checked={!a.masquee}
            label={`Afficher ${a.nom}`}
            onChange={(on) => onApps([{ app_id: a.id, masquee: !on, position: i * 10 }])}
          />
        </li>
      ))}
    </ul>
  );
}

function ApiKeys({ keys, onChanged }: { keys: ApiKey[]; onChanged: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async (e: FormEvent, id: string) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await setApiKey(id, value);
      setEditing(null);
      setValue('');
      onChanged();
    } catch (x) {
      setErr((x as Error).message.includes('courte') ? 'Cette clé semble trop courte.' : 'Impossible d’enregistrer la clé.');
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    await deleteApiKey(id).catch(() => setErr('Impossible de supprimer la clé.'));
    onChanged();
  };

  return (
    <ul className="p-keys">
      {PROVIDERS.map((pr) => {
        const k = keys.find((x) => x.fournisseur === pr.id);
        return (
          <li key={pr.id}>
            <div className="p-key-head">
              <span className={`p-dot ${k ? 'on' : ''}`} aria-hidden />
              <span className="p-order-name">
                <strong>{pr.nom}</strong>
                <small>{k ? `•••• ${k.apercu} · ajoutée le ${new Date(k.updated_at).toLocaleDateString('fr-FR')}` : `À créer sur ${pr.aide}`}</small>
              </span>
              {editing !== pr.id && (
                <>
                  <button className="p-btn small" onClick={() => (setEditing(pr.id), setValue(''), setErr(null))}>
                    {k ? 'Remplacer' : 'Ajouter'}
                  </button>
                  {k && (
                    <button className="p-btn small ghost danger" onClick={() => void remove(pr.id)}>
                      Retirer
                    </button>
                  )}
                </>
              )}
            </div>
            {editing === pr.id && (
              <form className="p-key-form" onSubmit={(e) => void save(e, pr.id)}>
                <input type="password" autoComplete="off" spellCheck={false} placeholder="Colle ta clé ici" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
                <button className="p-btn small" disabled={busy || value.trim().length < 8}>
                  {busy ? '…' : 'Enregistrer'}
                </button>
                <button type="button" className="p-btn small ghost" onClick={() => setEditing(null)}>
                  Annuler
                </button>
              </form>
            )}
          </li>
        );
      })}
      {err && <li className="p-error">{err}</li>}
    </ul>
  );
}

function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  if (!open)
    return (
      <button className="p-btn ghost" onClick={() => setOpen(true)}>
        Changer de mot de passe
      </button>
    );
  return (
    <form
      className="p-key-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const { error } = await hubAuth().updateUser({ password: pw });
        setMsg(error ? { ok: false, t: authMessage(error.message) } : { ok: true, t: 'Mot de passe changé.' });
        if (!error) setPw('');
      }}
    >
      <input type="password" autoComplete="new-password" minLength={6} required placeholder="Nouveau mot de passe" value={pw} onChange={(e) => setPw(e.target.value)} />
      <button className="p-btn small">Enregistrer</button>
      {msg && <span className={msg.ok ? 'p-ok' : 'p-error'}>{msg.t}</span>}
    </form>
  );
}

/* =========================================================================
   Suggestion
   ========================================================================= */

function SuggestionPage() {
  const [cat, setCat] = useState('evolution');
  const [msg, setMsg] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await sendSuggestion(cat, msg.trim());
      setSent(true);
      setMsg('');
    } catch {
      setErr('Le message n’est pas parti. Vérifie ta connexion et réessaie.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-page p-narrow">
      <header className="p-page-head">
        <h1>Une idée ?</h1>
      </header>
      <p className="p-sub">Une évolution, une nouvelle appli, un souci… Ton message arrive directement chez l’administrateur.</p>
      {sent ? (
        <div className="p-card p-done">
          <span className="p-done-icon">💌</span>
          <h2>Message envoyé !</h2>
          <p>Merci, l’administrateur l’a reçu avec ton nom, le jour et l’heure.</p>
          <button className="p-btn" onClick={() => setSent(false)}>
            Envoyer une autre idée
          </button>
        </div>
      ) : (
        <form className="p-suggest" onSubmit={submit}>
          <div className="p-cats" role="radiogroup" aria-label="Type de suggestion">
            {CATEGORIES.map((c) => (
              <button type="button" key={c.id} role="radio" aria-checked={cat === c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)}>
                <span aria-hidden>{c.emoji}</span>
                {c.label}
              </button>
            ))}
          </div>
          <label className="p-field">
            <span>Ton message</span>
            <textarea rows={7} required minLength={3} maxLength={5000} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Ce serait top si…" />
          </label>
          <button className="p-btn big" disabled={busy || msg.trim().length < 3}>
            {busy ? <span className="p-spin" /> : 'Envoyer à l’administrateur'}
          </button>
          {err && <p className="p-error">{err}</p>}
        </form>
      )}
    </div>
  );
}

/* =========================================================================
   Messages (administrateur)
   ========================================================================= */

const fmtDate = (iso: string) => new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function NotAllowed() {
  return (
    <div className="p-page p-narrow">
      <div className="p-empty">Cet onglet est réservé à l’administrateur.</div>
    </div>
  );
}

function MessagesPage({ onUnread }: { onUnread: (n: number) => void }) {
  const [list, setList] = useState<Message[] | null>(null);
  const [filter, setFilter] = useState<'tous' | 'non-lus'>('tous');
  const [open, setOpen] = useState<number | null>(null);

  const refresh = useCallback(
    () =>
      loadMessages().then((m) => {
        setList(m);
        onUnread(m.filter((x) => !x.lu_at).length);
      }),
    [onUnread],
  );
  useEffect(() => {
    void refresh().catch(() => setList([]));
    return watchAdmin((w) => w === 'messages' && void refresh());
  }, [refresh]);

  const toggleRead = async (m: Message, lu: boolean) => {
    setList((l) => l?.map((x) => (x.id === m.id ? { ...x, lu_at: lu ? new Date().toISOString() : null } : x)) ?? null);
    await markRead(m.id, lu).catch(() => {});
    void refresh();
  };
  const expand = (m: Message) => {
    setOpen(open === m.id ? null : m.id);
    if (!m.lu_at) void toggleRead(m, true);
  };
  const remove = async (m: Message) => {
    setList((l) => l?.filter((x) => x.id !== m.id) ?? null);
    await deleteMessage(m.id).catch(() => {});
    void refresh();
  };

  const shown = (list ?? []).filter((m) => filter === 'tous' || !m.lu_at);
  const unread = (list ?? []).filter((m) => !m.lu_at).length;

  return (
    <div className="p-page p-settings">
      <header className="p-page-head">
        <h1>Messages</h1>
        <span className="p-muted">{unread ? `${unread} non lu${unread > 1 ? 's' : ''}` : 'Tout est lu'}</span>
      </header>
      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { v: 'tous', l: 'Tous' },
          { v: 'non-lus', l: 'Non lus' },
        ]}
      />
      <ul className="p-inbox">
        {list === null && <li className="p-card-skeleton p-inbox-skel" />}
        {list !== null && shown.length === 0 && <li className="p-empty">Aucun message pour l’instant.</li>}
        {shown.map((m) => {
          const cat = CATEGORIES.find((c) => c.id === m.categorie);
          return (
            <li key={m.id} className={`p-msg ${m.lu_at ? '' : 'unread'} ${open === m.id ? 'open' : ''}`}>
              <button className="p-msg-head" onClick={() => expand(m)} aria-expanded={open === m.id}>
                <span className="p-avatar">{cat?.emoji ?? '💬'}</span>
                <span className="p-msg-meta">
                  <span className="p-msg-top">
                    <strong>{m.auteur_nom || m.auteur_email || 'Utilisateur'}</strong>
                    <small>{fmtDate(m.created_at)}</small>
                  </span>
                  <span className="p-msg-cat">{cat?.label ?? m.categorie}</span>
                  <span className="p-msg-preview">{m.message}</span>
                </span>
              </button>
              {open === m.id && (
                <div className="p-msg-body">
                  <p className="p-msg-text">{m.message}</p>
                  <dl className="p-msg-info">
                    <dt>De</dt>
                    <dd>
                      {m.auteur_nom} {m.auteur_email && <span className="p-muted">· {m.auteur_email}</span>}
                    </dd>
                    <dt>Envoyé</dt>
                    <dd>{m.contexte?.heure_locale ?? fmtDate(m.created_at)}{m.contexte?.fuseau ? ` (${m.contexte.fuseau})` : ''}</dd>
                    {m.contexte?.appareil && (
                      <>
                        <dt>Appareil</dt>
                        <dd className="p-muted">{m.contexte.appareil}</dd>
                      </>
                    )}
                  </dl>
                  <div className="p-msg-actions">
                    {m.auteur_email && (
                      <a className="p-btn small" href={`mailto:${m.auteur_email}?subject=${encodeURIComponent('Re : ta suggestion sur Nido')}`}>
                        Répondre par e-mail
                      </a>
                    )}
                    <button className="p-btn small ghost" onClick={() => void toggleRead(m, !m.lu_at)}>
                      {m.lu_at ? 'Marquer non lu' : 'Marquer lu'}
                    </button>
                    <button className="p-btn small ghost danger" onClick={() => void remove(m)}>
                      Supprimer
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* =========================================================================
   Admin : connexions et usage des applis
   ========================================================================= */

function duree(sec: number) {
  if (sec < 60) return 'moins d’1 min';
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${String(m % 60).padStart(2, '0')}`;
}
function depuis(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 90) return 'à l’instant';
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  return fmtDate(iso);
}
const PLATEFORMES: Record<string, string> = { web: 'Navigateur', 'appli-mere': 'Appli Nido', 'appli-ecran-accueil': 'Écran d’accueil' };

function AdminPage({ apps }: { apps: App[] }) {
  const [jours, setJours] = useState<'1' | '7' | '30'>('7');
  const [data, setData] = useState<AdminOverview | null>(null);
  const [err, setErr] = useState(false);
  const [userFilter, setUserFilter] = useState<string>('');

  const refresh = useCallback(() => loadOverview(Number(jours)).then((d) => (setData(d), setErr(false)), () => setErr(true)), [jours]);
  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 30000);
    const stop = watchAdmin((w) => w === 'sessions' && void refresh());
    return () => (window.clearInterval(t), stop());
  }, [refresh]);

  const appName = (id: string | null) => (id ? (apps.find((a) => a.id === id)?.nom ?? id) : 'Accueil du portail');
  const appIcon = (id: string | null) => (id ? (apps.find((a) => a.id === id)?.icone ?? '▫️') : '🏠');
  const sessions = (data?.sessions ?? []).filter((s) => !userFilter || s.user_id === userFilter);
  const live = sessions.filter((s) => s.en_ligne);
  const past = sessions.filter((s) => !s.en_ligne);
  const totalSec = sessions.reduce((t, s) => t + s.secondes, 0);
  const maxApp = Math.max(1, ...(data?.applis ?? []).map((a) => a.secondes));

  return (
    <div className="p-page">
      <header className="p-page-head">
        <h1>Admin</h1>
        <Segmented
          value={jours}
          onChange={setJours}
          options={[
            { v: '1', l: '24 h' },
            { v: '7', l: '7 jours' },
            { v: '30', l: '30 jours' },
          ]}
        />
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
            <p>Mis à jour en direct.</p>
          </div>
          <ul className="p-sessions">
            {live.length === 0 && <li className="p-muted">Personne pour l’instant.</li>}
            {live.map((s) => (
              <SessionRow key={s.id} s={s} appName={appName} appIcon={appIcon} />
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

function SessionRow({ s, appName, appIcon }: { s: AdminSession; appName: (id: string | null) => string; appIcon: (id: string | null) => string }) {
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
            <small className="p-muted">{depuis(s.dernier)}</small>
          )}
        </div>
        <small className="p-muted">
          {fmtDate(s.debut)} · {duree(s.secondes)} · {PLATEFORMES[s.plateforme ?? ''] ?? s.plateforme ?? 'Navigateur'}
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
   Tutoriel : installer une IA locale
   ========================================================================= */

const MODELES = [
  { ram: '8 Go de mémoire', nom: 'qwen3.5:4b', poids: '≈ 4 Go', note: 'Rapide, parle bien français. Le bon choix pour commencer.' },
  { ram: '16 Go', nom: 'qwen3.5:9b', poids: '≈ 8 Go', note: 'Nettement plus malin, toujours fluide sur un PC récent.' },
  { ram: '32 Go ou Mac M2+', nom: 'gemma4:26b', poids: '≈ 19 Go', note: 'Très bon niveau, pour les machines costaudes.' },
];

function Copy({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <span className="p-code">
      <code>{text}</code>
      <button
        type="button"
        className="p-icon-btn"
        aria-label="Copier"
        onClick={() => void navigator.clipboard.writeText(text).then(() => (setOk(true), setTimeout(() => setOk(false), 1500)))}
      >
        {ok ? '✓' : '⧉'}
      </button>
    </span>
  );
}

function TutorielPage({ prefs, onPrefs }: { prefs: Preferences; onPrefs: (p: Partial<Preferences>) => void }) {
  const [outil, setOutil] = useState<keyof typeof IA_OUTILS>(prefs.ia_locale?.outil ?? 'ollama');
  const [state, setState] = useState<{ k: 'idle' | 'test' | 'ok' | 'ko'; modeles?: string[] }>({ k: 'idle' });
  const test = async () => {
    setState({ k: 'test' });
    try {
      setState({ k: 'ok', modeles: await testLocalAi(outil) });
    } catch {
      setState({ k: 'ko' });
    }
  };
  const choisir = (modele: string) => onPrefs({ ia_locale: { outil, url: IA_OUTILS[outil].url, modele } });
  const appliMere = '__APPLI_MERE__' in window;

  return (
    <div className="p-page p-narrow p-tuto">
      <header className="p-page-head">
        <h1>Une IA chez toi</h1>
      </header>
      <p className="p-sub">
        Une IA locale tourne directement sur ton ordinateur : gratuite, sans compte, et tes données ne partent nulle part. Compte 15 minutes, aucune
        connaissance technique nécessaire.
      </p>

      <ol className="p-steps">
        <li>
          <h2>Vérifie ton ordinateur</h2>
          <p>
            Il faut un PC Windows, un Mac ou un Linux avec <b>au moins 8 Go de mémoire</b> (16 Go c’est mieux) et une dizaine de Go libres. Pour voir ta
            mémoire : sur Windows, <i>Paramètres › Système › Informations système</i> ; sur Mac, <i>menu Pomme › À propos de ce Mac</i>. Un Mac avec puce
            Apple (M1, M2, M3…) est idéal.
          </p>
        </li>
        <li>
          <h2>Installe Ollama</h2>
          <p>
            Ollama est le logiciel le plus simple pour faire tourner une IA. Va sur{' '}
            <a href="https://ollama.com/download" target="_blank" rel="noreferrer">
              ollama.com/download
            </a>
            , télécharge la version de ton système et installe-la comme n’importe quel logiciel. Une petite icône de lama apparaît près de l’horloge : il
            tourne.
          </p>
        </li>
        <li>
          <h2>Télécharge un modèle</h2>
          <p>
            Ouvre le <b>Terminal</b> (Mac : touche ⌘ + espace, tape « Terminal ») ou <b>PowerShell</b> (Windows : touche Windows, tape « PowerShell »),
            colle la commande qui correspond à ta mémoire puis appuie sur Entrée.
          </p>
          <div className="p-models">
            {MODELES.map((m) => (
              <div key={m.nom} className="p-model">
                <div className="p-model-top">
                  <strong>{m.ram}</strong>
                  <small className="p-muted">{m.poids}</small>
                </div>
                <Copy text={`ollama run ${m.nom}`} />
                <small className="p-muted">{m.note}</small>
              </div>
            ))}
          </div>
          <p className="p-muted small">
            Le téléchargement prend quelques minutes. Quand tu vois « &gt;&gt;&gt; », tu peux déjà discuter avec elle dans la fenêtre ; tape /bye pour
            quitter. Les noms de modèles évoluent vite : la liste à jour est sur{' '}
            <a href="https://ollama.com/library" target="_blank" rel="noreferrer">
              ollama.com/library
            </a>
            .
          </p>
        </li>
        <li>
          <h2>Branche-la à tes applis</h2>
          <p>
            {appliMere
              ? 'Tu es dans l’appli Nido : elle se connecte toute seule à ton IA locale. Teste-la ci-dessous et choisis le modèle à utiliser.'
              : 'Le plus simple : installe l’appli Nido sur ton ordinateur, elle se connecte toute seule à ton IA locale. Tu peux quand même tester ici.'}
          </p>
          <div className="p-ai-test">
            <Segmented
              value={outil}
              onChange={(v) => (setOutil(v), setState({ k: 'idle' }))}
              options={[
                { v: 'ollama', l: 'Ollama' },
                { v: 'lmstudio', l: 'LM Studio' },
              ]}
            />
            <button className="p-btn" onClick={() => void test()} disabled={state.k === 'test'}>
              {state.k === 'test' ? <span className="p-spin" /> : 'Tester mon IA locale'}
            </button>
          </div>
          {state.k === 'ok' && (
            <div className="p-ai-result ok">
              <p>✓ {IA_OUTILS[outil].nom} répond. Choisis le modèle que tes applis utiliseront :</p>
              {state.modeles?.length ? (
                <div className="p-chips">
                  {state.modeles.map((m) => (
                    <button key={m} className={`p-chip ${prefs.ia_locale?.modele === m ? 'on' : ''}`} onClick={() => choisir(m)}>
                      {prefs.ia_locale?.modele === m ? '★ ' : ''}
                      {m}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="p-muted">Aucun modèle installé : refais l’étape 3.</p>
              )}
            </div>
          )}
          {state.k === 'ko' && (
            <div className="p-ai-result ko">
              <p>
                Pas de réponse. Vérifie que {IA_OUTILS[outil].nom} est bien lancé.
                {!appliMere && ' Depuis un simple navigateur, il faut aussi l’autoriser (voir « Pour aller plus loin »).'}
              </p>
            </div>
          )}
          {prefs.ia_locale && (
            <p className="p-muted small">
              Modèle retenu : <b>{prefs.ia_locale.modele}</b> ({IA_OUTILS[prefs.ia_locale.outil].nom}), enregistré sur tous tes appareils.
            </p>
          )}
        </li>
      </ol>

      <details className="p-section p-details">
        <summary>Pour aller plus loin</summary>
        <h3>Préférer une interface graphique : LM Studio</h3>
        <p>
          <a href="https://lmstudio.ai" target="_blank" rel="noreferrer">
            LM Studio
          </a>{' '}
          permet de chercher et télécharger des modèles à la souris. Dans l’onglet <i>Developer</i>, active <i>Start server</i> (adresse
          http://127.0.0.1:1234), puis choisis LM Studio dans le test ci-dessus.
        </p>
        <h3>Utiliser l’IA locale depuis un navigateur</h3>
        <p>Par sécurité, Ollama n’accepte pas les sites web par défaut. Pour autoriser ce portail, quitte Ollama puis relance-le ainsi :</p>
        <p>Mac / Linux :</p>
        <Copy text={`OLLAMA_ORIGINS=${location.origin} ollama serve`} />
        <p>Windows (PowerShell) :</p>
        <Copy text={`$env:OLLAMA_ORIGINS="${location.origin}"; ollama serve`} />
        <h3>Questions fréquentes</h3>
        <p>
          <b>C’est lent ?</b> Prends un modèle plus petit, ferme les logiciels gourmands. <b>C’est aussi bon que ChatGPT ?</b> Un peu moins pour les
          questions pointues, mais très bien pour le quotidien. <b>Ça marche sans internet ?</b> Oui, une fois le modèle téléchargé.
        </p>
      </details>
    </div>
  );
}

/* =========================================================================
   Connexion / création de compte
   ========================================================================= */

function Login() {
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [prenom, setPrenom] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const auth = hubAuth();
    try {
      if (mode === 'in') {
        const { error } = await auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else if (mode === 'up') {
        const { data, error } = await auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: location.origin, data: { prenom: prenom.trim() } },
        });
        if (error) throw error;
        if (data.session && prenom.trim()) {
          await saveProfile(data.session.user.id, { prenom: prenom.trim(), nom: '', surnom: '', avatar: '', preferences: cachedPrefs() }).catch(() => {});
        }
        if (!data.session) setMsg({ ok: true, text: 'Compte créé ! Clique sur le lien reçu par e-mail pour l’activer.' });
      } else {
        const { error } = await auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin });
        if (error) throw error;
        setMsg({ ok: true, text: 'E-mail envoyé : suis le lien pour choisir un nouveau mot de passe.' });
      }
    } catch (err) {
      setMsg({ ok: false, text: authMessage((err as Error).message) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-auth">
      <div className="p-aurora" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <section className="p-auth-hero">
        <Logo big />
        <h1>
          Toutes tes applis,
          <br />
          <span className="p-grad">un seul endroit.</span>
        </h1>
        <p>Un compte, tes réglages partout : sur ton téléphone, ton PC et ton Mac.</p>
        <div className="p-floating" aria-hidden>
          <span>🔧</span>
          <span>🪚</span>
          <span>🗣️</span>
          <span>✨</span>
        </div>
      </section>
      <form className="p-auth-card" onSubmit={submit}>
        {mode !== 'reset' ? (
          <div className="p-seg wide" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'in'} className={mode === 'in' ? 'on' : ''} onClick={() => (setMode('in'), setMsg(null))}>
              Se connecter
            </button>
            <button type="button" role="tab" aria-selected={mode === 'up'} className={mode === 'up' ? 'on' : ''} onClick={() => (setMode('up'), setMsg(null))}>
              Créer un compte
            </button>
          </div>
        ) : (
          <h2>Mot de passe oublié</h2>
        )}
        {mode === 'up' && <Field label="Prénom" value={prenom} onChange={setPrenom} autoComplete="given-name" />}
        <Field label="E-mail" type="email" required value={email} onChange={setEmail} autoComplete="email" />
        {mode !== 'reset' && (
          <Field
            label="Mot de passe"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={setPassword}
            autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
          />
        )}
        <button className="p-btn big" type="submit" disabled={busy}>
          {busy ? <span className="p-spin" /> : mode === 'in' ? 'Se connecter' : mode === 'up' ? 'Créer mon compte' : 'Recevoir le lien'}
        </button>
        {msg && <p className={msg.ok ? 'p-ok' : 'p-error'}>{msg.text}</p>}
        <button type="button" className="p-link" onClick={() => (setMode(mode === 'reset' ? 'in' : 'reset'), setMsg(null))}>
          {mode === 'reset' ? '← Retour' : 'Mot de passe oublié ?'}
        </button>
      </form>
    </div>
  );
}

/** Après le lien « mot de passe oublié » : choisir le nouveau mot de passe. */
function NewPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const { error } = await hubAuth().updateUser({ password });
    if (error) setMsg(authMessage(error.message));
    else onDone();
  };
  return (
    <div className="p-auth solo">
      <div className="p-aurora" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <form className="p-auth-card" onSubmit={submit}>
        <h2>Nouveau mot de passe</h2>
        <Field label="Mot de passe" type="password" required minLength={6} value={password} onChange={setPassword} autoComplete="new-password" />
        <button className="p-btn big" type="submit">
          Enregistrer
        </button>
        {msg && <p className="p-error">{msg}</p>}
      </form>
    </div>
  );
}

/* =========================================================================
   Petits composants
   ========================================================================= */

const sectionId = (title: string) => `reglages-${title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="p-section" id={sectionId(title)}>
      <div className="p-section-head">
        <h2>{title}</h2>
        {hint && <p>{hint}</p>}
      </div>
      <div className="p-section-body">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="p-row">
      <span className="p-row-label">{label}</span>
      {children}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  ...rest
}: { label: string; value: string; onChange: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <label className="p-field">
      <span>{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
    </label>
  );
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { v: T; l: string }[] }) {
  return (
    <div className="p-seg" role="radiogroup">
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)}>
          {o.l}
        </button>
      ))}
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`p-toggle ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)} />;
}

function Avatar({ emoji, name }: { emoji: string; name: string }) {
  return <span className="p-avatar">{emoji || (name[0] ?? '?').toUpperCase()}</span>;
}

function Logo({ big }: { big?: boolean }) {
  return (
    <svg className={`p-logo ${big ? 'big' : ''}`} viewBox="0 0 32 32" aria-hidden>
      <ellipse cx="12" cy="12.6" rx="4.4" ry="5.6" fill="#f6c46a" />
      <ellipse cx="19.4" cy="11.8" rx="4.4" ry="5.8" fill="#ffe3ad" />
      <path d="M2.5 15.2H29.5Q29.5 27.5 16 27.5Q2.5 27.5 2.5 15.2Z" style={{ fill: 'var(--p-accent)' }} />
      <g fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" opacity=".6">
        <path d="M4.6 18.6Q16 22.6 27.4 18.6" />
        <path d="M7 22.4Q16 25.6 25 22.4" />
      </g>
      <g strokeWidth="1.8" strokeLinecap="round" style={{ stroke: 'var(--p-accent)' }}>
        <path d="M3.2 15.4L.8 13.4" />
        <path d="M28.8 15.4L31.2 13.2" />
      </g>
    </svg>
  );
}

const svg = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
function IconGrid() {
  return (
    <svg {...svg}>
      <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
    </svg>
  );
}
function IconGear() {
  return (
    <svg {...svg}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  );
}
function IconSpark() {
  return (
    <svg {...svg}>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
      <path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />
    </svg>
  );
}
function IconLogout() {
  return (
    <svg {...svg} width={18} height={18}>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="M16 17l5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}
function IconEyeOff() {
  return (
    <svg {...svg} width={16} height={16}>
      <path d="M17.9 17.9A10 10 0 0 1 12 20c-7 0-10-8-10-8a18 18 0 0 1 4.1-5.9M9.9 4.2A9 9 0 0 1 12 4c7 0 10 8 10 8a18 18 0 0 1-2.2 3.2" />
      <path d="M14.1 14.1a3 3 0 1 1-4.2-4.2" />
      <path d="M2 2l20 20" />
    </svg>
  );
}
function IconBook() {
  return (
    <svg {...svg}>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z" />
      <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
    </svg>
  );
}
function IconInbox() {
  return (
    <svg {...svg}>
      <path d="M22 12h-6l-2 3h-4l-2-3H2" />
      <path d="M5.5 5.1L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z" />
    </svg>
  );
}
function IconChart() {
  return (
    <svg {...svg}>
      <path d="M3 3v18h18" />
      <path d="M7 15l4-4 3 3 5-6" />
    </svg>
  );
}
