/** Nido vu de la tour. C'est toujours elle qui appelle : aucun port ouvert. */
import { createHash } from 'node:crypto'

/** @typedef {{ url: string, cle: string, jeton: string }} Reglages  ceux de l'onglet Serveur (/etc/nido-tour/config.json) */

export class JetonRefuse extends Error {}

/** @param {Reglages} r */
export function relier(r) {
  /** @param {string} fonction @param {object} corps @returns {Promise<any>} */
  return async (fonction, corps) => {
    const rep = await fetch(`${r.url}/rest/v1/rpc/${fonction}`, {
      method: 'POST', headers: { apikey: r.cle, 'content-type': 'application/json', 'user-agent': 'nido-ia-tour' },
      body: JSON.stringify({ p_jeton: r.jeton, ...corps }), signal: AbortSignal.timeout(20_000),
    })
    const texte = await rep.text()
    if (rep.ok) return texte ? JSON.parse(texte) : null
    if (texte.includes('tour inconnue')) throw new JetonRefuse('Nido ne reconnaît plus cette tour')
    throw new Error(`${fonction} : ${rep.status} ${texte.slice(0, 200)}`)
  }
}

const empreinte = (/** @type {string} */ t) => createHash('sha256').update(t).digest('hex')
/** Même calcul que ia_sonner() dans la base. @param {string} jeton */
export const canalDe = (jeton) => `nido-ia-${empreinte(`sonnette${empreinte(jeton)}`).slice(0, 40)}`

/**
 * La sonnette : un canal temps réel, ouvert par la tour, qui dit seulement « viens voir ». Il se rouvre seul.
 * @param {Reglages} r @param {() => void} surSonnerie
 */
export function ecouter(r, surSonnerie) {
  let essai = 0
  const ouvrir = () => {
    const ws = new WebSocket(`${r.url.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(r.cle)}&vsn=1.0.0`)
    const topic = `realtime:${canalDe(r.jeton)}`
    let ref = 0
    let vivant = true
    const dire = (/** @type {string} */ t, /** @type {string} */ event, /** @type {object} */ payload) => ws.send(JSON.stringify({ topic: t, event, payload, ref: String(++ref) }))
    const pouls = setInterval(() => {
      if (!vivant) return ws.close()
      vivant = false
      if (ws.readyState === WebSocket.OPEN) dire('phoenix', 'heartbeat', {})
    }, 25_000)
    ws.onopen = () => dire(topic, 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { key: '' }, postgres_changes: [], private: false } })
    ws.onmessage = ({ data }) => {
      vivant = true
      const m = JSON.parse(String(data))
      if (m.topic === topic && m.event === 'phx_reply' && m.payload?.status === 'ok') essai = 0
      if (m.topic === topic && m.event === 'broadcast') surSonnerie()
    }
    ws.onclose = () => {
      clearInterval(pouls)
      setTimeout(ouvrir, Math.min(60_000, 1000 * 2 ** essai++))
    }
    ws.onerror = () => {}
  }
  ouvrir()
}
