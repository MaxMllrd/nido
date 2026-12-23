import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { hub } from './auth';
import { useRelations } from './Social';
import { adresseJeux } from './Jeux';
import { useServeur } from '../lib/serveur';
import { Toggle } from './ui';
import type { Preferences } from './portail';
import { choisirSonPerso, estWizz, jouerWizz, lireSonPerso, wizz, wizzPossible } from './wizz';

/**
 * Notifications de Nido : nouveau message, demande d'ami, invitation dans un groupe, invitation à jouer.
 * - Réglages › Notifications : un interrupteur général qui coupe TOUT (bulles, bandeaux, pastilles du menu, notifications
 *   du système), puis un interrupteur par genre. Réglage synchronisé sur tous les appareils.
 * - Dans le portail : une bulle en haut de l'écran (l'invitation à jouer garde son bandeau).
 * - Notifications du système (navigateur, téléphone, PC) : à autoriser appareil par appareil ; elles arrivent quand
 *   Nido est ouvert en arrière-plan. Appli fermée : étape suivante (Web Push).
 * Rien n'est inventé ici : tout vient des données déjà lues sur le serveur (le serveur a raison).
 */

export type TypeNotif = 'messages' | 'wizz' | 'amis' | 'groupes' | 'jeux' | 'trophees';
export type PrefsNotifs = { actives: boolean } & Record<TypeNotif, boolean>;
export const NOTIFS_DEFAUT: PrefsNotifs = { actives: true, messages: true, wizz: true, amis: true, groupes: true, jeux: true, trophees: true };
export const prefsNotifs = (p: Preferences | undefined): PrefsNotifs => ({ ...NOTIFS_DEFAUT, ...(p?.notifications ?? {}) });
export const notifActive = (p: PrefsNotifs, t: TypeNotif) => p.actives && p[t];

const TYPES: { t: TypeNotif; titre: string; texte: string; emoji: string }[] = [
  { t: 'messages', titre: 'Messages', texte: 'Un ami t’écrit dans le Social.', emoji: '💬' },
  { t: 'wizz', titre: 'Wizz', texte: 'La fenêtre tremble et ça bourdonne, comme au bon vieux temps.', emoji: '🫨' },
  { t: 'amis', titre: 'Demandes d’ami', texte: 'Quelqu’un veut t’ajouter.', emoji: '🤝' },
  { t: 'groupes', titre: 'Invitations dans un groupe', texte: 'On t’invite dans un couple, une famille…', emoji: '👥' },
  { t: 'jeux', titre: 'Invitations à jouer', texte: 'Un ami t’attend dans Nido Jeux.', emoji: '🎮' },
  { t: 'trophees', titre: 'Trophées', texte: 'Tu viens d’en gagner un.', emoji: '🏆' },
];

/* ---------- Notifications du système (par appareil) ---------- */

const CLE_SYSTEME = 'nido.notifs.systeme';
const systemeDispo = () => typeof window !== 'undefined' && 'Notification' in window;
const systemeVoulu = () => {
  try {
    return localStorage.getItem(CLE_SYSTEME) === '1';
  } catch {
    return false;
  }
};

async function afficherSysteme(titre: string, texte: string, url: string, tag: string) {
  if (!systemeDispo() || Notification.permission !== 'granted' || !systemeVoulu()) return;
  const options = { body: texte, tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { url } };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) return void (await reg.showNotification(titre, options));
  } catch {
    /* on retombe sur la notification simple */
  }
  try {
    const n = new Notification(titre, options);
    n.onclick = () => (window.focus(), (location.href = url), n.close());
  } catch {
    /* Android Chrome refuse new Notification sans service worker : rien à faire */
  }
}

/* ---------- Détection des nouveautés ---------- */

export type Bulle = { id: string; type: TypeNotif; emoji: string; titre: string; texte: string; url: string };
type Partenaire = { user_id: string; nom: string; salon: string | null; invitation: boolean };

/**
 * Compare chaque nouvelle lecture du serveur à la précédente : ce qui est apparu depuis devient une notification.
 * La première lecture sert de point de départ (pas de rafale à l'ouverture).
 */
