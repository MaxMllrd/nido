import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import reference from '../../../_modele/src/lib/serveur.ts?raw';
import copieParley from '../../../parley/src/lib/serveur.ts?raw';
import copieLoisirs from '../../../loisirs/src/lib/serveur.ts?raw';
import copiePortail from './serveur.ts?raw';
import { apresEcriture, PERIODE_SANS_DIRECT, signaler, surveiller } from './serveur';

describe('surveiller (le serveur a raison)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('lit au démarrage', async () => {
    const charger = vi.fn(async () => {});
    const s = surveiller(charger, { periode: 0 });
    await vi.advanceTimersByTimeAsync(0);
    expect(charger).toHaveBeenCalledTimes(1);
    s.arreter();
  });

  it('ne lance jamais deux lectures en même temps, mais refait une lecture demandée pendant la première', async () => {
    let fin!: () => void;
    let enParallele = 0;
    let max = 0;
    const charger = vi.fn(async () => {
      enParallele++;
      max = Math.max(max, enParallele);
      await new Promise<void>((r) => (fin = r));
      enParallele--;
    });
    const s = surveiller(charger, { periode: 0 });
    const a = s.recharger();
    const b = s.recharger();
    fin();
    await vi.advanceTimersByTimeAsync(0);
    fin();
    await Promise.all([a, b]);
    expect(charger).toHaveBeenCalledTimes(2);
    expect(max).toBe(1);
    s.arreter();
  });

  it('relit périodiquement', async () => {
    const charger = vi.fn(async () => {});
    const s = surveiller(charger);
    await vi.advanceTimersByTimeAsync(PERIODE_SANS_DIRECT * 2 + 10);
    expect(charger).toHaveBeenCalledTimes(3);
    s.arreter();
    await vi.advanceTimersByTimeAsync(PERIODE_SANS_DIRECT * 2);
    expect(charger).toHaveBeenCalledTimes(3);
  });

  it('relit après une écriture sur son sujet, même si elle échoue', async () => {
    const charger = vi.fn(async () => {});
    const autre = vi.fn(async () => {});
    const s = surveiller(charger, { periode: 0, sujets: ['budget'] });
    const t = surveiller(autre, { periode: 0, sujets: ['autre'] });
    await vi.advanceTimersByTimeAsync(0);
    expect(await apresEcriture(Promise.resolve(42), 'budget')).toBe(42);
    await vi.advanceTimersByTimeAsync(500);
    expect(charger).toHaveBeenCalledTimes(2);
    await expect(apresEcriture(() => Promise.reject(new Error('refus')), 'budget')).rejects.toThrow('refus');
    await vi.advanceTimersByTimeAsync(500);
    expect(charger).toHaveBeenCalledTimes(3);
    expect(autre).toHaveBeenCalledTimes(1);
    signaler('autre');
    await vi.advanceTimersByTimeAsync(500);
    expect(autre).toHaveBeenCalledTimes(2);
    s.arreter();
    t.arreter();
  });

  it('survit à une lecture qui échoue', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const charger = vi.fn().mockRejectedValueOnce(new Error('réseau')).mockResolvedValue(undefined);
    const s = surveiller(charger, { periode: 0 });
    await vi.advanceTimersByTimeAsync(0);
    await s.recharger();
    expect(charger).toHaveBeenCalledTimes(2);
    s.arreter();
  });
});

describe('copies du fichier commun', () => {
  it('sont identiques à la référence apps/_modele/src/lib/serveur.ts', () => {
    expect(copiePortail, 'portail').toBe(reference);
    expect(copieParley, 'parley').toBe(reference);
    expect(copieLoisirs, 'loisirs').toBe(reference);
  });
});
