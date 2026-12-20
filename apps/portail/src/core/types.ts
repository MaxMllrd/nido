/**
 * Types du domaine. Toutes les cotes sont en millimètres, les prix en euros TTC.
 * Ce dossier `core` ne dépend ni de React ni du navigateur : il pourra être
 * réutilisé tel quel côté serveur (IA, récupération des prix) ou dans une appli native.
 */

export type Mm = number;

/** Matière en panneau (contreplaqué, MDF, mélaminé, aggloméré, lamellé-collé…). */
export interface SheetMaterial {
  id: string;
  name: string;
  kind: 'plywood' | 'mdf' | 'melamine' | 'chipboard' | 'solid-panel' | 'hardboard' | 'osb' | 'other';
  thickness: Mm;
  /** Format du panneau vendu : longueur (sens du fil) × largeur. */
  sheetLength: Mm;
  sheetWidth: Mm;
  /** Le sens du fil compte-t-il ? Si oui, les pièces ne peuvent pas pivoter au calepinage. */
  hasGrain: boolean;
  /** Portée maximale conseillée pour une étagère chargée (contrôle de flèche). */
  maxShelfSpan?: Mm;
  /** Article du catalogue de prix correspondant au panneau. */
  catalogItemId?: string;
  /** Article du catalogue pour le chant assorti. */
  edgeBandItemId?: string;
}

export type Edge = 'front' | 'back' | 'left' | 'right';

/** Une pièce à débiter. `length` suit le sens du fil. */
export interface Part {
  id: string;
  name: string;
  length: Mm;
  width: Mm;
  thickness: Mm;
  materialId: string;
  quantity: number;
  /** Chants à plaquer, côté longueur ("front"/"back") ou côté largeur ("left"/"right"). */
  edgeBanding: Edge[];
  /** Le fil doit suivre la longueur (pas de rotation au calepinage). */
  grainLocked: boolean;
  notes?: string;
}

export interface HardwareLine {
  catalogItemId: string;
  label: string;
  quantity: number;
  unit: string;
  /** Pas de taux de perte (équerres, colle…) : seules les petites fixations en ont un. */
  noWaste?: boolean;
}

export interface Warning {
  level: 'info' | 'warning' | 'error';
  message: string;
}

/** Rectangle positionné dans la vue de face (pour l'aperçu 2D, puis la 3D). */
export interface ElevationRect {
  x: Mm;
  y: Mm;
  w: Mm;
  h: Mm;
  role: 'side' | 'top' | 'bottom' | 'shelf' | 'divider' | 'plinth' | 'back';
}

/** Résultat d'un modèle paramétrique : ce que l'atelier doit produire. */
export interface Design {
  outer: { width: Mm; height: Mm; depth: Mm };
  parts: Part[];
  hardware: HardwareLine[];
  warnings: Warning[];
  /** Vue de face (x = largeur depuis la gauche, y = hauteur depuis le sol). */
  elevation: ElevationRect[];
  /** Coupe de côté (x = profondeur depuis la façade, y = hauteur depuis le sol). */
  section: ElevationRect[];
}
