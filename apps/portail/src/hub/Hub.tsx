import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { App } from '../ui/App';
import { authMessage, hubAuth, latestDownloads, visitorPlatform, type Download, type Platform, type Session } from './auth';
import { ATELIERS, openAtelier, type Atelier } from './apps';
import './hub.css';

/**
 * Page d'accueil du site : on se connecte (ou on crée son compte), puis on
 * choisit l'atelier : mécanique (Auto dIAg) ou menuiserie (dIAy). Chaque
 * atelier a aussi son logiciel Windows à télécharger.
 */
const MENUISERIE_HASH = '#menuiserie';


export function Hub() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [inMenuiserie, setInMenuiserie] = useState(() => location.hash === MENUISERIE_HASH);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    const auth = hubAuth();
    void auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = auth.onAuthStateChange((e, s) => {
      setSession(s);
      if (e === 'PASSWORD_RECOVERY') setRecovering(true);
    });
    const onHash = () => setInMenuiserie(location.hash === MENUISERIE_HASH);
    window.addEventListener('hashchange', onHash);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  useEffect(() => {
    if (!inMenuiserie) document.title = 'Mes ateliers';
  }, [inMenuiserie, session]);

  if (session === undefined) return <div className="hub hub-loading" aria-busy="true" />;

  if (inMenuiserie && session) {
    return (
      <>
        <nav className="hub-backbar no-print" aria-label="Changer d'appli">
          <a href="#" onClick={() => setInMenuiserie(false)}>
            <span aria-hidden>←</span> Mes ateliers
          </a>
          <span className="hub-switch">
            {ATELIERS.filter((a) => a.id !== 'menuiserie').map((a) => (
              <a key={a.id} href={a.adresse} onClick={(e) => (e.preventDefault(), openAtelier(a))}>
                <span aria-hidden>{a.icone}</span> {a.nom}
              </a>
            ))}
          </span>
        </nav>
        <App />
      </>
    );
  }

  return (
    <div className="hub">
      <header className="hub-head">
        <div className="hub-logo" aria-hidden>
          <span className="m">⚙</span>
          <span className="w">◢</span>
        </div>
        <h1>Mes ateliers</h1>
        {session && (
          <div className="hub-user">
            <span>{session.user.email}</span>
            <button className="hub-link" onClick={() => void hubAuth().signOut()}>
              Se déconnecter
            </button>
          </div>
        )}
      </header>
      {session && recovering ? <NewPassword onDone={() => setRecovering(false)} /> : session ? <Choice /> : <Login />}
      <footer className="hub-foot">Un seul compte pour tous tes ateliers</footer>
    </div>
  );
}

