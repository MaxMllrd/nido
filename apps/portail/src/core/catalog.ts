import type { Material, MaterialThickness } from './types';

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

  { id: 'edge-peuplier-22', name: 'Chant thermocollant peuplier 22 mm', category: 'edge-band', packLabel: 'rouleau 5 m', packSize: 5000, price: 9, store: LM, updatedAt: D },
  { id: 'edge-bouleau-22', name: 'Chant thermocollant bouleau 22 mm', category: 'edge-band', packLabel: 'rouleau 5 m', packSize: 5000, price: 11, store: LM, updatedAt: D },
  { id: 'edge-blanc-22', name: 'Chant thermocollant blanc 22 mm', category: 'edge-band', packLabel: 'rouleau 5 m', packSize: 5000, price: 7, store: LM, updatedAt: D },
  { id: 'edge-epicea-22', name: 'Chant thermocollant épicéa 22 mm', category: 'edge-band', packLabel: 'rouleau 5 m', packSize: 5000, price: 9, store: LM, updatedAt: D },
  { id: 'edge-okoume-22', name: 'Chant thermocollant okoumé 22 mm', category: 'edge-band', packLabel: 'rouleau 5 m', packSize: 5000, price: 10, store: LM, updatedAt: D },
  { id: 'edge-chene-22', name: 'Chant thermocollant chêne 22 mm', category: 'edge-band', packLabel: 'rouleau 5 m', packSize: 5000, price: 12, store: LM, updatedAt: D },

  { id: 'hw-confirmat-7x50', name: 'Vis de confirmat 7×50', category: 'hardware', packLabel: 'boîte de 50', packSize: 50, price: 9, store: LM, updatedAt: D },
  { id: 'hw-screw-4x50', name: 'Vis bois agglo 4×50', category: 'hardware', packLabel: 'boîte de 100', packSize: 100, price: 8, store: LM, updatedAt: D },
  { id: 'hw-dowel-8x35', name: 'Tourillons hêtre 8×35', category: 'hardware', packLabel: 'sachet de 100', packSize: 100, price: 6, store: LM, updatedAt: D },
  { id: 'hw-domino-5x30', name: 'Lamelles / dominos 5×30', category: 'hardware', packLabel: 'boîte de 300', packSize: 300, price: 35, store: LM, updatedAt: D },
  { id: 'hw-shelf-pin-5', name: 'Taquets d\'étagère Ø5 mm', category: 'hardware', packLabel: 'sachet de 24', packSize: 24, price: 4, store: LM, updatedAt: D },
  { id: 'hw-back-screw-3x16', name: 'Vis pour fond 3×16', category: 'hardware', packLabel: 'boîte de 200', packSize: 200, price: 6, store: LM, updatedAt: D },
  { id: 'hw-anti-tip', name: 'Équerre anti-basculement', category: 'hardware', packLabel: 'lot de 2', packSize: 2, price: 5, store: LM, updatedAt: D },
  { id: 'hw-hinge-full', name: 'Charnière invisible Ø35 en applique, avec embase', category: 'hardware', packLabel: 'lot de 2', packSize: 2, price: 7, store: LM, updatedAt: D },
  { id: 'hw-hinge-half', name: 'Charnière invisible Ø35 en demi-applique, avec embase', category: 'hardware', packLabel: 'lot de 2', packSize: 2, price: 7, store: LM, updatedAt: D },
  { id: 'hw-hinge-inset', name: 'Charnière invisible Ø35 encloisonnée, avec embase', category: 'hardware', packLabel: 'lot de 2', packSize: 2, price: 8, store: LM, updatedAt: D },
  { id: 'hw-slide-250', name: 'Coulisses à billes sortie totale 250 mm', category: 'hardware', packLabel: 'paire', packSize: 1, price: 11, store: LM, updatedAt: D },
  { id: 'hw-slide-300', name: 'Coulisses à billes sortie totale 300 mm', category: 'hardware', packLabel: 'paire', packSize: 1, price: 12, store: LM, updatedAt: D },
  { id: 'hw-slide-350', name: 'Coulisses à billes sortie totale 350 mm', category: 'hardware', packLabel: 'paire', packSize: 1, price: 13, store: LM, updatedAt: D },
  { id: 'hw-slide-400', name: 'Coulisses à billes sortie totale 400 mm', category: 'hardware', packLabel: 'paire', packSize: 1, price: 14, store: LM, updatedAt: D },
  { id: 'hw-slide-450', name: 'Coulisses à billes sortie totale 450 mm', category: 'hardware', packLabel: 'paire', packSize: 1, price: 16, store: LM, updatedAt: D },
  { id: 'hw-slide-500', name: 'Coulisses à billes sortie totale 500 mm', category: 'hardware', packLabel: 'paire', packSize: 1, price: 17, store: LM, updatedAt: D },
  { id: 'hw-slide-550', name: 'Coulisses à billes sortie totale 550 mm', category: 'hardware', packLabel: 'paire', packSize: 1, price: 19, store: LM, updatedAt: D },
  { id: 'hw-slide-600', name: 'Coulisses à billes sortie totale 600 mm', category: 'hardware', packLabel: 'paire', packSize: 1, price: 21, store: LM, updatedAt: D },
  { id: 'hw-handle', name: 'Poignée de meuble (entraxe 128 mm)', category: 'hardware', packLabel: 'pièce', packSize: 1, price: 4, store: LM, updatedAt: D },
  { id: 'hw-screw-3.5x16', name: 'Vis 3,5×16 pour quincaillerie', category: 'hardware', packLabel: 'boîte de 200', packSize: 200, price: 5, store: LM, updatedAt: D },
  { id: 'hw-screw-4x40', name: 'Vis bois agglo 4×40', category: 'hardware', packLabel: 'boîte de 100', packSize: 100, price: 7, store: LM, updatedAt: D },
  { id: 'hw-screw-4x30', name: 'Vis bois agglo 4×30', category: 'hardware', packLabel: 'boîte de 100', packSize: 100, price: 6, store: LM, updatedAt: D },
  { id: 'hw-rail-25', name: 'Tube de penderie Ø25 mm, 2 m', category: 'hardware', packLabel: 'tube de 2 m', packSize: 1, price: 9, store: LM, updatedAt: D },
  { id: 'hw-rail-support', name: 'Support de tube de penderie Ø25', category: 'hardware', packLabel: 'paire', packSize: 2, price: 4, store: LM, updatedAt: D },
  { id: 'cons-wood-glue', name: 'Colle à bois vinylique 750 g', category: 'consumable', packLabel: 'flacon', packSize: 1, price: 10, store: LM, updatedAt: D },
];

