/** Docker, sans jamais passer par un shell de la tour. Et ce que vaut une cage : la même recette pour toutes. */
import { spawn } from 'node:child_process'

/**
 * @param {string[]} args
 * @param {{ entree?: string, surLigne?: (l: string) => void, delai?: number, max?: number, signal?: AbortSignal }} [o]  max : octets gardés de la sortie
 * @returns {Promise<{ code: number | null, sortie: string, erreurs: string, trop: boolean }>}
 */
export function docker(args, { entree, surLigne, delai = 60_000, max = 1_000_000, signal } = {}) {
  return new Promise((rendre) => {
    const p = spawn('docker', args, { stdio: ['pipe', 'pipe', 'pipe'], signal, timeout: delai })
    let sortie = ''
    let erreurs = ''
    let reste = ''
    let trop = false
    p.stdout.setEncoding('utf8').on('data', (/** @type {string} */ m) => {
      if (surLigne) {
        const lignes = (reste + m).split('\n')
        reste = /** @type {string} */ (lignes.pop()).slice(-5_000_000)
        lignes.forEach(surLigne)
      } else if (sortie.length + m.length > max) trop = true
      else sortie += m
    })
    p.stderr.setEncoding('utf8').on('data', (/** @type {string} */ m) => { erreurs = (erreurs + m).slice(-4000) })
    p.on('error', (e) => { erreurs += e.message })
    p.stdin.on('error', () => {})
    p.stdin.end(entree ?? '')
    p.on('close', (code) => { if (reste && surLigne) surLigne(reste); rendre({ code, sortie, erreurs, trop }) })
  })
}

/** Comme docker(), mais un échec est une erreur. @param {string[]} args @param {Parameters<typeof docker>[1]} [o] */
export async function reussir(args, o) {
  const r = await docker(args, o)
  if (r.code !== 0) throw new Error(`docker ${args[0]} : ${(r.erreurs || r.sortie).trim().slice(-500)}`)
  return r.sortie
}

export const ETIQUETTE = 'nido.ia=cage'
const IMAGES = { cage: 'nido-ia-cage', discussion: 'nido-ia-discussion', portier: 'nido-ia-portier', facteur: 'nido-ia-facteur', base: 'postgres:17-alpine', opencode: 'nido-ia-opencode' }

/** Aucun privilège, disque en lecture seule, pas d'escalade possible, mémoire et processeur comptés. @param {{ memoire: string, cpus: string, processus: number }} l @param {string} [etiquette] */
const durcir = (l, etiquette = ETIQUETTE) => ['--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--memory', l.memoire, '--memory-swap', l.memoire,
  '--cpus', l.cpus, '--pids-limit', String(l.processus), '--ulimit', 'core=0', '--log-opt', 'max-size=5m', '--log-opt', 'max-file=2', '--label', etiquette]
/** Un compte qui n'existe pas sur la tour. */
const PERSONNE = '64001:64001'
const env = (/** @type {Record<string, string>} */ e) => Object.entries(e).flatMap(([k, v]) => ['-e', `${k}=${v}`])

/** Où sont les chantiers : un disque à taille fixe (voir l'installateur). « --mount » refuse de démarrer s'il n'est pas monté. */
const DISQUE = process.env.NIDO_DISQUE ?? '/var/lib/nido-ia/disque'
const monter = (/** @type {string} */ de, /** @type {string} */ vers) => ['--mount', `type=bind,source=${DISQUE}/${de},target=${vers}`]

/** La cage qui code : ses outils, sa copie du dépôt, et comme seuls voisins le portier et la base d'essai. @param {string} id @param {string} reseau @param {string} nom @param {Record<string, string>} e */
export const cage = (id, reseau, nom, e = {}) => ['run', '--rm', '-i', '--init', '--name', nom, ...durcir({ memoire: '3g', cpus: '3', processus: 512 }), '--user', PERSONNE,
  '--network', reseau, '--tmpfs', '/tmp:mode=1777,size=512m,nosuid,nodev', ...monter(`chantiers/${id}`, '/travail'), '-w', '/travail/nido', ...env({ HOME: '/travail/maison', CI: '1', ...e }), IMAGES.cage]

/** OpenCode pour discuter : ni terminal, ni disque, ni outil. @param {string} reseau @param {string} nom @param {Record<string, string>} e */
export const discussion = (reseau, nom, e) => ['run', '-d', '--rm', '--init', '--name', nom, ...durcir({ memoire: '1g', cpus: '2', processus: 128 }), '--user', PERSONNE,
  '--network', reseau, '--tmpfs', '/tmp:mode=1777,size=256m,noexec,nosuid,nodev', ...env(e), IMAGES.discussion]

/** Le seul qui sort, et vers deux adresses. @param {string} nom @param {Record<string, string>} e */
export const portier = (nom, e) => ['create', '--rm', '--init', '--name', nom, ...durcir({ memoire: '128m', cpus: '0.5', processus: 64 }), '--user', '64002:64002',
  '--network', 'nido-ia-sortie', ...env(e), IMAGES.portier]

/** PostgreSQL vide, en mémoire : les migrations du dépôt et leurs fausses données s'y rejouent. Jamais la vraie base. @param {string} reseau @param {string} nom */
export const baseEssai = (reseau, nom) => ['run', '-d', '--rm', '--name', nom, ...durcir({ memoire: '512m', cpus: '1', processus: 128 }), '--user', '70:70', '--network', reseau, '--network-alias', 'base',
  '--tmpfs', '/var/lib/postgresql/data:size=256m,uid=70,gid=70,mode=0700', '--tmpfs', '/run/postgresql:uid=70,gid=70', '--tmpfs', '/tmp', ...env({ POSTGRES_PASSWORD: 'essai' }), IMAGES.base]

