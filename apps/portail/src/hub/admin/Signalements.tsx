import { hub } from '../auth';
import { apresEcriture, useServeur } from '../../lib/serveur';

/** Admin › Signalements (Social) : ce que les utilisateurs ont signalé. L'admin ne lit pas les discussions,
 * seulement le message signalé (copié au moment du signalement). */
type Signalement = {
  id: string;
  cree_le: string;
  statut: 'ouvert' | 'traite';
  motif: string;
  details: string | null;
  texte_message: string | null;
  auteur_nom: string;
  auteur_email: string | null;
  cible: string | null;
  cible_nom: string;
  cible_email: string | null;
};
const MOTIFS: Record<string, string> = {
  harcelement: 'Harcèlement',
  spam: 'Spam',
  contenu_choquant: 'Contenu choquant',
  usurpation: 'Usurpation',
  autre: 'Autre',
};

export function SignalementsTab() {
  const { donnees, pret, erreur } = useServeur<Signalement[]>(
    'admin',
    async () => {
      const { data, error } = await hub().rpc('social_admin_signalements');
      if (error) throw error;
      return (data as Signalement[]) ?? [];
    },
    { sujets: ['admin.signalements'] },
  );
  const liste = donnees ?? [];
  const traiter = (id: string) => void apresEcriture(() => hub().rpc('social_admin_traiter', { p_signalement: id }), 'admin.signalements');

  if (!pret) return <div className="p-skeleton" style={{ height: 80 }} />;
  if (erreur) return <p className="p-error">Impossible de lire les signalements (la migration Social est-elle appliquée ?).</p>;
  if (!liste.length) return <div className="p-empty">Aucun signalement.</div>;
  return (
    <div className="p-social-colonne">
      <p className="p-muted">
        Pour sanctionner un compte, ouvre-le dans l’onglet Utilisateurs. La personne qui signale a, par défaut, déjà bloqué l’autre.
      </p>
      {liste.map((s) => (
        <section key={s.id} className="p-card p-social-bloc" style={s.statut === 'traite' ? { opacity: 0.6 } : undefined}>
          <h2>
            {MOTIFS[s.motif] ?? s.motif} · {new Date(s.cree_le).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
            {s.statut === 'traite' && ' · traité'}
          </h2>
          <p>
            <strong>{s.auteur_nom || 'Compte supprimé'}</strong> <span className="p-muted">{s.auteur_email ?? ''}</span> signale{' '}
            <strong>{s.cible_nom || 'Compte supprimé'}</strong> <span className="p-muted">{s.cible_email ?? ''}</span>
          </p>
          {s.texte_message && <blockquote className="p-social-cite">{s.texte_message}</blockquote>}
          {s.details && <p>{s.details}</p>}
          {s.statut === 'ouvert' && (
            <div>
              <button className="p-btn small" onClick={() => traiter(s.id)}>
                Marquer traité
              </button>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
