/**
 * Tout ce qu'écrit le vrai OpenCode arrive sur la branche « opencode » de GitHub, sans qu'il ait la clé.
 * Chaque minute : relever sa copie (dans une cage sans réseau), puis la donner au facteur dès qu'elle ne bouge plus.
 * Après une fusion, ou quand la branche a été complétée sur GitHub, sa copie repart de la nouvelle version.
 */
import { readFileSync } from 'node:fs'
import { demanderFacteur, garder } from './atelier.js'
import { COPIE, copie, docker } from './docker.js'
import { BRANCHE_OPENCODE, MAX_PATCH } from './regles.js'

const MINUTE = 60_000
const PAS = Number(process.env.NIDO_PAS_BRANCHE) || MINUTE
/** GitHub, seulement tous les quelques passages : sans clé, il n'accepte que 60 questions par heure. */
const SUIVI = 5
const ETATS = process.env.NIDO_ETATS ?? '/etats'
const CLE_GITHUB = process.env.NIDO_CLE_GITHUB ?? '/secrets/github'
const SCRIPT = readFileSync(new URL('./copie.sh', import.meta.url), 'utf8')

const CONSIGNES = `# Nido, sur la tour

Le dossier /travail/projets/nido est une copie du dépôt Nido, sur la branche « ${BRANCHE_OPENCODE} ». Lis son README.md et son CONTRIBUTING.md avant de coder.

- Reste sur la branche « ${BRANCHE_OPENCODE} », dans ce dossier : pas d'autre branche ni de « git worktree ». Ce qui est ailleurs n'est pas envoyé.
- Ne pousse rien et n'ouvre pas de pull request : tu n'as pas de clé GitHub, et c'est normal. Ce que tu écris est envoyé tout seul une ou deux minutes après ta dernière modification, avec ou sans commit. Max relit, puis décide de fusionner.
- /travail/projets/ENVOI.txt dit où en est l'envoi. Lis-le si on te demande si c'est envoyé.
- Homy est l'appli de Léa : n'y touche pas. Homy, les fichiers cachés, vercel.json et les migrations déjà en place ne sont jamais envoyés.
- N'écris aucun mot de passe ni aucune clé dans ce dossier : le dépôt est public.
- Tu n'as pas la base de données. Une nouvelle migration est un nouveau fichier ; elle sera appliquée après relecture.`

/** @typedef {{ tete: string | null, fusionnee: boolean, envoye: string | null, dit: string }} Etat  envoye : l'arbre de la copie au dernier envoi */
/** @typedef {{ main: string, tete: string | null, fusionnee: boolean }} Github */
const attendre = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms))
const cle = () => { try { return readFileSync(CLE_GITHUB, 'utf8').trim() } catch { return '' } }

/** @param {string[]} args @param {{ entree?: string, env?: Record<string, string> }} [o] */
async function agir(args, { entree, env } = {}) {
  const r = await docker(copie(SCRIPT, args, env), { entree, delai: 5 * MINUTE, max: MAX_PATCH + 200 })
  if (r.code !== 0) await docker(['rm', '-f', COPIE]) // Un réglage git piégé peut la faire durer.
  if (r.code !== 0) throw new Error(`copie ${args[0]} : ${r.erreurs.trim().slice(-300)}`)
  return r
}

/** La réponse de « relever » vient de la cage : rien d'autre que ces formes. @param {string} sortie */
export function lireReleve(sortie) {
  const fin = sortie.indexOf('\n')
  const m = /^ok ([0-9a-f]{40}) ([0-9a-f]{40}) ([01]) ([01])$/.exec(sortie.slice(0, fin))
  return m ? { etat: 'ok', base: m[1], arbre: m[2], vide: m[3] === '1', suit: m[4] === '1', patch: sortie.slice(fin + 1) }
    : { etat: ['absente', 'occupe', 'ailleurs'].find((e) => sortie.trim() === e) ?? 'illisible', base: '', arbre: '', vide: true, suit: false, patch: '' }
}

/**
 * Faut-il d'abord passer la copie sur une autre version ? « depuis » est la dernière version que la copie et GitHub ont en commun.
 * @param {ReturnType<typeof lireReleve>} r  la copie @param {Github} vu  GitHub @param {{ tete: string | null, fusionnee: boolean }} etat  ce qu'on savait
 * @returns {{ depuis: string, cible: string, deja: boolean } | null}  deja : la copie y est, il suffit de le noter
 */
export function reprise(r, vu, etat) {
  if (vu.fusionnee && !etat.fusionnee) return { depuis: etat.tete ?? r.base, cible: vu.main, deja: r.base === vu.main }
  if (vu.tete && !vu.fusionnee && vu.tete !== etat.tete) return { depuis: etat.tete ?? r.base, cible: vu.tete, deja: r.suit }
  // Rien en cours : autant travailler sur la dernière version.
  if (r.vide && (!vu.tete || vu.fusionnee) && r.base !== vu.main) return { depuis: r.base, cible: vu.main, deja: false }
  return null
}

