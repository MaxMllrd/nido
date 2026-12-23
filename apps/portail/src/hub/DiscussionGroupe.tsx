import { useEffect, useRef, useState, type FormEvent } from 'react';
import { hub } from './auth';
import { apresEcriture, useServeur } from '../lib/serveur';

/**
 * Discussion de groupe (Nido Social) : chaque groupe Nido a sa discussion, réservée à ses membres.
 * Tout passe par les fonctions social_groupe_* (migration social_discussions_groupe). Tant que cette migration
 * n'est pas appliquée, la liste vaut null et l'écran n'affiche simplement pas de discussion.
 */

export type DiscussionGroupe = {
  groupe_id: string;
  nom: string;
  type: string;
  membres: number;
  non_lus: number;
  dernier_message: string | null;
  auteur: string | null;
  apercu: string | null;
};
type MessageGroupe = { id: number; user_id: string; nom: string; avatar: string | null; texte: string; cree_le: string };

const rpc = async <T,>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await hub().rpc(fn, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
};

/** Fonction absente côté serveur (migration pas encore appliquée). */
const absente = (e: unknown) => {
  const x = e as { code?: string; message?: string };
  return x.code === 'PGRST202' || x.code === '42883' || /could not find the function/i.test(x.message ?? '');
};

/** Mes discussions de groupe, en direct. null = pas encore disponibles sur ce serveur. */
export function useDiscussionsGroupe(userId: string | null) {
  return useServeur<DiscussionGroupe[] | null>(
    userId,
    async () => {
      try {
        return await rpc<DiscussionGroupe[]>('social_mes_discussions_groupe');
      } catch (e) {
        if (absente(e)) return null;
        throw e;
      }
    },
    { client: hub(), ecoutes: [{ table: 'social_messages_groupe' }, { table: 'core_membres' }], sujets: ['social.groupes', 'core.groupes'] },
  );
}

const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

function erreurLisible(raw: string): string {
  if (/fais pas partie/i.test(raw)) return 'Tu ne fais plus partie de ce groupe.';
  if (/trop de messages|limite de messages|trop long|vide/i.test(raw)) return raw.charAt(0).toUpperCase() + raw.slice(1) + '.';
  return 'Ça n’a pas marché. Réessaie dans un instant.';
}

export function DiscussionDeGroupe({
  moi,
  groupe,
  responsable,
  onFermer,
}: {
  moi: string;
  groupe: { id: string; nom: string };
  responsable: boolean;
  onFermer?: () => void;
}) {
  const [texte, setTexte] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const fin = useRef<HTMLDivElement>(null);
  const { donnees, pret, remplacer } = useServeur<MessageGroupe[]>(
    `groupe:${groupe.id}`,
    () => rpc<MessageGroupe[]>('social_groupe_messages', { p_groupe: groupe.id }),
    { client: hub(), ecoutes: [{ table: 'social_messages_groupe', filtre: `groupe_id=eq.${groupe.id}` }], sujets: ['social.groupes'] },
  );
  const messages = donnees ?? [];
  const dernier = messages.length ? messages[messages.length - 1].id : 0;

  // Discussion ouverte et visible : tout ce qui est arrivé est lu.
  useEffect(() => {
    if (dernier > 0 && document.visibilityState === 'visible')
      void apresEcriture(() => rpc('social_groupe_marquer_lu', { p_groupe: groupe.id }), 'social.groupes').catch(() => {});
  }, [dernier, groupe.id]);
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
    remplacer((l) => [...(l ?? []), { id: -Date.now(), user_id: moi, nom: 'Toi', avatar: null, texte: t, cree_le: new Date().toISOString() }]);
    try {
      await apresEcriture(() => rpc('social_groupe_envoyer', { p_groupe: groupe.id, p_texte: t }), 'social.groupes');
    } catch (x) {
      setErr(erreurLisible((x as Error).message));
      setTexte(t);
    }
  };
  const effacer = (m: MessageGroupe) =>
    confirm(m.user_id === moi ? 'Effacer ce message pour tout le groupe ?' : `Effacer ce message de ${m.nom} pour tout le groupe ?`) &&
    void apresEcriture(() => rpc('social_groupe_effacer', { p_message: m.id }), 'social.groupes').catch((x) => setErr(erreurLisible(x.message)));

  return (
    <section className="p-chat p-chat-groupe" aria-label={`Discussion du groupe ${groupe.nom}`}>
      {onFermer && (
        <header className="p-chat-tete">
          <button className="p-icon-btn p-chat-retour" onClick={onFermer} aria-label="Fermer la discussion">
            ‹
          </button>
          <strong>💬 {groupe.nom}</strong>
        </header>
      )}
      <div className="p-chat-fil" aria-live="polite">
        {!pret && <div className="p-skeleton" style={{ height: 40 }} />}
        {pret && messages.length === 0 && (
          <p className="p-muted p-chat-debut">C’est le début de la discussion du groupe. Seuls ses membres la lisent.</p>
        )}
        {messages.map((m, i) => {
          const mien = m.user_id === moi;
          const avant = messages[i - 1];
          const nouveauJour = !avant || new Date(avant.cree_le).toDateString() !== new Date(m.cree_le).toDateString();
          const memeAuteur = !nouveauJour && avant?.user_id === m.user_id;
          return (
            <div key={m.id}>
              {nouveauJour && (
                <div className="p-chat-jour">{new Date(m.cree_le).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
              )}
              <div className={`p-bulle${mien ? ' mien' : ''}${m.id < 0 ? ' envoi' : ''}`}>
                {!mien && !memeAuteur && (
                  <span className="p-bulle-auteur">
                    {m.avatar ? `${m.avatar} ` : ''}
                    {m.nom}
                  </span>
                )}
                <p>{m.texte}</p>
                <small>
                  {heure(m.cree_le)}
                  {m.id > 0 && (mien || responsable) && (
                    <button className="p-bulle-action" onClick={() => effacer(m)}>
                      effacer
                    </button>
                  )}
                </small>
              </div>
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
          placeholder="Écrire au groupe…"
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button className="p-btn small" disabled={!texte.trim()}>
          Envoyer
        </button>
      </form>
    </section>
  );
}
