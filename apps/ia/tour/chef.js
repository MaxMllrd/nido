/**
 * Le chef : va chercher le travail dans Nido, ouvre et ferme les cages. Il commande Docker, donc il ne lit jamais ce que l'IA
 * écrit autrement que comme du texte, et n'écoute sur aucun port.
 * Deux files : la discussion n'attend pas la fin d'un chantier.
 */
import { readFileSync } from 'node:fs'
import { chantier } from './atelier.js'
import { tenirBureau } from './bureau.js'
import { tenirBranche } from './branche.js'
import { repondre } from './discussion.js'
import { toutFermer } from './docker.js'
import { ecouter, JetonRefuse, relier } from './nido.js'

const reglages = JSON.parse(readFileSync(process.env.NIDO_REGLAGES ?? '/secrets/tour.json', 'utf8'))
const nido = { appeler: relier(reglages), supabase: /** @type {string} */ (process.env.NIDO_SUPABASE_CAGE ?? reglages.url) }

/** @type {Set<() => void>} */
const endormis = new Set()
const reveiller = () => { endormis.forEach((f) => f()); endormis.clear() }
const attendre = (/** @type {number} */ ms) => new Promise((ok) => { const fin = () => { clearTimeout(t); ok(null) }; const t = setTimeout(fin, ms); endormis.add(fin) })

/** @param {string} sorte @param {number} ensemble @param {(t: any, n: typeof nido) => Promise<unknown>} faire */
async function file(sorte, ensemble, faire) {
  let demarrage = true
  let enCours = 0
  for (;;) {
    let pause = 10_000
    try {
      while (enCours < ensemble) {
        const travail = await nido.appeler('ia_tour_prendre', { p_sorte: sorte, p_demarrage: demarrage })
        demarrage = false
        if (!travail) break
        enCours++
        console.log(`${new Date().toISOString()} ${sorte} : ${travail.geste ?? 'répondre'}`)
        void faire(travail, nido).catch((e) => console.error(`${sorte} :`, e?.message)).finally(() => { enCours--; reveiller() })
      }
    } catch (e) {
      console.error(e instanceof Error ? e.message : e)
      if (e instanceof JetonRefuse) pause = 600_000
    }
    await attendre(pause)
  }
}

for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => void toutFermer().finally(() => process.exit(0)))
await toutFermer()
ecouter(reglages, reveiller)
console.log('Prêt.')
void file('discussion', 3, repondre)
void file('code', 1, chantier)
void tenirBranche()
void tenirBureau(nido).catch((e) => console.error('OpenCode :', e?.message))
