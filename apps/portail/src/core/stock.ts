import type { NestingResult } from './nesting';
import type { HardwareLine, Mm } from './types';

/**
 * Stock de l'atelier : panneaux entiers et chutes, quincaillerie et consommables.
 * Le calepinage utilise d'abord les panneaux du stock, et la liste d'achat déduit ce qui est déjà là.
 */
export interface StockSheet {
  id: string;
  materialId: string;
  thickness: Mm;
  /** Longueur dans le sens du fil. */
  length: Mm;
  width: Mm;
  quantity: number;
  kind: 'sheet' | 'offcut';
  note?: string;
}

export interface StockItem {
  catalogItemId: string;
  /** Quantité dans l'unité de besoin : pièces, ou millimètres pour les chants. */
  quantity: number;
}

export interface Stock {
  sheets: StockSheet[];
  items: StockItem[];
}

export const emptyStock = (): Stock => ({ sheets: [], items: [] });

/** Panneaux du stock utilisables pour un matériau et une épaisseur. */
export function stockSheetsFor(stock: Stock | undefined, materialId: string, thickness: Mm): StockSheet[] {
  return (stock?.sheets ?? []).filter((s) => s.materialId === materialId && s.thickness === thickness && s.quantity > 0 && s.length > 0 && s.width > 0);
}

export const stockSheetNestingId = (s: StockSheet) => `stock:${s.id}`;

export function stockItemQty(stock: Stock | undefined, catalogItemId: string): number {
  return stock?.items.find((i) => i.catalogItemId === catalogItemId)?.quantity ?? 0;
}

/**
 * « J'ai fabriqué ce meuble » : retire du stock les panneaux utilisés par le calepinage
 * et la quincaillerie consommée.
 */
export function consumeStock(stock: Stock, nesting: Map<string, NestingResult>, hardware: HardwareLine[], edgeByItem: Map<string, number>): Stock {
  const used = new Map<string, number>();
  for (const res of nesting.values()) {
    for (const s of res.sheets) {
      if (s.stockId.startsWith('stock:')) used.set(s.stockId.slice(6), (used.get(s.stockId.slice(6)) ?? 0) + 1);
    }
  }
  const sheets = stock.sheets
    .map((s) => ({ ...s, quantity: s.quantity - (used.get(s.id) ?? 0) }))
    .filter((s) => s.quantity > 0);
  const items = stock.items
    .map((i) => {
      const hw = hardware.filter((h) => h.catalogItemId === i.catalogItemId).reduce((a, h) => a + h.quantity, 0);
      const edge = edgeByItem.get(i.catalogItemId) ?? 0;
      return { ...i, quantity: Math.max(0, i.quantity - hw - edge) };
    })
    .filter((i) => i.quantity > 0);
  return { sheets, items };
}
