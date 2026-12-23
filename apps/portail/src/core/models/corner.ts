/**
 * Meuble d'angle en L : deux caissons (ailes) qui se rejoignent dans le coin de la pièce.
 * L'aile A court le long du mur du fond, sur toute la largeur ; l'aile B court le long du mur
 * de droite (ou de gauche), dos au mur, et part de la façade de l'aile A vers la pièce.
 * Le coin de l'aile A, fermé par le côté de l'aile B, devient un coin aveugle : on le laisse
 * ouvert vers la colonne voisine (pas de montant) pour y ranger les objets peu utilisés.
 */
import type { CabinetDesign, CabinetParams } from './cabinet';
import type { Material, Mm, Part, Solid } from '../types';

export interface CornerParams {
  /** Mur sur lequel court l'aile B. */
  side: 'left' | 'right';
  /** Longueur de l'aile B (hors tout, depuis la façade de l'aile A). */
  width: Mm;
  /** Profondeur de l'aile B (0 = comme l'aile A). */
  depth?: Mm;
  /** Montants de l'aile B (absent : un tous les 60 cm environ). */
  dividers?: number;
}

export interface Wing {
  label: string;
  params: CabinetParams;
  design: CabinetDesign;
  /** Repère d'origine (dans l'aile) vers repère du meuble complet. */
  ids: Map<string, string>;
}

/** Ce que le meuble complet garde de chaque aile, pour les perçages et le guide. */
export interface CornerInfo {
  side: 'left' | 'right';
  wings: Wing[];
}

type Gen = (p: CabinetParams, m: Material[]) => CabinetDesign;

export function generateCorner(p: CabinetParams, materials: Material[], gen: Gen): CabinetDesign {
  const c = p.corner!;
  const DA = p.depth;
  const DB = c.depth && c.depth > 0 ? c.depth : p.depth;
  const WB = c.width;
  const base: CabinetParams = { ...p, corner: undefined, slope: undefined };
  const a = gen(base, materials);
  if (!a.parts.length) return a;
  const bFronts = p.fronts?.columns.length ? { ...p.fronts, columns: Array.from({ length: 8 }, () => ({ ...(p.fronts!.columns[0] ?? p.fronts!.columns.find(Boolean)!) })) } : undefined;
  const bParams: CabinetParams = { ...base, width: WB, depth: DB, columns: undefined, dividers: c.dividers ?? Math.max(0, Math.round(WB / 600) - 1), fronts: bFronts };
  const b = gen(bParams, materials);
  const warnings = [...a.warnings.map((w) => ({ ...w, message: `Aile A : ${w.message}` }))];
  if (!b.parts.length) return { ...a, warnings: [...warnings, ...b.warnings.map((w) => ({ ...w, message: `Aile B : ${w.message}` }))] };
  warnings.push(...b.warnings.map((w) => ({ ...w, message: `Aile B : ${w.message}` })));
  // L'aile B cache la façade de l'aile A sur sa profondeur : la colonne d'angle doit être au moins aussi large,
  // sinon la colonne voisine est en partie masquée.
  const L = a.layout;
  if (L && L.columns.length > 1) {
    const t = L.t;
    const col = c.side === 'right' ? L.columns[L.columns.length - 1] : L.columns[0];
    const hidden = c.side === 'right' ? col.x - t > p.width - DB : col.x + col.width + t < DB;
    if (hidden) warnings.push({ level: 'warning', message: `L'aile B masque une partie de la colonne voisine du coin : élargis la colonne d'angle à au moins ${Math.ceil(DB - t)} mm (mode complet, colonnes).` });
  }
  warnings.push({ level: 'info', message: `Meuble d'angle : la colonne ${c.side === 'right' ? 'de droite' : 'de gauche'} de l'aile A forme le coin, fermée par le côté de l'aile B. Laisse-la ouverte ou mets-y des étagères pour les objets peu utilisés.` });

  // Pièces : renumérotées, préfixées par l'aile.
  const parts: Part[] = [];
  const wings: Wing[] = [];
  let no = 0;
  const take = (label: string, d: CabinetDesign, params: CabinetParams) => {
    const ids = new Map<string, string>();
    for (const x of d.parts) {
      const id = `P${++no}`;
      ids.set(x.id, id);
      parts.push({ ...x, id, name: `${label} · ${x.name}` });
    }
    wings.push({ label, params, design: d, ids });
    return ids;
  };
  const idsA = take('Aile A', a, base);
  const idsB = take('Aile B', b, bParams);
  const right = c.side === 'right';
  const solids: Solid[] = [
    ...(a.solids ?? []).map((s) => ({ ...s, partId: s.partId ? idsA.get(s.partId) : undefined })),
    // L'aile B tourne d'un quart de tour ; ses portes et tiroirs restent fermés dans l'aperçu.
    ...(b.solids ?? []).map((s) => ({
      ...s,
      move: undefined,
      partId: s.partId ? idsB.get(s.partId) : undefined,
      place: right ? { rotY: -Math.PI / 2, x: p.width - DB, z: 0 } : { rotY: Math.PI / 2, x: DB, z: -WB },
    })),
  ];
  const hw = new Map<string, (typeof a.hardware)[number]>();
  for (const h of [...a.hardware, ...b.hardware]) {
    const cur = hw.get(h.catalogItemId);
    if (!cur) hw.set(h.catalogItemId, { ...h });
    else if (h.catalogItemId === 'cons-wood-glue') cur.quantity = Math.max(cur.quantity, h.quantity);
    else cur.quantity += h.quantity;
  }
  // Assemblage des deux ailes : vis à travers le côté de B dans la façade de A, tous les 300 mm.
  hw.set('hw-screw-4x50', { catalogItemId: 'hw-screw-4x50', label: 'Vis 4×50 (assemblage des deux ailes)', quantity: (hw.get('hw-screw-4x50')?.quantity ?? 0) + Math.max(3, Math.ceil(p.height / 300)), unit: 'pièce' });
  const stocks = [...a.stocks, ...b.stocks].filter((m, i, l) => l.findIndex((x) => x.id === m.id) === i);
  return {
    ...a,
    outer: { width: p.width, height: p.height, depth: DA + WB },
    // L'aile B avance devant la façade de l'aile A (z négatifs).
    zMin: -WB,
    parts,
    hardware: [...hw.values()],
    warnings,
    stocks,
    solids,
    corner: { side: c.side, wings },
  };
}