export function useNotifications(userId: string, email: string, prefs: PrefsNotifs, jeux: boolean) {
  const [bulles, setBulles] = useState<Bulle[]>([]);
  const { donnees: relations } = useRelations(userId);
  const { donnees: invitations } = useServeur<{ id: string }[]>(
    email ? `notifs:${userId}:${email}` : null,
    async () => {
      const { data, error } = await hub()
        .from('core_invitations')
        .select('id')
        .eq('statut', 'en_attente')
        .ilike('email', email)
        .gt('expire_le', new Date().toISOString());
      if (error) throw error;
      return (data as { id: string }[]) ?? [];
    },
    { client: hub(), ecoutes: [{ table: 'core_invitations' }], sujets: ['core.groupes'] },
  );
  const { donnees: partenaires } = useServeur<Partenaire[]>(
    jeux ? userId : null,
    async () => {
      const { data, error } = await hub().rpc('jeux_partenaires');
      if (error) throw error;
      return (data as Partenaire[]) ?? [];
    },
    { client: hub(), ecoutes: [{ table: 'jeux_salons' }], sujets: ['jeux.salons'] },
  );

  const vu = useRef<{ messages: Map<string, string>; derniers: Map<string, string>; amis: Set<string>; groupes: Set<string>; jeux: Set<string> } | null>(null);
  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  });

  useEffect(() => {
    if (!relations || !invitations || (jeux && !partenaires)) return;
    const msgs = new Map(relations.filter((r) => r.etat === 'ami' && r.non_lus > 0).map((r) => [r.user_id, r.dernier_message ?? '']));
    // Dernier message de chaque discussion, lu ou non (un wizz peut être marqué lu aussitôt si la discussion est ouverte).
    const derniers = new Map(relations.filter((r) => r.etat === 'ami').map((r) => [r.user_id, r.dernier_message ?? '']));
    const amis = new Set(relations.filter((r) => r.etat === 'recue').map((r) => r.amitie));
    const groupes = new Set(invitations.map((i) => i.id));
    const parties = new Set((partenaires ?? []).filter((p) => p.invitation && p.salon).map((p) => p.salon as string));
    const avant = vu.current;
    vu.current = { messages: msgs, derniers, amis, groupes, jeux: parties };
    if (!avant) return;

    const p = prefsRef.current;
    const nouvelles: Bulle[] = [];
    const surSocial = document.visibilityState === 'visible' && location.hash.startsWith('#social');
    for (const r of relations) {
      const dernier = derniers.get(r.user_id);
      if (dernier === undefined || avant.derniers.get(r.user_id) === dernier || !estWizz(r.apercu)) continue;
      // Un wizz secoue même quand la discussion est ouverte : c'est le principe. Pas pour celui qu'on vient d'envoyer d'ici.
      if (!notifActive(p, 'wizz') || wizzPossible(r.user_id) > 0) continue;
      if (document.visibilityState === 'visible') wizz();
      nouvelles.push({ id: `w:${r.user_id}:${dernier}`, type: 'wizz', emoji: '🫨', titre: r.nom, texte: 'T’a envoyé un wizz !', url: '#social' });
    }
    for (const r of relations) {
      const quand = msgs.get(r.user_id);
      if (quand === undefined || avant.messages.get(r.user_id) === quand || estWizz(r.apercu)) continue;
      if (notifActive(p, 'messages') && !surSocial)
        nouvelles.push({ id: `m:${r.user_id}:${quand}`, type: 'messages', emoji: r.avatar || '💬', titre: r.nom, texte: r.apercu ?? 'Nouveau message', url: '#social' });
    }
    for (const r of relations) {
      if (r.etat !== 'recue' || avant.amis.has(r.amitie)) continue;
      if (notifActive(p, 'amis')) nouvelles.push({ id: `a:${r.amitie}`, type: 'amis', emoji: '🤝', titre: 'Demande d’ami', texte: `${r.nom} veut t’ajouter.`, url: '#social' });
    }
    for (const id of groupes) {
      if (avant.groupes.has(id)) continue;
      if (notifActive(p, 'groupes')) nouvelles.push({ id: `g:${id}`, type: 'groupes', emoji: '👥', titre: 'Invitation dans un groupe', texte: 'Ouvre le Social pour répondre.', url: '#groupes' });
    }
    for (const q of partenaires ?? []) {
      if (!q.invitation || !q.salon || avant.jeux.has(q.salon)) continue;
      // Dans le portail, le bandeau « t'invite à jouer » s'en charge : seulement la notification du système.
      if (notifActive(p, 'jeux') && document.visibilityState === 'hidden')
        void afficherSysteme('Nido Jeux', `${q.nom} t’invite à jouer`, adresseJeux(q.user_id), `j:${q.salon}`);
    }
    if (!nouvelles.length) return;
    for (const b of nouvelles) if (document.visibilityState === 'hidden') void afficherSysteme(b.titre, b.texte, `/${b.url}`, b.id);
    setBulles((l) => [...l.filter((x) => !nouvelles.some((n) => n.id === x.id)), ...nouvelles].slice(-3));
  }, [relations, invitations, partenaires, jeux]);

  // Une bulle reste 7 secondes.
  useEffect(() => {
    if (!bulles.length) return;
    const t = window.setTimeout(() => setBulles((l) => l.slice(1)), 7000);
    return () => window.clearTimeout(t);
  }, [bulles]);

  return { bulles, fermer: (id: string) => setBulles((l) => l.filter((b) => b.id !== id)) };
}

