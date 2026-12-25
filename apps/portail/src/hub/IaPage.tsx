import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { visitorPlatform } from './auth';
import { IA_OUTILS, testLocalAi, type ApiKey, type Preferences } from './portail';
import { Segmented } from './ui';

/**
 * Onglet IA de l'accueil : deux sous-onglets.
 *  - « IA locale » : installer une IA gratuite sur son ordinateur, sans risque,
 *    et choisir un modèle adapté à sa machine (preferences.ia_locale).
 *  - « Clés API » : ce qu'est une clé, comment en obtenir une (Gemini, Mistral…),
 *    et où la ranger dans Nido.
 * Plus la petite fenêtre proposée à la connexion tant que rien n'est configuré.
 */

export type IaOnglet = 'locale' | 'cles';
export const iaHash = (o: IaOnglet) => (o === 'cles' ? '#ia-cles' : '#ia');

/* =========================================================================
   Modèles conseillés (vérifiés le 20/12/2026 sur ollama.com/library et
   les comparatifs à jour ; à revoir tous les quelques mois)
   ========================================================================= */

type Memoire = '8' | '16' | '32' | '64';
type Machine = 'mac' | 'pc-gpu' | 'pc';

type Modele = { nom: string; poids: string; note: string };
const MODELES: Record<Memoire, { principal: Modele; leger: Modele }> = {
  '8': {
    principal: { nom: 'qwen3.5:4b', poids: '≈ 4 Go', note: 'Rapide, parle bien français. Le bon choix pour commencer.' },
    leger: { nom: 'nemotron-3-nano:4b', poids: '≈ 3 Go', note: 'Encore plus léger si l’ordinateur rame.' },
  },
  '16': {
    principal: { nom: 'qwen3.5:9b', poids: '≈ 8 Go', note: 'Nettement plus malin, toujours fluide sur un ordinateur récent.' },
    leger: { nom: 'qwen3.5:4b', poids: '≈ 4 Go', note: 'Deux fois plus rapide, un peu moins fin.' },
  },
  '32': {
    principal: { nom: 'gemma4:26b', poids: '≈ 19 Go', note: 'Très bon niveau, pour les machines costaudes.' },
    leger: { nom: 'qwen3.5:9b', poids: '≈ 8 Go', note: 'Si tu veux des réponses instantanées.' },
  },
  '64': {
    principal: { nom: 'qwen4:35b-a3b', poids: '≈ 37 Go', note: 'Le meilleur modèle gratuit qui tienne sur un ordinateur perso.' },
    leger: { nom: 'gemma4:26b', poids: '≈ 19 Go', note: 'Plus rapide, laisse de la place aux autres logiciels.' },
  },
};

/**
 * Conseil selon la machine. Un Mac à puce Apple et un PC avec carte graphique
 * font tourner le modèle « principal » de leur mémoire ; un PC sans carte
 * graphique calcule avec le processeur, plus lentement : on descend d'un cran.
 */
export function conseil(memoire: Memoire, machine: Machine): { modele: Modele; autre: Modele; pourquoi: string } {
  const t = MODELES[memoire];
  if (machine === 'pc' && memoire !== '8')
    return {
      modele: { ...t.leger, note: 'Le plus fluide pour ta machine, et déjà très utile au quotidien.' },
      autre: { ...t.principal, note: 'Plus malin, mais plus lent sans carte graphique.' },
      pourquoi: 'Sans carte graphique, ton processeur fait tout le travail : un modèle plus petit reste agréable.',
    };
  return {
    modele: t.principal,
    autre: t.leger,
    pourquoi: machine === 'mac' ? 'Les puces Apple (M1 et suivantes) partagent la mémoire avec l’IA : c’est rapide.' : 'Ta carte graphique accélère les réponses.',
  };
}

/** Mémoire devinée par le navigateur (Chrome et Edge seulement, plafonnée à 8 Go). */
function memoireDevinee(): Memoire {
  const g = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return g && g < 8 ? '8' : '16';
}

/* =========================================================================
   Petits composants
   ========================================================================= */

export function Copy({ text }: { text: string }) {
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

const Lien = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);

/* =========================================================================
   Page
   ========================================================================= */

