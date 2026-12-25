import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { authMessage, hubAuth } from './auth';

/**
 * Double authentification (TOTP : Google Authenticator, Aegis, 2FAS, Bitwarden…),
 * gérée par Supabase Auth, gratuite.
 *
 * - Réglages › Compte : activer (QR code + code de vérification) ou désactiver.
 * - À la connexion : si le compte a la double authentification, l'écran demande le
 *   code à 6 chiffres avant d'ouvrir Nido (session « aal2 »).
 * - Côté serveur, l'administration exige une session aal2 (voir la migration
 *   portail_admin_double_auth) : un mot de passe volé ne suffit pas pour administrer.
 */

export type Assurance = { actuel: string | null; requis: string | null };

/** Niveau de la session actuelle et niveau que le compte peut atteindre. */
export function useAssurance(sessionId: string | null): [Assurance | null, () => void] {
  const [a, setA] = useState<Assurance | null>(null);
  const relire = useCallback(() => {
    void hubAuth()
      .mfa.getAuthenticatorAssuranceLevel()
      .then(({ data }) => setA({ actuel: data?.currentLevel ?? null, requis: data?.nextLevel ?? null }), () => setA({ actuel: null, requis: null }));
  }, []);
  useEffect(() => {
    if (sessionId) relire();
    else setA(null);
  }, [sessionId, relire]);
  return [a, relire];
}

export const nettoyer = (code: string) => code.replace(/\D/g, '').slice(0, 6);

async function premierFacteur(): Promise<string | null> {
  const { data, error } = await hubAuth().mfa.listFactors();
  if (error) throw error;
  return data.totp.find((f) => f.status === 'verified')?.id ?? null;
}

/** Redemande le code à 6 chiffres pour une action sensible (la session garde le moment de la vérification). */
export async function verifierCode(code: string): Promise<void> {
  try {
    const factorId = await premierFacteur();
    if (!factorId) throw new Error('Active d’abord la double authentification dans les réglages.');
    const { error } = await hubAuth().mfa.challengeAndVerify({ factorId, code });
    if (error) throw error;
  } catch (err) {
    throw new Error(messageCode((err as Error).message));
  }
}

/** Écran affiché après le mot de passe, tant que le code n'est pas saisi. */
export function CodeDoubleAuth({ onOk, onSortir }: { onOk: () => void; onSortir: () => void }) {
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const factorId = await premierFacteur();
      if (!factorId) return onOk();
      const { error } = await hubAuth().mfa.challengeAndVerify({ factorId, code });
      if (error) throw error;
      onOk();
    } catch (err) {
      setMsg(messageCode((err as Error).message));
      setCode('');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="p-auth solo">
      <div className="p-aurora" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <form className="p-auth-card" onSubmit={submit}>
        <h2>Code de vérification</h2>
        <p className="p-sub">Ouvre ton appli d’authentification et saisis le code à 6 chiffres affiché pour Nido.</p>
        <label className="p-field">
          <span>Code</span>
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            required
            autoFocus
            value={code}
            onChange={(e) => setCode(nettoyer(e.target.value))}
          />
        </label>
        <button className="p-btn big" type="submit" disabled={busy || code.length !== 6}>
          {busy ? <span className="p-spin" /> : 'Valider'}
        </button>
        {msg && <p className="p-error">{msg}</p>}
        <button type="button" className="p-btn ghost" onClick={onSortir}>
          Se déconnecter
        </button>
      </form>
    </div>
  );
}

