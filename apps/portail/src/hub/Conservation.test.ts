import { describe, expect, it } from 'vitest';
import { libelleJours } from './Conservation';

describe('libelleJours', () => {
  it('écrit les durées simplement', () => {
    expect(libelleJours(30)).toBe('1 mois');
    expect(libelleJours(90)).toBe('3 mois');
    expect(libelleJours(365)).toBe('1 an');
    expect(libelleJours(730)).toBe('2 ans');
    expect(libelleJours(45)).toBe('45 jours');
  });
});
