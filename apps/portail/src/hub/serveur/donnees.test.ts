import { describe, expect, it } from 'vitest';
import { avecCtrl, deBase64, enBase64, morceaux, octets, prochaine } from './donnees';

describe('onglet Serveur', () => {
  it('écrit les tailles lisiblement', () => {
    expect(octets(512)).toBe('512 o');
    expect(octets(8_200_000_000)).toBe('8,2 Go');
    expect(octets(378_000_000_000)).toBe('378 Go');
  });
  it('coupe la courbe quand la tour était éteinte', () => {
    const p = [0, 5, 10, 60, 65].map((t) => ({ t, v: 1 }));
    expect(morceaux(p, 12).map((m) => m.length)).toEqual([3, 2]);
    expect(morceaux([], 12)).toEqual([]);
  });
  it('programme ce soir, ou demain si l’heure est passée', () => {
    expect(prochaine(23, new Date(2026, 11, 23, 21, 0)).getDate()).toBe(23);
    expect(prochaine(23, new Date(2026, 11, 23, 23, 30)).getDate()).toBe(24);
  });
  it('transmet les accents et les raccourcis au terminal', () => {
    expect(new TextDecoder().decode(deBase64(enBase64('écho « ça » 🐦\r')))).toBe('écho « ça » 🐦\r');
    expect(avecCtrl('c')).toBe('\x03');
    expect(avecCtrl('[')).toBe('\x1b');
    expect(avecCtrl('é')).toBe('é');
  });
});
