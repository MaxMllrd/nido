import type { CabinetParams } from './models/cabinet';
import { defaultColumnFront, type ColumnFront } from './models/fronts';
import { defaultShape, type CabinetShape } from './shapes';

/**
 * Modèles de départ du mode simple : un meuble courant, déjà bien réglé, que l'on adapte
 * ensuite à ses cotes. Appliquer un modèle garde les matériaux choisis.
 */
export interface Preset {
  id: string;
  label: string;
  hint: string;
  params: Partial<CabinetParams>;
}

const col = (kind: ColumnFront['kind'], over: Partial<ColumnFront> = {}): ColumnFront => ({ ...defaultColumnFront(), kind, ...over });
const fronts = (...columns: ColumnFront[]): CabinetParams['fronts'] => ({ mount: 'overlay', columns });
/** Un modèle repart d'un meuble droit, sans réglages colonne par colonne. */
const reset: Partial<CabinetParams> = { columns: undefined, shape: undefined, plinthHeight: 0, construction: 'sides-full', shelfType: 'adjustable' };

export const PRESETS: Preset[] = [
  {
    id: 'bibliotheque',
    label: 'Bibliothèque',
    hint: 'Étagères ouvertes',
    params: { ...reset, width: 800, height: 1800, depth: 300, dividers: 1, shelvesPerColumn: 4, fronts: undefined },
  },
  {
    id: 'commode',
    label: 'Commode',
    hint: 'Tiroirs du bas en haut',
    params: { ...reset, width: 900, height: 850, depth: 450, dividers: 0, shelvesPerColumn: 0, plinthHeight: 80, fronts: fronts(col('drawers', { drawers: 4, heights: [3, 2.5, 2, 2] })) },
  },
  {
    id: 'buffet',
    label: 'Buffet',
    hint: 'Portes et tiroirs',
    params: {
      ...reset,
      width: 1500,
      height: 850,
      depth: 450,
      dividers: 2,
      shelvesPerColumn: 1,
      plinthHeight: 80,
      fronts: fronts(col('doors', { hinge: 'left' }), col('drawers', { drawers: 3 }), col('doors', { hinge: 'right' })),
    },
  },
  {
    id: 'armoire',
    label: 'Armoire',
    hint: 'Grandes portes, étagères',
    params: { ...reset, width: 1000, height: 2000, depth: 580, dividers: 1, shelvesPerColumn: 4, plinthHeight: 80, fronts: fronts(col('doors', { hinge: 'left' }), col('doors', { hinge: 'right' })) },
  },
  {
    id: 'meuble-tv',
    label: 'Meuble TV',
    hint: 'Bas et long, sur pieds',
    params: {
      ...reset,
      width: 1600,
      height: 500,
      depth: 400,
      dividers: 2,
      shelvesPerColumn: 1,
      plinthHeight: 120,
      shape: { ...defaultShape(), base: 'feet' },
      fronts: fronts(col('open'), col('drawers', { drawers: 2 }), col('open')),
    },
  },
  {
    id: 'chevet',
    label: 'Chevet',
    hint: 'Un tiroir, une niche',
    params: { ...reset, width: 450, height: 550, depth: 380, dividers: 0, shelvesPerColumn: 1, plinthHeight: 120, shape: { ...defaultShape(), base: 'feet', edgeRound: 3 }, fronts: undefined },
  },
];

/** Styles du mode simple : un clic règle plusieurs formes à la fois. */
export type SimpleStyle = 'classic' | 'soft' | 'slanted';

export function styleOf(shape: CabinetShape | undefined): SimpleStyle | null {
  const s = { ...defaultShape(), ...shape };
  if (s.sideProfile === 'slanted') return 'slanted';
  if (s.sideProfile === 'rounded' || s.shelfFront === 'rounded' || s.edgeRound > 0) return 'soft';
  if (s.sideProfile === 'straight' && s.shelfFront === 'straight' && s.edgeRound === 0) return 'classic';
  return null;
}

/**
 * Applique un style. `withFronts` : le meuble a des portes ou des tiroirs, qui demandent des côtés droits ;
 * le style arrondi passe alors par les arêtes et les étagères plutôt que par les côtés.
 */
export function applyStyle(shape: CabinetShape | undefined, style: SimpleStyle, depth: number, withFronts = false): CabinetShape {
  const s = { ...defaultShape(), ...shape };
  if (style === 'classic') return { ...s, sideProfile: 'straight', shelfFront: 'straight', edgeRound: 0, topRadius: 0 };
  if (style === 'soft') {
    const soft = { ...s, shelfFront: 'rounded' as const, shelfRadius: 40, edgeRound: 2, topRadius: 60 };
    return withFronts ? { ...soft, sideProfile: 'straight' } : { ...soft, sideProfile: 'rounded', sideRadius: Math.round(Math.min(150, depth * 0.4)) };
  }
  return { ...s, sideProfile: 'slanted', topDepth: Math.round(depth * 0.6), shelfFront: 'straight', edgeRound: 0 };
}

/** Pieds du mode simple. */
export type SimpleBase = 'floor' | 'plinth' | 'feet';

export function baseOf(p: CabinetParams): SimpleBase {
  if (!(p.plinthHeight > 0)) return 'floor';
  return (p.shape?.base ?? 'plinth') === 'plinth' ? 'plinth' : 'feet';
}

export function applyBase(p: CabinetParams, b: SimpleBase): Partial<CabinetParams> {
  const shape = { ...defaultShape(), ...p.shape };
  if (b === 'floor') return { plinthHeight: 0 };
  if (b === 'plinth') return { plinthHeight: 80, construction: 'sides-full', shape: { ...shape, base: 'plinth' } };
  return { plinthHeight: 120, construction: 'sides-full', shape: { ...shape, base: 'feet' } };
}

/** Hauteurs de tiroirs « progressives » : les plus hauts en bas, comme une commode. */
export function progressiveHeights(k: number): number[] {
  return Array.from({ length: k }, (_, j) => Math.round((1 + (k - 1 - j) * 0.25) * 100) / 100);
}
