/** L'atelier de code : une fonction = une branche, dans une cage. Les agents se relaient sur la même branche et la même conversation. */
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { enService } from '../commun/agents.js'
import { APPLIS } from '../commun/applis.js'
import { baseEssai, cage, docker, facteur, fermerCellule, ouvrirCellule, reussir } from './docker.js'
import { environnement, fournisseurs, raisonDe } from './opencode.js'
import { brancheDe, MAX_PATCH } from './regles.js'

const MINUTE = 60_000
/** Un agent qui travaille une heure d'affilée s'est perdu. */
const LIMITE = 60 * MINUTE
/** Rien du tout depuis ce temps : bloqué. */
const SILENCE = 8 * MINUTE
const ETATS = process.env.NIDO_ETATS ?? '/etats'
const CLE_GITHUB = process.env.NIDO_CLE_GITHUB ?? '/secrets/github'
const BASE_ESSAI = 'postgresql://postgres:essai@base:5432/postgres'

const consigne = (/** @type {string} */ appli) => `Tu développes Nido, un ensemble d'applis web familiales. Tu travailles dans /travail/nido, une copie du dépôt, sur une branche faite pour cette demande.

Commence par lire README.md, CONTRIBUTING.md et apps/${appli}/README.md, puis le code autour de ce que tu changes. Écris comme le code existant : mêmes conventions, noms et commentaires en français.

Tu peux changer seulement : apps/${appli}/, docs/, README.md, une NOUVELLE migration dans supabase/migrations/ et supabase/tests/*.sql. Tout autre fichier fera refuser le travail, en particulier Homy, package.json, vercel.json et les fichiers cachés. Mets à jour docs/taches/${appli}.md, puis lance « node scripts/taches.mjs ».

Tu n'as pas Internet : aucune dépendance à ajouter. Une base PostgreSQL d'essai t'attend : « supabase/tests/lancer.sh » y rejoue les migrations avec de fausses données (TEST_DB_URL est déjà réglée). Elle est vide au départ et effacée ensuite.

Avant de finir, dans apps/${appli} : « npm test » et « npm run build ». Ne pousse rien, n'ouvre pas de pull request : la personne regarde, puis décide.

Termine par un court résumé en français, pour quelqu'un qui ne lit pas le code : ce qui change à l'écran, ce que tu as vérifié, ce qui reste incertain.`

const configuration = (/** @type {string} */ appli) => ({
  autoupdate: false, share: 'disabled', default_agent: 'atelier',
  // La cage est la vraie barrière ; ici on évite seulement les outils qui ne mèneraient nulle part.
  permission: { '*': 'allow', webfetch: 'deny', websearch: 'deny', codesearch: 'deny', question: 'deny' },
  agent: { atelier: { mode: 'primary', prompt: consigne(appli) } },
  ...fournisseurs(),
})

/** @typedef {{ base: string, branche: string, session: string | null, tete: string | null, resume: string }} Etat */
/** Hors de la cage : l'IA ne peut pas changer ce qu'on sait d'elle. @param {string} id @returns {Etat | null} */
const etatDe = (id) => { try { return JSON.parse(readFileSync(`${ETATS}/${id}.json`, 'utf8')) } catch { return null } }
/** @param {string} nom @param {string} contenu */
export function garder(nom, contenu) {
  mkdirSync(ETATS, { recursive: true })
  writeFileSync(`${ETATS}/${nom}.neuf`, contenu, { mode: 0o600 })
  renameSync(`${ETATS}/${nom}.neuf`, `${ETATS}/${nom}`)
}

/** @param {string} geste @param {object} demande @param {{ reseau?: boolean, chantiers?: boolean, delai?: number }} [o] */
export const demanderFacteur = async (geste, demande, { reseau = false, chantiers = false, delai = 2 * MINUTE } = {}) =>
  JSON.parse(await reussir(facteur(geste, reseau, chantiers), { entree: JSON.stringify(demande), delai, max: 20_000_000 }))

