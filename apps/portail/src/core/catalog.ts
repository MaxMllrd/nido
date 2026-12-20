import type { SheetMaterial } from './types';

/**
 * Catalogue de prix modifiable par l'utilisateur.
 *
 * Leroy Merlin ne propose pas d'API publique de prix. Le catalogue local sert donc
 * de source de vérité : l'utilisateur ajuste les prix et les liens produits, et plus tard
 * un `PriceProvider` côté serveur pourra le mettre à jour automatiquement
 * (Leroy Merlin, Castorama, Brico Dépôt, négociant…) sans changer le reste du code.
 */
export interface CatalogItem {
  id: string;
  name: string;
  category: 'sheet' | 'edge-band' | 'hardware' | 'consumable' | 'finish';
  /** Unité de vente affichée : "panneau", "rouleau 5 m", "boîte de 100"… */
  packLabel: string;
  /** Quantité contenue dans une unité de vente, dans l'unité de besoin (pièces, mm de chant…). 1 pour un panneau. */
  packSize: number;
  price: number;
  store: string;
  url?: string;
  reference?: string;
  /** Date de dernière mise à jour du prix (ISO). */
  updatedAt?: string;
}

export interface PriceProvider {
  id: string;
  label: string;
  /** Renvoie les articles mis à jour (prix, lien, disponibilité). */
  refresh(items: CatalogItem[]): Promise<CatalogItem[]>;
}

/** Fournisseur par défaut : le catalogue tel que l'utilisateur l'a saisi. */
export const manualPriceProvider: PriceProvider = {
  id: 'manual',
  label: 'Catalogue personnel',
  refresh: async (items) => items,
};

const LM = 'Leroy Merlin';
const D = '2026-12-20';

/**
 * Valeurs de départ indicatives, à vérifier et ajuster en magasin ou sur le site.
 */
export const defaultCatalog: CatalogItem[] = [
  { id: 'sheet-ctp-peuplier-18', name: 'Contreplaqué peuplier 18 mm 250×122', category: 'sheet', packLabel: 'panneau', packSize: 1, price: 59, store: LM, updatedAt: D },
  { id: 'sheet-ctp-bouleau-18', name: 'Contreplaqué bouleau 18 mm 250×125', category: 'sheet', packLabel: 'panneau', packSize: 1, price: 115, store: LM, updatedAt: D },
  { id: 'sheet-mdf-18', name: 'MDF 18 mm 244×122', category: 'sheet', packLabel: 'panneau', packSize: 1, price: 42, store: LM, updatedAt: D },
  { id: 'sheet-melamine-blanc-19', name: 'Mélaminé blanc 19 mm 280×207', category: 'sheet', packLabel: 'panneau', packSize: 1, price: 69, store: LM, updatedAt: D },
  { id: 'sheet-lc-epicea-18', name: 'Panneau lamellé-collé épicéa 18 mm 250×60', category: 'sheet', packLabel: 'panneau', packSize: 1, price: 49, store: LM, updatedAt: D },
  { id: 'sheet-ctp-peuplier-5', name: 'Contreplaqué peuplier 5 mm 250×122', category: 'sheet', packLabel: 'panneau', packSize: 1, price: 22, store: LM, updatedAt: D },
  { id: 'sheet-hdf-3', name: 'Panneau de fibres dur (HDF) 3 mm 244×122', category: 'sheet', packLabel: 'panneau', packSize: 1, price: 13, store: LM, updatedAt: D },

  { id: 'edge-peuplier-22', name: 'Chant thermocollant peuplier 22 mm', category: 'edge-band', packLabel: 'rouleau 5 m', packSize: 5000, price: 9, store: LM, updatedAt: D },
  { id: 'edge-bouleau-22', name: 'Chant thermocollant bouleau 22 mm', category: 'edge-band', packLabel: 'rouleau 5 m', packSize: 5000, price: 11, store: LM, updatedAt: D },
  { id: 'edge-blanc-22', name: 'Chant thermocollant blanc 22 mm', category: 'edge-band', packLabel: 'rouleau 5 m', packSize: 5000, price: 7, store: LM, updatedAt: D },
  { id: 'edge-epicea-22', name: 'Chant thermocollant épicéa 22 mm', category: 'edge-band', packLabel: 'rouleau 5 m', packSize: 5000, price: 9, store: LM, updatedAt: D },

  { id: 'hw-confirmat-7x50', name: 'Vis de confirmat 7×50', category: 'hardware', packLabel: 'boîte de 50', packSize: 50, price: 9, store: LM, updatedAt: D },
  { id: 'hw-screw-4x50', name: 'Vis bois agglo 4×50', category: 'hardware', packLabel: 'boîte de 100', packSize: 100, price: 8, store: LM, updatedAt: D },
  { id: 'hw-dowel-8x35', name: 'Tourillons hêtre 8×35', category: 'hardware', packLabel: 'sachet de 100', packSize: 100, price: 6, store: LM, updatedAt: D },
  { id: 'hw-domino-5x30', name: 'Lamelles / dominos 5×30', category: 'hardware', packLabel: 'boîte de 300', packSize: 300, price: 35, store: LM, updatedAt: D },
  { id: 'hw-shelf-pin-5', name: 'Taquets d\'étagère Ø5 mm', category: 'hardware', packLabel: 'sachet de 24', packSize: 24, price: 4, store: LM, updatedAt: D },
  { id: 'hw-back-screw-3x16', name: 'Vis pour fond 3×16', category: 'hardware', packLabel: 'boîte de 200', packSize: 200, price: 6, store: LM, updatedAt: D },
  { id: 'hw-anti-tip', name: 'Équerre anti-basculement', category: 'hardware', packLabel: 'lot de 2', packSize: 2, price: 5, store: LM, updatedAt: D },
  { id: 'cons-wood-glue', name: 'Colle à bois vinylique 750 g', category: 'consumable', packLabel: 'flacon', packSize: 1, price: 10, store: LM, updatedAt: D },
];