export function Bulles({ bulles, fermer }: { bulles: Bulle[]; fermer: (id: string) => void }) {
  if (!bulles.length) return null;
  return (
    <div className="p-notif-pile" role="status" aria-live="polite">
      {bulles.map((b) => (
        <div key={b.id} className="p-notif-bulle">
          <a href={b.url} onClick={() => fermer(b.id)}>
            <span className="p-notif-emoji" aria-hidden>
              {b.emoji}
            </span>
            <span>
              <strong>{b.titre}</strong>
              <small>{b.texte}</small>
            </span>
          </a>
          <button className="p-icon-btn" onClick={() => fermer(b.id)} aria-label="Fermer">
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

/* ---------- Réglages › Notifications ---------- */

export function ReglagesNotifications({ prefs, onChange, jeux }: { prefs: PrefsNotifs; onChange: (p: PrefsNotifs) => void; jeux: boolean }) {
  const [permission, setPermission] = useState<NotificationPermission | 'indispo'>(() => (systemeDispo() ? Notification.permission : 'indispo'));
  const [systeme, setSysteme] = useState(systemeVoulu);
  const ios = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);

  const basculerSysteme = async (oui: boolean) => {
    if (oui && systemeDispo() && Notification.permission === 'default') {
      const r = await Notification.requestPermission();
      setPermission(r);
      if (r !== 'granted') return;
    }
    try {
      localStorage.setItem(CLE_SYSTEME, oui ? '1' : '0');
    } catch {
      /* stockage indisponible */
    }
    setSysteme(oui);
    if (oui && Notification.permission === 'granted') void afficherSysteme('Nido', 'Les notifications sont activées sur cet appareil.', '/', 'nido-essai');
  };

  return (
    <div className="p-notifs-reglages">
      <div className="p-row">
        <span>
          Toutes les notifications
          <small className="p-muted p-notifs-aide">Coupé : plus aucune bulle, bandeau, pastille dans le menu ni notification sur l’appareil.</small>
        </span>
        <Toggle checked={prefs.actives} onChange={(actives) => onChange({ ...prefs, actives })} label="Toutes les notifications" />
      </div>
      <ul className="p-notifs-types" aria-disabled={!prefs.actives}>
        {TYPES.filter((x) => jeux || x.t !== 'jeux').map((x) => (
          <li key={x.t} className={prefs.actives ? '' : 'off'}>
            <span aria-hidden>{x.emoji}</span>
            <span>
              <strong>{x.titre}</strong>
              <small>{x.texte}</small>
            </span>
            <Toggle checked={prefs.actives && prefs[x.t]} onChange={(v) => prefs.actives && onChange({ ...prefs, [x.t]: v })} label={x.titre} />
          </li>
        ))}
      </ul>
      {prefs.actives && prefs.wizz && <SonWizz />}
      <div className="p-row">
        <span>
          Aussi sur cet appareil, hors de l’onglet
          <small className="p-muted p-notifs-aide">
            {permission === 'indispo'
              ? ios
                ? 'Sur iPhone, ajoute d’abord Nido à l’écran d’accueil (Partager › Sur l’écran d’accueil), puis ouvre-le depuis l’icône.'
                : 'Ce navigateur ne sait pas afficher de notifications.'
              : permission === 'denied'
                ? 'Bloquées par le navigateur : réautorise Nido dans les réglages du site (cadenas à côté de l’adresse).'
                : 'Une notification du téléphone ou du PC quand Nido est ouvert mais que tu regardes autre chose. Réglage propre à cet appareil.'}
          </small>
        </span>
        <Toggle
          checked={systeme && permission === 'granted' && prefs.actives}
          onChange={(v) => void basculerSysteme(v)}
          label="Notifications du système sur cet appareil"
        />
      </div>
    </div>
  );
}

/** Son du wizz : celui de Nido, ou un fichier choisi sur l'appareil (gardé dans le navigateur, jamais envoyé). */
function SonWizz() {
  const [nom, setNom] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const champ = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void lireSonPerso().then((b) => setNom(b ? ((b as File).name ?? 'ton fichier') : null));
  }, []);
  const choisir = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (!f) return;
    setErr(null);
    try {
      await choisirSonPerso(f);
      setNom(f.name);
      jouerWizz();
    } catch (x) {
      setErr((x as Error).message);
    }
  };
  const retirer = async () => {
    await choisirSonPerso(null).catch(() => {});
    setNom(null);
  };
  return (
    <div className="p-son-wizz">
      <span>
        <strong>Son du wizz</strong>
        <small className="p-muted">
          {nom ? `Ton fichier : ${nom}` : 'Le son de Nido.'} Tu peux mettre le tien (2 Mo au plus) : il reste sur cet appareil, rien n’est envoyé.
        </small>
      </span>
      <span className="p-son-wizz-actions">
        <button type="button" className="p-btn small ghost" onClick={() => jouerWizz()}>
          ▶ Écouter
        </button>
        <button type="button" className="p-btn small ghost" onClick={() => champ.current?.click()}>
          Choisir un son…
        </button>
        {nom && (
          <button type="button" className="p-btn small ghost" onClick={() => void retirer()}>
            Son de Nido
          </button>
        )}
      </span>
      <input ref={champ} type="file" accept="audio/*" hidden onChange={(e) => void choisir(e)} />
      {err && <p className="p-error">{err}</p>}
    </div>
  );
}