export function IaPage({ onglet, discuter, prefs, onPrefs, keys, cles }: { onglet: IaOnglet; discuter?: string; prefs: Preferences; onPrefs: (p: Partial<Preferences>) => void; keys: ApiKey[]; cles: ReactNode }) {
  const locale = !!prefs.ia_locale;
  return (
    <div className="p-page p-narrow p-tuto">
      <header className="p-page-head">
        <h1>L’IA dans Nido</h1>
      </header>
      <p className="p-sub">
        Certaines applis (Parley, Auto dIAg, dIAy…) ont besoin d’une IA. Deux façons de leur en donner une : une <b>IA locale</b>, gratuite et privée,
        qui tourne sur ton ordinateur, ou une <b>clé API</b> pour utiliser une IA en ligne (Gemini, Mistral…).
      </p>
      <nav className="p-subtabs" aria-label="Sous-onglets IA">
        {/* L'appli Nido IA, quand elle est active pour cette personne. */}
        {discuter && <a href={discuter}>💬 Discuter</a>}
        <a href={iaHash('locale')} className={onglet === 'locale' ? 'on' : ''} aria-current={onglet === 'locale' ? 'page' : undefined}>
          💻 IA locale {locale && <span className="p-dot on" aria-label="configurée" />}
        </a>
        <a href={iaHash('cles')} className={onglet === 'cles' ? 'on' : ''} aria-current={onglet === 'cles' ? 'page' : undefined}>
          🔑 Clés API {keys.length > 0 && <span className="p-dot on" aria-label="configurée" />}
        </a>
      </nav>
      {onglet === 'locale' ? <IaLocale prefs={prefs} onPrefs={onPrefs} /> : <ClesApi cles={cles} />}
    </div>
  );
}

/* ---------- Sous-onglet IA locale ---------- */