/** Ce que l'agent est en train de faire, en une ligne. @param {any} part */
export function etapeDe(part) {
  const e = part?.state?.input ?? {}
  const f = String(e.filePath ?? e.path ?? '').replace(/^\/travail\/nido\//, '')
  switch (part?.tool) {
    case 'read': return `Lit ${f}`
    case 'edit': case 'write': case 'multiedit': return `Écrit ${f}`
    case 'grep': case 'glob': case 'list': return 'Cherche dans le code'
    case 'bash': return `Lance ${String(e.description || e.command || 'une commande').split('\n')[0].slice(0, 100)}`
    default: return 'Travaille'
  }
}

/**
 * Lit la sortie d'« opencode run --format json », ligne par ligne. Elle vient de la cage : tout y est suspect, rien n'est exécuté.
 * @param {(etape: string) => void} surEtape
 */
export function lecteur(surEtape) {
  /** @type {{ session: string | null, texte: string, outils: number, erreur: { code?: number, message: string } | null }} */
  const vu = { session: null, texte: '', outils: 0, erreur: null }
  return {
    vu,
    ligne(/** @type {string} */ l) {
      let e
      try { e = JSON.parse(l) } catch { return }
      if (/^ses_\w{1,60}$/.test(e?.sessionID)) vu.session = e.sessionID
      if (e?.type === 'tool_use') { vu.outils++; vu.texte = ''; surEtape(etapeDe(e.part)) }
      if (e?.type === 'text' && typeof e.part?.text === 'string') vu.texte = `${vu.texte}\n\n${e.part.text}`.trim().slice(-50_000)
      if (e?.type === 'error') vu.erreur = { code: Number(e.error?.data?.statusCode) || undefined, message: String(e.error?.data?.message ?? e.error?.name ?? '').slice(0, 500) }
    },
  }
}

/** @param {{ auteur: string, texte: string }[]} messages  Les derniers messages de la personne, restés sans réponse. */
export const nouveaux = (messages) => messages.slice(messages.findLastIndex((m) => m.auteur === 'ia') + 1).map((m) => m.texte).join('\n\n')
/** Pour un agent qui ne peut pas relire la conversation du précédent. @param {{ auteur: string, texte: string }[]} messages */
export const recapituler = (messages) => `Un autre agent a commencé ce travail dans ce dossier. Regarde « git status » et « git diff » pour voir où il en est, puis termine.\n\nLa conversation jusqu'ici :\n\n${
  messages.map((m) => `${m.auteur === 'ia' ? 'Agent' : 'Personne'} : ${m.texte}`).join('\n\n').slice(-60_000)}`

/**
 * @param {any} t  ce que rend ia_tour_prendre('code')
 * @param {{ appeler: ReturnType<typeof import('./nido.js').relier>, supabase: string }} nido
 */
export async function chantier(t, nido) {
  const rendre = (/** @type {string} */ statut, /** @type {object} */ resultat) => nido.appeler('ia_tour_rendre', { p_chantier: t.chantier, p_statut: statut, p_resultat: resultat })
  if (!/^[0-9a-f-]{36}$/.test(t.chantier) || !APPLIS.some((a) => a.id === t.appli)) return rendre('echec', { texte: 'Cette appli n’est pas ouverte à l’atelier.' })
  if (t.geste === 'effacer') {
    await demanderFacteur('effacer', { chantier: t.chantier }, { chantiers: true, delai: 5 * MINUTE })
    for (const f of [`${t.chantier}.json`, `${t.chantier}.patch`]) rmSync(`${ETATS}/${f}`, { force: true })
    return rendre('efface', {})
  }
  if (t.geste === 'envoyer') return envoyer(t, rendre)
  return travailler(t, nido, rendre)
}

/** Envoie exactement ce que la personne a vu : le patch gardé à la fin du travail, pas une nouvelle lecture. @param {any} t @param {(s: string, r: object) => Promise<unknown>} rendre */
async function envoyer(t, rendre) {
  const etat = etatDe(t.chantier)
  if (!etat) return rendre('echec', { texte: 'La copie de travail n’est plus sur la tour.' })
  if (!readFileSync(CLE_GITHUB, 'utf8').trim()) return rendre('pret', { texte: 'La tour n’a pas de clé GitHub : relance son installation pour en donner une.' })
  try {
    const { pr_url, tete } = await demanderFacteur('envoyer', {
      base: etat.base, branche: etat.branche, dernier: etat.tete, appli: t.appli, titre: t.titre, resume: etat.resume,
      patch: readFileSync(`${ETATS}/${t.chantier}.patch`, 'utf8'), cle: readFileSync(CLE_GITHUB, 'utf8').trim(),
    }, { reseau: true })
    garder(`${t.chantier}.json`, JSON.stringify({ ...etat, tete }))
    await rendre('envoye', { pr_url, texte: 'Branche envoyée et pull request ouverte. Rien n’est en ligne tant qu’elle n’est pas fusionnée.' })
  } catch (e) {
    const m = e instanceof Error ? e.message : ''
    console.error('envoi :', m)
    await rendre('pret', { texte: /\b(401|403)\b|Authentication|could not read/i.test(m) ? 'GitHub refuse la clé de la tour : elle a sans doute expiré.'
      : /a changé sur GitHub/.test(m) ? 'La branche a été modifiée sur GitHub entre-temps. Je ne l’écrase pas.' : 'L’envoi vers GitHub a échoué. Rien n’est perdu, réessaie.' })
  }
}

/** @param {any} t @param {{ appeler: ReturnType<typeof import('./nido.js').relier>, supabase: string }} nido @param {(s: string, r: object) => Promise<unknown>} rendre */
async function travailler(t, nido, rendre) {
  const id = /** @type {string} */ (t.chantier)
  const nom = `nido-ia-c-${id.slice(0, 8)}`
  let etape = 'Préparation'
  /** @type {string | null} */
  let agent = null
  let arret = false
  let enCours = new AbortController()
  const couper = async () => { enCours.abort(); await docker(['rm', '-f', `${nom}-agent`]) }
  const pouls = setInterval(async () => {
    arret = await nido.appeler('ia_tour_avancer', { p_chantier: id, p_etape: etape, p_agent: agent }).catch(() => arret) || arret
    if (arret) await couper()
  }, 3_000)
  try {
    let etat = etatDe(id)
    if (!etat) {
      etape = 'Copie du dépôt et de ses dépendances'
      const branche = brancheDe(t.appli, t.titre, id)
      const { base } = await demanderFacteur('preparer', { chantier: id, appli: t.appli, branche }, { reseau: true, chantiers: true, delai: 15 * MINUTE })
      etat = { base, branche, session: null, tete: null, resume: '' }
      garder(`${id}.json`, JSON.stringify(etat))
    }
    await ouvrirCellule(nom, { SUPABASE: nido.supabase, PASSE: t.passe, OUTILS: '1', ...(process.env.NIDO_ZEN && { ZEN: process.env.NIDO_ZEN }) })
    await reussir(baseEssai(nom, `${nom}-base`))

    const env = { ...environnement(configuration(t.appli)), TEST_DB_URL: BASE_ESSAI }
    /** Un tour d'agent dans la cage. @param {string} modele @param {string | null} session @param {string} message */
    const lancer = async (modele, session, message) => {
      const l = lecteur((e) => { etape = e })
      enCours = new AbortController()
      let silence = setTimeout(couper, SILENCE)
      await docker([...cage(id, nom, `${nom}-agent`, env), 'opencode', 'run', '--format', 'json', '--title', 'Nido', '-m', modele, ...(session ? ['-s', session] : [])], {
        entree: message, delai: LIMITE, signal: enCours.signal,
        surLigne: (x) => { clearTimeout(silence); silence = setTimeout(couper, SILENCE); l.ligne(x) },
      })
      clearTimeout(silence)
      await docker(['rm', '-f', `${nom}-agent`])
      return l.vu
    }

    /** @type {{ agent: string, raison: string }[]} */
    const passages = []
    let texte = ''
    let fini = false
    let message = nouveaux(t.messages) || 'Continue le travail là où il en est.'
    relais: for (const a of enService(t.choix, t.cles)) {
      agent = a.id
      let raison = 'panne'
      for (const modele of a.modeles) {
        etape = 'Réfléchit'
        let r = await lancer(`${a.id}/${modele}`, etat.session, message)
        const neuve = !etat.session
        // Certains modèles refusent la conversation d'un autre : on lui raconte, dans une conversation neuve.
        if (r.erreur && raisonDe(r.erreur.code, r.erreur.message) === 'panne' && !arret && !neuve) r = await lancer(`${a.id}/${modele}`, null, recapituler(t.messages))
        if (r.session && r.session !== etat.session) { etat.session = r.session; garder(`${id}.json`, JSON.stringify(etat)) }
        if (r.outils || r.texte) message = 'Continue le travail là où il en est.'
        if (arret || (!r.erreur && r.texte)) { texte = r.texte; fini = true; break relais }
        raison = r.erreur ? raisonDe(r.erreur.code, r.erreur.message) : 'panne'
        if (raison === 'cle') break
      }
      passages.push({ agent: a.id, raison })
    }

    // Ce qui est fait est montré, même si personne n'a pu finir.
    etape = 'Relève les changements'
    const { patch, trop } = await relever(id, `${nom}-releve`, etat.base)
    garder(`${id}.patch`, patch)
    const { fichiers, refus, diff } = await demanderFacteur('examiner', { base: etat.base, appli: t.appli, patch })
    if (trop) refus.unshift({ chemin: '(tout)', raison: 'changement trop gros' })
    let verif = null
    if (fini && !arret && fichiers.length) {
      etape = 'Vérifie : tests et compilation'
      verif = await verifier(id, nom, t.appli, fichiers, env)
    }
    clearInterval(pouls)
    const commun = { fichiers, refus, diff, verif, passages }
    if (!fini) return await rendre('pause', { ...commun, texte: 'Plus aucun agent n’a de quota. Je reprends tout seul dès que l’un d’eux répond.' })
    etat.resume = texte
    garder(`${id}.json`, JSON.stringify(etat))
    await rendre('pret', arret ? { ...commun, texte: texte || 'Arrêté.', de: texte ? 'ia' : 'tour', agent } : { ...commun, texte, de: 'ia', agent })
  } catch (e) {
    clearInterval(pouls)
    const m = e instanceof Error ? e.message : String(e)
    console.error('chantier :', m)
    await rendre('echec', { texte: /no space left|ENOSPC/i.test(m) ? 'L’espace de code est plein (10 Go). Jette un chantier terminé, puis réessaie.' : 'La tour n’a pas réussi à travailler sur cette demande. Réessaie.' })
  } finally {
    clearInterval(pouls)
    await fermerCellule(nom)
  }
}

/** Le travail de l'IA, en patch. git tourne DANS la cage, sans réseau : ses réglages, que l'IA a pu piéger, n'y touchent rien. @param {string} id @param {string} nom @param {string} base */
async function relever(id, nom, base) {
  const r = await docker([...cage(id, 'none', nom), 'sh', '-c', `git add -A && git diff --cached --binary --no-renames --no-ext-diff --no-textconv --no-color ${base}`], { delai: 3 * MINUTE, max: MAX_PATCH })
  await docker(['rm', '-f', nom])
  if (r.trop) return { patch: '', trop: true }
  if (r.code !== 0) throw new Error(`relevé : ${r.erreurs.slice(-300)}`)
  return { patch: r.sortie, trop: false }
}

/** Refait les vérifications sans croire l'IA sur parole. @param {string} id @param {string} nom @param {string} appli @param {{ chemin: string }[]} fichiers @param {Record<string, string>} env */
async function verifier(id, nom, appli, fichiers, env) {
  const essais = /** @type {[string, string][]} */ ([
    ['Tests', `cd apps/${appli} && npm test --if-present`],
    ['Compilation', `cd apps/${appli} && npm run build --if-present`],
    ...(fichiers.some((f) => f.chemin.startsWith('supabase/')) ? [['Base d’essai', 'supabase/tests/lancer.sh']] : []),
  ])
  let texte = ''
  let ok = true
  for (const [quoi, commande] of essais) {
    let queue = ''
    const r = await docker([...cage(id, nom, `${nom}-agent`, env), 'sh', '-c', `(${commande}) 2>&1`], { delai: 10 * MINUTE, surLigne: (l) => { queue = `${queue}${l}\n`.slice(-3000) } })
    await docker(['rm', '-f', `${nom}-agent`])
    texte += `${quoi} : ${r.code === 0 ? 'bon' : `en échec\n${queue}`}\n`
    if (r.code !== 0) ok = false
  }
  return { ok, texte: texte.replace(/\u001b\[[0-9;]*m/g, '').replaceAll('\0', '').trim() }
}