/** Le facteur : parle à GitHub, ne lance jamais rien de ce que l'IA a écrit. @param {string} geste @param {boolean} reseau @param {boolean} chantiers */
export const facteur = (geste, reseau, chantiers) => ['run', '--rm', '-i', '--init', ...durcir({ memoire: '2g', cpus: '2', processus: 256 }), '--user', PERSONNE, '--network', reseau ? 'nido-ia-sortie' : 'none',
  '--tmpfs', '/tmp:mode=1777,size=512m', ...monter('depot', '/depot'), ...(chantiers ? monter('chantiers', '/chantiers') : []),
  ...env({ HOME: '/tmp', ...(process.env.NIDO_DEPOT && { NIDO_DEPOT: process.env.NIDO_DEPOT, NIDO_GITHUB: process.env.NIDO_GITHUB ?? '' }) }), IMAGES.facteur, geste]

export const COPIE = 'nido-opencode-copie'
/** Les gestes sur la copie du vrai OpenCode (copie.sh) : ni réseau, ni clé, et le dépôt pris sur GitHub en lecture seule. @param {string} script @param {string[]} args @param {Record<string, string>} e */
export const copie = (script, args, e = {}) => ['run', '--rm', '-i', '--init', '--name', COPIE, ...durcir({ memoire: '1g', cpus: '1', processus: 128 }), '--user', PERSONNE, '--network', 'none',
  '--tmpfs', '/tmp:mode=1777,size=256m,nosuid,nodev', ...monter('opencode', '/travail'), '--mount', `type=bind,source=${DISQUE}/depot,target=/depot,readonly`,
  ...env({ HOME: '/tmp', ...e }), IMAGES.cage, 'bash', '-c', script, 'copie', ...args]

/** Un réseau sans issue, où même la tour n'a pas d'adresse. @param {string} nom */
export const creerReseau = (nom, etiquette = ETIQUETTE) => reussir(['network', 'create', '--internal', '-o', 'com.docker.network.bridge.gateway_mode_ipv4=isolated', '--label', etiquette, nom])

/** Ouvre un réseau fermé avec son portier. @param {string} nom @param {Record<string, string>} e */
export async function ouvrirCellule(nom, e) {
  await fermerCellule(nom)
  await creerReseau(nom)
  await reussir(portier(`${nom}-portier`, e))
  await reussir(['network', 'connect', '--alias', 'portier', nom, `${nom}-portier`])
  await reussir(['start', `${nom}-portier`])
}

/** @param {string} nom */
export async function fermerCellule(nom) {
  const ids = (await docker(['ps', '-aq', '--filter', `name=^${nom}`, '--filter', `label=${ETIQUETTE}`])).sortie.split('\n').filter(Boolean)
  if (ids.length) await docker(['rm', '-f', ...ids])
  if (process.env.HOSTNAME) await docker(['network', 'disconnect', '-f', nom, process.env.HOSTNAME])
  await docker(['network', 'rm', nom])
}

/** Coupe toutes les cages : au démarrage (restes d'une coupure de courant) et à l'arrêt. */
export async function toutFermer() {
  const ids = (await docker(['ps', '-aq', '--filter', `label=${ETIQUETTE}`])).sortie.split('\n').filter(Boolean)
  if (ids.length) await docker(['rm', '-f', ...ids])
  await docker(['network', 'prune', '-f', '--filter', `label=${ETIQUETTE}`])
}

/** Le vrai OpenCode, celui du PC et du téléphone. Lui reste allumé, donc pas la même étiquette que les cages d'un moment. */
export const OUVERT = 'nido.ia=opencode'

/**
 * Le vrai OpenCode : un terminal, ses projets sur l'espace à taille fixe, et Internet par la porte seulement.
 * @param {string} nom @param {string} dossier  dans l'espace de code @param {string[]} [commande]  pour les essais d'évasion
 */
export const opencode = (nom, dossier, commande) => ['run', ...(commande ? ['--rm'] : ['-d', '--restart', 'unless-stopped']), '--init', '--name', commande ? `${nom}-agent` : nom,
  ...durcir({ memoire: '2500m', cpus: '3', processus: 512 }, commande ? ETIQUETTE : OUVERT), '--user', PERSONNE, '--network', nom,
  '--tmpfs', '/tmp:mode=1777,size=512m,nosuid,nodev', ...monter(dossier, '/travail'), '-w', '/travail/projets',
  ...env({ HOME: '/travail/maison', HTTPS_PROXY: 'http://porte:4000', https_proxy: 'http://porte:4000', NODE_USE_ENV_PROXY: '1', NO_PROXY: 'porte,localhost,127.0.0.1', no_proxy: 'porte,localhost,127.0.0.1' }),
  IMAGES.opencode, ...(commande ?? [])]

/** Ouvre le réseau fermé d'OpenCode avec sa porte. @param {string} nom @param {Record<string, string>} e @param {string} [etiquette] */
export async function ouvrirPorte(nom, e, etiquette = OUVERT) {
  await creerReseau(nom, etiquette)
  await reussir(['create', ...(etiquette === OUVERT ? ['--restart', 'unless-stopped'] : []), '--init', '--name', `${nom}-porte`, ...durcir({ memoire: '192m', cpus: '1', processus: 64 }, etiquette),
    '--user', '64002:64002', '--network', 'nido-ia-sortie', ...env(e), '--entrypoint', 'node', IMAGES.portier, '/nido/tour/porte.js'])
  await reussir(['network', 'connect', '--alias', 'porte', nom, `${nom}-porte`])
  await reussir(['start', `${nom}-porte`])
}
