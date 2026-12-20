import type { Edge, Mm, Part, SheetMaterial } from './types';

export interface CutListRow {
  part: Part;
  materialName: string;
  /** Longueur de chant à plaquer pour toutes les pièces de la ligne. */
  edgeLength: Mm;
}

export interface CutList {
  rows: CutListRow[];
  /** Surface de pièces (m²) et longueur de chant (mm) par matière. */
  byMaterial: { materialId: string; materialName: string; pieces: number; areaM2: number; edgeLength: Mm }[];
}

export function edgeLengthOf(part: Part): Mm {
  const per = part.edgeBanding.reduce((a, e: Edge) => a + (e === 'front' || e === 'back' ? part.length : part.width), 0);
  return per * part.quantity;
}

export function buildCutList(parts: Part[], materials: SheetMaterial[]): CutList {
  const name = (id: string) => materials.find((m) => m.id === id)?.name ?? id;
  const rows = parts.map((part) => ({ part, materialName: name(part.materialId), edgeLength: edgeLengthOf(part) }));
  const map = new Map<string, CutList['byMaterial'][number]>();
  for (const r of rows) {
    const cur = map.get(r.part.materialId) ?? { materialId: r.part.materialId, materialName: r.materialName, pieces: 0, areaM2: 0, edgeLength: 0 };
    cur.pieces += r.part.quantity;
    cur.areaM2 += (r.part.length * r.part.width * r.part.quantity) / 1e6;
    cur.edgeLength += r.edgeLength;
    map.set(r.part.materialId, cur);
  }
  return { rows, byMaterial: [...map.values()].map((m) => ({ ...m, areaM2: Math.round(m.areaM2 * 100) / 100 })) };
}

const EDGE_LABEL: Record<Edge, string> = { front: 'avant', back: 'arrière', left: 'gauche', right: 'droite' };

export function edgeLabel(edges: Edge[]): string {
  return edges.length ? edges.map((e) => EDGE_LABEL[e]).join(', ') : '';
}

/** Export CSV (séparateur point-virgule, lisible directement par Excel en français). */
export function cutListToCsv(list: CutList): string {
  const header = ['Repère', 'Pièce', 'Quantité', 'Longueur (mm)', 'Largeur (mm)', 'Épaisseur (mm)', 'Matière', 'Fil', 'Chants', 'Notes'];
  const esc = (v: string | number) => {
    const s = String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = list.rows.map(({ part, materialName }) =>
    [part.id, part.name, part.quantity, part.length, part.width, part.thickness, materialName, part.grainLocked ? 'longueur' : 'libre', edgeLabel(part.edgeBanding), part.notes ?? '']
      .map(esc)
      .join(';'),
  );
  return [header.join(';'), ...lines].join('\n');
}
