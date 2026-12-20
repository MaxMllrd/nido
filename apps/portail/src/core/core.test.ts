import { describe, expect, it } from 'vitest';
import { defaultCatalog, defaultMaterials } from './catalog';
import { buildAssemblyGuide } from './assembly';
import { buildCutList, cutListToCsv } from './cutlist';
import { defaultCabinetParams, generateCabinet, type CabinetParams } from './models/cabinet';
import { fitNiche } from './niche';
import { nestParts } from './nesting';
import { computeProject, createProject, exportProjectFile, migrateProject, parseProjectFile } from './project';
import { consumeStock } from './stock';
import type { Part } from './types';

const mats = defaultMaterials;
const base = (over: Partial<CabinetParams> = {}): CabinetParams => ({
  ...defaultCabinetParams('ctp-peuplier', 18, 'ctp-peuplier', 5),
  width: 800,
  height: 1800,
  depth: 300,
  shelvesPerColumn: 3,
  ...over,
});
const part = (parts: Part[], name: string) => parts.find((p) => p.name === name)!;

describe('niche', () => {
  it('prend la plus petite largeur et hauteur moins le jeu', () => {
    const f = fitNiche({ widthTop: 1205, widthMiddle: 1200, widthBottom: 1198, heightLeft: 2400, heightRight: 2405, depth: 350, sideClearance: 3, topClearance: 10 });
    expect(f.width).toBe(1192);
    expect(f.height).toBe(2390);
    expect(f.outOfSquareWidth).toBe(7);
    expect(f.warnings.some((w) => w.message.includes('fileuse'))).toBe(true);
  });
});

describe('caisson', () => {
  it('côtés qui englobent : dessus et dessous entre les côtés', () => {
    const d = generateCabinet(base(), mats);
    expect(part(d.parts, 'Côté')).toMatchObject({ length: 1800, width: 300, quantity: 2 });
    expect(part(d.parts, 'Dessus')).toMatchObject({ length: 764, width: 300 });
  });

  it('dessus qui couvre les côtés : côtés raccourcis', () => {
    const d = generateCabinet(base({ construction: 'top-over-sides' }), mats);
    expect(part(d.parts, 'Côté').length).toBe(1764);
    expect(part(d.parts, 'Dessus').length).toBe(800);
  });

  it('fond en feuillure : ouverture + 2 × engagement − jeu', () => {
    const d = generateCabinet(base({ back: 'rabbet', backEngagement: 8, backClearance: 2 }), mats);
    // largeur intérieure 764, hauteur intérieure 1764
    expect(part(d.parts, 'Fond')).toMatchObject({ length: 1778, width: 778, thickness: 5 });
    // étagère mobile : 764 − 2 de jeu, profondeur 300 − 5 de fond − 10 de retrait
    expect(part(d.parts, 'Étagère')).toMatchObject({ length: 762, width: 285, quantity: 3 });
  });

  it('fond vissé en applique : panneaux moins profonds, fond pleine taille', () => {
    const d = generateCabinet(base({ back: 'surface' }), mats);
    expect(part(d.parts, 'Côté').width).toBe(295);
    expect(part(d.parts, 'Fond')).toMatchObject({ length: 1800, width: 800 });
  });

  it('montants et étagères fixes en rainure', () => {
    const d = generateCabinet(base({ dividers: 1, shelfType: 'fixed', fixedShelfJoint: 'dado', dadoDepth: 6 }), mats);
    // colonnes : (764 − 18) / 2 = 373, + 2 × 6
    expect(part(d.parts, 'Étagère')).toMatchObject({ length: 385, quantity: 6 });
    expect(part(d.parts, 'Montant')).toMatchObject({ length: 1764, quantity: 1 });
  });

  it('socle : plinthe et hauteur intérieure réduite', () => {
    const d = generateCabinet(base({ plinthHeight: 80, dividers: 1 }), mats);
    expect(part(d.parts, 'Plinthe')).toMatchObject({ length: 764, width: 80 });
    expect(part(d.parts, 'Montant').length).toBe(1684);
  });

  it('alerte de flèche sur une grande portée', () => {
    const d = generateCabinet(base({ width: 1200 }), mats);
    expect(d.warnings.some((w) => w.message.includes('fléchir'))).toBe(true);
  });

  it('quincaillerie : taquets pour étagères mobiles', () => {
    const d = generateCabinet(base({ dividers: 1, shelvesPerColumn: 4 }), mats);
    expect(d.hardware.find((h) => h.catalogItemId === 'hw-shelf-pin-5')?.quantity).toBe(32);
  });
});

