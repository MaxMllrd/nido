import type { CatalogItem } from './catalog';
import type { CutList } from './cutlist';
import type { NestingResult } from './nesting';
import type { HardwareLine, SheetMaterial } from './types';
import { stockItemQty, type Stock } from './stock';

export interface ShoppingLine {
  key: string;
  category: CatalogItem['category'];
  label: string;
  catalogItemId?: string;
  /** Besoin brut, dans l'unité de besoin (panneaux, mm de chant, pièces). */
  needed: number;
  neededLabel: string;
  /** Nombre d'unités de vente à acheter. */
  purchaseQty: number;
  packLabel: string;
  unitPrice: number | null;
  total: number | null;
  store?: string;
  url?: string;
  note?: string;
}

export interface ShoppingList {
  lines: ShoppingLine[];
  total: number;
  /** Lignes sans prix connu dans le catalogue. */
  missingPrices: number;
  /** Longueur de chant consommée par article (mm), pour déduire du stock. */
  edgeUsage: Map<string, number>;
}

export interface ShoppingInput {
  cutList: CutList;
  nesting: Map<string, NestingResult>;
  hardware: HardwareLine[];
  materials: SheetMaterial[];
  catalog: CatalogItem[];
  /** Taux de perte, par exemple 0.1 pour 10 %. */
  wasteRate: number;
  /** Stock de l'atelier, déduit des achats. */
  stock?: Stock;
}

/** Surlongueur de chant par bord, pour la coupe et l'affleurage. */
const EDGE_OVERHANG_MM = 30;

