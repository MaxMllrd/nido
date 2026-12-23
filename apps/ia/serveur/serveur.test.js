import { createServer } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AGENTS, enService, ranger } from '../commun/agents.js'
import { pareFeu } from './machine.js'
import { Refus } from './nido.js'
import { configuration, raisonDe } from './opencode.js'
import { arreterReponse, parler } from './parler.js'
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
/** @type {import('./nido.js').Message[]} */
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

describe('ce que la machine peut faire', () => {
  it('ne sort que vers ia-relais et opencode.ai, et n’a aucun outil ni aucune clé', () => {
    const p = /** @type {any} */ (pareFeu('a.b.c'))
    expect(Object.keys(p.allow)).toEqual(['xekskwmyyafnjuumunqc.supabase.co', 'opencode.ai'])
    expect(p.allow['xekskwmyyafnjuumunqc.supabase.co']).toEqual([
      { match: { method: ['POST'], path: { startsWith: '/functions/v1/ia-relais/' } }, transform: [{ headers: { authorization: 'Bearer a.b.c' } }] },
      { response: { statusCode: 403 } },
    ])
    const c = configuration('https://r')
    expect(c.permission).toEqual({ '*': 'deny' })
    expect(Object.values(c.provider).map((x) => x.options.apiKey)).toEqual(['aucune', 'aucune', 'aucune'])
  })
})

describe('une question de bout en bout', () => {
  /** @param {any} qui @param {any} ouvert */
  const outils = (qui, ouvert) => {
    /** @type {Promise<unknown>[]} */
    const travaux = []
    return { travaux, connecter: async () => ({ id: 'u', jeton: 'j', choix: async () => [], cles: async () => ['gemini'], messages: async () => FIL, demander: async () => 'conv', repondre: vi.fn(async () => null), ...qui }),
      ouvrir: async (/** @type {any} */ _q, /** @type {() => void} */ reveil) => { reveil(); return ouvert }, dejaOuverte: async () => ({ ouvert }), garderEnVie: (/** @type {Promise<unknown>} */ t) => { travaux.push(t) } }
  }
  const requete = (/** @type {unknown} */ corps, methode = 'POST') => new Request('http://x/ia/api/parler', { method: methode, body: JSON.stringify(corps) })

  it('répond au fil de l’eau et garde la réponse, même si le téléphone est parti', async () => {
    const o = await fauxOpenCode({ 'gemini-flash-latest': 'Zoé, bien sûr.' })
    const repondre = vi.fn(async () => null)
    const t = outils({ repondre }, o.ouvert)
    const r = await parler(requete({ conversation: null, texte: 'Mon prénom ?' }), t)
    await r.body?.cancel()
    await Promise.all(t.travaux)
    expect(repondre).toHaveBeenCalledWith('conv', { texte: 'Zoé, bien sûr.', agent: 'gemini', passages: [] })
  })
  it('dit les étapes dans l’ordre', async () => {
    const o = await fauxOpenCode({ 'gemini-flash-latest': 'Oui' })
    const texte = await (await parler(requete({ conversation: null, texte: 'Ça va ?' }), outils({}, o.ouvert))).text()
    expect([...texte.matchAll(/"quoi":"(\w+)"/g)].map((m) => m[1])).toEqual(['conversation', 'reveil', 'agent', 'texte', 'fini'])
  })
  it('refuse sans session, sans agent, ou avec une demande de travers', async () => {
    const non = { ...outils({}, null), connecter: async () => { throw new Refus(401, 'Reconnecte-toi à Nido.') } }
    expect((await parler(requete({ conversation: null, texte: 'x' }), non)).status).toBe(401)
    expect((await parler(requete({ conversation: null, texte: 'x' }), outils({ choix: async () => AGENTS.map((a) => ({ id: a.id, actif: false })) }, null))).status).toBe(409)
    expect((await parler(requete({ conversation: "x' or 1", texte: 'x' }), outils({}, null))).status).toBe(400)
    expect((await arreterReponse(requete({ session: '../../config' }, 'DELETE'), outils({}, null))).status).toBe(400)
  })
  it('s’arrête à la demande, sans passer à un autre agent', async () => {
    const o = await fauxOpenCode({ 'gemini-flash-latest': null })
    const t = outils({}, o.ouvert)
    const r = await parler(requete({ conversation: null, texte: 'x' }), t)
    const lecteur = /** @type {any} */ (r.body).pipeThrough(new TextDecoderStream()).getReader()
    let vu = ''
    while (!vu.includes('ses_1')) vu += (await lecteur.read()).value
    while (!o.questions.length) await new Promise((ok) => setTimeout(ok, 5))
    expect((await arreterReponse(requete({ session: 'ses_1' }, 'DELETE'), t)).status).toBe(204)
    while (!vu.includes('Réponse arrêtée')) vu += (await lecteur.read()).value
    expect(o.questions).toHaveLength(1)
  })
})
