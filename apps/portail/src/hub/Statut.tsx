import { useEffect, useState } from 'react';
import { loadStatut, type Statut } from './admin/data';
import { surveiller } from '../lib/serveur';

/**
 * Bannissement : vérifié à l'ouverture (même sans être connecté, pour les
 * adresses IP bannies) puis chaque minute. Un compte banni est déconnecté.
 */
export function useStatut(connecte: boolean, onBanni: () => void): Statut {
  const [statut, setStatut] = useState<Statut>({ banni: false });
  useEffect(() => {
    let stop = false;
    const check = () =>
      void loadStatut().then((s) => {
        if (stop) return;
        setStatut(s);
        if (s.banni && connecte) onBanni();
      });
    // Chaque minute tant que l'onglet est visible, et au retour sur l'appli.
    const s = surveiller(check, { periode: 60_000 });
    return () => {
      stop = true;
      s.arreter();
    };
  }, [connecte, onBanni]);
  return statut;
}

export function BanScreen({ statut }: { statut: Statut }) {
  const jusqua = statut.jusqua ? new Date(statut.jusqua) : null;
  return (
    <div className="p-auth solo">
      <div className="p-auth-card p-ban">
        <span className="p-done-icon" aria-hidden>
          ⛔
        </span>
        <h2>{jusqua ? 'Accès suspendu' : 'Accès bloqué'}</h2>
        <p>
          {statut.par_ip ? 'L’accès depuis ce réseau a été bloqué par l’administrateur.' : 'Ton compte a été bloqué par l’administrateur.'}
          {jusqua && ` Il sera rétabli le ${jusqua.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}.`}
        </p>
        {statut.motif && <p className="p-muted">Motif : {statut.motif}</p>}
      </div>
    </div>
  );
}
