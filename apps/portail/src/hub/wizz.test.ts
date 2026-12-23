import { describe, expect, it } from 'vitest';
import { ATTENTE_WIZZ, estWizz, noterWizz, WIZZ, wizzPossible } from './wizz';

describe('wizz', () => {
  it('un message tapé à la main n’est pas un wizz', () => {
    expect(estWizz(WIZZ)).toBe(true);
    expect(estWizz('🫨 Wizz !')).toBe(false);
    expect(estWizz(null)).toBe(false);
  });
  it('un wizz par ami toutes les 15 secondes', () => {
    noterWizz('lea', 1_000);
    expect(wizzPossible('lea', 2_000)).toBe(ATTENTE_WIZZ - 1_000);
    expect(wizzPossible('tom', 2_000)).toBe(0);
    expect(wizzPossible('lea', 1_000 + ATTENTE_WIZZ)).toBe(0);
  });
});
