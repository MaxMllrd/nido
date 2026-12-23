import { describe, expect, it } from 'vitest';
import { defaultCatalog, defaultMaterials } from './catalog';
import { defaultCabinetParams, generateCabinet, type CabinetParams } from './models/cabinet';
import { defaultColumnFront, type ColumnFront } from './models/fronts';
import { computeProject, createProject } from './project';
import type { Part } from './types';

const mats = defaultMaterials;
const col = (over: Partial<ColumnFront>): ColumnFront => ({ ...defaultColumnFront(), ...over });
const base = (over: Partial<CabinetParams> = {}): CabinetParams => ({
  ...defaultCabinetParams('ctp-peuplier', 18, 'ctp-peuplier', 5),
  width: 800,
  height: 1800,
  depth: 300,
  shelvesPerColumn: 3,
  ...over,
});
const part = (parts: Part[], name: string) => parts.find((p) => p.name === name);
const hw = (d: ReturnType<typeof generateCabinet>, id: string) => d.hardware.filter((h) => h.catalogItemId === id).reduce((a, h) => a + h.quantity, 0);

describe('portes', () => {
  it('une ouverture large reçoit deux portes en applique, avec leurs charnières', () => {
    const d = generateCabinet(base({ fronts: { mount: 'overlay', columns: [col({ kind: 'doors' })] } }), mats);
    // 800 - 2 × 1,5 de jeu au bord = 797, coupé en deux avec 3 mm entre les portes.
    expect(part(d.parts, 'Porte')).toMatchObject({ length: 1797, width: 397, quantity: 2 });
    expect(part(d.parts, 'Porte')!.edgeBanding).toHaveLength(4);
    expect(hw(d, 'hw-hinge-full')).toBe(8);
    expect(hw(d, 'hw-handle')).toBe(2);
    const doors = d.solids!.filter((s) => s.role === 'door');
    expect(doors.map((s) => s.move?.kind)).toEqual(['hinge', 'hinge']);
    expect(d.elevation.filter((r) => r.role === 'door').map((r) => r.hinge)).toEqual(['left', 'right']);
  });

  it('une porte étroite garde le côté de charnières choisi ; un montant donne des charnières en demi-applique', () => {
    const d = generateCabinet(
      base({ width: 900, dividers: 1, fronts: { mount: 'overlay', columns: [col({ kind: 'doors', hinge: 'left' }), col({ kind: 'doors', hinge: 'left' })] } }),
      mats,
    );
    const doors = d.layout!.fronts.items;
    expect(doors).toHaveLength(2);
    expect(doors[0]).toMatchObject({ hinge: 'left', hingeType: 'full' });
    expect(doors[1]).toMatchObject({ hinge: 'left', hingeType: 'half' });
  });

  it('des portes encastrées font reculer les étagères', () => {
    const open = generateCabinet(base(), mats);
    const d = generateCabinet(base({ fronts: { mount: 'inset', columns: [col({ kind: 'doors' })] } }), mats);
    expect(open.layout!.shelfDepth - d.layout!.shelfDepth).toBe(10);
    expect(hw(d, 'hw-hinge-inset')).toBeGreaterThan(0);
  });

  it('pas de façades avec des côtés inclinés', () => {
    const d = generateCabinet(base({ shape: { sideProfile: 'slanted' } as CabinetParams['shape'], fronts: { mount: 'overlay', columns: [col({ kind: 'doors' })] } }), mats);
    expect(part(d.parts, 'Porte')).toBeUndefined();
    expect(d.warnings.some((w) => w.message.includes('côtés droits'))).toBe(true);
  });
});