function Choice() {
  return (
    <main className="hub-main">
      <p className="hub-lead">Quel atelier veux-tu ouvrir ?</p>
      <div className="hub-cards">
        {ATELIERS.map((a) => (
          <AppCard key={a.id} app={a} />
        ))}
      </div>
      <p className="hub-small">Les logiciels PC sont remplacés automatiquement à chaque nouvelle version.</p>
    </main>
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

function AppCard({ app }: { app: Atelier }) {
  const folder = app.logiciel;
  const mine = visitorPlatform();
  const [dls, setDls] = useState<Partial<Record<Platform, Download>> | undefined>(undefined);
  const [dlError, setDlError] = useState(false);
  useEffect(() => {
    if (folder) latestDownloads(folder).then(setDls, () => setDlError(true));
  }, [folder]);

  // Le lien signé expire : on en redemande un au moment du clic.
  const download = async (platform: Platform) => {
    try {
      const fresh = folder ? (await latestDownloads(folder))[platform] : undefined;
      if (fresh) location.assign(fresh.url);
    } catch {
      setDlError(true);
    }
  };

  // Sur un ordinateur : le bouton propose la version de son système. Ailleurs : les deux.
  const offered: Platform[] = mine ? [mine] : ['windows', 'mac'];
  const others = (['windows', 'mac'] as Platform[]).filter((p) => !offered.includes(p) && dls?.[p]);
  const main = mine ? dls?.[mine] : undefined;

  return (
    <section className="hub-card" style={{ '--c': app.couleur, '--cl': app.couleurClaire } as CSSProperties}>
      {app.miniature && (
        <button className="hub-thumb" onClick={() => openAtelier(app)} aria-label={`Ouvrir ${app.nom}`}>
          <img src={app.miniature} alt="" loading="lazy" />
          <span className="hub-thumb-open">Ouvrir ›</span>
        </button>
      )}
      <div className="hub-card-top">
        <div className="hub-card-icon" aria-hidden>
          {app.icone}
        </div>
        <div>
          <div className="hub-card-name">
            <AppName name={app.nom} />
          </div>
          <h2>{app.atelier}</h2>
        </div>
      </div>
      <p>{app.description}</p>
      {app.note && <p className="hub-small">{app.note}</p>}
      <div className="hub-card-actions">
        <button className="hub-primary" onClick={() => openAtelier(app)}>
          Ouvrir
        </button>
        {folder &&
          offered.map((p) => (
            <button key={p} className="hub-secondary" onClick={() => void download(p)} disabled={!dls?.[p]}>
              ⬇ {mine ? 'Télécharger' : PLATFORM_LABEL[p]}
              {mine && <span className="hub-os">pour {PLATFORM_LABEL[p]}</span>}
            </button>
          ))}
      </div>
      {folder && (
        <p className="hub-small hub-dl">
          {dlError
            ? 'Téléchargement indisponible pour l’instant.'
            : dls === undefined
              ? 'Recherche de la dernière version…'
              : mine && !main
                ? `Pas encore de version ${PLATFORM_LABEL[mine]} publiée.`
                : main
                  ? `Version du ${new Date(main.date).toLocaleDateString('fr-FR')}${main.sizeMb ? ` · ${String(main.sizeMb).replace('.', ',')} Mo` : ''}`
                  : 'Logiciel pour ordinateur.'}
          {others.map((p) => (
            <button key={p} className="hub-link small hub-other" onClick={() => void download(p)}>
              Version {PLATFORM_LABEL[p]}
            </button>
          ))}
        </p>
      )}
    </section>
  );
}

function Login() {
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
          options: { emailRedirectTo: location.origin },
        });
        if (error) throw error;
        if (!data.session) setMsg({ ok: true, text: 'Compte créé ! Clique sur le lien reçu par e-mail, puis connecte-toi.' });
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
    <main className="hub-main">
      <form className="hub-login" onSubmit={submit}>
        <div className="hub-tabs" role="tablist">
          <button type="button" className={mode === 'in' ? 'on' : ''} onClick={() => setMode('in')}>
            Se connecter
          </button>
          <button type="button" className={mode === 'up' ? 'on' : ''} onClick={() => setMode('up')}>
            Créer un compte
          </button>
        </div>
        <label>
          E-mail
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode !== 'reset' && (
          <label>
            Mot de passe
            <input
              type="password"
              autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        <button className="hub-primary" type="submit" disabled={busy}>
          {busy ? '…' : mode === 'in' ? 'Se connecter' : mode === 'up' ? 'Créer mon compte' : 'Recevoir le lien'}
        </button>
        {msg && <p className={msg.ok ? 'hub-ok' : 'hub-error'}>{msg.text}</p>}
        <button type="button" className="hub-link" onClick={() => setMode(mode === 'reset' ? 'in' : 'reset')}>
          {mode === 'reset' ? 'Retour' : 'Mot de passe oublié ?'}
        </button>
      </form>
    </main>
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
    <main className="hub-main">
      <form className="hub-login" onSubmit={submit}>
        <h2>Nouveau mot de passe</h2>
        <label>
          Mot de passe
          <input type="password" autoComplete="new-password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button className="hub-primary" type="submit">
          Enregistrer
        </button>
        {msg && <p className="hub-error">{msg}</p>}
      </form>
    </main>
  );
}