/** Ce qu'on en dit à OpenCode et à Max. @param {string} m */
export const expliquer = (m) => (/\b(401|403)\b|Authentication|could not read|denied/i.test(m) ? 'GitHub refuse la clé de la tour : elle a sans doute expiré.'
  : /a changé sur GitHub/.test(m) ? 'La branche a changé sur GitHub entre-temps. La copie va d’abord la reprendre.'
    : 'L’envoi vers GitHub a échoué. Nouvel essai tout seul.')

export async function tenirBranche() {
  /** @type {Etat} */
  let etat = { tete: null, fusionnee: false, envoye: null, dit: 'Rien à envoyer pour l’instant.' }
  try { etat = { ...etat, ...JSON.parse(readFileSync(`${ETATS}/${BRANCHE_OPENCODE}.json`, 'utf8')) } } catch { /* première fois */ }
  const retenir = (/** @type {Partial<Etat>} */ e) => { etat = { ...etat, ...e }; garder(`${BRANCHE_OPENCODE}.json`, JSON.stringify(etat)) }
  let consignes = false // Elles ont pu changer avec cette version : réécrites à chaque démarrage.
  const dire = async (/** @type {string} */ t) => {
    if (consignes && t === etat.dit) return
    await agir(['dire'], { entree: `${t}\n`, env: { CONSIGNES } })
    consignes = true
    retenir({ dit: t })
  }
  const heure = () => new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' })
  /** @type {Github | null} */
  let github = null
  const suivre = async () => (github = /** @type {Github} */ (await demanderFacteur('suivre', { dernier: etat.tete, cle: cle() }, { reseau: true, delai: 5 * MINUTE })))
  let avant = ''

  /** @param {ReturnType<typeof lireReleve>} r @param {Github} vu */
  async function passer(r, vu) {
    const p = reprise(r, vu, etat)
    if (p) {
      const fait = p.deja ? 'repris' : (await agir(['reprendre', p.depuis, p.cible, r.arbre])).sortie.trim()
      if (fait === 'conflit') return dire('La nouvelle version de Nido et le travail en cours se contredisent. Rien n’est perdu, mais rien ne part tant que ce n’est pas réglé. '
        + `Demande à OpenCode : « enregistre ton travail dans un commit, puis fais git fetch origin et git merge ${p.cible}, et règle les conflits ».`)
      if (fait === 'repris') { avant = ''; retenir({ tete: vu.tete ?? etat.tete, fusionnee: vu.fusionnee, envoye: null }) }
      return
    }
    if (r.arbre === etat.envoye) return
    if (r.vide && (!vu.tete || vu.fusionnee)) { retenir({ envoye: r.arbre }); return dire('Rien à envoyer pour l’instant : la copie est comme la version en ligne.') }
    if (!cle()) return dire('Rien n’est envoyé : la tour n’a pas de clé GitHub. Relance son installation pour en donner une.')
    // GitHub a pu avancer depuis le dernier suivi : envoyer sur une branche déjà fusionnée mélangerait tout.
    if (reprise(r, await suivre(), etat)) return
    const { refus, tete, pr_url } = await demanderFacteur('pousser', { base: r.base, patch: r.patch, dernier: etat.tete, fusionnee: etat.fusionnee, cle: cle() }, { reseau: true, delai: 5 * MINUTE })
    const non = refus.map((/** @type {{ chemin: string, raison: string }} */ x) => `- ${x.chemin} : ${x.raison}`).join('\n')
    const parti = tete !== undefined && tete !== etat.tete
    retenir({ envoye: r.arbre, ...(parti && { tete, fusionnee: false }) })
    if (parti) github = null // Pour que la copie connaisse ce qui vient de partir.
    console.log(`${new Date().toISOString()} branche opencode : ${parti ? `envoyé ${pr_url ?? '(sans pull request)'}` : 'rien de neuf à envoyer'}`)
    await dire(`${parti ? `Envoyé le ${heure()} sur la branche « ${BRANCHE_OPENCODE} »${pr_url ? ` : ${pr_url}` : '.'}` : 'Rien de neuf n’est parti.'}${non ? `\n\nPas envoyé :\n${non}` : ''}`)
  }

  for (let tour = 0; ; tour++) {
    try {
      const vu = !github || tour % SUIVI === 0 ? await suivre() : github
      if (!consignes) await dire(etat.dit)
      const r = lireReleve((await agir(['relever', etat.envoye ?? ''])).sortie)
      if (r.etat === 'absente') await agir(['creer', vu.tete && !vu.fusionnee ? 'origin/opencode' : 'origin/main'])
      if (r.etat === 'ailleurs') await dire(`Rien n’est envoyé : le dossier nido n’est pas sur la branche « ${BRANCHE_OPENCODE} ». Reviens dessus pour que l’envoi reprenne.`)
      // Deux relevés pareils de suite : OpenCode a fini d'écrire.
      if (r.arbre && r.arbre === avant) await passer(r, vu)
      else avant = r.arbre
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e)
      console.error('branche opencode :', m)
      github = null
      await dire(expliquer(m)).catch(() => {})
    }
    await attendre(PAS)
  }
}
