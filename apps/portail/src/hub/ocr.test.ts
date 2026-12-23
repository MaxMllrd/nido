import { describe, expect, it } from 'vitest';
import { lisible, nettoyerTexte, texteSuffisant, TEXTE_MAX } from './ocr';

describe('lecture du texte (OCR local)', () => {
  it('ne lit que les PDF et les images courantes', () => {
    expect(lisible('application/pdf')).toBe(true);
    expect(lisible('image/jpeg')).toBe(true);
    expect(lisible('image/heic')).toBe(false);
    expect(lisible('text/csv')).toBe(false);
  });
  it('nettoie les espaces et coupe à la taille de la colonne', () => {
    expect(nettoyerTexte('  Facture \t n°12 \r\n\n\n\nTotal :  42 €  ')).toBe('Facture n°12\n\nTotal : 42 €');
    expect(nettoyerTexte('a'.repeat(TEXTE_MAX + 10)).length).toBe(TEXTE_MAX);
  });
  it("reconnaît un PDF scanné (presque pas de texte)", () => {
    expect(texteSuffisant('   \n ', 3)).toBe(false);
    expect(texteSuffisant('x'.repeat(130), 3)).toBe(true);
  });
});
