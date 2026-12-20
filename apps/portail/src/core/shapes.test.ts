import { describe, expect, it } from 'vitest';
import { defaultMaterials } from './catalog';
import { defaultCabinetParams, generateCabinet } from './models/cabinet';
import { defaultShape } from './shapes';

const mats = defaultMaterials;
const base = () => ({ ...defaultCabinetParams(), width: 800, height: 1800, depth: 400, shelvesPerColumn: 4 });

describe('formes du meuble', () => {
  it('un meuble droit garde des pièces rectangulaires', () => {
    const d = generateCabinet(base(), mats);
    expect(d.parts.every((p) => !p.outline)).toBe(true);
    expect(d.solids?.length).toBeGreaterThan(0);
  });

  it('côtés inclinés : étagères de plus en plus étroites vers le haut', () => {
    const d = generateCabinet({ ...base(), shape: { ...defaultShape(), sideProfile: 'slanted', topDepth: 200 } }, mats);
    const side = d.parts.find((p) => p.name === 'Côté')!;
    expect(side.outline).toBeDefined();
    expect(side.width).toBe(400);
    const shelves = d.parts.filter((p) => p.name.startsWith('Étagère'));
    expect(shelves).toHaveLength(4);
    const depths = shelves.map((p) => p.width);
    expect([...depths].sort((a, b) => b - a)).toEqual(depths);
    const top = d.parts.find((p) => p.name === 'Dessus')!;
    expect(top.width).toBe(200);
    expect(top.notes).toMatch(/chanfrein/);
  });

  it('étagères galbées : la pièce débitée inclut la flèche', () => {
    const plain = generateCabinet(base(), mats).parts.find((p) => p.name === 'Étagère')!;
    const d = generateCabinet({ ...base(), shape: { ...defaultShape(), shelfFront: 'bow', shelfBow: 30 } }, mats);
    const shelf = d.parts.find((p) => p.name === 'Étagère')!;
    expect(shelf.width).toBe(plain.width + 30);
    expect(shelf.outline!.length).toBeGreaterThan(10);
    expect(d.warnings.some((w) => /dépassent/.test(w.message))).toBe(true);
  });

  it('pieds découpés : un bandeau de socle et des côtés découpés', () => {
    const d = generateCabinet({ ...base(), plinthHeight: 100, shape: { ...defaultShape(), base: 'arch' } }, mats);
    expect(d.parts.find((p) => p.name === 'Bandeau de socle')?.outline).toBeDefined();
    expect(d.parts.find((p) => p.name === 'Côté')?.outline).toBeDefined();
    expect(d.parts.find((p) => p.name === 'Plinthe')).toBeUndefined();
  });

  it('les contours restent dans la boîte débitée, donc le calepinage reste juste', () => {
    const d = generateCabinet(
      { ...base(), plinthHeight: 100, dividers: 1, shape: { ...defaultShape(), sideProfile: 'rounded', sideRadius: 150, shelfFront: 'rounded', base: 'feet' } },
      mats,
    );
    for (const p of d.parts.filter((x) => x.outline)) {
      for (const [x, y] of p.outline!) {
        expect(x).toBeGreaterThanOrEqual(-0.1);
        expect(y).toBeGreaterThanOrEqual(-0.1);
        expect(x).toBeLessThanOrEqual(p.length + 0.1);
        expect(y).toBeLessThanOrEqual(p.width + 0.1);
      }
    }
    expect(d.parts.find((p) => p.name === 'Dessus')!.width).toBeLessThan(400);
  });
});