function IaLocale({ prefs, onPrefs }: { prefs: Preferences; onPrefs: (p: Partial<Preferences>) => void }) {
  const plateforme = visitorPlatform();
  const [memoire, setMemoire] = useState<Memoire>(memoireDevinee);
  const [machine, setMachine] = useState<Machine>(plateforme === 'mac' ? 'mac' : 'pc');
  const [outil, setOutil] = useState<keyof typeof IA_OUTILS>(prefs.ia_locale?.outil ?? 'ollama');
  const [state, setState] = useState<{ k: 'idle' | 'test' | 'ok' | 'ko'; modeles?: string[] }>({ k: 'idle' });
  const c = conseil(memoire, machine);
  const appliMere = '__APPLI_MERE__' in window;

  const test = async () => {
    setState({ k: 'test' });
    try {
      setState({ k: 'ok', modeles: await testLocalAi(outil) });
    } catch {
      setState({ k: 'ko' });
    }
  };
  const choisir = (modele: string) => onPrefs({ ia_locale: { outil, url: IA_OUTILS[outil].url, modele } });

  return (
    <>
      <p className="p-muted">
        Gratuite, sans compte, et tes données ne quittent pas ton ordinateur. Compte 15 minutes, aucune connaissance technique nécessaire.
      </p>
      <ol className="p-steps">
        <li>
          <h2>Dis-nous ce qu’est ton ordinateur</h2>
          <p>
            Pour voir ta mémoire (RAM) : sur Windows, <i>Paramètres › Système › Informations système</i> ; sur Mac, <i>menu Pomme › À propos de ce
            Mac</i>. Il faut aussi une vingtaine de Go libres sur le disque.
          </p>
          <div className="p-ia-machine">
            <Segmented
              value={machine}
              onChange={setMachine}
              options={[
                { v: 'mac', l: 'Mac (puce Apple)' },
                { v: 'pc-gpu', l: 'PC + carte graphique' },
                { v: 'pc', l: 'PC sans carte graphique' },
              ]}
            />
            <Segmented
              value={memoire}
              onChange={setMemoire}
              options={[
                { v: '8', l: '8 Go' },
                { v: '16', l: '16 Go' },
                { v: '32', l: '32 Go' },
                { v: '64', l: '64 Go et +' },
              ]}
            />
          </div>
          <div className="p-model p-model-conseil">
            <div className="p-model-top">
              <strong>Conseillé pour toi : {c.modele.nom}</strong>
              <small className="p-muted">{c.modele.poids} à télécharger</small>
            </div>
            <small>{c.modele.note}</small>
            <small className="p-muted">{c.pourquoi}</small>
          </div>
          <p className="p-muted small">
            Moins de 8 Go de mémoire ? Une IA locale sera trop lente : passe plutôt par une <a href={iaHash('cles')}>clé API gratuite</a>. « Carte
            graphique » = une carte NVIDIA ou AMD avec au moins 8 Go de mémoire vidéo.
          </p>
        </li>
        <li>
          <h2>Installe Ollama, depuis le site officiel uniquement</h2>
          <p>
            Ollama est le logiciel gratuit le plus simple pour faire tourner une IA. Télécharge-le <b>seulement</b> sur{' '}
            <Lien href="https://ollama.com/download">ollama.com/download</Lien> (méfie-toi des copies sur d’autres sites ou des liens sponsorisés),
            puis installe-le comme n’importe quel logiciel. Une petite icône de lama apparaît près de l’horloge : il tourne.
          </p>
        </li>
        <li>
          <h2>Télécharge ton modèle</h2>
          <p>
            Ouvre le <b>Terminal</b> (Mac : ⌘ + espace, tape « Terminal ») ou <b>PowerShell</b> (Windows : touche Windows, tape « PowerShell »), colle
            cette commande puis appuie sur Entrée :
          </p>
          <Copy text={`ollama run ${c.modele.nom}`} />
          <p className="p-muted small">
            Autre option pour ta machine : <code>{c.autre.nom}</code> ({c.autre.poids}) — {c.autre.note.toLowerCase()} Le téléchargement prend quelques
            minutes. Quand tu vois « &gt;&gt;&gt; », tu peux déjà discuter avec elle ; tape /bye pour quitter.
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
              Modèle retenu : <b>{prefs.ia_locale.modele}</b> ({IA_OUTILS[prefs.ia_locale.outil].nom}), enregistré sur tous tes appareils.{' '}
              <button className="p-link" onClick={() => onPrefs({ ia_locale: null })}>
                Oublier ce choix
              </button>
            </p>
          )}
        </li>
      </ol>

      <section className="p-section p-ia-secu">
        <h2>🛡️ Les 5 règles pour rester en sécurité</h2>
        <ul>
          <li>
            <b>Logiciels officiels seulement :</b> Ollama sur ollama.com, LM Studio sur lmstudio.ai. Jamais d’« installeur » reçu par message.
          </li>
          <li>
            <b>Modèles de la bibliothèque officielle :</b> prends ceux de <Lien href="https://ollama.com/library">ollama.com/library</Lien> ou des
            éditeurs connus (Qwen, Google Gemma, Mistral…), pas des fichiers trouvés au hasard.
          </li>
          <li>
            <b>Ton IA reste chez toi :</b> par défaut, Ollama n’écoute que ton ordinateur (127.0.0.1). Ne change pas <code>OLLAMA_HOST</code> en{' '}
            <code>0.0.0.0</code> et n’ouvre pas son port sur ta box : n’importe qui pourrait s’en servir.
          </li>
          <li>
            <b>N’autorise que Nido :</b> si tu ouvres l’IA à un site (voir plus bas), mets l’adresse exacte du portail, jamais <code>*</code>.
          </li>
          <li>
            <b>Mets à jour</b> Ollama quand il te le propose : les correctifs de sécurité arrivent par là.
          </li>
        </ul>
      </section>

      <details className="p-section p-details">
        <summary>Pour aller plus loin</summary>
        <h3>Préférer une interface graphique : LM Studio</h3>
        <p>
          <Lien href="https://lmstudio.ai">LM Studio</Lien> permet de chercher et télécharger des modèles à la souris (cherche le nom conseillé
          ci-dessus). Dans l’onglet <i>Developer</i>, active <i>Start server</i> (adresse http://127.0.0.1:1234), puis choisis LM Studio dans le test
          ci-dessus.
        </p>
        <h3>Utiliser l’IA locale depuis un navigateur</h3>
        <p>Par sécurité, Ollama n’accepte pas les sites web par défaut. Pour autoriser ce portail (et lui seul), quitte Ollama puis relance-le ainsi :</p>
        <p>Mac / Linux :</p>
        <Copy text={`OLLAMA_ORIGINS=${location.origin} ollama serve`} />
        <p>Windows (PowerShell) :</p>
        <Copy text={`$env:OLLAMA_ORIGINS="${location.origin}"; ollama serve`} />
        <h3>Questions fréquentes</h3>
        <p>
          <b>C’est lent ?</b> Prends le modèle plus léger proposé, ferme les logiciels gourmands. <b>C’est aussi bon que ChatGPT ?</b> Un peu moins pour
          les questions pointues, mais très bien pour le quotidien. <b>Ça marche sans internet ?</b> Oui, une fois le modèle téléchargé.{' '}
          <b>Ça coûte quelque chose ?</b> Non, rien du tout : seulement un peu d’électricité. <b>Les noms de modèles changent ?</b> Oui, vite : la
          liste à jour est sur <Lien href="https://ollama.com/library">ollama.com/library</Lien>.
        </p>
      </details>
    </>
  );
}

