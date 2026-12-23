/**
 * La machine d'OpenCode : une petite machine virtuelle jetable chez Vercel (Vercel Sandbox), une par personne.
 * Elle s'allume à la première question, s'éteint seule après quelques minutes sans question, et ne garde rien.
 *
 * Elle ne contient aucun secret. Son pare-feu, qui est en dehors d'elle, ne laisse sortir que deux choses :
 *   - vers ia-relais (Supabase), avec la session de la personne, ajoutée par le pare-feu et invisible dans la machine ;
 *   - vers opencode.ai, pour les modèles offerts.
 */
import { randomBytes } from 'node:crypto'
import { Sandbox } from '@vercel/sandbox'
import { SUPABASE, Refus } from './nido.js'
import { enForme, environnement } from './opencode.js'

const PORT = 4096
const MINUTE = 60_000
/** Allumée assez longtemps pour enchaîner les questions, sans gâcher les heures gratuites. */
const VEILLE = 8 * MINUTE
/** Une réponse peut durer 4 minutes : en dessous, on prolonge ou on en rallume une. */
const MARGE = 5 * MINUTE
const FICHIER = '/tmp/nido-mot-de-passe'
const RELAIS = '/functions/v1/ia-relais'

/** @param {string} jeton @returns {import('@vercel/sandbox').NetworkPolicy} */
export const pareFeu = (jeton) => ({
  allow: {
    [new URL(SUPABASE).hostname]: [
      { match: { method: ['POST'], path: { startsWith: `${RELAIS}/` } }, transform: [{ headers: { authorization: `Bearer ${jeton}` } }] },
      { response: { statusCode: 403 } },
    ],
    'opencode.ai': [],
  },
})

/** @param {Sandbox} s @param {string} motDePasse */
const adresse = (s, motDePasse) => ({ url: s.domain(PORT), motDePasse })

/** @param {string} nom */
async function trouver(nom) {
  try { return await Sandbox.get({ name: nom }) } catch { return null }
}

/** La machine déjà allumée de cette personne, sans rien allumer. @param {string} id */
export async function dejaOuverte(id) {
  const s = await trouver(`nido-ia-${id}`)
  if (s?.status !== 'running') return null
  const motDePasse = (await s.readFileToBuffer({ path: FICHIER }).catch(() => null))?.toString()
  return motDePasse ? { s, ouvert: adresse(s, motDePasse) } : null
}

/** @param {import('./nido.js').Personne} qui @param {() => void} surReveil @returns {Promise<import('./opencode.js').Ouvert>} */
export async function ouvrir(qui, surReveil) {
  const connue = await dejaOuverte(qui.id)
  if (connue) {
    try {
      const { s, ouvert } = connue
      const reste = (s.expiresAt?.getTime() ?? 0) - Date.now()
      if (reste < MARGE) await s.extendTimeout(VEILLE - Math.max(reste, 0)) // Refusé après 45 min : on en rallume une.
      await s.update({ networkPolicy: pareFeu(qui.jeton) })
      if (await enForme(ouvert)) return ouvert
    } catch { /* en train de s'éteindre */ }
  }
  surReveil()
  try {
    return await allumer(qui)
  } catch (e) {
    const code = /** @type {{ response?: Response }} */ (e).response?.status
    if (code === 402) throw new Refus(503, 'Le temps d’IA gratuit du mois est épuisé chez Vercel. Il revient dans quelques jours.')
    // Deux questions en même temps : l'autre vient peut-être de l'allumer.
    const autre = await dejaOuverte(qui.id)
    if (autre && (await enForme(autre.ouvert))) return autre.ouvert
    throw e
  }
}

/** @param {import('./nido.js').Personne} qui */
async function allumer(qui) {
  const nom = `nido-ia-${qui.id}`
  await (await trouver(nom))?.delete()
  const motDePasse = randomBytes(32).toString('base64url')
  const s = await Sandbox.create({
    name: nom, persistent: false, ports: [PORT], timeout: VEILLE, resources: { vcpus: 1 }, region: 'cdg1', networkPolicy: pareFeu(qui.jeton),
  })
  // OpenCode fait partie de l'image habituelle de Vercel : rien à installer.
  await s.runCommand({ cmd: 'opencode', args: ['serve', '--hostname', '0.0.0.0', '--port', String(PORT)], env: environnement(motDePasse, SUPABASE + RELAIS), detached: true })
  const ouvert = adresse(s, motDePasse)
  for (const limite = Date.now() + 40_000; Date.now() < limite; await new Promise((r) => setTimeout(r, 300))) {
    if (await enForme(ouvert)) {
      await s.writeFiles([{ path: FICHIER, content: Buffer.from(motDePasse) }])
      return ouvert
    }
  }
  throw new Error('OpenCode ne démarre pas')
}
