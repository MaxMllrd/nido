/** Le relais : un agent répond ; s'il ne peut pas, le suivant reprend la même conversation. */
import { demander } from './opencode.js'

/** Assez pour des dizaines d'échanges, et assez peu pour tenir chez le plus petit modèle et dans ia-relais (1 Mo). */
export const PLACE = 200_000

/**
 * La conversation telle que l'agent la reçoit. Trop longue, elle perd son début : les derniers échanges comptent le plus.
 * @param {import('./nido.js').Message[]} messages  le dernier est la question
 */
export function enUneDemande(messages, place = PLACE) {
  const question = messages.at(-1)?.texte ?? ''
  /** @type {string[]} */
  const avant = []
  let reste = place - question.length
  let coupee = false
  for (const m of messages.slice(0, -1).reverse()) {
    const bout = `${m.auteur === 'moi' ? 'Moi' : 'Toi'} : ${m.texte}`
    if ((reste -= bout.length) < 0) { coupee = true; break }
    avant.unshift(bout)
  }
  if (!avant.length) return question
  return `Notre conversation jusqu’ici${coupee ? ' (le début est coupé)' : ''} :\n\n${avant.join('\n\n')}\n\n=====\n\nMon nouveau message :\n\n${question}`
}

/**
 * @typedef {{ agent: string, raison: string }} Passage
 * @typedef {{ quoi: 'agent', agent: string, session: string } | { quoi: 'texte', texte: string } | { quoi: 'passage', agent: string, raison: string }} Nouvelle
 */

/**
 * @param {import('./opencode.js').Ouvert} ouvert
 * @param {import('../commun/agents.js').Agent[]} agents
 * @param {import('./nido.js').Message[]} messages
 * @param {(n: Nouvelle) => void} dire
 * @param {{ attente?: number, limite?: number }} [delais]
 * @returns {Promise<{ texte: string, agent: string | null, passages: Passage[] }>}  agent null : personne n'a pu répondre
 */
export async function relayer(ouvert, agents, messages, dire, { attente = 40_000, limite = 230_000 } = {}) {
  const question = enUneDemande(messages)
  const jusque = Date.now() + limite
  /** @type {Passage[]} */
  const passages = []
  for (const agent of agents) {
    let raison = 'panne'
    for (const modele of agent.modeles) {
      const reste = jusque - Date.now()
      if (reste < 5_000) return { texte: '', agent: null, passages }
      const r = await demander(ouvert, { fournisseur: agent.id, modele, question, attente: Math.min(attente, reste), limite: reste },
        (texte) => dire({ quoi: 'texte', texte }), (session) => dire({ quoi: 'agent', agent: agent.id, session }))
      if ('texte' in r) return { texte: r.texte, agent: agent.id, passages }
      raison = r.raison
      if (raison === 'cle') break // La même clé sert aux autres modèles de cet agent.
    }
    passages.push({ agent: agent.id, raison })
    dire({ quoi: 'passage', agent: agent.id, raison })
  }
  return { texte: '', agent: null, passages }
}
