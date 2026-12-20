import { describe, expect, it } from 'vitest';
import { decouperTags, tailleLisible, typeFichier } from './Documents';

describe('documents', () => {
  it('déduit les types que le navigateur ignore', () => {
    expect(typeFichier({ name: 'balade.GPX', type: '' })).toBe('application/gpx+xml');
    expect(typeFichier({ name: 'notes.md', type: '' })).toBe('text/markdown');
    expect(typeFichier({ name: 'facture.pdf', type: 'application/pdf' })).toBe('application/pdf');
    expect(typeFichier({ name: 'inconnu', type: '' })).toBe('application/octet-stream');
  });
  it('nettoie les étiquettes', () => {
    expect(decouperTags(' Facture, facture ,, Chaudière ')).toEqual(['facture', 'chaudière']);
    expect(decouperTags(Array.from({ length: 30 }, (_, i) => `t${i}`).join(','))).toHaveLength(20);
  });
  it('affiche les tailles en français', () => {
    expect(tailleLisible(512)).toBe('512 o');
    expect(tailleLisible(2048)).toBe('2 Ko');
    expect(tailleLisible(1.5 * 1024 * 1024)).toBe('1,5 Mo');
  });
});
