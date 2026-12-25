import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { App as Menuiserie } from '../ui/App';
import { LogicielAppliMere, logicielsAppliMere } from './LogicielAppliMere';
import { PortalBar } from './PortalBar';
import { authMessage, hub, hubAuth, latestDownloads, visitorPlatform, type Download, type Platform, type Session } from './auth';
import { openAtelier } from './apps';
import { AdminPanel } from './admin/AdminPanel';
import { AnalyticsPage } from './admin/Analytics';
import { ReglageDoubleAuth } from './DoubleAuth';
import { EcranPorte, ReglagesPorte } from './Porte';
import { EVT_FERMEE, etatPorte, surveillerActivite, type EtatPorte } from './porte';
import { Confidentialite } from './Groupes';
import { BandeauJeux } from './Jeux';
import { Bulles, notifActive, prefsNotifs, ReglagesNotifications, useNotifications } from './Notifications';
import { ongletDe, regrouper, regroupement, type Regroupement } from './regroupements';
import { BandeauTrophee, SocialPage, useNotifsSocial, type OngletSocial } from './Social';
import { Pastille } from './Pastille';
import { DocumentsPage } from './Documents';
import { Annonces } from './Annonces';
import { IaInvite, IaPage, type IaOnglet } from './IaPage';
import { AttenteScreen, BanScreen, useStatut } from './Statut';
import { Avatar, Segmented, Toggle, fmtDate } from './ui';
import {
  shareWithApps,
  ACCENTS,
  CATEGORIES,
  groupByCategorie,
  PROVIDERS,
  applyPrefs,
  arrange,
  cachedPrefs,
  checkAdmin,
  deleteApiKey,
  deleteMessage,
  endPresence,
  loadMessages,
  markRead,
  setPresence,
  watchAdmin,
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
  RAPPELS,
} from './portail';
import { lireVue, type Vue } from './serveur/donnees';
import { ServeurPage } from './serveur/ServeurPage';
import { PERIODE_AVEC_DIRECT, surveiller, useServeur } from '../lib/serveur';
import './hub.css';

/**
 * Portail « Nido » : connexion ou création de compte dès l'arrivée,
 * puis l'espace perso avec ses applis, ses réglages (profil, apparence, applis
 * masquées, clés API) et un onglet suggestion. Tout est stocké dans Supabase,
 * donc identique sur le site, le mobile, Windows et Mac.
 */
const MENUISERIE_HASH = '#menuiserie';
type Page = 'applis' | 'documents' | 'social' | 'groupes' | 'reglages' | 'suggestion' | 'ia' | 'messages' | 'admin' | 'analytics' | 'serveur';
const PAGES: Page[] = ['documents', 'social', 'groupes', 'reglages', 'suggestion', 'ia', 'messages', 'admin', 'analytics', 'serveur'];
// #tutoriel : ancienne adresse de l'onglet IA, gardée pour les liens existants.
const pageFromHash = (): Page => (location.hash === '#outils' ? 'documents' : location.hash === '#tutoriel' || location.hash === '#ia-cles' ? 'ia' : PAGES.find((p) => location.hash === `#${p}` || location.hash.startsWith(`#${p}?`)) ?? 'applis');
const socialOngletFromHash = (): OngletSocial => (location.hash === '#groupes' ? 'groupes' : location.hash.startsWith('#social?trophees') ? 'trophees' : 'amis');
const iaOngletFromHash = (): IaOnglet => (location.hash === '#ia-cles' ? 'cles' : 'locale');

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

  // Bannissement (compte ou adresse IP) : déconnexion et écran dédié.
  const onBanni = useCallback(() => void signOut(), []);
  const statut = useStatut(!!session, onBanni);
  // Porte blindée : clé de l'appareil (Face ID…) ou code, relue à chaque nouvelle session.
  const [porte, , porteOuverte] = usePorte(session && !statut.banni && !statut.inscription ? sessionIdDe(session.access_token) : null);

  if (session === undefined) return <div className="p-boot" aria-busy="true" />;
  if (statut.banni) return <BanScreen statut={statut} />;
  if (statut.inscription) return <AttenteScreen refusee={statut.inscription === 'refusee'} onRetour={statut.effacer} />;
  if (!session) return <Login />;
  if (!porte) return <div className="p-boot" aria-busy="true" />;
  if (!porte.ouverte) return <EcranPorte etat={porte} onOuverte={porteOuverte} onSortir={() => void signOut()} />;
  // Connexion demandée par une sous-appli (/?retour=/anglais/) : on y retourne.
  if (!recovering && goBackAfterLogin()) return <div className="p-boot" aria-busy="true" />;
  if (recovering) return <NewPassword onDone={() => setRecovering(false)} />;

  if (hash === MENUISERIE_HASH) {
    return (
      <>
        <PortalBar app="menuiserie" />
        <Menuiserie />
        <Annonces userId={session.user.id} />
      </>
    );
  }

  return (
    <>
      <Shell session={session} page={pageFromHash()} />
      <Annonces userId={session.user.id} />
    </>
  );
}

