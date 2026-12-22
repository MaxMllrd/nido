/** Hasard rejouable : la même graine donne la même partie sur les deux appareils. */
export type Alea = {
  /** Nombre entre 0 (compris) et 1 (exclu). */
  n(): number
  /** Entier entre 0 (compris) et max (exclu). */
  entier(max: number): number
  choix<T>(l: readonly T[]): T
  melange<T>(l: readonly T[]): T[]
}

export function alea(graine: number): Alea {
  let a = graine >>> 0
  const n = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const entier = (max: number) => Math.floor(n() * max)
  return {
    n,
    entier,
    choix: (l) => l[entier(l.length)],
    melange: (l) => {
      const c = [...l]
      for (let i = c.length - 1; i > 0; i--) {
        const j = entier(i + 1)
        ;[c[i], c[j]] = [c[j], c[i]]
      }
      return c
    },
  }
}

export const nouvelleGraine = () => Math.floor(Math.random() * 2 ** 31)
