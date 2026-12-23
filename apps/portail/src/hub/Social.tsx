import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { hub } from './auth';
import { estWizz, noterWizz, wizz, WIZZ, wizzPossible } from './wizz';
import { GroupesPage } from './Groupes';
import { adresseJeux } from './Jeux';
import { Pastille } from './Pastille';
import { apresEcriture, signaler, useServeur } from '../lib/serveur';

/**
 * Social : amis, discussions privées en direct, trophées, et les groupes de Nido Core.
 * Vie privée d'abord : pas d'annuaire. On ajoute quelqu'un avec le code ami qu'il nous donne,
 * ou parce qu'on partage déjà un groupe. Blocage et signalement en un clic.
 * Toutes les écritures passent par les fonctions SQL social_* (voir supabase/migrations/…_social.sql).
 */

export type OngletSocial = 'amis' | 'trophees' | 'groupes';

export type Relation = {
  amitie: string;
  user_id: string;
  nom: string;
  avatar: string | null;
  etat: 'ami' | 'recue' | 'envoyee';
  depuis: string;
  non_lus: number;
  dernier_message: string | null;
  apercu: string | null;
};
type Message = { id: number; user_id: string; destinataire: string; texte: string; cree_le: string; lu_le: string | null };
type Trophee = { code: string; appli: string; titre: string; description: string; emoji: string; obtenu_le: string | null };
type Suggestion = { user_id: string; nom: string; avatar: string | null };
type Bloque = { user_id: string; nom: string; avatar: string | null; depuis: string };

const MOTIFS: { id: string; label: string }[] = [
  { id: 'harcelement', label: 'Harcèlement ou menaces' },
  { id: 'spam', label: 'Spam ou arnaque' },
  { id: 'contenu_choquant', label: 'Contenu choquant' },
  { id: 'usurpation', label: 'Se fait passer pour quelqu’un' },
  { id: 'autre', label: 'Autre' },
];
const APPLIS: Record<string, string> = { social: 'Social', parley: 'Parley (anglais)', jeux: 'Jeux à deux' };

const rpc = async <T,>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await hub().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
};