/** Réglages › Compte : activer ou désactiver la double authentification. */
export function ReglageDoubleAuth({ onChange }: { onChange?: () => void }) {
  const [actif, setActif] = useState<boolean | null>(null);
  const [inscription, setInscription] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const relire = useCallback(() => {
    premierFacteur().then((id) => setActif(!!id), () => setActif(false));
  }, []);
  useEffect(relire, [relire]);

  const commencer = async () => {
    setBusy(true);
    setMsg(null);
    try {
      // Une inscription commencée puis abandonnée bloque la suivante : on la retire d'abord.
      const { data } = await hubAuth().mfa.listFactors();
      for (const f of data?.all ?? []) if (f.status === 'unverified') await hubAuth().mfa.unenroll({ factorId: f.id });
      const { data: e, error } = await hubAuth().mfa.enroll({ factorType: 'totp', friendlyName: `Nido ${new Date().toLocaleDateString('fr-FR')}` });
      if (error) throw error;
      setInscription({ id: e.id, qr: e.totp.qr_code, secret: e.totp.secret });
    } catch (err) {
      setMsg({ ok: false, t: authMessage((err as Error).message) });
    } finally {
      setBusy(false);
    }
  };

  const verifier = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!inscription) return;
    setBusy(true);
    const { error } = await hubAuth().mfa.challengeAndVerify({ factorId: inscription.id, code });
    setBusy(false);
    if (error) return setMsg({ ok: false, t: messageCode(error.message) });
    setInscription(null);
    setCode('');
    setMsg({ ok: true, t: 'Double authentification activée. Le code te sera demandé à chaque nouvelle connexion.' });
    relire();
    onChange?.();
  };

  const desactiver = async () => {
    if (!confirm('Désactiver la double authentification ? Ton compte ne sera plus protégé que par le mot de passe.')) return;
    setBusy(true);
    try {
      const id = await premierFacteur();
      if (id) {
        const { error } = await hubAuth().mfa.unenroll({ factorId: id });
        if (error) throw error;
      }
      setMsg({ ok: true, t: 'Double authentification désactivée.' });
      relire();
      onChange?.();
    } catch (err) {
      setMsg({ ok: false, t: authMessage((err as Error).message) });
    } finally {
      setBusy(false);
    }
  };

  if (actif === null) return null;
  return (
    <div className="p-mfa">
      <div className="p-row">
        <span className="p-row-label">Double authentification</span>
        {actif ? <span className="p-ok">Activée</span> : <span className="p-muted">Désactivée</span>}
      </div>
      {!actif && !inscription && (
        <>
          <p className="p-muted">
            En plus du mot de passe, un code à 6 chiffres donné par une appli gratuite (Aegis, 2FAS, Google Authenticator, Bitwarden…).
            Obligatoire pour l’administration.
          </p>
          <button className="p-btn ghost" onClick={() => void commencer()} disabled={busy}>
            Activer la double authentification
          </button>
        </>
      )}
      {inscription && (
        <form className="p-mfa-inscription" onSubmit={verifier}>
          <p>1. Scanne ce QR code avec ton appli d’authentification.</p>
          <img src={inscription.qr} alt="QR code de la double authentification" width={180} height={180} />
          <p className="p-muted">
            Ou saisis cette clé à la main : <code>{inscription.secret}</code>
          </p>
          <p>2. Saisis le code à 6 chiffres affiché.</p>
          <div className="p-key-form">
            <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required placeholder="123456" value={code} onChange={(e) => setCode(nettoyer(e.target.value))} />
            <button className="p-btn small" disabled={busy || code.length !== 6}>
              Vérifier
            </button>
            <button type="button" className="p-btn ghost small" onClick={() => (setInscription(null), setMsg(null))}>
              Annuler
            </button>
          </div>
        </form>
      )}
      {actif && (
        <button className="p-btn ghost" onClick={() => void desactiver()} disabled={busy}>
          Désactiver
        </button>
      )}
      {msg && <p className={msg.ok ? 'p-ok' : 'p-error'}>{msg.t}</p>}
    </div>
  );
}

function messageCode(raw: string): string {
  const m = raw.toLowerCase();
  if (m.includes('invalid') || m.includes('expired')) return 'Code incorrect ou expiré : réessaie avec le code affiché maintenant.';
  if (m.includes('aal2')) return 'Pour cela, reconnecte-toi avec ton code de vérification.';
  return authMessage(raw);
}
