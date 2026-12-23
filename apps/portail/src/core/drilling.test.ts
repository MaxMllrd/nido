import { describe, expect, it } from 'vitest';
import { defaultMaterials } from './catalog';
import { defaultCabinetParams, generateCabinet, type CabinetParams } from './models/cabinet';
import { defaultColumnFront } from './models/fronts';
import { buildDrillings, countHoles, hingeHeights, slideHoles } from './drilling';
import { partsDxf, pieceSvg, sheetDxf } from './exports';
import { nestParts } from './nesting';

const base = (over: Partial<CabinetParams> = {}): CabinetParams => ({ ...defaultCabinetParams(), width: 900, height: 1800, depth: 350, dividers: 1, shelvesPerColumn: 4, ...over });

describe('perçages système 32', () => {
  it('perce les taquets des côtés et des montants, en rangées à 37 mm, tous les 32 mm', () => {
    const p = base({ shelfType: 'adjustable' });
    const d = generateCabinet(p, defaultMaterials);
    const list = buildDrillings(p, d);
    const left = list.find((x) => x.label === 'Côté gauche')!;
    const pins = left.holes.filter((h) => h.kind === 'taquet');
    expect(pins.length).toBeGreaterThan(20);
    const ys = [...new Set(pins.map((h) => h.y))];
    expect(ys).toHaveLength(2);
    expect(Math.min(...ys)).toBe(37);
    const xs = [...new Set(pins.map((h) => h.x))].sort((a, b) => a - b);
    expect(xs[1] - xs[0]).toBe(32);
    const div = list.find((x) => x.label === 'Montant 1')!;
    expect(div.holes.filter((h) => h.kind === 'taquet').every((h) => h.depth === 0)).toBe(true);
  });

  it('place cuvettes et embases à la même hauteur, du côté des charnières', () => {
    const p = base({ dividers: 0, width: 500, shelfType: 'fixed', fronts: { mount: 'overlay', columns: [{ ...defaultColumnFront(), kind: 'doors', hinge: 'left' }] } });
    const d = generateCabinet(p, defaultMaterials);
    const list = buildDrillings(p, d);
    const door = list.find((x) => x.label.startsWith('Porte 1'))!;
    expect(door.holes.map((h) => h.kind)).toEqual(['cuvette', 'cuvette', 'cuvette', 'cuvette']);
    expect(door.holes[0]).toMatchObject({ x: 100, y: 22.5, d: 35 });
    const left = list.find((x) => x.label === 'Côté gauche')!;
    const right = list.find((x) => x.label === 'Côté droit')!;
    expect(left.holes.filter((h) => h.kind === 'embase')).toHaveLength(8);
    expect(right.holes.filter((h) => h.kind === 'embase')).toHaveLength(0);
  });

  it('perce les coulisses des tiroirs et compte les trous', () => {
    const p = base({ dividers: 0, width: 600, height: 800, fronts: { mount: 'overlay', columns: [{ ...defaultColumnFront(), kind: 'drawers', drawers: 3 }] } });
    const d = generateCabinet(p, defaultMaterials);
    const c = countHoles(buildDrillings(p, d));
    expect(c.coulisse).toBeGreaterThanOrEqual(3 * 2 * 2);
    expect(c.cuvette).toBe(0);
  });

  it('répartit les charnières et les trous de coulisse au pas de 32', () => {
    expect(hingeHeights({ y0: 0, y1: 700, hinges: 2, hinge: 'left' })).toEqual([100, 600]);
    expect(slideHoles(400).every((v) => (v - 37) % 32 === 0)).toBe(true);
  });
});

describe('exports', () => {
  const p = base({ shelfType: 'adjustable' });
  const d = generateCabinet(p, defaultMaterials);
  const list = buildDrillings(p, d);
  it('dessine un plan coté SVG avec les trous', () => {
    const side = list.find((x) => x.label === 'Côté gauche')!;
    const part = d.parts.find((x) => x.id === side.partId)!;
    const svg = pieceSvg(part, side);
    expect(svg.startsWith('<svg')).toBe(true);
    expect((svg.match(/<circle/g) ?? []).length).toBeGreaterThanOrEqual(side.holes.length);
  });
  it('écrit un DXF R12 valide (sections, calques, cercles)', () => {
    const dxf = partsDxf(d.parts, list);
    expect(dxf).toContain('ENTITIES');
    expect(dxf).toContain('CIRCLE');
    expect(dxf.trim().endsWith('EOF')).toBe(true);
    const mat = d.stocks[0];
    const parts = d.parts.filter((x) => x.materialId === mat.id);
    const res = nestParts(parts, [{ id: 's', label: 'p', length: mat.sheetLength, width: mat.sheetWidth, available: Infinity }], { kerf: 3, trim: 5 });
    const sd = sheetDxf(res.sheets[0], parts, list);
    expect(sd).toContain('PANNEAU');
  });
});
