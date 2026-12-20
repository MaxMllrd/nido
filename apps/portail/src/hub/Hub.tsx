import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { App as Menuiserie } from '../ui/App';
import { authMessage, hubAuth, latestDownloads, visitorPlatform, type Download, type Platform, type Session } from './auth';
import { openAtelier } from './apps';
import {
  ACCENTS,
  CATEGORIES,
  PROVIDERS,
  applyPrefs,
  arrange,
  cachedPrefs,
  deleteApiKey,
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
 * Portail « Mes ateliers » : connexion ou création de compte dès l'arrivée,
 * puis l'espace perso avec ses applis, ses réglages (profil, apparence, applis
 * masquées, clés API) et un onglet suggestion. Tout est stocké dans Supabase,
 * donc identique sur le site, le mobile, Windows et Mac.
 */
const MENUISERIE_HASH = '#menuiserie';
type Page = 'applis' | 'reglages' | 'suggestion';
const pageFromHash = (): Page => (location.hash === '#reglages' ? 'reglages' : location.hash === '#suggestion' ? 'suggestion' : 'applis');

applyPrefs(cachedPrefs());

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

  if (session === undefined) return <div className="p-boot" aria-busy="true" />;
  if (!session) return <Login />;
  if (recovering) return <NewPassword onDone={() => setRecovering(false)} />;

  if (hash === MENUISERIE_HASH) {
    return (
      <>
        <nav className="p-backbar no-print" aria-label="Retour au portail">
          <a href="#">
            <span aria-hidden>←</span> Mes ateliers
          </a>
        </nav>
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

  useEffect(() => {
    document.title = page === 'reglages' ? 'Réglages · Mes ateliers' : page === 'suggestion' ? 'Suggestion · Mes ateliers' : 'Mes ateliers';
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
  const menu = profile?.preferences.menu ?? cachedPrefs().menu;

  return (
    <div className="p-shell" data-menu={menu}>
      <Nav page={page} name={name} avatar={profile?.avatar ?? ''} email={session.user.email ?? ''} />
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
        {page === 'suggestion' && <SuggestionPage from={[profile?.prenom, profile?.nom].filter(Boolean).join(' ') || session.user.email || ''} />}
      </main>
    </div>
  );
}

const NAV: { id: Page; label: string; icon: ReactNode }[] = [
  { id: 'applis', label: 'Mes applis', icon: <IconGrid /> },
  { id: 'reglages', label: 'Réglages', icon: <IconGear /> },
  { id: 'suggestion', label: 'Suggestion', icon: <IconSpark /> },
];

function Nav({ page, name, avatar, email }: { page: Page; name: string; avatar: string; email: string }) {
  return (
    <nav className="p-nav" aria-label="Menu principal">
      <a className="p-brand" href="#">
        <Logo />
        <span>Mes ateliers</span>
      </a>
      <ul>
        {NAV.map((n) => (
          <li key={n.id}>
            <a href={n.id === 'applis' ? '#' : `#${n.id}`} className={page === n.id ? 'on' : ''} aria-current={page === n.id ? 'page' : undefined}>
              {n.icon}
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
        <button className="p-icon-btn" onClick={() => void hubAuth().signOut()} title="Se déconnecter" aria-label="Se déconnecter">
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
      <button className="p-card-hit" onClick={() => openAtelier(app)} aria-label={`Ouvrir ${app.nom}`} />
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
        {offered.length > 0 && (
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
        <Row label="Menu">
          <Segmented
            value={p.menu}
            onChange={(menu) => onPrefs({ menu })}
            options={[
              { v: 'auto', l: 'Adaptatif' },
              { v: 'lateral', l: 'Sur le côté' },
              { v: 'bas', l: 'En bas' },
            ]}
          />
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
        <button className="p-btn ghost danger" onClick={() => void hubAuth().signOut()}>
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

function SuggestionPage({ from }: { from: string }) {
  const [cat, setCat] = useState('evolution');
  const [msg, setMsg] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const mailto = await sendSuggestion(cat, msg.trim(), from);
      location.href = mailto;
      setSent(true);
      setMsg('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-page p-narrow">
      <header className="p-page-head">
        <h1>Une idée ?</h1>
      </header>
      <p className="p-sub">Une évolution, une nouvelle appli, un souci… Max lit tout.</p>
      {sent ? (
        <div className="p-card p-done">
          <span className="p-done-icon">💌</span>
          <h2>Merci !</h2>
          <p>Ton application e-mail s’est ouverte avec le message prêt : il ne reste qu’à appuyer sur Envoyer.</p>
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
            {busy ? '…' : 'Envoyer la suggestion'}
          </button>
        </form>
      )}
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
          <span>🇬🇧</span>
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

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="p-section">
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
    <span className={`p-logo ${big ? 'big' : ''}`} aria-hidden>
      <i />
      <i />
      <i />
      <i />
    </span>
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
