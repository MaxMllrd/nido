import { createServer } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { AGENTS, enService, ranger } from '../commun/agents.js'
import { arreter, configuration, raisonDe } from './opencode.js'
import { enUneDemande, relayer } from './relais.js'

/** @type {(() => void)[]} */
const menage = []
afterEach(() => { menage.splice(0).forEach((f) => f()) })

/**
 * Un faux OpenCode : mêmes adresses et mêmes événements que le vrai (relevés sur la 1.19.6).
 * @param {Record<string, string | { code: number, message: string } | { retry: string } | null>} modeles  ce que répond chaque modèle ; null = silence
 */
async function fauxOpenCode(modeles) {
  /** @type {import('node:http').ServerResponse[]} */
  const ecoutes = []
  /** @type {string[]} */
  const questions = []
  /** @type {string[]} */
  const effacees = []
  let n = 0
  const dire = (/** @type {string} */ type, /** @type {object} */ properties) => ecoutes.forEach((r) => r.write(`data: ${JSON.stringify({ type, properties })}\n\n`))
  const serveur = createServer(async (q, r) => {
    let corps = ''
    for await (const m of q) corps += m
    const [, , sessionID, geste] = (q.url ?? '').split('/')
    if (q.url === '/event') {
      r.writeHead(200, { 'content-type': 'text/event-stream' })
      ecoutes.push(r)
      return dire('server.connected', {})
    }
    if (q.method === 'DELETE') effacees.push(sessionID)
    if (q.url === '/session') return r.end(JSON.stringify({ id: `ses_${++n}` }))
    r.end('true')
    if (geste === 'abort') dire('session.error', { sessionID, error: { name: 'MessageAbortedError', data: {} } })
    if (geste !== 'prompt_async') return
    const { model, parts } = JSON.parse(corps)
    questions.push(`${model.providerID}/${model.modelID} ${parts[0].text}`)
    const rep = modeles[model.modelID]
    if (rep === null) return
    if (typeof rep === 'object') {
      if ('retry' in rep) return dire('session.status', { sessionID, status: { type: 'retry', attempt: 1, message: rep.retry } })
      dire('session.error', { sessionID, error: { name: 'APIError', data: { message: rep.message, statusCode: rep.code } } })
      return dire('session.idle', { sessionID })
    }
    dire('message.part.updated', { sessionID, part: { id: 'pense', type: 'reasoning', text: '' } })
    dire('message.part.delta', { sessionID, partID: 'pense', field: 'text', delta: 'je réfléchis' })
    dire('message.part.updated', { sessionID, part: { id: 'dit', type: 'text', text: '' } })
    for (const mot of (rep ?? '').split(/(?<= )/)) dire('message.part.delta', { sessionID, partID: 'dit', field: 'text', delta: mot })
    dire('session.idle', { sessionID })
  })
  await new Promise((ok) => serveur.listen(0, '127.0.0.1', () => ok(null)))
  menage.push(() => { serveur.closeAllConnections(); serveur.close() })
  const { port } = /** @type {import('node:net').AddressInfo} */ (serveur.address())
  return { ouvert: { url: `http://127.0.0.1:${port}`, motDePasse: 'x' }, questions, effacees }
}
const [gemini, mistral, opencode] = AGENTS
/** @type {import('./relais.js').Message[]} */
const FIL = [{ auteur: 'moi', texte: 'Je m’appelle Zoé' }, { auteur: 'ia', texte: 'Enchantée Zoé' }, { auteur: 'moi', texte: 'Mon prénom ?' }]

describe('les agents', () => {
  it('sans réglage : l’ordre habituel, et rien de payant', () => {
    expect(enService(undefined, ['gemini', 'mistral', 'anthropic']).map((a) => a.id)).toEqual(['gemini', 'mistral', 'opencode'])
  })
  it('sans aucune clé, l’agent offert suffit', () => expect(enService(undefined, []).map((a) => a.id)).toEqual(['opencode']))
  it('suit l’ordre choisi, ignore l’inconnu, garde les nouveaux agents', () => {
    expect(ranger([{ id: 'mistral', actif: true }, { id: 'parti', actif: true }, { id: 'gemini', actif: false }]).map((a) => [a.id, a.actif]))
      .toEqual([['mistral', true], ['gemini', false], ['opencode', true], ['anthropic', false]])
  })
})

