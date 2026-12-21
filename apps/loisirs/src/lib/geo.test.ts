import { describe, expect, it } from 'vitest'
import { aleatoire, cap, denivele, destination, distance, longueur, noteVirages, pointsBoucle, simplifier, sinuosite, type Point } from './geo'

const paris: Point = [2.3522, 48.8566]
const lyon: Point = [4.8357, 45.764]

describe('geo', () => {
  it('distance Paris-Lyon ≈ 391,5 km', () => {
    expect(distance(paris, lyon) / 1000).toBeCloseTo(391.5, 0)
  })
  it('destination puis distance et cap reviennent au départ', () => {
    const d = destination(paris, 120, 25000)
    expect(distance(paris, d)).toBeCloseTo(25000, -1)
    expect(cap(paris, d)).toBeCloseTo(120, 0)
  })
  it('simplifier garde les extrémités et retire les points alignés', () => {
    const ligne: Point[] = Array.from({ length: 50 }, (_, i) => [2 + i * 0.001, 48])
    const s = simplifier(ligne, 5)
    expect(s).toHaveLength(2)
    expect(s[0]).toEqual(ligne[0])
    expect(s[1]).toEqual(ligne[49])
  })
  it('une ligne droite a une sinuosité nulle, un zigzag une forte', () => {
    const droite: Point[] = Array.from({ length: 100 }, (_, i) => [2 + i * 0.001, 48])
    expect(sinuosite(droite)).toBe(0)
    // Lacets : on alterne le cap de ±45° tous les 200 m.
    const lacets: Point[] = [[2, 48]]
    for (let i = 0; i < 60; i++) lacets.push(destination(lacets[i], i % 2 ? 45 : 135, 200))
    const s = sinuosite(lacets)
    expect(s).toBeGreaterThan(300)
    expect(noteVirages(s)).toBe(5)
    expect(noteVirages(0)).toBe(1)
  })
  it('les demi-tours ne comptent pas comme des virages', () => {
    const allerRetour: Point[] = [[2, 48], [2.02, 48], [2, 48]]
    expect(sinuosite(allerRetour)).toBe(0)
  })
  it('dénivelé lissé', () => {
    const t: Point[] = [[0, 0, 100], [0, 0, 102], [0, 0, 101], [0, 0, 150], [0, 0, 120], [0, 0, 160]]
    expect(denivele(t)).toBe(90)
    expect(denivele([[0, 0], [1, 1]])).toBe(0)
  })
  it('les points d’une boucle font à peu près la longueur visée à vol d’oiseau', () => {
    const pts = pointsBoucle(paris, 130, 90, 4, 1.3)
    expect(pts).toHaveLength(4)
    const polygone = longueur([paris, ...pts, paris])
    expect(polygone / 1000).toBeGreaterThan(90)
    expect(polygone / 1000).toBeLessThan(110)
    // Décalée vers l'est.
    expect(pts.every((p) => p[0] >= paris[0] - 0.01)).toBe(true)
  })
  it('aléatoire reproductible', () => {
    const a = aleatoire(42), b = aleatoire(42)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })
})
