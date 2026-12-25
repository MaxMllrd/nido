import { startAuthentication, startRegistration, browserSupportsWebAuthn, platformAuthenticatorIsAvailable } from '@simplewebauthn/browser';
import { DEFAULT_SUPABASE_URL } from '../config';
import { hub, hubAuth } from './auth';

/**
 * Porte blindée de Nido (voir la migration porte_blindee et la fonction « porte ») :
 * - entrer = mot de passe + clé de CET appareil (Face ID, Touch ID, Windows Hello) ou, en secours,
 *   un code de double authentification tout frais ;
 * - la porte se referme seule après quelques minutes sans activité (5 par défaut), et dès que Nido
 *   reste plus de 30 secondes en arrière-plan ; le serveur applique le délai de son côté.
 */

export type EtatPorte = { ouverte: boolean; jusqua: string | null; delai: number; approuves: number; en_attente: number };
export type Appareil = { id: string; nom: string; etat: 'en_attente' | 'approuve'; cree_le: string; approuve_le: string | null; vu_le: string | null };

/** Appareil enregistré dans CE navigateur (pour proposer Face ID tout de suite). */
const CLE_LOCALE = 'nido.appareil';
export const appareilLocal = (): { id: string; credential: string } | null => {
  try {
    return JSON.parse(localStorage.getItem(CLE_LOCALE) ?? 'null');
  } catch {
    return null;
  }
};
const retenirAppareil = (a: { id: string; credential: string } | null) =>
  a ? localStorage.setItem(CLE_LOCALE, JSON.stringify(a)) : localStorage.removeItem(CLE_LOCALE);

/** Événement envoyé quand le serveur répond « porte fermée » ou que le délai est passé. */
export const EVT_FERMEE = 'nido-porte-fermee';
export const signalerFermee = () => window.dispatchEvent(new Event(EVT_FERMEE));

export async function etatPorte(): Promise<EtatPorte> {
  const { data, error } = await hub().rpc('nido_porte_etat');
  if (error) throw error;
  return data as EtatPorte;
}

export async function cleDisponible(): Promise<boolean> {
  if (!browserSupportsWebAuthn()) return false;
  try {
    return await platformAuthenticatorIsAvailable();
  } catch {
    return false;
  }
}

async function appelPorte<T>(corps: Record<string, unknown>): Promise<T> {
  const { data } = await hubAuth().getSession();
  const jeton = data.session?.access_token;
  if (!jeton) throw new Error('Session expirée, reconnecte-toi.');
  const r = await fetch(`${DEFAULT_SUPABASE_URL}/functions/v1/porte`, {
    method: 'POST',
    headers: { authorization: `Bearer ${jeton}`, 'content-type': 'application/json' },
    body: JSON.stringify(corps),
  });
  const j = (await r.json().catch(() => ({}))) as T & { erreur?: string };
  if (!r.ok) throw new Error(j.erreur ?? 'La porte ne répond pas, réessaie.');
  return j;
}

const traduire = (e: unknown): Error => {
  const n = (e as Error)?.name;
  if (n === 'NotAllowedError' || n === 'AbortError') return new Error('Annulé. Réessaie quand tu veux.');
  if (n === 'InvalidStateError') return new Error('Cet appareil est déjà enregistré sur ton compte.');
  if (n === 'SecurityError') return new Error('Face ID ou Windows Hello ne marche pas à cette adresse.');
  return e instanceof Error ? e : new Error(String(e));
};

/** Enregistre la clé de cet appareil (il reste en attente d'approbation). */
export async function enregistrerAppareil(nom: string): Promise<string> {
  try {
    const { options } = await appelPorte<{ options: Parameters<typeof startRegistration>[0]['optionsJSON'] }>({ action: 'options-inscription' });
    const reponse = await startRegistration({ optionsJSON: options });
    const { appareil } = await appelPorte<{ appareil: { id: string; credential_id: string } }>({ action: 'inscrire', reponse, nom });
    retenirAppareil({ id: appareil.id, credential: appareil.credential_id });
    return appareil.id;
  } catch (e) {
    throw traduire(e);
  }
}

/** Ouvre la porte avec Face ID / Windows Hello. */
export async function ouvrirAvecCle(): Promise<void> {
  try {
    const { options } = await appelPorte<{ options: Parameters<typeof startAuthentication>[0]['optionsJSON'] }>({ action: 'options-ouverture' });
    const reponse = await startAuthentication({ optionsJSON: options });
    const r = await appelPorte<{ appareil: string }>({ action: 'ouvrir', reponse });
    retenirAppareil({ id: r.appareil, credential: reponse.id });
  } catch (e) {
    throw traduire(e);
  }
}