/* ---------- Sous-onglet Clés API ---------- */

const FOURNISSEURS: { nom: string; gratuit: string; etapes: ReactNode; attention?: string }[] = [
  {
    nom: 'Google Gemini',
    gratuit: 'Gratuit, sans carte bancaire',
    etapes: (
      <>
        Va sur <Lien href="https://aistudio.google.com/apikey">aistudio.google.com/apikey</Lien>, connecte-toi avec un compte Google, clique sur{' '}
        <i>Create API key</i>, puis copie la clé (elle commence par « AIza »).
      </>
    ),
    attention: 'Le quota gratuit est limité par jour, et Google peut utiliser tes questions pour améliorer ses produits.',
  },
  {
    nom: 'Mistral (français)',
    gratuit: 'Gratuit (offre « Experiment »), sans carte bancaire',
    etapes: (
      <>
        Crée un compte sur <Lien href="https://console.mistral.ai">console.mistral.ai</Lien>, choisis l’offre gratuite <i>Experiment</i> (un numéro de
        téléphone est demandé), puis <i>API Keys › Create new key</i>.
      </>
    ),
    attention: 'Sur l’offre gratuite, tes messages peuvent servir à entraîner leurs modèles.',
  },
  {
    nom: 'Anthropic Claude',
    gratuit: 'Payant (crédit à acheter, dès 5 $)',
    etapes: (
      <>
        Sur <Lien href="https://console.anthropic.com">console.anthropic.com</Lien>, achète un petit crédit puis <i>API Keys › Create Key</i>.
      </>
    ),
  },
  {
    nom: 'OpenAI',
    gratuit: 'Payant (crédit à acheter)',
    etapes: (
      <>
        Sur <Lien href="https://platform.openai.com/api-keys">platform.openai.com/api-keys</Lien>, ajoute un crédit puis <i>Create new secret key</i>.
      </>
    ),
  },
];

function ClesApi({ cles }: { cles: ReactNode }) {
  return (
    <>
      <section className="p-section">
        <h2>C’est quoi, une clé API ?</h2>
        <p>
          C’est un <b>mot de passe personnel</b> qui permet à une appli d’utiliser une IA en ligne (Gemini, Mistral…) <b>sur ton compte</b>. Tu la crées
          une fois sur le site du fournisseur, tu la colles dans Nido, et toutes tes applis peuvent s’en servir, sur tous tes appareils.
        </p>
        <p className="p-muted">
          Avantage : rien à installer, ça marche aussi sur téléphone. Inconvénient : tes questions passent par les serveurs du fournisseur. Pour des
          données privées, préfère l’<a href={iaHash('locale')}>IA locale</a>.
        </p>
      </section>

      <section className="p-section">
        <h2>En obtenir une</h2>
        <p className="p-muted">Pour commencer gratuitement, Gemini est le plus simple.</p>
        <ul className="p-fournisseurs">
          {FOURNISSEURS.map((f) => (
            <li key={f.nom} className="p-model">
              <div className="p-model-top">
                <strong>{f.nom}</strong>
                <small className={f.gratuit.startsWith('Gratuit') ? 'p-ok' : 'p-muted'}>{f.gratuit}</small>
              </div>
              <small>{f.etapes}</small>
              {f.attention && <small className="p-muted">⚠️ {f.attention}</small>}
            </li>
          ))}
        </ul>
        <p className="p-muted small">Les offres gratuites changent souvent : vérifie les conditions sur le site du fournisseur.</p>
      </section>

      <section className="p-section" id="ia-cles-form">
        <h2>Ranger ta clé dans Nido</h2>
        <p className="p-muted">Elle est chiffrée dans le coffre-fort de la base, jamais affichée en entier, et tu peux la retirer à tout moment.</p>
        {cles}
      </section>

      <section className="p-section p-ia-secu">
        <h2>🛡️ Garde ta clé secrète</h2>
        <ul>
          <li>Ne la donne à personne et ne la colle que dans Nido ou sur le site du fournisseur (jamais dans un message, un e-mail ou un forum).</li>
          <li>Sur un compte payant, fixe une limite de dépenses mensuelle chez le fournisseur.</li>
          <li>Un doute ? Supprime la clé chez le fournisseur et crées-en une nouvelle : l’ancienne ne marche plus aussitôt.</li>
        </ul>
      </section>
    </>
  );
}

