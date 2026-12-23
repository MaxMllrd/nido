/**
 * La copie de l'appareil (IndexedDB) : elle permet de lire, chercher et écrire sans serveur. Elle ne contient que du
 * chiffré, exactement comme le serveur : il faut la clé d'accès ou le code de secours pour la lire.
 */
import type { Bloc, Coffre } from './types'

/** Une écriture pas encore acceptée par le serveur. */
export type Attente = {
  id: string
  /** Révision du serveur sur laquelle elle s'appuie ; 0 = le serveur n'a pas encore ce bloc. */
  base: number
  /** Déjà chiffré, à la révision base + 1. */
  bloc: Bloc
  /** Change à chaque écriture : dit si l'attente est toujours celle qu'on a lue. */
  jeton: string
  /** Ne part qu'une fois ce bloc arrivé : on ne vide pas l'original avant que sa copie soit en sûreté. */
  apres?: { espace: string; id: string }
}

export interface Local {
  lireCoffre(): Promise<Coffre | null>
  garderCoffre(c: Coffre): Promise<void>
  /** Copies de ce que le serveur a. */
  blocs(espace: string): Promise<Bloc[]>
  attentes(espace?: string): Promise<Attente[]>
  garder(espace: string, blocs: Bloc[]): Promise<void>
  /**
   * En une seule fois : si l'attente de ce bloc est toujours `jeton` (null = aucune), la remplace (null = la retire) et
   * garde au passage la copie du serveur. Rend false, sans rien changer, si elle a bougé entre-temps.
   */
  poser(espace: string, id: string, jeton: string | null, attente: Attente | null, copie?: Bloc): Promise<boolean>
  oublier(espace: string): Promise<void>
  /** Efface toute la copie de cet appareil. */
  vider(): Promise<void>
}

type Rangee<T> = { cle: string; espace: string; valeur: T }
const cleDe = (espace: string, id: string) => `${espace}/${id}`

const promesse = <T>(r: IDBRequest<T>) => new Promise<T>((ok, non) => {
  r.onsuccess = () => ok(r.result)
  r.onerror = () => non(r.error)
})

function ouvrirBase(nom: string): Promise<IDBDatabase> {
  const demande = indexedDB.open(nom, 1)
  demande.onupgradeneeded = () => {
    demande.result.createObjectStore('coffre')
    for (const t of ['blocs', 'attentes']) demande.result.createObjectStore(t, { keyPath: 'cle' }).createIndex('espace', 'espace')
  }
  return promesse(demande)
}

export async function localIndexedDB(utilisateur: string): Promise<Local> {
  const base = await ouvrirBase(`memoire-${utilisateur}`)
  /** Fait `f` dans une transaction et attend qu'elle soit écrite pour de bon. */
  const dans = <T>(tables: string[], mode: IDBTransactionMode, f: (t: IDBTransaction) => Promise<T> | T) =>
    new Promise<T>((ok, non) => {
      const t = base.transaction(tables, mode)
      let resultat: T
      t.oncomplete = () => ok(resultat)
      t.onerror = t.onabort = () => non(t.error ?? new Error("L'écriture sur cet appareil a échoué. Il manque peut-être de place."))
      Promise.resolve(f(t)).then((r) => { resultat = r }, (e) => { non(e); try { t.abort() } catch { /* déjà finie */ } })
    })
  const toutes = async <T>(table: string, espace?: string) => dans([table], 'readonly', async (t) => {
    const s = t.objectStore(table)
    const l = await promesse((espace === undefined ? s.getAll() : s.index('espace').getAll(espace)) as IDBRequest<Rangee<T>[]>)
    return l.map((x) => x.valeur)
  })
  return {
    lireCoffre: () => dans(['coffre'], 'readonly', async (t) => (await promesse(t.objectStore('coffre').get('c'))) ?? null),
    garderCoffre: (c) => dans(['coffre'], 'readwrite', (t) => void t.objectStore('coffre').put(c, 'c')),
    blocs: (espace) => toutes<Bloc>('blocs', espace),
    attentes: (espace) => toutes<Attente>('attentes', espace),
    garder: (espace, blocs) => dans(['blocs'], 'readwrite', (t) => {
      for (const b of blocs) t.objectStore('blocs').put({ cle: cleDe(espace, b.id), espace, valeur: b } satisfies Rangee<Bloc>)
    }),
    poser: (espace, id, jeton, attente, copie) => dans(['blocs', 'attentes'], 'readwrite', async (t) => {
      const cle = cleDe(espace, id)
      const s = t.objectStore('attentes')
      const la = (await promesse(s.get(cle))) as Rangee<Attente> | undefined
      if ((la?.valeur.jeton ?? null) !== jeton) return false
      if (attente) s.put({ cle, espace, valeur: attente } satisfies Rangee<Attente>)
      else s.delete(cle)
      if (copie) t.objectStore('blocs').put({ cle, espace, valeur: copie } satisfies Rangee<Bloc>)
      return true
    }),
    oublier: (espace) => dans(['blocs', 'attentes'], 'readwrite', async (t) => {
      for (const table of ['blocs', 'attentes']) {
        const s = t.objectStore(table)
        for (const c of await promesse(s.index('espace').getAllKeys(espace))) s.delete(c)
      }
    }),
    vider: () => dans(['coffre', 'blocs', 'attentes'], 'readwrite', (t) => {
      for (const table of ['coffre', 'blocs', 'attentes']) t.objectStore(table).clear()
    }),
  }
}

/** Même chose en mémoire vive, pour les tests et les navigateurs sans stockage (navigation privée). */
export function localMemoire(): Local {
  let coffre: Coffre | null = null
  const tables = { blocs: new Map<string, Rangee<Bloc>>(), attentes: new Map<string, Rangee<Attente>>() }
  const toutes = <T>(m: Map<string, Rangee<T>>, espace?: string) =>
    [...m.values()].filter((x) => espace === undefined || x.espace === espace).map((x) => x.valeur)
  return {
    lireCoffre: async () => coffre,
    garderCoffre: async (c) => void (coffre = c),
    blocs: async (espace) => toutes(tables.blocs, espace),
    attentes: async (espace) => toutes(tables.attentes, espace),
    garder: async (espace, blocs) => blocs.forEach((b) => tables.blocs.set(cleDe(espace, b.id), { cle: cleDe(espace, b.id), espace, valeur: b })),
    async poser(espace, id, jeton, attente, copie) {
      const cle = cleDe(espace, id)
      if ((tables.attentes.get(cle)?.valeur.jeton ?? null) !== jeton) return false
      if (attente) tables.attentes.set(cle, { cle, espace, valeur: attente })
      else tables.attentes.delete(cle)
      if (copie) tables.blocs.set(cle, { cle, espace, valeur: copie })
      return true
    },
    async oublier(espace) {
      for (const m of [tables.blocs, tables.attentes]) for (const [c, x] of m) if (x.espace === espace) m.delete(c)
    },
    async vider() {
      coffre = null
      tables.blocs.clear()
      tables.attentes.clear()
    },
  }
}
