import { describe, expect, it } from 'vitest';
import { coder, nomLibre, nomRefuse, parent, ranger, type Element } from './donnees';

const el = (nom: string, dossier = false) => ({ nom, dossier }) as Element;

describe('Nido Drive', () => {
  it('code chaque morceau du chemin, pas les barres', () => {
    expect(coder('/Photos/été #1?.jpg')).toBe('/Photos/%C3%A9t%C3%A9%20%231%3F.jpg');
    expect(parent('/a/b/c')).toBe('/a/b');
    expect(parent('/a')).toBe('');
  });
  it('trouve un nom libre sans rien écraser', () => {
    const pris = new Set(['chat.jpg', 'chat (2).jpg', '.profil', 'notes']);
    expect(nomLibre('Chat.jpg', pris)).toBe('Chat (3).jpg');
    expect(nomLibre('notes', pris)).toBe('notes (2)');
    expect(nomLibre('.profil', pris)).toBe('.profil (2)');
    expect(nomLibre('neuf.pdf', pris)).toBe('neuf.pdf');
  });
  it('refuse les noms que Windows ne sait pas garder', () => {
    expect(nomRefuse('Vacances 2026')).toBe('');
    for (const n of ['', '  ', 'a/b', 'a:b', '..', 'fin.', '.cache']) expect(nomRefuse(n)).not.toBe('');
  });
  it('range les dossiers d’abord, puis 2 avant 10', () => {
    expect(ranger([el('photo 10'), el('Photo 2'), el('zoo', true), el('été')]).map((e) => e.nom)).toEqual(['zoo', 'été', 'Photo 2', 'photo 10']);
  });
});