/** Identifiant de la session Supabase (claim session_id du jeton) : la porte s'ouvre par session. */
function sessionIdDe(jeton: string): string {
  try {
    const p = JSON.parse(atob(jeton.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { session_id?: string };
    return p.session_id ?? jeton;
  } catch {
    return jeton;
  }
}

type Porte = EtatPorte & { ancien?: boolean };

/**
 * État de la porte pour cette session, refermée par le serveur (réponse « porte fermée »), par
 * l'inactivité ou par l'arrière-plan (voir porte.ts).
 */
function usePorte(sessionId: string | null): [Porte | null, () => void, () => void] {
  const [etat, setEtat] = useState<Porte | null>(null);
  const relire = useCallback(() => {
    void etatPorte().then(setEtat, (e: { code?: string }) =>
      // Base pas encore à jour (fonction absente) : l'ancienne entrée reste valable.
      setEtat(
        e?.code === 'PGRST202'
          ? { ouverte: true, jusqua: null, delai: 5, approuves: 0, en_attente: 0, ancien: true }
          : { ouverte: false, jusqua: null, delai: 5, approuves: 0, en_attente: 0 },
      ),
    );
  }, []);
  useEffect(() => {
    setEtat(null);
    if (sessionId) relire();
  }, [sessionId, relire]);
  useEffect(() => {
    window.addEventListener(EVT_FERMEE, relire);
    return () => window.removeEventListener(EVT_FERMEE, relire);
  }, [relire]);
  const ouverte = !!etat?.ouverte && !etat.ancien;
  const delai = etat?.delai ?? 5;
  useEffect(() => {
    if (!ouverte) return;
    return surveillerActivite(delai, () => setEtat((e) => e && { ...e, ouverte: false }));
  }, [ouverte, delai]);
  return [etat, relire, relire];
}

/* =========================================================================
   Coquille : menu adaptatif (latéral sur grand écran, menu burger sur mobile)
   ========================================================================= */

function Shell({ session, page }: { session: Session; page: Page }) {
  const userId = session.user.id;
  const [apps, setApps] = useState<App[]>([]);
  const [appPrefs, setAppPrefs] = useState<AppPref[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [keysLoaded, setKeysLoaded] = useState(false);
  const [saved, setSaved] = useState<'idle' | 'saving' | 'ok' | 'error'>('idle');
  const [isAdmin, setIsAdmin] = useState(false);
  // Admin dont la session n'a pas la double authentification : onglets visibles, contenu verrouillé.
  const [adminSansCode, setAdminSansCode] = useState(false);
  const [unread, setUnread] = useState(0);
  const lastLocalWrite = useRef(0);
  const saveTimer = useRef<number | undefined>(undefined);
  const profileWrites = useRef(0);
  const appWrites = useRef(0);

  const refreshProfile = useCallback(() => loadProfile().then((p) => (setProfile(p), applyPrefs(p.preferences))), []);
  const refreshAppPrefs = useCallback(() => loadAppPrefs().then(setAppPrefs), []);
  const refreshKeys = useCallback(() => loadApiKeys().then((k) => (setKeys(k), setKeysLoaded(true))), []);

  useEffect(() => {
    void refreshProfile().catch(() => setProfile({ prenom: '', nom: '', surnom: '', avatar: '', preferences: cachedPrefs() }));
    // Un changement fait sur un autre appareil arrive ici en direct.
    const stop = watch(userId, (t) => {
      if (Date.now() - lastLocalWrite.current < 2500) return;
      if (t === 'profil') void refreshProfile();
      if (t === 'applis') void refreshAppPrefs();
      if (t === 'cles') void refreshKeys();
    });
    // Le serveur a raison : relecture complète au retour sur l'appli et toutes les 10 min (rattrape un direct coupé).
    let premiere = true;
    const s = surveiller(
      async () => {
        const tout = [loadApps().then(setApps), refreshAppPrefs(), refreshKeys()];
        // Pas de relecture du profil pendant une saisie pas encore enregistrée.
        if (!premiere && Date.now() - lastLocalWrite.current > 2500 && saveTimer.current === undefined) tout.push(refreshProfile());
        premiere = false;
        await Promise.allSettled(tout);
      },
      { periode: PERIODE_AVEC_DIRECT, sujets: ['portail.profil', 'portail.applis', 'portail.cles'] },
    );
    return () => (stop(), s.arreter());
  }, [userId, refreshProfile, refreshAppPrefs, refreshKeys]);

  // Administrateur : onglets Messages et Admin, avec le nombre de messages non lus.
  useEffect(() => {
    let stop = () => {};
    void checkAdmin().then(({ membre, ok }) => {
      setIsAdmin(ok);
      setAdminSansCode(membre && !ok);
      if (!ok) return;
      const count = () => loadMessages().then((m) => setUnread(m.filter((x) => !x.lu_at).length), () => {});
      void count();
      stop = watchAdmin((w) => w === 'messages' && void count());
    });
    return () => stop();
  }, [userId]);

  useEffect(() => {
    document.title = page === 'reglages' ? 'Réglages · Nido' : page === 'suggestion' ? 'Suggestion · Nido' : page === 'social' || page === 'groupes' ? 'Social · Nido' : page === 'documents' ? 'Documents · Nido' : page === 'ia' ? 'IA · Nido' : page === 'serveur' ? 'Serveur · Nido' : 'Nido';
  }, [page]);

  /** Modifie le profil tout de suite à l'écran, puis l'enregistre (regroupé). */
  const updateProfile = (patch: Partial<Profile>) => {
    setProfile((old) => {
      const next = { ...(old as Profile), ...patch };
      if (patch.preferences) applyPrefs(next.preferences);
      window.clearTimeout(saveTimer.current);
      setSaved('saving');
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = undefined;
        lastLocalWrite.current = Date.now();
        const envoi = ++profileWrites.current;
        saveProfile(userId, next)
          .then(
            () => setSaved('ok'),
            () => setSaved('error'),
          )
          // Puis on affiche ce que le serveur a vraiment gardé (sauf si une autre saisie a commencé entre-temps).
          .then(() => {
            if (envoi === profileWrites.current && saveTimer.current === undefined) return refreshProfile();
          })
          .catch(() => {});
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
    // Enregistre puis relit : en cas de refus, l'écran revient à la vraie valeur.
    const envoi = ++appWrites.current;
    void saveAppPrefs(userId, changes)
      .catch(() => setSaved('error'))
      .then(() => (envoi === appWrites.current ? refreshAppPrefs() : undefined))
      .catch(() => {});
  };

  const notifsSocial = useNotifsSocial(userId, session.user.email ?? '');

  const jeux = apps.some((a) => a.id === 'jeux');
  const notifs = prefsNotifs(profile?.preferences);
  // Serveur maison : null si la base ne donne aucun accès (l'entrée du menu n'apparaît pas). Relu souvent sur l'onglet seulement.
  const serveur = useServeur<Vue | null>(`serveur:${userId}`, lireVue, { periode: page === 'serveur' ? 8_000 : 120_000 });
  const { bulles, fermer } = useNotifications(userId, session.user.email ?? '', notifs, jeux, serveur.donnees?.alertes);
  // Admin : inscriptions qui attendent sa validation (table lisible par l'admin seulement), en direct.
  const { donnees: inscriptionsEnAttente = 0 } = useServeur<number>(
    isAdmin ? `inscriptions:${userId}` : null,
    async () => {
      const { count, error } = await hub().from('portail_inscriptions').select('user_id', { count: 'exact', head: true }).eq('statut', 'en_attente');
      if (error) throw error;
      return count ?? 0;
    },
    { client: hub(), ecoutes: [{ table: 'portail_inscriptions' }], sujets: ['admin.inscriptions'] },
  );
  // Pastille du menu : seulement les genres de notification gardés (rien si tout est coupé).
  const pastilleSocial =
    (notifActive(notifs, 'messages') ? notifsSocial.messages + notifsSocial.messagesGroupes : 0) +
    (notifActive(notifs, 'amis') ? notifsSocial.demandes : 0) +
    (notifActive(notifs, 'groupes') ? notifsSocial.invitations : 0);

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
      <Nav
        page={page}
        name={name}
        avatar={profile?.avatar ?? ''}
        email={session.user.email ?? ''} isAdmin={isAdmin || adminSansCode}
        unread={notifs.actives ? unread : 0}
        social={pastilleSocial}
        inscriptions={notifs.actives ? inscriptionsEnAttente : 0}
        serveur={!!serveur.donnees || adminSansCode}
        alertesServeur={notifActive(notifs, 'serveur') ? (serveur.donnees?.alertes.length ?? 0) : 0}
      />
      {notifActive(notifs, 'trophees') && <BandeauTrophee userId={userId} />}
      {jeux && notifActive(notifs, 'jeux') && <BandeauJeux userId={userId} />}
      <Bulles bulles={bulles} fermer={fermer} />
      <main className="p-main" key={page}>
        {rubriqueDe(page) === 'outils' && (
          <SousOnglets
            page={page}
            onglets={[
              { page: 'documents', label: 'Documents', icon: <IconFile /> },
              { page: 'ia', label: 'IA', icon: <IconIa /> },
              { page: 'suggestion', label: 'Suggestion', icon: <IconSpark /> },
            ]}
          />
        )}
        {rubriqueDe(page) === 'admin' && (isAdmin || adminSansCode) && (
          <SousOnglets
            page={page}
            onglets={[
              { page: 'admin', label: 'Console', icon: <IconShield />, pastille: notifs.actives ? inscriptionsEnAttente : 0 },
              { page: 'messages', label: 'Messages', icon: <IconInbox />, pastille: notifs.actives ? unread : 0 },
              { page: 'analytics', label: 'Analytics', icon: <IconChart /> },
            ]}
          />
        )}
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
            jeux={jeux}
            serveur={!!serveur.donnees}
          />
        )}
        {page === 'reglages' && !profile && <div className="p-skeleton" />}
        {page === 'suggestion' && <SuggestionPage />}
        {page === 'ia' && (
          <IaPage
            onglet={iaOngletFromHash()}
            discuter={apps.find((a) => a.id === 'ia')?.adresse}
            prefs={profile?.preferences ?? cachedPrefs()}
            onPrefs={updatePrefs}
            keys={keys}
            cles={<ApiKeys keys={keys} onChanged={() => void refreshKeys()} />}
          />
        )}
        {page === 'documents' && <DocumentsPage userId={userId} />}
        {(page === 'social' || page === 'groupes') && <SocialPage userId={userId} email={session.user.email ?? ''} onglet={socialOngletFromHash()} notifs={notifsSocial} jeux={jeux} />}
        {page === 'messages' && (isAdmin ? <MessagesPage onUnread={setUnread} /> : <NotAllowed sansCode={adminSansCode} />)}
        {page === 'admin' && (isAdmin ? <AdminPanel apps={apps} meId={userId} /> : <NotAllowed sansCode={adminSansCode} />)}
        {page === 'serveur' && (adminSansCode && !serveur.donnees ? <NotAllowed sansCode /> : <ServeurPage vue={serveur} />)}
        {page === 'analytics' && (isAdmin ? <AnalyticsPage apps={apps} /> : <NotAllowed sansCode={adminSansCode} />)}
      </main>
      <IaInvite
        userId={userId}
        pret={!!profile && keysLoaded}
        configuree={!!profile?.preferences.ia_locale || keys.length > 0}
        surPageIa={page === 'ia'}
        masque={!!profile?.preferences.rappels_masques?.includes('ia-invite')}
        onNePlusDemander={() => updatePrefs({ rappels_masques: [...new Set([...(profile?.preferences.rappels_masques ?? []), 'ia-invite'])] })}
      />
    </div>
  );
}

/**
 * Menu allégé (demande de Max, 23/12) : cinq entrées, plus Serveur pour ceux qui y ont accès. Documents, IA et Suggestion sont réunis dans « Outils »,
 * Console, Messages et Analytics dans « Admin », avec des onglets en haut de page. Les anciennes adresses
 * (#documents, #ia, #messages, #analytics…) marchent toujours et ouvrent le bon onglet.
 */
type Rubrique = 'applis' | 'social' | 'outils' | 'reglages' | 'admin' | 'serveur';
const NAV: { id: Rubrique; href: string; label: string; icon: ReactNode; admin?: boolean }[] = [
  { id: 'applis', href: '#', label: 'Accueil', icon: <IconGrid /> },
  { id: 'social', href: '#social', label: 'Social', icon: <IconUsers /> },
  { id: 'outils', href: '#documents', label: 'Outils', icon: <IconTools /> },
  { id: 'reglages', href: '#reglages', label: 'Réglages', icon: <IconGear /> },
  { id: 'admin', href: '#admin', label: 'Admin', icon: <IconShield />, admin: true },
  { id: 'serveur', href: '#serveur', label: 'Serveur', icon: <IconServer /> },
];
const rubriqueDe = (p: Page): Rubrique =>
  p === 'groupes' ? 'social' : p === 'documents' || p === 'ia' || p === 'suggestion' ? 'outils' : p === 'messages' || p === 'analytics' ? 'admin' : p;

/** Onglets en haut des rubriques Outils et Admin : chacun garde sa propre adresse. */
function SousOnglets({ page, onglets }: { page: Page; onglets: { page: Page; label: string; icon: ReactNode; pastille?: number }[] }) {
  return (
    <nav className="p-tabs p-sous-onglets" aria-label="Onglets de la rubrique">
      {onglets.map((o) => (
        <a key={o.page} href={`#${o.page}`} className={page === o.page ? 'on' : ''} aria-current={page === o.page ? 'page' : undefined}>
          <span className="p-sous-onglet-icone" aria-hidden>
            {o.icon}
          </span>
          {o.label}
          <Pastille nombre={o.pastille ?? 0} titre={o.label} />
        </a>
      ))}
    </nav>
  );
}

function Nav({
  page,
  name,
  avatar,
  email,
  isAdmin,
  unread,
  social,
  inscriptions = 0,
  serveur,
  alertesServeur,
}: {
  page: Page;
  name: string;
  avatar: string;
  email: string;
  isAdmin: boolean;
  unread: number;
  social: number;
  /** Inscriptions en attente de validation (admin seulement). */
  inscriptions?: number;
  /** L'onglet Serveur est-il ouvert à cette personne, et combien d'allumages inattendus n'a-t-elle pas vus ? */
  serveur: boolean;
  alertesServeur: number;
}) {
  // Sur mobile, le menu est caché derrière le bouton ☰ (en haut à droite) ; sur grand écran, il reste à gauche.
  const [ouvert, setOuvert] = useState(false);
  const fermer = () => setOuvert(false);

  // Ferme le menu quand on change de page, avec Échap, ou si l'écran repasse en grand.
  useEffect(() => setOuvert(false), [page]);
  useEffect(() => {
    if (!ouvert) return;
    const touche = (e: KeyboardEvent) => e.key === 'Escape' && setOuvert(false);
    const grand = window.matchMedia('(min-width: 861px)');
    const surGrand = () => grand.matches && setOuvert(false);
    window.addEventListener('keydown', touche);
    grand.addEventListener('change', surGrand);
    document.documentElement.classList.add('p-menu-ouvert');
    return () => {
      window.removeEventListener('keydown', touche);
      grand.removeEventListener('change', surGrand);
      document.documentElement.classList.remove('p-menu-ouvert');
    };
  }, [ouvert]);

  const total = social + alertesServeur + (isAdmin ? unread + inscriptions : 0);
  const items = NAV.filter((n) => (n.id === 'serveur' ? serveur : !n.admin || isAdmin));
  const rubrique = rubriqueDe(page);

  return (
    <>
      <nav className="p-nav" data-ouvert={ouvert || undefined} aria-label="Menu principal">
        <div className="p-nav-haut">
          <a className="p-brand" href="#" onClick={fermer}>
            <Logo />
            <span>Nido</span>
          </a>
          <button
            type="button"
            className="p-burger"
            onClick={() => setOuvert((o) => !o)}
            aria-expanded={ouvert}
            aria-controls="p-nav-panneau"
            aria-label={ouvert ? 'Fermer le menu' : 'Ouvrir le menu'}
          >
            <span className="p-burger-traits" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            {!ouvert && <Pastille nombre={total} position="coin" titre="Nouveautés dans le menu" />}
          </button>
        </div>
        <div className="p-nav-panneau" id="p-nav-panneau">
          <ul>
            {items.map((n, i) => (
              <li key={n.id} className={n.admin ? 'p-nav-admin' : undefined} style={{ '--i': i } as CSSProperties}>
                <a href={n.href} className={rubrique === n.id ? 'on' : ''} aria-current={rubrique === n.id ? 'page' : undefined} onClick={fermer}>
                  <span className="p-nav-icon">
                    {n.icon}
                    {n.id === 'admin' && <Pastille nombre={unread + inscriptions} position="coin" titre="Messages non lus et inscriptions à valider" />}
                    {n.id === 'serveur' && <Pastille nombre={alertesServeur} position="coin" titre="La tour s’est allumée sans demande" />}
                    {n.id === 'social' && <Pastille nombre={social} position="coin" titre="Nouveautés dans Social" />}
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
        </div>
      </nav>
      <div className="p-nav-voile" data-ouvert={ouvert || undefined} onClick={fermer} aria-hidden />
    </>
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
  // Accueil allégé : les applis d'un regroupement (Atelier, Détente, Cuisine) partagent une vignette.
  // Pendant une recherche, on montre les applis une par une.
  const vignettes = regrouper(shown).map((v) =>
    v.type === 'app' ? { id: v.app.id, categorie: v.app.categorie, v } : { id: `groupe:${v.groupe.id}`, categorie: v.groupe.categorie, v },
  );
  const espace = regroupement(location.hash.slice(1));
  const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  if (espace) return <EspacePage groupe={espace} apps={espace.membres.flatMap((m) => visible.filter((a) => a.id === m.id))} onHide={onHide} />;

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
        <div className="p-cats">
          {groupByCategorie(q ? shown.map((a) => ({ id: a.id, categorie: a.categorie, v: { type: 'app' as const, app: a } })) : vignettes).map((g, gi, all) => (
            <section key={g.categorie.id} className="p-cat" aria-labelledby={all.length > 1 ? `cat-${g.categorie.id}` : undefined}>
              {/* Une seule catégorie : le titre n'apporte rien, la grille suffit. */}
              {all.length > 1 && (
                <h2 className="p-cat-title" id={`cat-${g.categorie.id}`}>
                  <span aria-hidden>{g.categorie.emoji}</span> {g.categorie.label}
                  <small>{g.apps.length}</small>
                </h2>
              )}
              <div className="p-grid">
                {g.apps.map(({ id, v }, i) => {
                  const index = all.slice(0, gi).reduce((n, x) => n + x.apps.length, 0) + i;
                  return v.type === 'app' ? (
                    <AppCard key={id} app={v.app} index={index} onHide={() => onHide(v.app.id, true)} />
                  ) : (
                    <GroupeCard key={id} groupe={v.groupe} apps={v.apps} index={index} />
                  );
                })}
              </div>
            </section>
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

/** Vignette d'un regroupement : un onglet par appli (ouvre l'appli), la vignette ouvre l'espace du regroupement. */
function GroupeCard({ groupe, apps, index }: { groupe: Regroupement; apps: App[]; index: number }) {
  const seule = apps.length === 1 ? apps[0] : null;
  const ouvrir = () => (seule ? openApp(seule) : (location.hash = groupe.id));
  return (
    <article className="p-card p-card-groupe" style={{ '--c': groupe.couleur, '--cl': groupe.couleurClaire, '--i': index } as CSSProperties}>
      <button className="p-card-hit" onClick={ouvrir} aria-label={seule ? `Ouvrir ${seule.nom}` : `Ouvrir l’espace ${groupe.nom}`} />
      <div className={`p-card-media p-card-media-groupe n${Math.min(apps.length, 3)}`}>
        {apps.slice(0, 3).map((a) =>
          a.miniature ? <img key={a.id} src={a.miniature} alt="" loading="lazy" /> : <span key={a.id} className="p-card-big-icon">{a.icone}</span>,
        )}
      </div>
      <div className="p-card-body">
        <div className="p-card-title">
          <span className="p-card-icon" aria-hidden>
            {groupe.icone}
          </span>
          <div>
            <h2>{groupe.nom}</h2>
            <small>{seule ? seule.nom : `${apps.length} applis`}</small>
          </div>
          <span className="p-card-go" aria-hidden>
            {seule ? '↗' : '›'}
          </span>
        </div>
        <p>{groupe.description}</p>
        {!seule && (
          <div className="p-card-dl p-card-onglets" role="group" aria-label={`Applis de ${groupe.nom}`}>
            {apps.map((a) => (
              <button key={a.id} className="p-pill" onClick={() => openApp(a)} title={`Ouvrir ${a.nom}`}>
                <span aria-hidden>{a.icone}</span> {ongletDe(groupe, a.id)}
              </button>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

/** Espace d'un regroupement (#atelier, #detente…) : ses applis en grand, avec téléchargements et options. */
function EspacePage({ groupe, apps, onHide }: { groupe: Regroupement; apps: App[]; onHide: (id: string, hidden: boolean) => void }) {
  return (
    <div className="p-page">
      <a className="p-retour" href="#">
        ‹ Accueil
      </a>
      <header className="p-hero">
        <h1>
          <span aria-hidden>{groupe.icone}</span> {groupe.nom}
        </h1>
        <p className="p-sub">{groupe.description}</p>
      </header>
      {apps.length === 0 ? (
        <div className="p-empty">Les applis de cet espace sont masquées (Réglages › Mes applis).</div>
      ) : (
        <div className="p-grid">
          {apps.map((a, i) => (
            <AppCard key={a.id} app={a} index={i} onglet={ongletDe(groupe, a.id)} onHide={() => onHide(a.id, true)} />
          ))}
        </div>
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

function AppCard({ app, index, onHide, onglet }: { app: App; index: number; onHide: () => void; onglet?: string }) {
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
            <small>{onglet ?? app.atelier}</small>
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
  jeux: boolean;
  serveur: boolean;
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
        {['Profil', 'Apparence', 'Notifications', 'Mes applis', 'Clés API', 'Compte', 'Confidentialité'].map((t) => (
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

      <Section title="Notifications" hint="Un interrupteur général, puis un par genre. Retrouvé sur tous tes appareils.">
        <ReglagesNotifications prefs={prefsNotifs(p)} onChange={(notifications) => onPrefs({ notifications })} jeux={props.jeux} serveur={props.serveur} />
        {!!p.rappels_masques?.length && (
          <Row label="Rappels masqués">
            <span className="p-muted">{p.rappels_masques.map((r) => RAPPELS[r] ?? r).join(', ')}</span>
            <button className="p-btn small ghost" onClick={() => onPrefs({ rappels_masques: [] })}>
              Réafficher
            </button>
          </Row>
        )}
      </Section>

      <Section title="Mes applis" hint="Masque celles qui ne te servent pas et range-les dans ton ordre.">
        <AppsOrder apps={props.apps} onApps={props.onApps} />
      </Section>

      <Section title="Clés API" hint="Chiffrées dans le coffre-fort Supabase et transmises aux applis qui en ont besoin (IA), sur tous tes appareils.">
        <ApiKeys keys={props.keys} onChanged={props.onKeysChanged} />
      </Section>

      <Section title="Sécurité" hint="Nido s’ouvre avec la clé de chaque appareil (Face ID, Windows Hello) et se verrouille tout seul.">
        <ReglagesPorte />
      </Section>

      <Section title="Compte">
        <Row label="E-mail">
          <span className="p-muted">{props.email}</span>
        </Row>
        <ChangePassword />
        <ReglageDoubleAuth />
        <button className="p-btn ghost danger" onClick={() => void signOut()}>
          <IconLogout /> Se déconnecter
        </button>
      </Section>

      <Section title="Confidentialité" hint="Tes données t’appartiennent : exporte-les, retire un partage, ou supprime ton compte.">
        <Confidentialite />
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
      <input type="password" autoComplete="new-password" minLength={10} required placeholder="Nouveau mot de passe (10 caractères minimum)" value={pw} onChange={(e) => setPw(e.target.value)} />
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


function NotAllowed({ sansCode }: { sansCode?: boolean }) {
  if (sansCode)
    return (
      <div className="p-page p-narrow">
        <div className="p-empty">
          L’administration demande la double authentification. Active-la dans <a href="#reglages">Réglages › Compte</a>, puis
          déconnecte-toi et reconnecte-toi avec ton code.
        </div>
      </div>
    );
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
    let premiere = true;
    const s = surveiller(() =>
      refresh().catch(() => {
        if (premiere) setList([]);
      }).finally(() => (premiere = false)),
    );
    const stop = watchAdmin((w) => w === 'messages' && void s.recharger());
    return () => (s.arreter(), stop());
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
   Connexion / création de compte
   ========================================================================= */

/** Mode d'inscription choisi par l'admin (lu sans être connecté). Par défaut « ouvert » si la base ne répond pas. */
function useModeInscription(): 'ouvert' | 'validation' | 'ferme' {
  const [m, setM] = useState<'ouvert' | 'validation' | 'ferme'>('ouvert');
  useEffect(() => {
    let vivant = true;
    void Promise.resolve(hub().rpc('portail_inscription_mode')).then(({ data, error }) => {
      if (vivant && !error && (data === 'validation' || data === 'ferme' || data === 'ouvert')) setM(data);
    }, () => {});
    return () => {
      vivant = false;
    };
  }, []);
  return m;
}

function Login() {
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in');
  const inscription = useModeInscription();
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
        if (inscription === 'validation') {
          // Compte bloqué côté serveur jusqu'à la validation : on ne garde pas de session.
          if (data.session) await auth.signOut().catch(() => {});
          setMsg({
            ok: true,
            text: data.session
              ? 'Demande envoyée ! L’administrateur doit valider ton compte avant que tu puisses entrer.'
              : 'Demande envoyée ! Confirme ton adresse avec le lien reçu par e-mail, puis attends que l’administrateur valide ton compte.',
          });
          return;
        }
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
          Nido,
          <br />
          <span className="p-grad">tout ton monde bien au chaud.</span>
        </h1>
        <p>Ta maison, tes projets, tes sorties et tes proches. Un seul compte, sur ton téléphone, ton PC et ton Mac.</p>
        <div className="p-floating" aria-hidden>
          <span>🏡</span>
          <span>🔧</span>
          <span>🏍️</span>
          <span>🗣️</span>
        </div>
      </section>
      <form className="p-auth-card" onSubmit={submit}>
        {mode !== 'reset' && inscription === 'ferme' ? (
          <h2>Se connecter</h2>
        ) : mode !== 'reset' ? (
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
            minLength={mode === 'up' ? 10 : undefined}
            value={password}
            onChange={setPassword}
            autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
          />
        )}
        {mode === 'up' && inscription === 'validation' && <p className="p-auth-note">Les nouveaux comptes sont validés par l’administrateur avant de pouvoir entrer.</p>}
        <button className="p-btn big" type="submit" disabled={busy || (mode === 'up' && inscription === 'ferme')}>
          {busy ? <span className="p-spin" /> : mode === 'in' ? 'Se connecter' : mode === 'up' ? (inscription === 'validation' ? 'Demander un compte' : 'Créer mon compte') : 'Recevoir le lien'}
        </button>
        {mode === 'in' && inscription === 'ferme' && <p className="p-auth-note">Les inscriptions sont fermées pour le moment.</p>}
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
        <Field label="Mot de passe" type="password" required minLength={10} value={password} onChange={setPassword} autoComplete="new-password" />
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
function IconIa() {
  return (
    <svg {...svg}>
      <rect x="6" y="6" width="12" height="12" rx="3" />
      <path d="M9.5 14.5l1.5-5h2l1.5 5M10 13h4" />
      <path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" />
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
function IconTools() {
  return (
    <svg {...svg}>
      <path d="M14.7 6.3a4 4 0 0 0 5 5L22 13.6 13.6 22l-2.3-2.3a4 4 0 0 0-5-5L4 12.4 12.4 4z" />
      <path d="M2 2l5 5" />
    </svg>
  );
}
function IconFile() {
  return (
    <svg {...svg}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M9 13h6M9 17h4" />
    </svg>
  );
}
function IconUsers() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5" />
      <circle cx="17" cy="9" r="2.6" />
      <path d="M16.5 14.2c2.4.2 4 1.8 4.5 4.3" />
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

function IconShield() {
  return (
    <svg {...svg}>
      <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

function IconServer() {
  return (
    <svg {...svg}>
      <rect x="4" y="4" width="16" height="7" rx="2" />
      <rect x="4" y="13" width="16" height="7" rx="2" />
      <path d="M8 7.5h.01M8 16.5h.01M12 7.5h4M12 16.5h4" />
    </svg>
  );
}