export function buildShoppingList(input: ShoppingInput): ShoppingList {
  const { catalog, materials, wasteRate } = input;
  const item = (id?: string) => (id ? catalog.find((c) => c.id === id) : undefined);
  const lines: ShoppingLine[] = [];

  // Panneaux : le plus grand entre le calepinage réel et la surface + taux de perte.
  for (const m of input.cutList.byMaterial) {
    const mat = materials.find((x) => x.id === m.materialId);
    if (!mat) continue;
    const nest = input.nesting.get(m.materialId);
    // Seuls les panneaux neufs s'achètent ; ceux pris dans le stock sont déjà là.
    const bought = nest ? nest.sheets.filter((s) => s.stockId === mat.id) : [];
    const fromStock = nest ? nest.sheets.length - bought.length : 0;
    const fromNesting = bought.length;
    const sheetM2 = (mat.sheetLength * mat.sheetWidth) / 1e6;
    const boughtAreaM2 = bought.reduce((a, s) => a + s.usedArea, 0) / 1e6;
    const fromArea = fromNesting > 0 ? Math.ceil((boughtAreaM2 * (1 + wasteRate)) / sheetM2 - 1e-9) : 0;
    const qty = Math.max(fromNesting, fromArea);
    const ci = item(mat.catalogItemId) ?? (mat.price !== undefined ? ({ id: mat.id, name: `${mat.name} ${mat.sheetLength / 10}×${mat.sheetWidth / 10}`, category: 'sheet', packLabel: 'panneau', packSize: 1, price: mat.price, store: 'Leroy Merlin', url: mat.url } as CatalogItem) : undefined);
    const notes: string[] = [`Calepinage : ${fromNesting} panneau${fromNesting > 1 ? 'x' : ''}`];
    if (nest) notes.push(`chute ${nest.wastePercent} %`);
    if (fromStock > 0) notes.push(`${fromStock} pris dans ton stock`);
    if (fromArea > fromNesting) notes.push(`+${fromArea - fromNesting} pour couvrir ${Math.round(wasteRate * 100)} % de perte`);
    if (nest && nest.unplaced.length) notes.push(`${nest.unplaced.length} pièce(s) plus grande(s) que le panneau`);
    lines.push(
      line(`sheet-${mat.id}`, 'sheet', ci?.name ?? `${mat.name} ${mat.sheetLength}×${mat.sheetWidth}`, ci, m.areaM2, `${m.areaM2} m² de pièces`, qty, ci?.packLabel ?? 'panneau', notes.join(', ')),
    );
  }

  // Chants : longueur totale + surlongueur + taux de perte, arrondie aux rouleaux.
  const edgeByItem = new Map<string, { mm: number; label: string }>();
  for (const row of input.cutList.rows) {
    if (!row.edgeLength) continue;
    const mat = materials.find((x) => x.id === row.part.materialId);
    const key = mat?.edgeBandItemId ?? `edge-${row.part.materialId}`;
    const edges = row.part.edgeBanding.length * row.part.quantity;
    const cur = edgeByItem.get(key) ?? { mm: 0, label: `Chant pour ${mat?.name ?? row.part.materialId}` };
    cur.mm += row.edgeLength + edges * EDGE_OVERHANG_MM;
    edgeByItem.set(key, cur);
  }
  for (const [key, { mm, label }] of edgeByItem) {
    const ci = item(key);
    const inStock = stockItemQty(input.stock, key);
    const needMm = Math.max(0, mm * (1 + wasteRate) - inStock);
    const qty = ci ? Math.ceil(needMm / ci.packSize) : Math.ceil(needMm / 1000);
    lines.push(
      line(`edge-${key}`, 'edge-band', ci?.name ?? label, ci, mm, `${(mm / 1000).toFixed(1)} m de chant`, qty, ci?.packLabel ?? 'mètre', inStock > 0 ? `${(inStock / 1000).toFixed(1)} m déjà en stock` : undefined),
    );
  }

  // Quincaillerie et consommables.
  const hw = new Map<string, HardwareLine>();
  for (const h of input.hardware) {
    const cur = hw.get(h.catalogItemId);
    hw.set(h.catalogItemId, cur ? { ...cur, quantity: cur.quantity + h.quantity } : { ...h });
  }
  for (const h of hw.values()) {
    const ci = item(h.catalogItemId);
    const inStock = stockItemQty(input.stock, h.catalogItemId);
    const need = Math.max(0, (h.noWaste ? h.quantity : Math.ceil(h.quantity * (1 + wasteRate))) - inStock);
    const qty = ci ? Math.ceil(need / ci.packSize) : need;
    lines.push(
      line(`hw-${h.catalogItemId}`, ci?.category ?? 'hardware', ci?.name ?? h.label, ci, h.quantity, `${h.quantity} ${h.unit}${h.quantity > 1 && h.unit === 'pièce' ? 's' : ''}`, qty, ci?.packLabel ?? h.unit, inStock > 0 ? `${inStock} déjà en stock` : undefined),
    );
  }

  const total = round2(lines.reduce((a, l) => a + (l.total ?? 0), 0));
  const edgeUsage = new Map([...edgeByItem].map(([k, v]) => [k, Math.round(v.mm)]));
  return { lines, total, missingPrices: lines.filter((l) => l.unitPrice === null && l.purchaseQty > 0).length, edgeUsage };
}

function line(
  key: string,
  category: CatalogItem['category'],
  label: string,
  ci: CatalogItem | undefined,
  needed: number,
  neededLabel: string,
  purchaseQty: number,
  packLabel: string,
  note?: string,
): ShoppingLine {
  const unitPrice = ci ? ci.price : null;
  return {
    key,
    category,
    label,
    catalogItemId: ci?.id,
    needed,
    neededLabel,
    purchaseQty,
    packLabel,
    unitPrice,
    total: unitPrice === null ? null : round2(unitPrice * purchaseQty),
    store: ci?.store,
    url: ci?.url,
    note,
  };
}

function round2(v: number) {
  return Math.round(v * 100) / 100;
}

/** Liste texte à copier dans les notes du téléphone ou à envoyer par message. */
export function shoppingListToText(list: ShoppingList): string {
  const lines = list.lines.map((l) => `- ${l.purchaseQty} × ${l.label} (${l.packLabel})${l.total !== null ? ` : ${l.total.toFixed(2)} €` : ''}`);
  return [...lines, '', `Total estimé : ${list.total.toFixed(2)} €`].join('\n');
}
