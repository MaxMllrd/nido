import type { Material, Mm, SheetMaterial } from './types';

export const stockId = (materialId: string, thickness: Mm) => `${materialId}@${thickness}`;

/** Portée d'étagère conseillée : la flèche varie comme L⁴ / e³, donc la portée admissible comme e^0,75. */
export function shelfSpanFor(m: Material, thickness: Mm): Mm | undefined {
  if (!m.maxShelfSpan18) return undefined;
  return Math.round(m.maxShelfSpan18 * Math.pow(thickness / 18, 0.75));
}

/**
 * Panneau concret pour un matériau et une épaisseur. Si l'épaisseur n'est pas au catalogue,
 * on reprend le format de l'épaisseur la plus proche, sans prix.
 */
export function resolveStock(materials: Material[], materialId: string, thickness: Mm): SheetMaterial | null {
  const m = materials.find((x) => x.id === materialId);
  if (!m || !(thickness > 0)) return null;
  const exact = m.thicknesses.find((v) => v.thickness === thickness);
  const near = exact ?? [...m.thicknesses].sort((a, b) => Math.abs(a.thickness - thickness) - Math.abs(b.thickness - thickness))[0];
  return {
    id: stockId(m.id, thickness),
    name: `${m.name} ${thickness} mm`,
    kind: m.kind,
    thickness,
    sheetLength: near?.sheetLength ?? 2500,
    sheetWidth: near?.sheetWidth ?? 1220,
    hasGrain: m.hasGrain,
    maxShelfSpan: shelfSpanFor(m, thickness),
    edgeBandItemId: m.edgeBandItemId,
    materialId: m.id,
    price: exact?.price,
    url: exact?.url,
  };
}

/** Épaisseur par défaut : celle demandée si elle existe, sinon la plus proche disponible. */
export function closestThickness(m: Material | undefined, wanted: Mm): Mm {
  if (!m || !m.thicknesses.length) return wanted;
  return [...m.thicknesses].sort((a, b) => Math.abs(a.thickness - wanted) - Math.abs(b.thickness - wanted))[0].thickness;
}

/** Anciens identifiants « matière-épaisseur » (ex. « ctp-peuplier-18 ») vers matériau + épaisseur. */
export function splitLegacyId(id: string): { materialId: string; thickness: Mm } | null {
  const m = /^(.*)-(\d+)$/.exec(id);
  return m ? { materialId: m[1], thickness: Number(m[2]) } : null;
}
