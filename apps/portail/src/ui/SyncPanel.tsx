import { useEffect, useState } from 'react';
import { DEFAULT_SUPABASE_KEY, DEFAULT_SUPABASE_URL } from '../config';
import { loadCloudConfig, type CloudSync, type SyncStatus } from '../storage/sync';
import { Section } from './fields';

export function useSyncStatus(sync: CloudSync): SyncStatus {
  const [s, setS] = useState(sync.status);
  useEffect(() => sync.subscribe(setS), [sync]);
  return s;
}

const LABEL: Record<SyncStatus['state'], string> = {
  'not-configured': 'Synchro non configurée',
  'signed-out': 'Non connecté',
  syncing: 'Synchronisation…',
  synced: 'Synchronisé',
  offline: 'Hors ligne, synchro au retour du réseau',
  error: 'Erreur de synchro',
};

const ICON: Record<SyncStatus['state'], string> = {
  'not-configured': '☁︎',
  'signed-out': '☁︎',
  syncing: '⟳',
  synced: '✓',
  offline: '⚠︎',
  error: '⚠︎',
};

export function SyncBadge({ sync, onClick }: { sync: CloudSync; onClick: () => void }) {
  const s = useSyncStatus(sync);
  return (
    <button className={`sync-badge sync-${s.state}`} onClick={onClick} title={s.error ?? LABEL[s.state]}>
      <span aria-hidden>{ICON[s.state]}</span>
      <span className="sync-label">{LABEL[s.state]}</span>
    </button>
  );
}

export function SyncPanel({ sync }: { sync: CloudSync }) {
  const s = useSyncStatus(sync);
  const cfg = loadCloudConfig() ?? { url: DEFAULT_SUPABASE_URL, anonKey: DEFAULT_SUPABASE_KEY };
  const [url, setUrl] = useState(cfg?.url ?? '');
  const [key, setKey] = useState(cfg?.anonKey ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setMsg(null);
    try {
      const text = await fn();
      if (text) setMsg({ ok: true, text });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Compte et synchronisation" aside={<span className={`badge sync-${s.state}`}>{LABEL[s.state]}</span>}>
      {s.state === 'not-configured' && (
        <>
          <p className="muted">
            Relie dIAy à ton projet Supabase (gratuit) pour retrouver tes projets et tes prix sur tous tes appareils. Dans Supabase : Project Settings, puis API. Copie la « Project URL » et la clé « publishable » (ou « anon public »).
          </p>
          <form
            className="fields"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await sync.configure({ url, anonKey: key });
                return 'Projet Supabase enregistré : crée ton compte ou connecte-toi.';
              });
            }}
          >
            <label className="field">
              <span className="field-label">Project URL</span>
              <input className="text" placeholder="https://xxxx.supabase.co" value={url} onChange={(e) => setUrl(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Clé publishable / anon</span>
              <input className="text" placeholder="sb_publishable_…" value={key} onChange={(e) => setKey(e.target.value)} />
            </label>
            <button type="submit" disabled={busy || !url || !key}>
              Enregistrer
            </button>
          </form>
        </>
      )}

      {s.state === 'signed-out' && (
        <>
          <p className="muted">Connecte-toi avec le même compte sur chaque appareil.</p>
          <form
            className="fields"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => sync.signIn(email, password));
            }}
          >
            <label className="field">
              <span className="field-label">E-mail</span>
              <input className="text" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Mot de passe</span>
              <input className="text" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <div className="actions">
              <button type="submit" disabled={busy || !email || !password}>
                Se connecter
              </button>
              <button
                type="button"
                disabled={busy || !email || !password}
                onClick={() =>
                  void run(async () => {
                    const confirm = await sync.signUp(email, password);
                    return confirm ? 'Compte créé : clique sur le lien reçu par e-mail, puis connecte-toi ici.' : 'Compte créé, synchronisation en cours.';
                  })
                }
              >
                Créer le compte
              </button>
            </div>
          </form>
          <button className="link" onClick={() => void sync.forget()}>
            Changer de projet Supabase
          </button>
        </>
      )}

      {s.email && s.state !== 'signed-out' && (
        <>
          <p>
            Connecté : <strong>{s.email}</strong>
            {s.lastSync && <span className="muted"> · dernière synchro à {new Date(s.lastSync).toLocaleTimeString('fr-FR')}</span>}
          </p>
          {s.error && <p className="warn warn-error">{s.error}</p>}
          <div className="actions">
            <button disabled={s.state === 'syncing'} onClick={() => void sync.syncNow()}>
              Synchroniser maintenant
            </button>
            <button onClick={() => void sync.signOut()}>Se déconnecter</button>
          </div>
        </>
      )}

      {msg && <p className={`warn ${msg.ok ? 'warn-info' : 'warn-error'}`}>{msg.text}</p>}
    </Section>
  );
}
