import { describe, expect, it } from 'vitest'
import { adresse, coureurs, publique, relayer, repos, traduire } from './porte.js'

describe('la sortie vers Internet', () => {
  it('jamais la maison, la tour ni Tailscale', () => {
    for (const ip of ['192.168.1.1', '10.0.0.1', '172.17.0.1', '127.0.0.1', '100.73.1.1', '169.254.169.254', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fd7a:115c:a1e0::1', '::ffff:192.168.1.1', '64:ff9b::c0a8:101', '2002:c0a8:101::1'])
      expect(publique(ip), ip).toBe(false)
    for (const ip of ['1.1.1.1', '140.82.121.4', '172.32.0.1', '2606:4700::1111']) expect(publique(ip), ip).toBe(true)
  })
  it('seulement en HTTPS, vers un nom dont toutes les adresses sont publiques', async () => {
    const vers = (/** @type {string[]} */ ...l) => /** @type {any} */ (async () => l.map((address) => ({ address, family: 4 })))
    expect(await adresse('github.com:443', vers('140.82.121.4'))).toBe('140.82.121.4')
    expect(await adresse('piege.exemple:443', vers('140.82.121.4', '192.168.1.1'))).toBe(null)
    for (const c of ['github.com:22', 'github.com:80', 'github.com', 'a b:443', '']) expect(await adresse(c, vers('140.82.121.4'))).toBe(null)
  })
})

describe('la traduction', () => {
  const corps = { model: 'nido', stream_options: {}, max_completion_tokens: 9, messages: [
    { role: 'assistant', reasoning_content: 'hum', tool_calls: [{ id: 'call_long_identifiant', type: 'function', function: {} }, { id: 'b', type: 'function', function: {} }] },
    { role: 'tool', tool_call_id: 'call_long_identifiant', content: 'x' }, { role: 'user', content: 'et ?' }] }
  it('Gemini : signe les appels des autres, garde les siens', () => {
    const d = traduire(corps, { agent: 'gemini', cle: 'gemini', modele: 'g' })
    expect(d.messages[0].tool_calls[0].extra_content.google.thought_signature).toBe('skip_thought_signature_validator')
    expect(d.messages[0].tool_calls[1]).not.toHaveProperty('extra_content')
    const signe = { extra_content: { google: { thought_signature: 'S' } }, id: 'a' }
    expect(traduire({ messages: [{ role: 'assistant', tool_calls: [signe] }] }, { agent: 'gemini', cle: 'gemini', modele: 'g' }).messages[0].tool_calls[0]).toEqual(signe)
  })
  it('Mistral : identifiants courts et liés, rien d’inconnu, pas de question juste après un outil', () => {
    const d = traduire(corps, { agent: 'mistral', cle: 'mistral', modele: 'm' })
    expect(d.messages[0].tool_calls[0].id).toMatch(/^[0-9a-f]{9}$/)
    expect(d.messages[1].tool_call_id).toBe(d.messages[0].tool_calls[0].id)
    expect(d.messages.map((/** @type {any} */ m) => m.role)).toEqual(['assistant', 'tool', 'assistant', 'user'])
    expect(d.messages[0]).not.toHaveProperty('reasoning_content')
    expect(d).toMatchObject({ model: 'm', max_tokens: 9 })
    expect(d).not.toHaveProperty('stream_options')
    expect(corps.messages).toHaveLength(3)
  })
})

describe('le relais', () => {
  const flux = (/** @type {string} */ t) => new Response(t, { headers: { 'content-type': 'text/event-stream' } })
  const equipe = coureurs([], ['gemini', 'mistral', 'anthropic'])
  const jamais = new AbortController().signal
  it('l’ordre de la personne, sans Claude', () => {
    expect(equipe.map((c) => c.agent)).toEqual(['gemini', 'gemini', 'mistral', 'mistral', 'opencode', 'opencode', 'opencode'])
  })
  it('passe au suivant sur un refus, une erreur dans le flux ou un silence, puis s’en souvient', async () => {
    /** @type {string[]} */
    const vus = []
    const demander = async (/** @type {any} */ c, /** @type {string} */ _, /** @type {AbortSignal} */ fin) => {
      vus.push(c.modele)
      if (vus.length === 1) return new Response('per day', { status: 429 })
      if (vus.length === 2) return flux('data: {"error":{"message":"non"}}\n\n')
      if (vus.length === 3) return new Promise((_ok, non) => fin.addEventListener('abort', () => non(new Error('coupé'))))
      return flux('data: {"choices":[]}\n\n')
    }
    const r = await relayer({ messages: [] }, equipe, /** @type {any} */ (demander), jamais, 40)
    expect(new TextDecoder().decode(r?.debut)).toContain('choices')
    expect(vus).toEqual(['gemini-flash-latest', 'gemini-flash-lite-latest', 'mistral-small-latest', 'mistral-large-latest'])
    await relayer({ messages: [] }, equipe, /** @type {any} */ (demander), jamais, 40)
    expect(vus.at(-1)).toBe('mistral-large-latest')
    expect(vus).toHaveLength(5)
  })
  it('quota de la minute : court repos ; du jour : long ; demande refusée : aucun', () => {
    expect(repos(429, '12', '')).toBe(12_000)
    expect(repos(429, null, 'Please retry in 7.5s')).toBe(7_500)
    expect(repos(429, '12', 'GenerateRequestsPerDay')).toBe(600_000)
    expect(repos(400, null, '')).toBe(0)
  })
})
