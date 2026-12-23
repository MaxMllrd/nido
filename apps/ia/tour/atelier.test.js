import { describe, expect, it } from 'vitest'
import { APPLIS } from '../commun/applis.js'
import { etapeDe, lecteur, nouveaux, recapituler } from './atelier.js'
import { neutraliser } from './facteur.js'
import { canalDe } from './nido.js'
import { aiguiller, attente } from './portier.js'
import { brancheDe, refuser } from './regles.js'

describe('ce que l’atelier peut envoyer', () => {
  const permis = (/** @type {string} */ chemin, etat = 'M', mode = '100644') => refuser('jeux', { chemin, etat, mode }) === null
  it('l’appli choisie, la documentation, une nouvelle migration et ses tests', () => {
    for (const c of ['apps/jeux/src/App.tsx', 'docs/taches/jeux.md', 'README.md', 'supabase/tests/isolation_jeux.sql']) expect(permis(c), c).toBe(true)
    expect(permis('supabase/migrations/20270101000000_jeux_x.sql', 'A')).toBe(true)
  })
  it('ni Homy, ni les autres applis, ni ce qui déploie, installe ou se cache', () => {
    for (const c of ['apps/homy/src/App.tsx', 'apps/jeux2/x.ts', 'apps/portail/src/x.ts', '.github/workflows/x.yml', 'apps/jeux/.env', 'apps/jeux/package.json', 'apps/jeux/vercel.json',
      'CLAUDE.md', 'scripts/taches.mjs', 'supabase/functions/ia-tour/index.ts', 'supabase/tests/lancer.sh', 'supabase/migrations/20261220081446_diay_init_schema.sql', 'docs/x.sh']) expect(permis(c), c).toBe(false)
  })
  it('ni lien symbolique, ni sous-module', () => {
    expect(permis('apps/jeux/lien', 'A', '120000')).toBe(false)
    expect(permis('apps/jeux/module', 'A', '160000')).toBe(false)
  })
  it('Homy n’est pas proposée', () => expect(APPLIS.map((a) => a.id)).not.toContain('homy'))
  it('un nom de branche sans surprise', () => {
    expect(brancheDe('jeux', 'Été : ajoute un « bouton » ; rm -rf /', 'abcdef12-')).toBe('jeux/atelier-ete-ajoute-un-bouton-rm-rf-abcdef')
    expect(brancheDe('jeux', '???', 'abcdef12-')).toBe('jeux/atelier-abcdef')
  })
  it('le texte de l’IA ne prévient personne sur GitHub', () => expect(neutraliser('@quelquun <!-- caché')).not.toMatch(/@q|<!--/))
})

describe('le portier', () => {
  const corps = { model: 'gemini-flash-latest', messages: [] }
  it('mène aux IA, et nulle part ailleurs', () => {
    expect(aiguiller('POST', '/ia/gemini/chat/completions', corps, false)).toMatchObject({ zen: false })
    expect(aiguiller('POST', '/zen/v1/chat/completions', { model: 'deepseek-v4.1-flash-free' }, false)).toEqual({ url: 'https://opencode.ai/zen/v1/chat/completions', zen: true })
    for (const [m, c] of [['GET', '/ia/gemini/chat/completions'], ['POST', '/ia/openai/chat/completions'], ['POST', '/ia/gemini/../../x'], ['POST', 'https://github.com'], ['POST', '/']]) expect(aiguiller(m, c, corps, true)).toHaveProperty('refus')
    expect(aiguiller('POST', '/zen/v1/chat/completions', { model: 'claude-opus-5-6' }, true)).toHaveProperty('refus')
  })
  it('la discussion ne propose jamais d’outil, l’atelier si', () => {
    const avec = { ...corps, tools: [{ type: 'function' }] }
    expect(aiguiller('POST', '/ia/gemini/chat/completions', avec, false)).toEqual({ refus: 'outil proposé au modèle' })
    expect(aiguiller('POST', '/ia/gemini/chat/completions', avec, true)).toHaveProperty('url')
  })
  it('la discussion passe la main tout de suite', () => expect(attente('2', '', 0)).toBe(0))
})

describe('suivre l’agent', () => {
  it('retient la conversation, la dernière réponse et l’erreur, sans se fier au reste', () => {
    /** @type {string[]} */
    const etapes = []
    const l = lecteur((e) => etapes.push(e))
    for (const e of ['pas du json', 'null', { type: 'text', sessionID: 'ses_1', part: { text: 'Je regarde.' } },
      { type: 'tool_use', sessionID: '; rm -rf /', part: { tool: 'write', state: { input: { filePath: '/travail/nido/apps/jeux/x.ts' } } } },
      { type: 'text', part: { text: 'Fini.' } }, { type: 'error', error: { name: 'APIError', data: { statusCode: 402, message: 'Quota' } } }]) l.ligne(typeof e === 'string' ? e : JSON.stringify(e))
    expect(l.vu).toEqual({ session: 'ses_1', texte: 'Fini.', outils: 1, erreur: { code: 402, message: 'Quota' } })
    expect(etapes).toEqual(['Écrit apps/jeux/x.ts'])
    expect(etapeDe({ tool: 'bash', state: { input: { command: 'npm test\nautre' } } })).toBe('Lance npm test')
  })
  it('ne renvoie que ce qui attend une réponse, ou tout à un agent qui débarque', () => {
    const fil = [{ auteur: 'moi', texte: 'A' }, { auteur: 'ia', texte: 'B' }, { auteur: 'moi', texte: 'C' }, { auteur: 'moi', texte: 'D' }]
    expect(nouveaux(fil)).toBe('C\n\nD')
    expect(recapituler(fil)).toMatch(/Personne : A[\s\S]*Agent : B[\s\S]*Personne : D/)
  })
})

// Même calcul que dans la base (ia_sonner) : sha256('sonnette' || sha256(jeton)).
it('la sonnette a le même nom des deux côtés', () => expect(canalDe('jeton-tour')).toBe(CANAL))
const CANAL = 'nido-ia-53a9f584e5e686b0aee6ca4c18b6f5c328e69349'
