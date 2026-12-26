/** Le vrai OpenCode de la tour : le créer s'il n'existe pas, et donner à sa porte le passe du moment. */
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { docker, opencode, ouvrirPorte, reussir } from './docker.js'

export const NOM = 'nido-opencode'
const SECRET = `${process.env.NIDO_ETATS ?? '/etats'}/opencode-secret`
const FRAIS = 60 * 60_000

/** @param {{ appeler: ReturnType<typeof import('./nido.js').relier>, supabase: string }} nido */
export async function tenirBureau({ appeler, supabase }) {
  if (!existsSync(SECRET)) writeFileSync(SECRET, randomBytes(24).toString('hex'), { mode: 0o600 })
  const secret = readFileSync(SECRET, 'utf8')
  const existe = async (/** @type {string} */ n) => (await docker(['container', 'inspect', n])).code === 0
  // Éteint à la main dans l'onglet Serveur, il le reste : on ne crée que ce qui manque.
  if (!await existe(`${NOM}-porte`)) await ouvrirPorte(NOM, { SUPABASE: supabase, SECRET: secret, ...(process.env.NIDO_ZEN && { ZEN: process.env.NIDO_ZEN }) })
  if (!await existe(NOM)) await reussir(opencode(NOM, 'opencode'))

  let equipe = ''
  let depuis = 0
  for (;;) {
    try {
      if (Date.now() - depuis > FRAIS) { equipe = JSON.stringify(await appeler('ia_tour_bureau', {})); depuis = Date.now() }
      // Redonné chaque minute : la porte l'oublie quand elle redémarre.
      await fetch(`http://${NOM}-porte:4000/passe`, { method: 'POST', headers: { 'x-secret': secret }, body: equipe, signal: AbortSignal.timeout(5_000) })
    } catch (e) { if (!depuis) console.error('bureau :', e instanceof Error ? e.message : e) }
    await new Promise((ok) => setTimeout(ok, 60_000))
  }
}
