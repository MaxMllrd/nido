import { useState, type FormEvent } from 'react';
import { hub } from '../auth';
import { AppareilsEnAttente } from '../Porte';
import { apresEcriture, useServeur, type EtatServeur } from '../../lib/serveur';

/**
 * Admin › Inscriptions : qui peut créer un compte.
 * Le mode est appliqué par la base à la création de chaque compte (migration portail_inscriptions) :
 * l'écran de connexion ne fait que suivre ce réglage.
 */
export type ModeInscription = 'ouvert' | 'validation' | 'ferme';
type Demande = {
  user_id: string;
  email: string;
  prenom: string | null;
  statut: 'en_attente' | 'validee' | 'refusee' | 'directe';
  mode: ModeInscription;
  cree_le: string;
  traite_le: string | null;
  confirme: boolean;
};
export type Inscriptions = { mode: ModeInscription; modifie_le: string | null; demandes: Demande[]; autorisees: { email: string; ajoute_le: string }[] };

const MODES: { v: ModeInscription; titre: string; emoji: string; texte: string }[] = [
  { v: 'ouvert', titre: 'Ouvert', emoji: '🟢', texte: 'Tout le monde peut créer un compte et entrer tout de suite.' },
  { v: 'validation', titre: 'Sur validation', emoji: '🟠', texte: 'Le compte est créé mais bloqué tant que tu ne l’as pas validé.' },
  { v: 'ferme', titre: 'Fermé', emoji: '🔴', texte: 'Personne ne peut créer de compte, sauf les adresses autorisées ci-dessous.' },
];
const STATUTS: Record<Demande['statut'], string> = {
  en_attente: 'En attente',
  validee: 'Validée',
  refusee: 'Refusée',
  directe: 'Entrée directe',
};
const date = (d: string) => new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

const rpc = async (fn: string, args?: Record<string, unknown>) => {
  const { data, error } = await hub().rpc(fn, args);
  if (error) throw error;
  return data;
};

export function useInscriptions(): EtatServeur<Inscriptions> {
  return useServeur<Inscriptions>('admin', async () => (await rpc('portail_admin_inscriptions')) as Inscriptions, {
    client: hub(),
    ecoutes: [{ table: 'portail_inscriptions' }],
    sujets: ['admin.inscriptions'],
  });
}

export function InscriptionsTab({ etat }: { etat: EtatServeur<Inscriptions> }) {
  const { donnees, pret, erreur } = etat;
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const ecrire = (fn: string, args: Record<string, unknown>) => {
    setMsg(null);
    void apresEcriture(() => rpc(fn, args), 'admin.inscriptions').catch((e: Error) => setMsg(e.message));
  };
  const autoriser = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    ecrire('portail_admin_inscription_autoriser', { p_email: email.trim(), p_oui: true });
    setEmail('');
  };

  if (!pret) return <div className="p-skeleton" style={{ height: 120 }} />;
  if (erreur || !donnees) return <p className="p-error">Impossible de lire les inscriptions (la migration portail_inscriptions est-elle appliquée ?).</p>;
  const attente = donnees.demandes.filter((d) => d.statut === 'en_attente');
  const autres = donnees.demandes.filter((d) => d.statut !== 'en_attente');

  return (
    <div className="p-social-colonne">
      <AppareilsEnAttente />
      <section className="p-card p-social-bloc">
        <h2>Qui peut créer un compte ?</h2>
        <div className="p-cats p-insc-modes" role="radiogroup" aria-label="Mode d’inscription">
          {MODES.map((m) => (
            <button
              type="button"
              key={m.v}
              role="radio"
              aria-checked={donnees.mode === m.v}
              className={donnees.mode === m.v ? 'on' : ''}
              onClick={() => donnees.mode !== m.v && ecrire('portail_admin_inscription_mode', { p_mode: m.v })}
            >
              <span aria-hidden>{m.emoji}</span>
              {m.titre}
              <small>{m.texte}</small>
            </button>
          ))}
        </div>
        <p className="p-muted">
          Appliqué par le serveur, même si quelqu’un passe à côté du site. Les comptes déjà créés ne changent pas.
          {donnees.modifie_le && ` Dernier changement : ${date(donnees.modifie_le)}.`}
        </p>
        {msg && <p className="p-error">{msg}</p>}
      </section>

      <section className="p-card p-social-bloc">
        <h2>
          À valider <span className="p-count">{attente.length}</span>
        </h2>
        {!attente.length ? (
          <p className="p-muted">Aucune demande en attente.</p>
        ) : (
          <ul className="p-insc-liste">
            {attente.map((d) => (
              <li key={d.user_id}>
                <div>
                  <strong>{d.prenom || d.email}</strong>
                  {d.prenom && <span className="p-muted"> {d.email}</span>}
                  <br />
                  <small className="p-muted">
                    Demandé le {date(d.cree_le)}
                    {!d.confirme && ' · adresse e-mail pas encore confirmée'}
                  </small>
                </div>
                <div className="p-insc-actions">
                  <button className="p-btn small" onClick={() => ecrire('portail_admin_inscription_traiter', { p_user: d.user_id, p_decision: 'valider' })}>
                    Valider
                  </button>
                  <button className="p-btn small ghost" onClick={() => ecrire('portail_admin_inscription_traiter', { p_user: d.user_id, p_decision: 'refuser' })}>
                    Refuser
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="p-card p-social-bloc">
        <h2>Adresses autorisées</h2>
        <p className="p-muted">Ces adresses peuvent créer leur compte dans tous les modes, sans attendre ta validation. Pratique pour inviter quelqu’un quand c’est fermé.</p>
        <form className="p-insc-ajout" onSubmit={autoriser}>
          <input type="email" placeholder="adresse@exemple.fr" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Adresse à autoriser" />
          <button className="p-btn small" type="submit" disabled={!email.trim()}>
            Autoriser
          </button>
        </form>
        {!!donnees.autorisees.length && (
          <ul className="p-insc-liste">
            {donnees.autorisees.map((a) => (
              <li key={a.email}>
                <span>{a.email}</span>
                <button className="p-btn small ghost" onClick={() => ecrire('portail_admin_inscription_autoriser', { p_email: a.email, p_oui: false })}>
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!!autres.length && (
        <section className="p-card p-social-bloc">
          <h2>Dernières inscriptions</h2>
          <ul className="p-insc-liste">
            {autres.slice(0, 20).map((d) => (
              <li key={d.user_id}>
                <div>
                  <strong>{d.prenom || d.email}</strong>
                  {d.prenom && <span className="p-muted"> {d.email}</span>}
                  <br />
                  <small className="p-muted">
                    {date(d.cree_le)} · {STATUTS[d.statut]}
                  </small>
                </div>
                {d.statut === 'refusee' && (
                  <button className="p-btn small ghost" onClick={() => ecrire('portail_admin_inscription_traiter', { p_user: d.user_id, p_decision: 'valider' })}>
                    Valider quand même
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
