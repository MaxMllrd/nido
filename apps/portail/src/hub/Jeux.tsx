import { useState } from 'react';
import { hub } from './auth';
import { apresEcriture, useServeur } from '../lib/serveur';

/**
 * Lien entre le Social et Nido Jeux (apps/jeux) : le bouton « Jouer » d'une discussion et le bandeau
 * « Léa t'invite à jouer ». Rien n'est affiché tant que l'appli « jeux » n'est pas activée dans portail_apps.
 */

type Partenaire = { user_id: string; nom: string; avatar: string | null; salon: string | null; invitation: boolean };

export const adresseJeux = (ami: string) => `/jeux/?avec=${encodeURIComponent(ami)}`;

/** Invitation reçue (moins d'une heure), en direct. */
export function BandeauJeux({ userId }: { userId: string }) {
  const { donnees } = useServeur<Partenaire[]>(
    userId,
    async () => {
      const { data, error } = await hub().rpc('jeux_partenaires');
      if (error) throw error;
      return (data as Partenaire[]) ?? [];
    },
    { client: hub(), ecoutes: [{ table: 'jeux_salons' }], sujets: ['jeux.salons'] },
  );
  const [ferme, setFerme] = useState<string | null>(null);
  const qui = (donnees ?? []).find((p) => p.invitation && p.salon !== ferme);
  if (!qui) return null;
  const decliner = () => {
    setFerme(qui.salon);
    void apresEcriture(async () => {
      const { error } = await hub().rpc('jeux_invitation_vue', { p_salon: qui.salon });
      if (error) throw error;
    }, 'jeux.salons').catch(() => {});
  };
  return (
    <div className="p-bandeau-trophee" role="status">
      <span aria-hidden>🎮</span>
      <span>
        <strong>{qui.nom}</strong> t’invite à jouer
      </span>
      <a className="p-btn small" href={adresseJeux(qui.user_id)}>
        Rejoindre
      </a>
      <button className="p-icon-btn" onClick={decliner} aria-label="Pas maintenant">
        ×
      </button>
    </div>
  );
}