const th = (thickness: number, sheetLength: number, sheetWidth: number, price?: number): MaterialThickness => ({ thickness, sheetLength, sheetWidth, price, updatedAt: D });

/**
 * Matériaux de départ, avec les épaisseurs courantes en magasin.
 * Formats et prix indicatifs, à vérifier et ajuster dans l'onglet Atelier.
 */
export const defaultMaterials: Material[] = [
  {
    id: 'ctp-peuplier', name: 'Contreplaqué peuplier', kind: 'plywood', hasGrain: true, maxShelfSpan18: 800, edgeBandItemId: 'edge-peuplier-22',
    thicknesses: [th(5, 2500, 1220, 22), th(10, 2500, 1220, 35), th(15, 2500, 1220, 48), th(18, 2500, 1220, 59), th(22, 2500, 1220, 72)],
  },
  {
    id: 'ctp-bouleau', name: 'Contreplaqué bouleau', kind: 'plywood', hasGrain: true, maxShelfSpan18: 900, edgeBandItemId: 'edge-bouleau-22',
    thicknesses: [th(9, 2500, 1250, 62), th(12, 2500, 1250, 85), th(15, 2500, 1250, 98), th(18, 2500, 1250, 115), th(24, 2500, 1250, 150)],
  },
  {
    id: 'ctp-okoume', name: 'Contreplaqué okoumé (acajou)', kind: 'plywood', hasGrain: true, maxShelfSpan18: 800, edgeBandItemId: 'edge-okoume-22',
    thicknesses: [th(5, 2500, 1220, 32), th(10, 2500, 1220, 52), th(15, 2500, 1220, 72), th(18, 2500, 1220, 85)],
  },
  {
    id: 'mdf', name: 'MDF', kind: 'mdf', hasGrain: false, maxShelfSpan18: 650,
    thicknesses: [th(3, 2440, 1220, 10), th(6, 2440, 1220, 18), th(10, 2440, 1220, 26), th(16, 2440, 1220, 36), th(19, 2440, 1220, 44), th(22, 2440, 1220, 52)],
  },
  {
    id: 'melamine-blanc', name: 'Mélaminé blanc', kind: 'melamine', hasGrain: false, maxShelfSpan18: 700, edgeBandItemId: 'edge-blanc-22',
    thicknesses: [th(16, 2800, 2070, 55), th(19, 2800, 2070, 69)],
  },
  {
    id: 'agglo', name: 'Aggloméré brut', kind: 'chipboard', hasGrain: false, maxShelfSpan18: 600,
    thicknesses: [th(16, 2500, 1250, 28), th(19, 2500, 1250, 32), th(22, 2500, 1250, 38)],
  },
  {
    id: 'lc-epicea', name: 'Lamellé-collé épicéa', kind: 'solid-panel', hasGrain: true, maxShelfSpan18: 800, edgeBandItemId: 'edge-epicea-22',
    thicknesses: [th(18, 2500, 600, 49), th(28, 2500, 600, 75)],
  },
  {
    id: 'lc-pin', name: 'Lamellé-collé pin', kind: 'solid-panel', hasGrain: true, maxShelfSpan18: 800, edgeBandItemId: 'edge-epicea-22',
    thicknesses: [th(18, 2500, 600, 45), th(28, 2500, 600, 69)],
  },
  {
    id: 'lc-chene', name: 'Lamellé-collé chêne', kind: 'solid-panel', hasGrain: true, maxShelfSpan18: 900, edgeBandItemId: 'edge-chene-22',
    thicknesses: [th(18, 2400, 600, 139), th(26, 2400, 600, 189)],
  },
  {
    id: 'osb', name: 'OSB 3', kind: 'osb', hasGrain: false, maxShelfSpan18: 600,
    thicknesses: [th(9, 2500, 1250, 22), th(12, 2500, 1250, 26), th(18, 2500, 1250, 38)],
  },
  {
    id: 'hdf', name: 'Panneau de fibres dur (HDF)', kind: 'hardboard', hasGrain: false,
    thicknesses: [th(3, 2440, 1220, 13)],
  },
];
