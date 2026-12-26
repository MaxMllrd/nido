import { describe, expect, it } from 'vitest'
import { expliquer, lireReleve, reprise } from './branche.js'
import { refuserOpencode } from './regles.js'

const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((x) => x.repeat(40))
const releve = (/** @type {object} */ o = {}) => ({ etat: 'ok', base: A, arbre: B, vide: false, suit: false, patch: 'x', ...o })

describe('la branche d’OpenCode', () => {
  it('ne croit que des relevés bien formés', () => {
    expect(lireReleve(`ok ${A} ${B} 0 1\ndiff\nsuite`)).toMatchObject({ etat: 'ok', base: A, arbre: B, vide: false, suit: true, patch: 'diff\nsuite' })
    expect(lireReleve('ailleurs\n').etat).toBe('ailleurs')
    for (const s of ['', 'ok', `ok ${A} --upload-pack=x 0 0\n`, `ok ${A} ${B} 0 0`]) expect(lireReleve(s)).toMatchObject({ etat: 'illisible', arbre: '' })
  })

  it('laisse le travail en cours tranquille quand main avance', () => {
    expect(reprise(releve(), { main: C, tete: D, fusionnee: false }, { tete: D, fusionnee: false })).toBeNull()
    expect(reprise(releve(), { main: C, tete: null, fusionnee: false }, { tete: null, fusionnee: false })).toBeNull()
  })

  it('suit main quand rien n’est en cours, mais pas si la branche attend une relecture', () => {
    expect(reprise(releve({ vide: true }), { main: C, tete: null, fusionnee: false }, { tete: null, fusionnee: false })).toEqual({ depuis: A, cible: C, deja: false })
    expect(reprise(releve({ vide: true }), { main: C, tete: D, fusionnee: false }, { tete: D, fusionnee: false })).toBeNull()
  })

  it('repart de main une seule fois après une fusion, branche supprimée ou non', () => {
    for (const tete of [D, null]) {
      expect(reprise(releve(), { main: C, tete, fusionnee: true }, { tete: D, fusionnee: false })).toEqual({ depuis: D, cible: C, deja: false })
      expect(reprise(releve({ base: C }), { main: C, tete, fusionnee: true }, { tete: D, fusionnee: true })).toBeNull()
    }
  })

  it('prend ce que quelqu’un a ajouté à la branche', () => {
    expect(reprise(releve(), { main: A, tete: C, fusionnee: false }, { tete: D, fusionnee: false })).toEqual({ depuis: D, cible: C, deja: false })
    expect(reprise(releve({ suit: true }), { main: A, tete: C, fusionnee: false }, { tete: D, fusionnee: false })?.deja).toBe(true)
  })

  it('laisse passer tout Nido, sauf Homy et la mise en ligne', () => {
    const f = (/** @type {string} */ chemin, etat = 'M', mode = '100644') => refuserOpencode({ chemin, etat, mode })
    for (const c of ['apps/jeux/src/a.ts', 'apps/jeux/package.json', 'scripts/taches.mjs', 'README.md', 'supabase/functions/ia-tour/index.ts']) expect(f(c)).toBeNull()
    expect(f('supabase/migrations/20270101000000_x.sql', 'A')).toBeNull()
    for (const c of ['apps/homy/src/a.ts', 'supabase/tests/isolation_homy.sql', '.github/workflows/x.yml', 'apps/jeux/.env', 'vercel.json', 'apps/jeux/vercel.json', 'supabase/migrations/20270101000000_x.sql']) expect(f(c), c).not.toBeNull()
    expect(f('lien', 'A', '120000')).not.toBeNull()
    expect(f('apps/homy/a.ts', 'D', '000000')).not.toBeNull()
  })

  it('explique une clé expirée', () => {
    expect(expliquer('git push : fatal: Authentication failed')).toMatch(/clé/)
    expect(expliquer('autre')).toMatch(/Nouvel essai/)
  })
})
