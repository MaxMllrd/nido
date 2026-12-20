import { lazy, Suspense, useState } from 'react';
import type { Design } from '../core/types';

const Viewer3D = lazy(() => import('./Viewer3D'));

/** La 3D (three.js) n'est téléchargée qu'au premier affichage, pour garder l'appli rapide. */
export function Viewer3DLazy(props: { design: Design; name: string; autoOpen?: boolean }) {
  const [open, setOpen] = useState(props.autoOpen ?? true);
  if (!open)
    return (
      <button type="button" className="viewer3d-open" onClick={() => setOpen(true)}>
        Voir en 3D
      </button>
    );
  return (
    <Suspense fallback={<div className="viewer3d-loading">Chargement de la 3D…</div>}>
      <Viewer3D design={props.design} name={props.name} />
    </Suspense>
  );
}