describe('tiroirs', () => {
  it('une colonne de tiroirs remplace ses étagères, avec des coulisses à la bonne longueur', () => {
    const d = generateCabinet(base({ width: 1000, dividers: 1, fronts: { mount: 'overlay', columns: [col({ kind: 'drawers', drawers: 3 }), col({ kind: 'open' })] } }), mats);
    const L = d.layout!;
    // 3 étagères dans la colonne ouverte seulement.
    expect(part(d.parts, 'Étagère')!.quantity).toBe(3);
    expect(hw(d, 'hw-shelf-pin-5')).toBe(12);
    // Profondeur utile 295 mm : coulisses de 250.
    expect(L.fronts.slideLength).toBe(250);
    expect(hw(d, 'hw-slide-250')).toBe(3);
    const drawers = L.fronts.items.filter((x) => x.kind === 'drawer');
    expect(drawers).toHaveLength(3);
    // Caisson : largeur de colonne moins 12,7 mm de chaque côté.
    expect(drawers[0].kind === 'drawer' && drawers[0].box.width).toBe(Math.floor((L.columnWidth - 25.4) * 2) / 2);
    const sides = d.parts.filter((p) => p.name === 'Côté de tiroir');
    expect(sides.every((p) => p.length === 250)).toBe(true);
    expect(sides.reduce((a, p) => a + p.quantity, 0)).toBe(6);
    expect(part(d.parts, 'Façade de tiroir')!.quantity).toBe(3);
    expect(part(d.parts, 'Fond de tiroir')!.thickness).toBe(5);
    // Les parois des tiroirs (15 mm) sont débitées et achetées comme le reste.
    expect(d.stocks.map((s) => s.id)).toContain('ctp-peuplier@15');
    // Façades empilées sans se chevaucher.
    const ys = drawers.map((x) => [x.y0, x.y1]);
    for (let j = 1; j < ys.length; j++) expect(ys[j][0]).toBeGreaterThanOrEqual(ys[j - 1][1]);
    expect(d.solids!.filter((s) => s.move?.kind === 'slide').length).toBe(3 * 7);
  });

  it('tiroirs en bas et porte au-dessus', () => {
    const d = generateCabinet(base({ fronts: { mount: 'overlay', columns: [col({ kind: 'mixed', drawers: 2, drawerHeight: 200 })] } }), mats);
    const items = d.layout!.fronts.items;
    expect(items.filter((x) => x.kind === 'drawer')).toHaveLength(2);
    const door = items.find((x) => x.kind === 'door')!;
    expect(door.y0).toBeCloseTo(1.5 + 2 * 203, 1);
    expect(door.y1).toBe(1798.5);
  });

  it('trop peu profond pour des tiroirs : une porte à la place', () => {
    const d = generateCabinet(base({ depth: 240, fronts: { mount: 'overlay', columns: [col({ kind: 'drawers' })] } }), mats);
    expect(d.layout!.fronts.items.every((x) => x.kind === 'door')).toBe(true);
    expect(d.warnings.some((w) => w.message.includes('Pas de tiroir'))).toBe(true);
  });

  it('achats et guide suivent les façades', () => {
    const pr = createProject();
    pr.model.params = { ...pr.model.params, depth: 450, fronts: { mount: 'overlay', columns: [col({ kind: 'mixed', drawers: 2 }), col({ kind: 'doors' })] } };
    const r = computeProject(pr, mats, defaultCatalog);
    const slide = r.shopping.lines.find((l) => l.catalogItemId === 'hw-slide-400');
    expect(slide?.purchaseQty).toBe(2);
    expect(slide?.unitPrice).toBeGreaterThan(0);
    const titles = r.guide.steps.map((s) => s.title);
    expect(titles).toContain('Monter et poser les tiroirs');
    expect(titles).toContain('Poser les portes');
  });

  it('charnières auto : les poignées vont vers le centre du meuble', () => {
    const d = generateCabinet(
      base({ width: 900, dividers: 1, fronts: { mount: 'overlay', columns: [col({ kind: 'doors', hinge: 'auto' }), col({ kind: 'doors', hinge: 'auto' })] } }),
      mats,
    );
    const doors = d.elevation.filter((r) => r.role === 'door');
    expect(doors.map((r) => r.hinge)).toEqual(['left', 'right']);
    const handles = d.elevation.filter((r) => r.role === 'handle');
    // Poignée de la porte gauche près de son bord droit, celle de droite près de son bord gauche.
    expect(handles[0].x).toBeGreaterThan(doors[0].x + doors[0].w / 2);
    expect(handles[1].x).toBeLessThan(doors[1].x + doors[1].w / 2);
  });
});

describe('façades arrondies', () => {
  it('portes aux 4 coins arrondis : contour de découpe et dessin suivent le rayon', () => {
    const d = generateCabinet(base({ fronts: { mount: 'overlay', radius: 40, columns: [col({ kind: 'doors' })] } }), mats);
    const p = part(d.parts, 'Porte')!;
    expect(p.outline && p.outline.length).toBeGreaterThan(8);
    const door = d.elevation.find((r) => r.role === 'door')!;
    expect(door.poly && door.poly.length).toBeGreaterThan(8);
  });
  it('tiroirs arrondis seulement en haut', () => {
    const d = generateCabinet(base({ fronts: { mount: 'overlay', radius: 20, radiusCorners: 'top', columns: [col({ kind: 'drawers', drawers: 3 })] } }), mats);
    const f = d.parts.find((x) => /Façade de tiroir/.test(x.name))!;
    expect(f.outline).toBeTruthy();
    const ys = f.outline!.map((q) => q[1]);
    // Bas droit : deux coins pile à y = 0.
    expect(ys.filter((y) => Math.abs(y - Math.min(...ys)) < 0.01).length).toBeGreaterThanOrEqual(2);
  });
});
