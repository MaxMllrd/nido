/**
 * Types du domaine. Toutes les cotes sont en millimètres, les prix en euros TTC.
 * Ce dossier `core` ne dépend ni de React ni du navigateur : il pourra être
 * réutilisé tel quel côté serveur (IA, récupération des prix) ou dans une appli native.
 */

export type Mm = number;

/** Une épaisseur disponible pour un matériau, avec son format de panneau et son prix. */
export interface MaterialThickness {
  thickness: Mm;
  sheetLength: Mm;
  sheetWidth: Mm;
  /** Prix d'un panneau (€ TTC), indicatif et modifiable. */
  price?: number;
  url?: string;
  updatedAt?: string;
}

/** Matériau (MDF, contreplaqué peuplier, chêne…), indépendant de l'épaisseur. */
export interface Material {
  id: string;
  name: string;
  kind: SheetMaterial['kind'];
  hasGrain: boolean;
  /** Portée maximale conseillée d'une étagère chargée, pour 18 mm d'épaisseur. */
  maxShelfSpan18?: Mm;
  /** Article du catalogue pour le chant assorti. */
  edgeBandItemId?: string;
  thicknesses: MaterialThickness[];
}

/**
 * Panneau concret utilisé par le moteur : un matériau dans une épaisseur donnée.
 * Construit par `resolveStock` à partir d'un `Material`.
 */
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
  /** Matériau d'origine. */
  materialId?: string;
  /** Prix d'un panneau, si connu. */
  price?: number;
  url?: string;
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
  /**
   * Contour de la pièce quand elle n'est pas rectangulaire (x le long de la longueur, y le long de la largeur).
   * `length` × `width` reste sa boîte englobante : c'est ce rectangle qui est débité puis découpé.
   */
  outline?: [number, number][];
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
  role: 'side' | 'top' | 'bottom' | 'shelf' | 'divider' | 'plinth' | 'back' | 'door' | 'drawer' | 'drawer-box' | 'handle';
  /** Porte : côté des charnières (dessiné par le triangle d'ouverture). */
  hinge?: 'left' | 'right';
  /** Contour réel dans le repère du dessin, quand la pièce n'est pas un rectangle. */
  poly?: [number, number][];
}

/**
 * Volume d'une pièce pour la vue 3D : un contour 2D extrudé de son épaisseur.
 * Repère : x = largeur depuis la gauche, y = hauteur depuis le sol, z = profondeur depuis la façade.
 * - `side` : contour en (z, y), extrudé selon x à partir de `offset`.
 * - `front` : contour en (x, y), extrudé selon z à partir de `offset`.
 * - `plan` : contour en (x, z), extrudé selon y à partir de `offset`.
 */
export interface Solid {
  role: ElevationRect['role'];
  partId?: string;
  plane: 'side' | 'front' | 'plan';
  pts: [number, number][];
  offset: Mm;
  thickness: Mm;
  /**
   * Pièce mobile (porte, tiroir) : toutes les pièces de même `id` bougent ensemble.
   * hinge : tourne autour de l'axe vertical x (à la face du caisson), `dir` 1 = charnières à gauche.
   * slide : sort vers l'avant de `travel` mm.
   */
  move?: { id: string; kind: 'hinge'; x: Mm; dir: 1 | -1 } | { id: string; kind: 'slide'; travel: Mm };
  /** Pièce d'un sous-ensemble tourné (aile d'un meuble d'angle) : quart de tour autour de la verticale, puis translation (x, z). */
  place?: { rotY: number; x: Mm; z: Mm };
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
  /** Panneaux (matériau + épaisseur) utilisés par les pièces. */
  stocks: SheetMaterial[];
  /** Volumes pour la vue 3D. */
  solids?: Solid[];
  /** Profondeur la plus en avant occupée (meuble d'angle : l'aile de retour avance dans la pièce). 0 par défaut. */
  zMin?: Mm;
}
