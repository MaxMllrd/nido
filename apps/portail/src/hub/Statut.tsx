import { useEffect, useState } from 'react';
import { loadStatut, type Statut } from './admin/data';
import { surveiller } from '../lib/serveur';

/**
 * Bannissement : vérifié à l'ouverture (même sans être connecté, pour les
 * adresses IP bannies) puis chaque minute. Un compte banni est déconnecté.
 */
export function useStatut(connecte: boolean, onBanni: () => void): Statut & { effacer: () => void } {
  const [statut, setStatut] = useState<Statut>({ banni: false });
  // Compte pas encore validé (ou refusé) : déconnecté, et l'écran d'attente reste jusqu'au clic sur « Retour ».
  const [inscription, setInscription] = useState<Statut['inscription']>(undefined);
  useEffect(() => {
    let stop = false;
    const check = () =>
      void loadStatut().then((s) => {
        if (stop) return;
        setStatut(s);
        if (s.inscription) setInscription(s.inscription);
        if ((s.banni || s.inscription) && connecte) onBanni();
      });
    // Chaque minute tant que l'onglet est visible, et au retour sur l'appli.
    const s = surveiller(check, { periode: 60_000 });
    return () => {
      stop = true;
      s.arreter();
    };
  }, [connecte, onBanni]);
  return { ...statut, inscription: statut.inscription ?? inscription, effacer: () => (setInscription(undefined), setStatut({ banni: false })) };
}

/** Compte créé en mode « sur validation » : en attente de l'admin, ou refusé. */
export function AttenteScreen({ refusee, onRetour }: { refusee: boolean; onRetour: () => void }) {
  return (
    <div className="p-auth solo">
      <div className="p-auth-card p-ban">
        <span className="p-done-icon" aria-hidden>
          {refusee ? '⛔' : '⏳'}
        </span>
        <h2>{refusee ? 'Inscription refusée' : 'Compte en attente de validation'}</h2>
        <p>
          {refusee
            ? 'L’administrateur n’a pas validé ce compte.'
            : 'Ton compte est bien créé. L’administrateur doit le valider avant que tu puisses entrer : réessaie de te connecter un peu plus tard.'}
        </p>
        <button className="p-btn" onClick={onRetour}>
          Retour à la connexion
        </button>
      </div>
    </div>
  );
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
