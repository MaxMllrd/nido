import { describe, expect, it } from 'vitest';
import { regrouper } from './regroupements';

const apps = ['mecanique', 'menuiserie', 'anglais', 'homy', 'banque', 'loisirs', 'recettes', 'jeux', 'courses'].map((id) => ({ id }));

describe('regroupements de l’accueil', () => {
  it('réunit les applis sous Atelier, Détente et Cuisine ; Homy et Banque restent seules', () => {
    const v = regrouper(apps);
    expect(v.map((x) => (x.type === 'app' ? x.app.id : x.groupe.id))).toEqual(['atelier', 'detente', 'homy', 'banque', 'cuisine']);
  });
  it('met les onglets dans l’ordre du regroupement', () => {
    const detente = regrouper(apps).find((x) => x.type === 'groupe' && x.groupe.id === 'detente');
    expect(detente?.type === 'groupe' && detente.apps.map((a) => a.id)).toEqual(['jeux', 'anglais', 'loisirs']);
  });
  it('ignore les applis masquées : un regroupement vide disparaît', () => {
    const v = regrouper(apps.filter((a) => a.id !== 'recettes' && a.id !== 'courses'));
    expect(v.some((x) => x.type === 'groupe' && x.groupe.id === 'cuisine')).toBe(false);
  });
});