describe('calepinage', () => {
  const opts = { kerf: 3, trim: 5 };
  const stock = [{ id: 's', label: '2500×1220', length: 2500, width: 1220, available: Infinity }];

  it('ne superpose jamais deux pièces et respecte le trait de scie', () => {
    const d = generateCabinet(base({ dividers: 2, shelvesPerColumn: 5 }), mats);
    const parts = d.parts.filter((p) => p.materialId === 'ctp-peuplier@18');
    const r = nestParts(parts, stock, opts);
    expect(r.unplaced).toHaveLength(0);
    for (const s of r.sheets) {
      for (const a of s.placements) {
        expect(a.x).toBeGreaterThanOrEqual(5);
        expect(a.y).toBeGreaterThanOrEqual(5);
        expect(a.x + a.dx).toBeLessThanOrEqual(2500 - 5 + 1e-6);
        expect(a.y + a.dy).toBeLessThanOrEqual(1220 - 5 + 1e-6);
        for (const b of s.placements) {
          if (a === b) continue;
          const sep = a.x + a.dx + 3 <= b.x + 1e-6 || b.x + b.dx + 3 <= a.x + 1e-6 || a.y + a.dy + 3 <= b.y + 1e-6 || b.y + b.dy + 3 <= a.y + 1e-6;
          expect(sep).toBe(true);
        }
      }
    }
    const placed = r.sheets.reduce((n, s) => n + s.placements.length, 0);
    expect(placed).toBe(parts.reduce((n, p) => n + p.quantity, 0));
  });

  it('respecte le sens du fil', () => {
    const p: Part = { id: 'A', name: 'A', length: 1000, width: 200, thickness: 18, materialId: 'x', quantity: 10, edgeBanding: [], grainLocked: true };
    const r = nestParts([p], stock, opts);
    expect(r.sheets.every((s) => s.placements.every((pl) => !pl.rotated && pl.dx === 1000))).toBe(true);
  });

  it('signale une pièce trop grande', () => {
    const p: Part = { id: 'A', name: 'Géante', length: 3000, width: 200, thickness: 18, materialId: 'x', quantity: 1, edgeBanding: [], grainLocked: true };
    expect(nestParts([p], stock, opts).unplaced).toHaveLength(1);
  });

  it('place 8 pièces de 600×600 sur un seul panneau, la 9e sur un second', () => {
    const p: Part = { id: 'A', name: 'A', length: 600, width: 600, thickness: 18, materialId: 'x', quantity: 8, edgeBanding: [], grainLocked: false };
    expect(nestParts([p], stock, opts).sheets).toHaveLength(1);
    expect(nestParts([{ ...p, quantity: 9 }], stock, opts).sheets).toHaveLength(2);
  });
});

describe('projet complet', () => {
  it('calcule débit, calepinage et liste d\'achat avec taux de perte', () => {
    const project = createProject('Test');
    const r = computeProject(project, mats, defaultCatalog);
    expect(r.design.outer.width).toBe(1000);
    const niche = computeProject({ ...project, useNiche: true }, mats, defaultCatalog);
    expect(niche.design.outer.width).toBe(1192);
    expect(r.cutList.rows.length).toBeGreaterThan(0);
    const sheets = r.shopping.lines.filter((l) => l.category === 'sheet');
    expect(sheets).toHaveLength(2);
    for (const l of sheets) expect(l.purchaseQty).toBeGreaterThanOrEqual(1);
    expect(r.shopping.lines.some((l) => l.category === 'edge-band')).toBe(true);
    expect(r.shopping.total).toBeGreaterThan(0);
    expect(r.shopping.missingPrices).toBe(0);
  });

  it('le taux de perte augmente l\'achat de panneaux quand le calepinage est serré', () => {
    const project = createProject('Test');
    const low = computeProject({ ...project, wasteRate: 0 }, mats, defaultCatalog);
    const high = computeProject({ ...project, wasteRate: 1 }, mats, defaultCatalog);
    const q = (r: typeof low) => r.shopping.lines.filter((l) => l.category === 'sheet').reduce((a, l) => a + l.purchaseQty, 0);
    expect(q(high)).toBeGreaterThan(q(low));
  });

  it('exporte et réimporte un fichier de projet', () => {
    const project = createProject('Bibliothèque salon');
    const file = exportProjectFile(project, mats, defaultCatalog);
    const back = parseProjectFile(JSON.stringify(file));
    expect(back.project).toEqual(project);
    expect(back.materials.map((m) => m.id)).toEqual(['ctp-peuplier']);
    expect(() => parseProjectFile('{"a":1}')).toThrow();
  });

  it('CSV de débit', () => {
    const d = generateCabinet(base(), mats);
    const csv = cutListToCsv(buildCutList(d.parts, d.stocks));
    expect(csv.split('\n')[0]).toContain('Pièce;Quantité');
    expect(csv).toContain('Côté;2;1800;300;18');
  });
});

describe('plan et guide de montage', () => {
  it('donne les positions des montants et des étagères', () => {
    const d = generateCabinet(base({ dividers: 1, shelvesPerColumn: 3 }), mats);
    // largeur intérieure 764, colonne (764 − 18) / 2 = 373 → montant à 18 + 373 = 391
    expect(d.layout?.dividerX).toEqual([391]);
    // hauteur intérieure 1764, 3 étagères : vide (1764 − 54) / 4 = 427.5
    expect(d.layout?.shelfY).toEqual([427.5, 873, 1318.5]);
    expect(d.section.some((r) => r.role === 'back')).toBe(true);
  });

  it('guide : rainure du fond insérée avant de fermer le caisson, perçage des taquets', () => {
    const d = generateCabinet(base({ back: 'groove' }), mats);
    const g = buildAssemblyGuide(base({ back: 'groove' }), d, { nesting: new Map(), outOfSquare: 0 });
    const titles = g.steps.map((s) => s.title);
    expect(titles).toContain('Assembler le caisson');
    expect(titles).not.toContain('Fixer le fond');
    const carcass = g.steps.find((s) => s.title === 'Assembler le caisson')!;
    expect(carcass.items.join(' ')).toContain('Glisse le fond');
    expect(g.steps.find((s) => s.title === 'Usiner les pièces')!.items.join(' ')).toContain('taquets');
    // diagonale de 800 × 1800
    expect(carcass.items.join(' ')).toContain('1970 mm');
  });
});