export function messageErreur(raw: string): string {
  if (/fetch|network/i.test(raw)) return 'Pas de connexion internet.';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

const heure = (iso: string) => {
  const d = new Date(iso);
  const auj = new Date();
  return d.toDateString() === auj.toDateString()
    ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
};

function Avatar({ nom, avatar }: { nom: string; avatar: string | null }) {
  return <span className="p-avatar">{avatar || nom.charAt(0).toUpperCase()}</span>;
}

/* ---------- Données partagées ---------- */

/** Amis et demandes, relus en direct (amitiés, messages) et après chaque action. */
export function useRelations(userId: string | null) {
  return useServeur<Relation[]>(userId, () => rpc<Relation[]>('social_mes_relations'), {
    client: hub(),
    ecoutes: [{ table: 'social_amities' }, { table: 'social_messages' }],
    sujets: ['social.relations', 'social.messages'],
  });
}

/**
 * Nombres pour les pastilles de notification (voir Pastille.tsx), lus sur le serveur et tenus à jour en direct :
 * - amis : messages non lus + demandes d'ami reçues ;
 * - groupes : invitations à un groupe en attente ;
 * - total : pour l'entrée « Social » du menu.
 */
export function useNotifsSocial(userId: string, email: string) {
  const { donnees: relations } = useRelations(userId);
  const { donnees: invitations } = useServeur<number>(
    email ? `${userId}:${email}` : null,
    async () => {
      const { count, error } = await hub()
        .from('core_invitations')
        .select('id', { count: 'exact', head: true })
        .eq('statut', 'en_attente')
        .ilike('email', email)
        .gt('expire_le', new Date().toISOString());
      if (error) throw error;
      return count ?? 0;
    },
    { client: hub(), ecoutes: [{ table: 'core_invitations' }], sujets: ['core.groupes'] },
  );
  const messages = (relations ?? []).reduce((n, r) => n + r.non_lus, 0);
  const demandes = (relations ?? []).filter((r) => r.etat === 'recue').length;
  const amis = messages + demandes;
  const groupes = invitations ?? 0;
  return { amis, groupes, total: amis + groupes, messages, demandes };
}

/* ---------- Page ---------- */

export function SocialPage({
  userId,
  email,
  onglet: ongletInitial,
  notifs,
  jeux,
}: {
  userId: string;
  email: string;
  onglet: OngletSocial;
  notifs: { amis: number; groupes: number };
  /** Nido Jeux est activé : on propose de jouer avec un ami. */
  jeux: boolean;
}) {
  const [onglet, setOnglet] = useState<OngletSocial>(ongletInitial);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [tropheesDe, setTropheesDe] = useState<Relation | null>(null);
  const relations = useRelations(userId);
  useEffect(() => {
    setOnglet(ongletInitial);
  }, [ongletInitial]);

  const amis = (relations.donnees ?? []).filter((r) => r.etat === 'ami');
  const ami = amis.find((r) => r.user_id === ouvert) ?? null;
  const go = (o: OngletSocial) => {
    setOnglet(o);
    history.replaceState(null, '', o === 'groupes' ? '#groupes' : o === 'trophees' ? '#social?trophees' : '#social');
  };

  return (
    <div className="p-page p-social">
      <header className="p-page-head">
        <h1>Social</h1>
      </header>
      <div className="p-seg wide p-social-onglets" role="tablist" aria-label="Sections">
        {(
          [
            ['amis', 'Amis'],
            ['trophees', 'Trophées'],
            ['groupes', 'Groupes'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={onglet === id} className={onglet === id ? 'on' : ''} onClick={() => go(id)}>
            {label}
            {id === 'amis' && <Pastille nombre={notifs.amis} titre="Messages non lus et demandes d’ami" />}
            {id === 'groupes' && <Pastille nombre={notifs.groupes} titre="Invitations à un groupe" />}
          </button>
        ))}
      </div>

      {onglet === 'amis' && (
        <div className={`p-social-amis${ami ? ' discussion' : ''}`}>
          <Amis
            relations={relations.donnees}
            pret={relations.pret}
            ouvert={ouvert}
            onOuvrir={setOuvert}
            onTrophees={(r) => (setTropheesDe(r), go('trophees'))}
          />
          {ami ? (
            <Conversation key={ami.user_id} moi={userId} ami={ami} jeux={jeux} onFermer={() => setOuvert(null)} onTrophees={() => (setTropheesDe(ami), go('trophees'))} />
          ) : (
            <div className="p-card p-social-vide">
              <span aria-hidden>💬</span>
              <p>{amis.length ? 'Choisis un ami pour discuter.' : 'Ajoute un ami pour commencer à discuter.'}</p>
            </div>
          )}
        </div>
      )}
      {onglet === 'trophees' && <Trophees userId={userId} de={tropheesDe} amis={amis} onDe={setTropheesDe} />}
      {onglet === 'groupes' && <GroupesPage userId={userId} email={email} integre />}
    </div>
  );
}

/* ---------- Amis et demandes ---------- */

function Amis({
  relations,
  pret,
  ouvert,
  onOuvrir,
  onTrophees,
}: {
  relations: Relation[] | undefined;
  pret: boolean;
  ouvert: string | null;
  onOuvrir: (id: string) => void;
  onTrophees: (r: Relation) => void;
}) {
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const liste = relations ?? [];
  const amis = liste.filter((r) => r.etat === 'ami');
  const recues = liste.filter((r) => r.etat === 'recue');
  const envoyees = liste.filter((r) => r.etat === 'envoyee');

  const agir = async (f: () => Promise<unknown>, ok?: string) => {
    setErr(null);
    setInfo(null);
    try {
      await apresEcriture(f, 'social.relations');
      if (ok) setInfo(ok);
    } catch (e) {
      setErr(messageErreur((e as Error).message));
    }
  };

  return (
    <div className="p-social-colonne">
      {err && <p className="p-error">{err}</p>}
      {info && <p className="p-ok">{info}</p>}

      {recues.length > 0 && (
        <section className="p-card p-social-bloc">
          <h2>
            Demandes reçues
            <Pastille nombre={recues.length} />
          </h2>
          {recues.map((r) => (
            <div className="p-social-ligne" key={r.amitie}>
              <Avatar nom={r.nom} avatar={r.avatar} />
              <span className="p-social-nom">{r.nom}</span>
              <span className="p-groupe-actions">
                <button
                  className="p-btn small"
                  onClick={() => void agir(() => rpc('social_repondre', { p_amitie: r.amitie, p_accepter: true }), `${r.nom} est maintenant ton ami.`)}
                >
                  Accepter
                </button>
                <button className="p-btn ghost small" onClick={() => void agir(() => rpc('social_repondre', { p_amitie: r.amitie, p_accepter: false }))}>
                  Refuser
                </button>
                <button
                  className="p-btn ghost danger small"
                  title="Bloquer"
                  onClick={() =>
                    confirm(`Bloquer ${r.nom} ? Cette personne ne pourra plus te demander ni t’écrire (elle n’est pas prévenue).`) &&
                    void agir(() => rpc('social_bloquer', { p_autre: r.user_id }))
                  }
                >
                  Bloquer
                </button>
              </span>
            </div>
          ))}
          <p className="p-muted">Refuser est discret : la personne n’est pas prévenue.</p>
        </section>
      )}

      <section className="p-card p-social-bloc">
        <h2>Mes amis</h2>
        {!pret ? (
          <div className="p-skeleton" style={{ height: 60 }} />
        ) : amis.length === 0 ? (
          <p className="p-muted">Pas encore d’ami. Donne ton code ami ou entre celui de quelqu’un ci-dessous.</p>
        ) : (
          <ul className="p-social-liste">
            {amis.map((r) => (
              <li key={r.user_id}>
                <button className={`p-social-ami${ouvert === r.user_id ? ' on' : ''}`} onClick={() => onOuvrir(r.user_id)}>
                  <Avatar nom={r.nom} avatar={r.avatar} />
                  <span className="p-social-nom">
                    {r.nom}
                    <small>{estWizz(r.apercu) ? '🫨 Wizz !' : (r.apercu ?? 'Dis bonjour 👋')}</small>
                  </span>
                  <span className="p-social-meta">
                    {r.dernier_message && <small>{heure(r.dernier_message)}</small>}
                    <Pastille nombre={r.non_lus} titre="Messages non lus" />
                  </span>
                </button>
                <button className="p-icon-btn" title={`Trophées de ${r.nom}`} aria-label={`Trophées de ${r.nom}`} onClick={() => onTrophees(r)}>
                  🏆
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Ajouter onAgir={agir} />

      {envoyees.length > 0 && (
        <section className="p-card p-social-bloc">
          <h2>Demandes envoyées</h2>
          {envoyees.map((r) => (
            <div className="p-social-ligne" key={r.amitie}>
              <Avatar nom={r.nom} avatar={r.avatar} />
              <span className="p-social-nom">
                {r.nom}
                <small>en attente</small>
              </span>
              <button className="p-btn ghost small" onClick={() => void agir(() => rpc('social_retirer', { p_autre: r.user_id }))}>
                Annuler
              </button>
            </div>
          ))}
        </section>
      )}

      <Bloques />
    </div>
  );
}

function Ajouter({ onAgir }: { onAgir: (f: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const [code, setCode] = useState('');
  const [copie, setCopie] = useState(false);
  const profil = useServeur<{ code: string; demandes_ouvertes: boolean }>('moi', () => rpc('social_mon_profil'), { sujets: ['social.profil'] });
  const suggestions = useServeur<Suggestion[]>('moi', () => rpc<Suggestion[]>('social_suggestions'), {
    client: hub(),
    ecoutes: [{ table: 'core_membres' }],
    sujets: ['social.relations', 'core.groupes'],
  });

  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    void onAgir(async () => {
      const trouve = await rpc<boolean>('social_demander_par_code', { p_code: code });
      if (!trouve) throw new Error('Code introuvable. Vérifie-le avec la personne (elle a peut-être fermé les demandes).');
      setCode('');
    }, 'Demande envoyée.');
  };
  const copier = async () => {
    if (!profil.donnees) return;
    await navigator.clipboard?.writeText(profil.donnees.code).catch(() => {});
    setCopie(true);
    window.setTimeout(() => setCopie(false), 1500);
  };
  const regler = (ouvert: boolean) => {
    profil.remplacer((p) => p && { ...p, demandes_ouvertes: ouvert });
    void apresEcriture(() => rpc('social_regler', { p_demandes_ouvertes: ouvert }), 'social.profil');
  };
  const nouveauCode = () =>
    confirm('Créer un nouveau code ? L’ancien ne marchera plus (tes amis actuels restent tes amis).') &&
    void apresEcriture(() => rpc('social_nouveau_code'), 'social.profil');

  return (
    <section className="p-card p-social-bloc">
      <h2>Ajouter un ami</h2>
      <div className="p-social-code">
        <span className="p-muted">Mon code ami</span>
        <strong>{profil.donnees?.code ?? '····-····'}</strong>
        <button className="p-btn ghost small" onClick={() => void copier()} disabled={!profil.donnees}>
          {copie ? 'Copié ✓' : 'Copier'}
        </button>
        <button className="p-btn ghost small" onClick={nouveauCode} disabled={!profil.donnees}>
          Nouveau code
        </button>
      </div>
      <label className="p-social-switch">
        <input type="checkbox" checked={profil.donnees?.demandes_ouvertes ?? true} disabled={!profil.donnees} onChange={(e) => regler(e.target.checked)} />
        Accepter les demandes par code
      </label>
      <form className="p-key-form" onSubmit={envoyer}>
        <input
          required
          placeholder="Code de la personne (ex. K7QM-3XRA)"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          maxLength={12}
          autoComplete="off"
        />
        <button className="p-btn small" disabled={code.replace(/[^A-Za-z0-9]/g, '').length !== 8}>
          Demander
        </button>
      </form>
      {(suggestions.donnees ?? []).length > 0 && (
        <>
          <p className="p-muted">Dans tes groupes :</p>
          {(suggestions.donnees ?? []).map((s) => (
            <div className="p-social-ligne" key={s.user_id}>
              <Avatar nom={s.nom} avatar={s.avatar} />
              <span className="p-social-nom">{s.nom}</span>
              <button className="p-btn ghost small" onClick={() => void onAgir(() => rpc('social_demander_membre', { p_user: s.user_id }), 'Demande envoyée.')}>
                Ajouter
              </button>
            </div>
          ))}
        </>
      )}
      <p className="p-muted">Personne ne peut te trouver sans ton code : il n’y a pas d’annuaire. Ne le donne qu’aux gens que tu connais.</p>
    </section>
  );
}

function Bloques() {
  const [voir, setVoir] = useState(false);
  const liste = useServeur<Bloque[]>('moi', () => rpc<Bloque[]>('social_mes_blocages'), { sujets: ['social.relations'] });
  const n = liste.donnees?.length ?? 0;
  if (!n) return null;
  return (
    <section className="p-card p-social-bloc">
      <button className="p-groupe-tete" onClick={() => setVoir(!voir)} aria-expanded={voir}>
        <span className="p-groupe-nom">Personnes bloquées ({n})</span>
        <span className="p-chev" aria-hidden>
          ›
        </span>
      </button>
      {voir &&
        (liste.donnees ?? []).map((b) => (
          <div className="p-social-ligne" key={b.user_id}>
            <Avatar nom={b.nom} avatar={b.avatar} />
            <span className="p-social-nom">{b.nom}</span>
            <button
              className="p-btn ghost small"
              onClick={() => void apresEcriture(() => rpc('social_debloquer', { p_autre: b.user_id }), 'social.relations', 'social.messages')}
            >
              Débloquer
            </button>
          </div>
        ))}
    </section>
  );
}

/* ---------- Discussion ---------- */

function Conversation({ moi, ami, jeux, onFermer, onTrophees }: { moi: string; ami: Relation; jeux: boolean; onFermer: () => void; onTrophees: () => void }) {
  const [texte, setTexte] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [signalement, setSignalement] = useState<{ message?: Message } | null>(null);
  const fin = useRef<HTMLDivElement>(null);
  const { donnees, pret, remplacer } = useServeur<Message[]>(
    ami.user_id,
    async () => {
      const { data, error } = await hub()
        .from('social_messages')
        .select('id, user_id, destinataire, texte, cree_le, lu_le')
        .or(`and(user_id.eq.${moi},destinataire.eq.${ami.user_id}),and(user_id.eq.${ami.user_id},destinataire.eq.${moi})`)
        .order('id', { ascending: false })
        .limit(200);
      if (error) throw error;
      return ((data as Message[]) ?? []).reverse();
    },
    { client: hub(), ecoutes: [{ table: 'social_messages' }], sujets: ['social.messages'] },
  );
  const messages = donnees ?? [];
  const nonLus = messages.some((m) => m.user_id === ami.user_id && !m.lu_le);

  // Discussion ouverte et visible : ce qu'il m'a écrit est lu.
  useEffect(() => {
    if (nonLus && document.visibilityState === 'visible') void apresEcriture(() => rpc('social_marquer_lus', { p_de: ami.user_id }), 'social.messages');
  }, [nonLus, ami.user_id]);
  useEffect(() => {
    fin.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    const t = texte.trim();
    if (!t) return;
    setErr(null);
    setTexte('');
    // Affichage immédiat ; la relecture qui suit remet la vraie valeur du serveur.
    remplacer((l) => [...(l ?? []), { id: -Date.now(), user_id: moi, destinataire: ami.user_id, texte: t, cree_le: new Date().toISOString(), lu_le: null }]);
    try {
      await apresEcriture(() => rpc('social_envoyer', { p_a: ami.user_id, p_texte: t }), 'social.messages');
    } catch (x) {
      setErr(messageErreur((x as Error).message));
      setTexte(t);
    }
  };
  const envoyerWizz = async () => {
    const reste = wizzPossible(ami.user_id);
    if (reste > 0) return setErr(`Patience : prochain wizz dans ${Math.ceil(reste / 1000)} s.`);
    setErr(null);
    noterWizz(ami.user_id);
    wizz();
    remplacer((l) => [...(l ?? []), { id: -Date.now(), user_id: moi, destinataire: ami.user_id, texte: WIZZ, cree_le: new Date().toISOString(), lu_le: null }]);
    try {
      await apresEcriture(() => rpc('social_envoyer', { p_a: ami.user_id, p_texte: WIZZ }), 'social.messages');
    } catch (x) {
      setErr(messageErreur((x as Error).message));
    }
  };
  const effacer = (m: Message) =>
    confirm('Effacer ce message pour vous deux ?') &&
    void apresEcriture(() => rpc('social_effacer_message', { p_message: m.id }), 'social.messages').catch(() => {});
  const retirer = () =>
    confirm(`Retirer ${ami.nom} de tes amis ? Vous ne pourrez plus vous écrire.`) &&
    void apresEcriture(() => rpc('social_retirer', { p_autre: ami.user_id }), 'social.relations').then(onFermer, (x) => setErr(messageErreur(x.message)));
  const bloquer = () =>
    confirm(`Bloquer ${ami.nom} ? Plus d’amitié ni de messages, dans les deux sens. Cette personne n’est pas prévenue.`) &&
    void apresEcriture(() => rpc('social_bloquer', { p_autre: ami.user_id }), 'social.relations', 'social.messages').then(onFermer, (x) =>
      setErr(messageErreur(x.message)),
    );

  return (
    <section className="p-card p-chat" aria-label={`Discussion avec ${ami.nom}`}>
      <header className="p-chat-tete">
        <button className="p-icon-btn p-chat-retour" onClick={onFermer} aria-label="Retour à la liste">
          ‹
        </button>
        <Avatar nom={ami.nom} avatar={ami.avatar} />
        <strong>{ami.nom}</strong>
        <span className="p-chat-actions">
          {jeux && (
            <a className="p-btn ghost small" href={adresseJeux(ami.user_id)}>
              <span className="p-chat-emoji">🎮 </span>Jouer
            </a>
          )}
          <button className="p-btn ghost small" onClick={onTrophees}>
            <span className="p-chat-emoji">🏆 </span>Trophées
          </button>
          <details className="p-chat-menu">
            <summary className="p-btn ghost small" aria-label="Plus d’actions">
              ⋯
            </summary>
            <div>
              <button onClick={retirer}>Retirer de mes amis</button>
              <button onClick={() => setSignalement({})}>Signaler</button>
              <button className="danger" onClick={bloquer}>
                Bloquer
              </button>
            </div>
          </details>
        </span>
      </header>

      <div className="p-chat-fil" aria-live="polite">
        {!pret && <div className="p-skeleton" style={{ height: 40 }} />}
        {pret && messages.length === 0 && <p className="p-muted p-chat-debut">C’est le début de votre discussion. Les messages restent entre vous deux.</p>}
        {messages.map((m, i) => {
          const mien = m.user_id === moi;
          const jour = new Date(m.cree_le).toDateString();
          const nouveauJour = i === 0 || new Date(messages[i - 1].cree_le).toDateString() !== jour;
          return (
            <div key={m.id}>
              {nouveauJour && (
                <div className="p-chat-jour">{new Date(m.cree_le).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
              )}
              {estWizz(m.texte) ? (
                <div className="p-chat-wizz">
                  🫨 {mien ? 'Tu as envoyé un wizz' : `${ami.nom} t’a envoyé un wizz !`}
                  <small>{new Date(m.cree_le).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</small>
                </div>
              ) : (
              <div className={`p-bulle${mien ? ' mien' : ''}${m.id < 0 ? ' envoi' : ''}`}>
                <p>{m.texte}</p>
                <small>
                  {new Date(m.cree_le).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                  {mien && m.id > 0 && (m.lu_le ? ' · lu' : '')}
                  {m.id > 0 &&
                    (mien ? (
                      <button className="p-bulle-action" onClick={() => effacer(m)}>
                        effacer
                      </button>
                    ) : (
                      <button className="p-bulle-action" onClick={() => setSignalement({ message: m })}>
                        signaler
                      </button>
                    ))}
                </small>
              </div>
              )}
            </div>
          );
        })}
        <div ref={fin} />
      </div>

      {err && <p className="p-error">{err}</p>}
      <form className="p-chat-saisie" onSubmit={envoyer}>
        <textarea
          rows={1}
          maxLength={2000}
          placeholder={`Écrire à ${ami.nom}…`}
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button type="button" className="p-btn ghost small p-wizz-btn" onClick={() => void envoyerWizz()} title={`Envoyer un wizz à ${ami.nom}`}>
          🫨<span className="p-chat-emoji"> Wizz</span>
        </button>
        <button className="p-btn small" disabled={!texte.trim()}>
          Envoyer
        </button>
      </form>

      {signalement && <Signaler ami={ami} message={signalement.message} onFermer={() => setSignalement(null)} onBloque={onFermer} />}
    </section>
  );
}

function Signaler({ ami, message, onFermer, onBloque }: { ami: Relation; message?: Message; onFermer: () => void; onBloque: () => void }) {
  const [motif, setMotif] = useState('harcelement');
  const [details, setDetails] = useState('');
  const [bloquer, setBloquer] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apresEcriture(
        () => rpc('social_signaler', { p_cible: ami.user_id, p_motif: motif, p_details: details, p_message: message?.id ?? null, p_bloquer: bloquer }),
        'social.relations',
        'social.messages',
      );
      onFermer();
      if (bloquer) onBloque();
      alert('Merci. Le signalement est envoyé à l’administrateur.');
    } catch (x) {
      setErr(messageErreur((x as Error).message));
    }
  };
  return createPortal(
    <div className="p-modal-back" role="dialog" aria-modal="true" aria-label={`Signaler ${ami.nom}`} onClick={onFermer}>
      <form className="p-card p-modal" onSubmit={envoyer} onClick={(e) => e.stopPropagation()}>
        <h2>Signaler {ami.nom}</h2>
        {message && <blockquote className="p-social-cite">{message.texte}</blockquote>}
        <select className="p-select" value={motif} onChange={(e) => setMotif(e.target.value)} aria-label="Motif">
          {MOTIFS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <textarea rows={3} maxLength={1000} placeholder="Ce qui s’est passé (facultatif)" value={details} onChange={(e) => setDetails(e.target.value)} />
        <label className="p-social-switch">
          <input type="checkbox" checked={bloquer} onChange={(e) => setBloquer(e.target.checked)} />
          Bloquer aussi {ami.nom}
        </label>
        <p className="p-muted">
          Seul l’administrateur voit le signalement
          {message ? ' et ce message' : ''}. Il ne lit pas vos discussions.
        </p>
        {err && <p className="p-error">{err}</p>}
        <div className="p-groupe-actions">
          <button type="button" className="p-btn ghost small" onClick={onFermer}>
            Annuler
          </button>
          <button className="p-btn danger small">Envoyer le signalement</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

/* ---------- Trophées ---------- */

function Trophees({ userId, de, amis, onDe }: { userId: string; de: Relation | null; amis: Relation[]; onDe: (r: Relation | null) => void }) {
  const cible = de?.user_id ?? null;
  const { donnees, pret } = useServeur<Trophee[]>(`${userId}:${cible ?? 'moi'}`, () => rpc<Trophee[]>('social_trophees_de', { p_user: cible }), {
    client: hub(),
    ecoutes: [{ table: 'social_trophees_obtenus' }],
    sujets: ['social.trophees'],
  });
  const liste = donnees ?? [];
  const obtenus = liste.filter((t) => t.obtenu_le).length;
  const parAppli = Object.entries(liste.reduce<Record<string, Trophee[]>>((acc, t) => ((acc[t.appli] ??= []).push(t), acc), {}));

  return (
    <div className="p-social-trophees">
      <div className="p-social-trophees-tete">
        <p className="p-sub">
          {de ? `Trophées de ${de.nom}` : 'Mes trophées'} : <strong>{obtenus}</strong> sur {liste.length}
        </p>
        {amis.length > 0 && (
          <select
            className="p-select"
            value={cible ?? ''}
            onChange={(e) => onDe(amis.find((a) => a.user_id === e.target.value) ?? null)}
            aria-label="Voir les trophées de"
          >
            <option value="">Les miens</option>
            {amis.map((a) => (
              <option key={a.user_id} value={a.user_id}>
                {a.nom}
              </option>
            ))}
          </select>
        )}
      </div>
      {!pret && <div className="p-skeleton" style={{ height: 120 }} />}
      {parAppli.map(([appli, ts]) => (
        <section key={appli}>
          <h2 className="p-social-titre">{APPLIS[appli] ?? appli}</h2>
          <div className="p-trophees">
            {ts.map((t) => (
              <div key={t.code} className={`p-card p-trophee${t.obtenu_le ? ' obtenu' : ''}`}>
                <span className="p-trophee-emoji" aria-hidden>
                  {t.emoji}
                </span>
                <strong>{t.titre}</strong>
                <small>{t.description}</small>
                <small className="p-trophee-date">{t.obtenu_le ? `Obtenu le ${new Date(t.obtenu_le).toLocaleDateString('fr-FR')}` : 'À débloquer'}</small>
              </div>
            ))}
          </div>
        </section>
      ))}
      <p className="p-muted">
        Les trophées sont donnés par le serveur (par exemple, il recompte lui-même tes questions dans Parley). Seuls tes amis les voient.
      </p>
    </div>
  );
}

/* ---------- Nouveau trophée : bandeau à la prochaine visite ---------- */

export function BandeauTrophee({ userId }: { userId: string }) {
  const cle = `nido.trophees.vus.${userId}`;
  const { donnees } = useServeur<{ code: string; titre: string; emoji: string }[]>(
    userId,
    async () => {
      const { data, error } = await hub().from('social_trophees_obtenus').select('code, social_trophees(titre, emoji)').eq('user_id', userId);
      if (error) throw error;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return ((data as any[]) ?? []).map((r) => ({ code: r.code, titre: r.social_trophees?.titre ?? r.code, emoji: r.social_trophees?.emoji ?? '🏆' }));
    },
    { client: hub(), ecoutes: [{ table: 'social_trophees_obtenus', filtre: `user_id=eq.${userId}` }], sujets: ['social.trophees'] },
  );
  const [vus, setVus] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(cle) ?? '[]');
    } catch {
      return [];
    }
  });
  const nouveaux = (donnees ?? []).filter((t) => !vus.includes(t.code));
  if (!nouveaux.length) return null;
  const fermer = () => {
    const tous = (donnees ?? []).map((t) => t.code);
    localStorage.setItem(cle, JSON.stringify(tous));
    setVus(tous);
    signaler('social.trophees');
  };
  return (
    <div className="p-bandeau-trophee" role="status">
      <span aria-hidden>{nouveaux[0].emoji}</span>
      <span>
        {nouveaux.length === 1 ? (
          <>
            Nouveau trophée : <strong>{nouveaux[0].titre}</strong>
          </>
        ) : (
          <>
            {nouveaux.length} nouveaux trophées : <strong>{nouveaux.map((t) => t.titre).join(', ')}</strong>
          </>
        )}
      </span>
      <a className="p-btn small" href="#social?trophees" onClick={fermer}>
        Voir
      </a>
      <button className="p-icon-btn" onClick={fermer} aria-label="Fermer">
        ×
      </button>
    </div>
  );
}