/* =========================================================================
   Fenêtre à la connexion : tant qu'aucune IA locale ni clé n'est réglée
   ========================================================================= */

const INVITE_KEY = 'nido.ia-invite';

/**
 * Montre une fois par connexion (session du navigateur ou de l'appli) une
 * présentation très brève de l'onglet IA, si l'utilisateur n'a ni IA locale
 * ni clé API. `pret` : profil et clés chargés (évite un affichage à tort).
 */
export function IaInvite({
  userId,
  pret,
  configuree,
  surPageIa,
  masque,
  onNePlusDemander,
}: {
  userId: string;
  pret: boolean;
  configuree: boolean;
  surPageIa: boolean;
  /** « Ne plus demander » choisi (préférence du compte, suit sur tous les appareils). */
  masque: boolean;
  onNePlusDemander: () => void;
}) {
  const cle = `${INVITE_KEY}.${userId}`;
  const [ouvert, setOuvert] = useState(false);

  useEffect(() => {
    if (!pret || configuree || surPageIa || masque) return;
    try {
      if (sessionStorage.getItem(cle)) return;
      sessionStorage.setItem(cle, '1');
    } catch {
      /* stockage interdit : on montre quand même */
    }
    // Laisse les annonces de l'administrateur passer en premier.
    const t = window.setInterval(() => {
      if (document.querySelector('.p-annonce')) return;
      window.clearInterval(t);
      setOuvert(true);
    }, 1200);
    return () => window.clearInterval(t);
  }, [pret, configuree, surPageIa, masque, cle]);

  if (!ouvert) return null;
  const aller = (o: IaOnglet) => {
    setOuvert(false);
    location.hash = iaHash(o);
  };

  return createPortal(
    <div className="p-modal-back" role="presentation" onClick={(e) => e.target === e.currentTarget && setOuvert(false)}>
      <div className="p-modal p-ia-invite" role="dialog" aria-modal="true" aria-labelledby="p-ia-invite-titre">
        <span className="p-annonce-icone" aria-hidden>
          ✨
        </span>
        <h2 id="p-ia-invite-titre">Donne une IA à tes applis</h2>
        <p>Parley, Auto dIAg et dIAy sont plus malins avec une IA. Deux options, gratuites :</p>
        <div className="p-ia-choix">
          <button className="p-ia-option" onClick={() => aller('locale')}>
            <strong>💻 Une IA sur mon ordinateur</strong>
            <small>Privée et illimitée. Tuto pas à pas, 15 minutes.</small>
          </button>
          <button className="p-ia-option" onClick={() => aller('cles')}>
            <strong>🔑 Une clé API</strong>
            <small>Gemini ou Mistral, rien à installer. 2 minutes.</small>
          </button>
        </div>
        <div className="p-ia-invite-fin">
          <button className="p-btn ghost" onClick={() => setOuvert(false)} autoFocus>
            Plus tard
          </button>
          <button
            className="p-btn ghost"
            onClick={() => {
              setOuvert(false);
              onNePlusDemander();
            }}
          >
            Ne plus demander
          </button>
        </div>
        <small className="p-muted">Tu pourras le réafficher dans Réglages › Notifications.</small>
      </div>
    </div>,
    document.body,
  );
}
