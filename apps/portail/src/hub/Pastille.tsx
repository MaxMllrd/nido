import './pastille.css';

/**
 * Pastille de notification : un petit rond rouge avec un nombre (messages non lus, demandes d'ami,
 * invitations de groupe…). Rien d'autre ne dépend de son apparence : pour la refaire, il suffit de
 * modifier ce fichier et pastille.css, à côté.
 *
 * Utilisation :
 *   <Pastille nombre={3} />                       → à côté d'un texte (onglet, ligne de liste)
 *   <Pastille nombre={3} position="coin" />       → en haut à droite d'une icône (le parent doit être
 *                                                    en position: relative, comme .p-nav-icon)
 *   <Pastille nombre={3} titre="3 messages non lus" />
 *
 * Rien n'est affiché quand le nombre vaut 0. Au-delà de 99, on affiche « 99+ ».
 * Les nombres viennent toujours du serveur (voir useNotifsSocial dans Social.tsx).
 */
export function Pastille({ nombre, position = 'a-cote', titre }: { nombre: number; position?: 'a-cote' | 'coin'; titre?: string }) {
  if (!nombre || nombre < 0) return null;
  const texte = nombre > 99 ? '99+' : String(nombre);
  return (
    <span className={`nido-pastille nido-pastille--${position}`} title={titre} aria-label={titre ?? `${texte} nouveauté${nombre > 1 ? 's' : ''}`}>
      {texte}
    </span>
  );
}
