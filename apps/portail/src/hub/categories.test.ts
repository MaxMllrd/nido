import { describe, expect, it } from 'vitest';
import { categorieOf, groupByCategorie } from './portail';
import { conseil } from './IaPage';

describe('catégories d’applis', () => {
  it('donne une catégorie par défaut aux applis existantes', () => {
    expect(categorieOf({ id: 'mecanique' })).toBe('bricolage');
    expect(categorieOf({ id: 'anglais' })).toBe('learning');
    expect(categorieOf({ id: 'inconnue' })).toBe('autres');
  });
  it('préfère la catégorie de la base, et range l’inconnu dans « autres »', () => {
    expect(categorieOf({ id: 'anglais', categorie: 'loisirs' })).toBe('loisirs');
    expect(categorieOf({ id: 'x', categorie: 'nimporte' })).toBe('autres');
  });
  it('ne renvoie que les catégories non vides, dans l’ordre', () => {
    const g = groupByCategorie([{ id: 'anglais' }, { id: 'menuiserie' }, { id: 'mecanique' }]);
    expect(g.map((x) => x.categorie.id)).toEqual(['bricolage', 'learning']);
    expect(g[0].apps.map((a) => a.id)).toEqual(['menuiserie', 'mecanique']);
    expect(groupByCategorie([])).toEqual([]);
  });
});

describe('modèle d’IA conseillé', () => {
  it('suit la mémoire de la machine', () => {
    expect(conseil('8', 'mac').modele.nom).toBe('qwen3.5:4b');
    expect(conseil('16', 'mac').modele.nom).toBe('qwen3.5:9b');
    expect(conseil('32', 'pc-gpu').modele.nom).toBe('gemma4:26b');
  });
  it('descend d’un cran sur un PC sans carte graphique', () => {
    expect(conseil('16', 'pc').modele.nom).toBe('qwen3.5:4b');
    expect(conseil('8', 'pc').modele.nom).toBe('qwen3.5:4b');
  });
});
