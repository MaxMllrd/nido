import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { PERIODE_AVEC_DIRECT, surveiller } from '../lib/serveur';
import { loadUnreadAnnonces, markAnnonceSeen, watchAnnonces, type Annonce } from './admin/data';

/**
 * Fenêtre d'annonce : les annonces de l'administrateur s'affichent tout de
 * suite chez les personnes connectées (en direct), et à la prochaine
 * connexion chez les autres. Une annonce lue ne revient pas.
 */
const NIVEAUX: Record<Annonce['niveau'], { icone: string; label: string }> = {
  info: { icone: '📣', label: 'Annonce' },
  important: { icone: '⚠️', label: 'Important' },
  urgent: { icone: '🚨', label: 'Urgent' },
};

export function Annonces({ userId }: { userId: string }) {
  const [queue, setQueue] = useState<Annonce[]>([]);

  const refresh = useCallback(() => loadUnreadAnnonces(userId).then(setQueue, () => {}), [userId]);
  useEffect(() => {
    // En direct, et relu au retour sur l'appli (une annonce envoyée pendant que l'onglet dormait).
    const s = surveiller(refresh, { periode: PERIODE_AVEC_DIRECT });
    const stop = watchAnnonces(() => void s.recharger());
    return () => (s.arreter(), stop());
  }, [refresh]);

  const current = queue[0];
  if (!current) return null;
  const n = NIVEAUX[current.niveau] ?? NIVEAUX.info;

  const close = () => {
    setQueue((q) => q.slice(1));
    void markAnnonceSeen(current.id);
  };

  return createPortal(
    <div className="p-modal-back" role="presentation">
      <div className={`p-modal p-annonce ${current.niveau}`} role="dialog" aria-modal="true" aria-labelledby="p-annonce-titre">
        <div className="p-annonce-top">
          <span className="p-annonce-icone" aria-hidden>
            {n.icone}
          </span>
          <small>
            {n.label}
            {queue.length > 1 ? ` · 1 sur ${queue.length}` : ''}
          </small>
        </div>
        <h2 id="p-annonce-titre">{current.titre}</h2>
        <p className="p-annonce-texte">{current.message}</p>
        <small className="p-muted">{new Date(current.cree_le).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}</small>
        <button className="p-btn big" onClick={close} autoFocus>
          {queue.length > 1 ? 'Suivante' : 'J’ai compris'}
        </button>
      </div>
    </div>,
    document.body,
  );
}