/** Secours : code de double authentification (la session passe en aal2, puis la porte s'ouvre). */
export async function ouvrirAvecCode(code: string): Promise<void> {
  const { data, error } = await hubAuth().mfa.listFactors();
  if (error) throw error;
  const facteur = data.totp.find((f) => f.status === 'verified');
  if (!facteur) throw new Error('Ce compte n’a pas de code de double authentification.');
  const v = await hubAuth().mfa.challengeAndVerify({ factorId: facteur.id, code });
  if (v.error) throw new Error(/invalid|expired/i.test(v.error.message) ? 'Code incorrect ou expiré.' : v.error.message);
  const { error: e2 } = await hub().rpc('nido_porte_ouvrir_par_code');
  if (e2) throw new Error(e2.message);
}

export async function aUnCode(): Promise<boolean> {
  const { data } = await hubAuth().mfa.listFactors();
  return !!data?.totp.some((f) => f.status === 'verified');
}

export const fermerPorte = async () => {
  await hub().rpc('nido_porte_fermer');
};

export async function mesAppareils(): Promise<Appareil[]> {
  const { data, error } = await hub().from('nido_appareils').select('id, nom, etat, cree_le, approuve_le, vu_le').order('cree_le');
  if (error) throw error;
  return (data ?? []) as Appareil[];
}

export async function approuverAppareil(id: string) {
  const { error } = await hub().rpc('nido_appareil_approuver', { p_id: id });
  if (error) throw new Error(error.message);
}

export async function retirerAppareil(id: string) {
  const { error } = await hub().rpc('nido_appareil_retirer', { p_id: id });
  if (error) throw new Error(error.message);
  if (appareilLocal()?.id === id) retenirAppareil(null);
}

export async function renommerAppareil(id: string, nom: string) {
  const { error } = await hub().rpc('nido_appareil_renommer', { p_id: id, p_nom: nom });
  if (error) throw new Error(error.message);
}

export async function reglerDelai(minutes: number) {
  const { error } = await hub().rpc('nido_porte_regler', { p_minutes: minutes });
  if (error) throw new Error(error.message);
}

/** Nom proposé pour l'appareil (« iPhone », « PC Windows »…). */
export function nomParDefaut(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Téléphone Android' : 'Tablette Android';
  if (/Windows/.test(ua)) return 'PC Windows';
  if (/Macintosh/.test(ua)) return 'Mac';
  return 'Appareil';
}

/**
 * Surveille l'activité tant que la porte est ouverte : prolonge côté serveur (au plus une fois par
 * minute), referme après le délai sans activité ou après 30 s en arrière-plan. Rend la fonction d'arrêt.
 */
export function surveillerActivite(delaiMinutes: number, onFermee: () => void): () => void {
  let derniere = Date.now();
  let prolongee = Date.now();
  let cacheeLe: number | null = null;
  let finie = false;
  const fermer = () => {
    if (finie) return;
    finie = true;
    void fermerPorte().catch(() => undefined);
    onFermee();
  };
  const actif = () => {
    derniere = Date.now();
  };
  const tic = async () => {
    if (finie || document.hidden) return;
    const maintenant = Date.now();
    if (maintenant - derniere >= delaiMinutes * 60_000) return fermer();
    if (derniere > prolongee && maintenant - prolongee >= 60_000) {
      prolongee = maintenant;
      const { data, error } = await hub().rpc('nido_porte_prolonger');
      if (!error && !data) {
        finie = true;
        onFermee();
      }
    }
  };
  const visibilite = () => {
    if (document.hidden) cacheeLe = Date.now();
    else if (cacheeLe !== null) {
      const absent = Date.now() - cacheeLe;
      cacheeLe = null;
      if (absent > 30_000) fermer();
      else void tic();
    }
  };
  const evts = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
  evts.forEach((e) => window.addEventListener(e, actif, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', visibilite);
  window.addEventListener('pagehide', visibilite);
  const minuterie = window.setInterval(() => void tic(), 15_000);
  return () => {
    finie = true;
    evts.forEach((e) => window.removeEventListener(e, actif, { capture: true }));
    document.removeEventListener('visibilitychange', visibilite);
    window.removeEventListener('pagehide', visibilite);
    window.clearInterval(minuterie);
  };
}
