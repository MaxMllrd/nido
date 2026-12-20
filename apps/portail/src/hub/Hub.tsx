import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { App } from '../ui/App';
import { authMessage, hubAuth, latestDownload, type Download, type Session } from './auth';
import { MECANIQUE_URL, type SoftwareFolder } from './links';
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
        <div className="hub-backbar no-print">
          <a href="#" onClick={() => setInMenuiserie(false)}>
            <span aria-hidden>←</span> Mes ateliers
          </a>
        </div>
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
      <footer className="hub-foot">Auto dIAg · dIAy — un seul compte pour les deux ateliers</footer>
    </div>
  );
}

function Choice() {
  return (
    <main className="hub-main">
      <p className="hub-lead">Quel atelier veux-tu ouvrir ?</p>
      <div className="hub-cards">
        <AppCard
          kind="meca"
          name={
            <>
              Auto d<b>IA</b>g
            </>
          }
          title="Atelier mécanique"
          text="Diagnostic auto, codes défaut expliqués, garage, entretien, pièces et assistant IA."
          onOpen={() => location.assign(MECANIQUE_URL)}
          folder="autodiag"
          note="Le branchement sur la voiture (ELM327) se fait avec le logiciel PC."
        />
        <AppCard
          kind="bois"
          name={
            <>
              d<b>IA</b>y
            </>
          }
          title="Atelier menuiserie"
          text="Conception de meubles, plans cotés, débit, calepinage, liste d’achat et stock."
          onOpen={() => {
            location.hash = MENUISERIE_HASH;
          }}
          folder="diay"
        />
      </div>
      <p className="hub-small">Les logiciels PC sont remplacés automatiquement à chaque nouvelle version.</p>
    </main>
  );
}

function AppCard(props: {
  kind: 'meca' | 'bois';
  name: ReactNode;
  title: string;
  text: string;
  note?: string;
  onOpen: () => void;
  folder: SoftwareFolder;
}) {
  const [dl, setDl] = useState<Download | null | undefined>(undefined);
  const [dlError, setDlError] = useState(false);
  useEffect(() => {
    latestDownload(props.folder).then(setDl, () => setDlError(true));
  }, [props.folder]);

  // Le lien signé expire : on en redemande un au moment du clic.
  const download = async () => {
    try {
      const fresh = await latestDownload(props.folder);
      if (fresh) location.assign(fresh.url);
    } catch {
      setDlError(true);
    }
  };

  return (
    <section className={`hub-card hub-${props.kind}`}>
      <div className="hub-card-top">
        <div className="hub-card-icon" aria-hidden>
          {props.kind === 'meca' ? '🔧' : '🪚'}
        </div>
        <div>
          <div className="hub-card-name">{props.name}</div>
          <h2>{props.title}</h2>
        </div>
      </div>
      <p>{props.text}</p>
      {props.note && <p className="hub-small">{props.note}</p>}
      <div className="hub-card-actions">
        <button className="hub-primary" onClick={props.onOpen}>
          Ouvrir
        </button>
        <button className="hub-secondary" onClick={() => void download()} disabled={!dl}>
          ⬇ Logiciel Windows
        </button>
      </div>
      <p className="hub-small hub-dl">
        {dlError
          ? 'Téléchargement indisponible pour l’instant.'
          : dl === undefined
            ? 'Recherche de la dernière version…'
            : dl === null
              ? 'Pas encore de version PC publiée.'
              : `Version du ${new Date(dl.date).toLocaleDateString('fr-FR')}${dl.sizeMb ? ` · ${String(dl.sizeMb).replace('.', ',')} Mo` : ''}`}
      </p>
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