export const defaultMaterials: SheetMaterial[] = [
  { id: 'ctp-peuplier-18', name: 'Contreplaqué peuplier 18 mm', kind: 'plywood', thickness: 18, sheetLength: 2500, sheetWidth: 1220, hasGrain: true, maxShelfSpan: 800, catalogItemId: 'sheet-ctp-peuplier-18', edgeBandItemId: 'edge-peuplier-22' },
  { id: 'ctp-bouleau-18', name: 'Contreplaqué bouleau 18 mm', kind: 'plywood', thickness: 18, sheetLength: 2500, sheetWidth: 1250, hasGrain: true, maxShelfSpan: 900, catalogItemId: 'sheet-ctp-bouleau-18', edgeBandItemId: 'edge-bouleau-22' },
  { id: 'mdf-18', name: 'MDF 18 mm', kind: 'mdf', thickness: 18, sheetLength: 2440, sheetWidth: 1220, hasGrain: false, maxShelfSpan: 650, catalogItemId: 'sheet-mdf-18' },
  { id: 'melamine-blanc-19', name: 'Mélaminé blanc 19 mm', kind: 'melamine', thickness: 19, sheetLength: 2800, sheetWidth: 2070, hasGrain: false, maxShelfSpan: 700, catalogItemId: 'sheet-melamine-blanc-19', edgeBandItemId: 'edge-blanc-22' },
  { id: 'lc-epicea-18', name: 'Lamellé-collé épicéa 18 mm', kind: 'solid-panel', thickness: 18, sheetLength: 2500, sheetWidth: 600, hasGrain: true, maxShelfSpan: 800, catalogItemId: 'sheet-lc-epicea-18', edgeBandItemId: 'edge-epicea-22' },
  { id: 'ctp-peuplier-5', name: 'Contreplaqué peuplier 5 mm (fond)', kind: 'plywood', thickness: 5, sheetLength: 2500, sheetWidth: 1220, hasGrain: true, catalogItemId: 'sheet-ctp-peuplier-5' },
  { id: 'hdf-3', name: 'HDF 3 mm (fond)', kind: 'hardboard', thickness: 3, sheetLength: 2440, sheetWidth: 1220, hasGrain: false, catalogItemId: 'sheet-hdf-3' },
];