describe('le relais', () => {
  it('passe au modèle puis à l’agent suivant, avec toute la conversation', async () => {
    const o = await fauxOpenCode({ 'gemini-flash-latest': { retry: 'quota exceeded' }, 'gemini-flash-lite-latest': { code: 429, message: '' }, 'mistral-small-latest': 'Tu es Zoé.' })
    /** @type {any[]} */
    const dit = []
    const r = await relayer(o.ouvert, [gemini, mistral], FIL, (n) => dit.push(n))
    expect(r).toEqual({ texte: 'Tu es Zoé.', agent: 'mistral', passages: [{ agent: 'gemini', raison: 'quota' }] })
    expect(o.questions.map((q) => q.split(' ')[0])).toEqual(['gemini/gemini-flash-latest', 'gemini/gemini-flash-lite-latest', 'mistral/mistral-small-latest'])
    for (const q of o.questions) expect(q).toContain('Je m’appelle Zoé')
    expect(dit.filter((n) => n.quoi === 'texte').map((n) => n.texte).join('')).toBe('Tu es Zoé.')
    expect(o.effacees).toHaveLength(3)
  })
  it('une clé refusée n’est pas essayée sur les autres modèles du même agent', async () => {
    const o = await fauxOpenCode({ 'gemini-flash-latest': { code: 401, message: 'non' }, 'deepseek-v4.1-flash-free': 'Oui.' })
    expect(await relayer(o.ouvert, [gemini, opencode], FIL, () => {})).toMatchObject({ agent: 'opencode', passages: [{ agent: 'gemini', raison: 'cle' }] })
    expect(o.questions).toHaveLength(2)
  })
  it('un agent muet ne bloque pas les autres', async () => {
    const o = await fauxOpenCode({ 'gemini-flash-latest': null, 'gemini-flash-lite-latest': null, 'mistral-small-latest': 'Là.' })
    expect(await relayer(o.ouvert, [gemini, mistral], FIL, () => {}, { attente: 80 })).toMatchObject({ texte: 'Là.', passages: [{ agent: 'gemini', raison: 'panne' }] })
  })
  it('un modèle qui vient de lâcher n’est pas redemandé à la question suivante', async () => {
    const o = await fauxOpenCode({ 'gemini-flash-latest': null, 'gemini-flash-lite-latest': 'Là.' })
    await relayer(o.ouvert, [gemini, mistral], FIL, () => {}, { attente: 80 })
    expect(await relayer(o.ouvert, [gemini, mistral], FIL, () => {}, { attente: 80 })).toMatchObject({ texte: 'Là.', agent: 'gemini' })
    expect(o.questions.map((q) => q.split(' ')[0])).toEqual(['gemini/gemini-flash-latest', 'gemini/gemini-flash-lite-latest', 'gemini/gemini-flash-lite-latest'])
  })
  it('si tous ont lâché, la demande suivante les réessaie', async () => {
    const o = await fauxOpenCode({ 'gemini-flash-latest': { code: 503, message: 'overloaded' }, 'gemini-flash-lite-latest': { code: 429, message: '' } })
    await relayer(o.ouvert, [gemini], FIL, () => {})
    await relayer(o.ouvert, [gemini], FIL, () => {})
    expect(o.questions).toHaveLength(4)
  })
  it('personne ne répond : il le dit', async () => {
    const o = await fauxOpenCode({ 'gemini-flash-latest': '', 'gemini-flash-lite-latest': { code: 503, message: 'overloaded' } })
    expect(await relayer(o.ouvert, [gemini], FIL, () => {})).toEqual({ texte: '', agent: null, passages: [{ agent: 'gemini', raison: 'panne' }] })
  })
  it('une conversation trop longue perd son début, jamais la question', () => {
    const d = enUneDemande([{ auteur: 'moi', texte: 'vieux'.repeat(50) }, { auteur: 'ia', texte: 'récent' }, { auteur: 'moi', texte: 'Et là ?' }], 100)
    expect(d).toContain('récent')
    expect(d).toContain('le début est coupé')
    expect(d).not.toContain('vieux')
    expect(d.endsWith('Et là ?')).toBe(true)
    expect(enUneDemande([{ auteur: 'moi', texte: 'Seule' }])).toBe('Seule')
  })
  it('reconnaît la raison d’un refus', () => {
    expect(raisonDe(undefined, 'Resource has been exhausted (e.g. check quota).')).toBe('quota')
    expect(raisonDe(400, 'Aucune clé pour ce fournisseur')).toBe('cle')
    expect(raisonDe(500, 'boom')).toBe('panne')
  })
})

describe('la discussion', () => {
  it('s’arrête à la demande, sans passer à un autre agent', async () => {
    const o = await fauxOpenCode({ 'gemini-flash-latest': null })
    let continuer = true
    const r = relayer(o.ouvert, [gemini, mistral], FIL, () => {}, { continuer: () => continuer })
    while (!o.questions.length) await new Promise((ok) => setTimeout(ok, 5))
    continuer = false
    await arreter(o.ouvert, 'ses_1')
    expect(await r).toEqual({ texte: '', agent: 'gemini', passages: [] })
    expect(o.questions).toHaveLength(1)
  })
  it('n’a aucun outil, aucune clé, et ne connaît que le portier', () => {
    const c = configuration()
    expect(c.permission).toEqual({ '*': 'deny' })
    for (const p of Object.values(c.provider)) {
      expect(p.options.baseURL).toMatch(/^http:\/\/portier:4000\//)
      expect('apiKey' in p.options ? p.options.apiKey : 'aucune').toBe('aucune')
    }
  })
})
