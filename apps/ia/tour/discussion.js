/** La discussion : un OpenCode par personne, sans outil, gardé chaud tant qu'elle parle. */
import { randomBytes } from 'node:crypto'
import { enService } from '../commun/agents.js'
import { discussion, fermerCellule, ouvrirCellule, reussir } from './docker.js'
import { arreter, configuration, enForme, environnement } from './opencode.js'
import { relayer } from './relais.js'

const VEILLE = 20 * 60_000
/** À quel rythme la réponse en cours part vers Nido. */
const CADENCE = 400
const LIMITE = 10 * 60_000

/** @typedef {{ ouvert: import('./opencode.js').Ouvert, secret: string, nom: string, occupe: number, veille?: NodeJS.Timeout }} Cellule */
/** @type {Map<string, Promise<Cellule>>} */
const cellules = new Map()

/** @param {string} personne @param {string} supabase @returns {Promise<Cellule>} */
async function ouvrir(personne, supabase) {
  const nom = `nido-ia-d-${personne.replaceAll('-', '').slice(-12)}`
  const secret = randomBytes(24).toString('hex')
  const motDePasse = randomBytes(24).toString('hex')
  await ouvrirCellule(nom, { SUPABASE: supabase, SECRET: secret, ...(process.env.NIDO_ZEN && { ZEN: process.env.NIDO_ZEN }) })
  // Cette tour-ci doit parler à OpenCode : elle entre dans le réseau fermé, où elle n'écoute rien.
  if (process.env.HOSTNAME) await reussir(['network', 'connect', nom, process.env.HOSTNAME])
  await reussir(discussion(nom, `${nom}-opencode`, { ...environnement(configuration()), OPENCODE_SERVER_PASSWORD: motDePasse }))
  const ouvert = { url: `http://${nom}-opencode:4096`, motDePasse }
  for (const fin = Date.now() + 60_000; !(await enForme(ouvert));) {
    if (Date.now() > fin) throw new Error('OpenCode ne démarre pas')
    await new Promise((ok) => setTimeout(ok, 200))
  }
  return { ouvert, secret, nom, occupe: 0 }
}

/** @param {string} personne @param {string} supabase */
async function cellule(personne, supabase) {
  const connue = await cellules.get(personne)?.catch(() => null)
  if (connue && (connue.occupe || await enForme(connue.ouvert))) return connue
  const neuve = ouvrir(personne, supabase)
  cellules.set(personne, neuve)
  neuve.catch(() => cellules.delete(personne))
  return neuve
}

/**
 * @param {any} travail  ce que rend ia_tour_prendre('discussion')
 * @param {{ appeler: ReturnType<typeof import('./nido.js').relier>, supabase: string }} nido
 */
export async function repondre(travail, { appeler, supabase }) {
  const { conversation, personne } = travail
  let texte = ''
  /** @type {string | null} */
  let agent = null
  let session = ''
  /** @type {import('./relais.js').Passage[]} */
  const passages = []
  let arret = false
  /** @type {Cellule | null} */
  let c = null
  const ecrire = async (/** @type {string | null} */ fin) => {
    arret = await appeler('ia_tour_ecrire', { p_conversation: conversation, p_texte: texte, p_agent: agent, p_passages: passages, p_fin: fin }) || arret
  }
  let ecrit = Promise.resolve()
  let change = true
  let vu = 0
  // Un envoi à la fois : la réponse partielle, ou juste « es-tu toujours là ? » toutes les 2 secondes.
  const pouls = setInterval(() => {
    if (!change && Date.now() - vu < 2_000) return
    change = false
    vu = Date.now()
    ecrit = ecrit.then(() => ecrire(null)).catch(() => {}).then(() => { if (arret && session && c) void arreter(c.ouvert, session).catch(() => {}) })
  }, CADENCE)
  try {
    const agents = enService(travail.choix, travail.cles)
    c = await cellule(personne, supabase)
    clearTimeout(c.veille)
    c.occupe++
    const r = await fetch(`http://${c.nom}-portier:4000/passe`, { method: 'POST', headers: { 'x-secret': c.secret }, body: travail.passe, signal: AbortSignal.timeout(5_000) })
    if (!r.ok) throw new Error('portier muet')
    const fini = await relayer(c.ouvert, agents, travail.messages, (n) => {
      if (n.quoi === 'texte') texte += n.texte
      if (n.quoi === 'agent') { agent = n.agent; session = n.session; texte = '' }
      if (n.quoi === 'passage') { passages.push({ agent: n.agent, raison: n.raison }); agent = null; session = ''; texte = '' }
      change = true
    }, { limite: LIMITE, continuer: () => !arret })
    clearInterval(pouls)
    await ecrit
    texte = fini.texte
    agent = fini.agent
    await ecrire(texte.trim() ? 'fini' : 'echec')
  } catch (e) {
    clearInterval(pouls)
    await ecrit
    console.error('discussion :', e instanceof Error ? e.message : e)
    texte = ''
    await ecrire('echec')
    if (c && !--c.occupe) await fermer(personne) // Une cellule en panne ne resert pas.
    c = null
  } finally {
    if (c && !--c.occupe) c.veille = setTimeout(() => void fermer(personne), VEILLE)
  }
}

/** @param {string} personne */
async function fermer(personne) {
  const c = await cellules.get(personne)?.catch(() => null)
  cellules.delete(personne)
  if (c) await fermerCellule(c.nom)
}
