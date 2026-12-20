import { useEffect, useRef, useState } from 'react';

/**
 * Barre « Mes ateliers » en haut d'une appli intégrée au portail (menuiserie) :
 * la même que dans Parley et Auto dIAg, dessinée par le kit commun
 * (/ateliers/kit.js). Si le kit n'est pas chargé, simple lien de retour.
 */
type Kit = { mountBar?: (parent: Element, app?: string) => () => void };

export function PortalBar({ app }: { app: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [kit] = useState(() => (window as unknown as { Ateliers?: Kit }).Ateliers);

  useEffect(() => {
    if (!kit?.mountBar || !ref.current) return;
    return kit.mountBar(ref.current, app);
  }, [kit, app]);

  if (!kit?.mountBar) {
    return (
      <nav className="p-backbar no-print" aria-label="Retour au portail">
        <a href="#">
          <span aria-hidden>←</span> Mes ateliers
        </a>
      </nav>
    );
  }
  return <div ref={ref} className="no-print" style={{ display: 'contents' }} />;
}