describe('matériau et épaisseur séparés', () => {
  it('les étagères suivent le matériau du meuble par défaut', () => {
    const d = generateCabinet(base({ carcassMaterialId: 'mdf', carcassThickness: 19 }), mats);
    expect(part(d.parts, 'Étagère')).toMatchObject({ materialId: 'mdf@19', thickness: 19 });
    expect(part(d.parts, 'Côté')).toMatchObject({ materialId: 'mdf@19', thickness: 19 });
  });

  it('étagères dans un autre matériau et une autre épaisseur', () => {
    const d = generateCabinet(base({ shelfMaterialId: 'lc-chene', shelfThickness: 26 }), mats);
    expect(part(d.parts, 'Étagère')).toMatchObject({ materialId: 'lc-chene@26', thickness: 26 });
    expect(d.stocks.map((s) => s.id)).toEqual(['ctp-peuplier@18', 'lc-chene@26', 'ctp-peuplier@5']);
    // 3 étagères de 26 mm dans 1764 mm : vide (1764 − 78) / 4 = 421.5
    expect(d.layout?.shelfGap).toBe(421.5);
  });

  it('épaisseur hors catalogue : format le plus proche, sans prix', () => {
    const d = generateCabinet(base({ carcassMaterialId: 'mdf', carcassThickness: 25 }), mats);
    const stock = d.stocks[0];
    expect(stock).toMatchObject({ thickness: 25, sheetLength: 2440, price: undefined });
  });

  it('la portée admissible augmente avec l\'épaisseur', () => {
    const thin = generateCabinet(base({ width: 900, carcassThickness: 15 }), mats);
    const thick = generateCabinet(base({ width: 900, carcassThickness: 22 }), mats);
    expect(thin.warnings.some((w) => w.message.includes('fléchir'))).toBe(true);
    expect(thick.warnings.some((w) => w.message.includes('fléchir'))).toBe(false);
  });

  it('migre un ancien projet (« ctp-peuplier-18 »)', () => {
    const old = createProject('Ancien');
    const legacy = { ...old, schemaVersion: 1, model: { type: 'cabinet' as const, params: { ...old.model.params, carcassMaterialId: 'melamine-blanc-19', backMaterialId: 'hdf-3' } } };
    const m = migrateProject(legacy);
    expect(m.model.params).toMatchObject({ carcassMaterialId: 'melamine-blanc', carcassThickness: 19, backMaterialId: 'hdf', backThickness: 3, shelfMaterialId: 'same' });
  });
});

describe('stock', () => {
  it('utilise d\'abord les panneaux du stock et réduit les achats', () => {
    const project = createProject('Stock');
    const without = computeProject(project, mats, defaultCatalog);
    const stock = { sheets: [{ id: 's1', materialId: 'ctp-peuplier', thickness: 18, length: 2500, width: 1220, quantity: 1, kind: 'sheet' as const }], items: [] };
    const withStock = computeProject(project, mats, defaultCatalog, stock);
    const q = (r: typeof without) => r.shopping.lines.find((l) => l.key === 'sheet-ctp-peuplier@18')!.purchaseQty;
    expect(q(withStock)).toBe(q(without) - 1);
    const nest = withStock.nesting.get('ctp-peuplier@18')!;
    expect(nest.sheets[0].stockId).toBe('stock:s1');
  });

  it('déduit la quincaillerie en stock', () => {
    const project = createProject('Stock');
    const stock = { sheets: [], items: [{ catalogItemId: 'hw-confirmat-7x50', quantity: 500 }] };
    const r = computeProject(project, mats, defaultCatalog, stock);
    expect(r.shopping.lines.find((l) => l.key === 'hw-hw-confirmat-7x50')!.purchaseQty).toBe(0);
  });

  it('retire du stock ce qui a été utilisé', () => {
    const project = createProject('Stock');
    const stock = {
      sheets: [{ id: 's1', materialId: 'ctp-peuplier', thickness: 18, length: 2500, width: 1220, quantity: 2, kind: 'sheet' as const }],
      items: [{ catalogItemId: 'hw-shelf-pin-5', quantity: 40 }],
    };
    const r = computeProject(project, mats, defaultCatalog, stock);
    const after = consumeStock(stock, r.nesting, r.design.hardware, r.shopping.edgeUsage);
    expect(after.sheets.reduce((a, s) => a + s.quantity, 0)).toBeLessThan(2);
    expect(after.items[0].quantity).toBe(40 - 32);
  });
});
