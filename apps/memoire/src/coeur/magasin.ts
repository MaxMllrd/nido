import type { SupabaseClient } from '@supabase/supabase-js'
import type { Bloc, Coffre, Enveloppe } from './types'

/** Quelqu'un a écrit la même chose avant nous depuis la dernière lecture. */
export class Conflit extends Error {
  constructor() {
    super('Ta mémoire a changé sur un autre appareil. Réessaie.')
  }
}

/** Le serveur ne répond pas : pas de réseau, ou serveur de la maison éteint. Rien n'est perdu, on réessaiera. */
export class HorsLigne extends Error {
  constructor() {
    super('Le serveur ne répond pas. Vérifie ta connexion, puis réessaie.')
  }
}

/**
 * Où sont rangées les données chiffrées. Tout passe par ici : changer de serveur (Supabase, ou la tour de la maison)
 * ne touche rien d'autre.
 */
export interface MagasinBlocs {
  // Pas de suppression : effacer une note vide son bloc (genre « vide »).
  /** La révision de chaque bloc, sans son contenu : dit ce qui a changé sans tout relire. */
  lireIndex(): Promise<Map<string, number>>
  lireBlocs(ids: string[]): Promise<Bloc[]>
  /** Lève Conflit si l'identifiant existe déjà. */
  ajouterBloc(b: Bloc): Promise<void>
  /** Écrit la révision `b.revision` à la place de la précédente. Lève Conflit si quelqu'un l'a fait avant. */
  remplacerBloc(b: Bloc): Promise<void>
  fichiers: MagasinFichiers
}

/** Le contenu des documents, par morceaux chiffrés. Il ne vient sur l'appareil que quand on l'ouvre. */
export interface MagasinFichiers {
  ajouter(id: string, numero: number, donnees: string): Promise<void>
  /** null si le serveur ne l'a pas. */
  lire(id: string, numero: number): Promise<string | null>
  effacer(id: string): Promise<void>
  /** Recopie ici, sous un nouvel identifiant, un document qu'on a le droit de lire. */
  copier(de: string, vers: string): Promise<void>
}

export interface Magasin extends MagasinBlocs {
  lireCoffre(): Promise<Coffre | null>
  creerCoffre(c: Coffre): Promise<void>
  /** Remplace les enveloppes ; `c.revision` est la révision lue. Lève Conflit si elle n'est plus la bonne. */
  changerCoffre(c: Coffre): Promise<void>
  /** Efface la base personnelle et tous ses blocs. */
  effacerTout(): Promise<void>
  communs: Communs
  /** La preuve d'identité du moment, que l'IA de la personne vérifie elle aussi. */
  jeton(): Promise<string>
  /** Redemande la double authentification : le jeton suivant prouve que la personne vient de taper son code. */
  confirmer(code: string): Promise<void>
}

/** Bases communes : le serveur vérifie qui en est membre, et ne voit jamais leur clé. */
export interface Communs {
  ouvrir(id: string): MagasinBlocs
  creer(id: string): Promise<void>
  /** Nombre de membres ; 0 si on n'en fait pas (ou plus) partie. */
  personnes(id: string): Promise<number>
  /** Rend l'heure d'expiration. */
  inviter(id: string, empreinte: string, enveloppe: Enveloppe): Promise<string>
  annuler(id: string): Promise<void>
  invitation(preuve: string): Promise<{ commun: string; enveloppe: Enveloppe } | null>
  rejoindre(preuve: string): Promise<void>
  quitter(id: string): Promise<void>
}

const PAGE = 1000
const PAR_LOT = 50 // la liste des identifiants voyage dans l'adresse de la requête

type Reponse = { error: { message: string; code?: string } | null; status: number }

/** Sans réponse (status 0) ou avec une erreur de passerelle, le serveur est injoignable : ce n'est pas un refus. */
function verifier({ error, status }: Reponse) {
  if (!error) return
  if (status === 0 || (status >= 502 && status <= 504)) throw new HorsLigne()
  throw new Error(error.message)
}

function blocsSupabase(client: SupabaseClient, table: string, colonne: string, proprietaire: string): MagasinBlocs {
  return {
    async lireIndex() {
      const index = new Map<string, number>()
      // On avance par identifiant, pas par rang : un ajout ou un retrait pendant la lecture ne fait rien sauter.
      for (let apres: string | null = null; ;) {
        let q = client.from(table).select('id, revision').eq(colonne, proprietaire).order('id').limit(PAGE)
        if (apres) q = q.gt('id', apres)
        const r = await q
        verifier(r)
        const lignes = (r.data ?? []) as { id: string; revision: number }[]
        for (const l of lignes) index.set(l.id, l.revision)
        if (!lignes.length) return index
        apres = lignes[lignes.length - 1].id
      }
    },
    async lireBlocs(ids) {
      const blocs: Bloc[] = []
      for (let i = 0; i < ids.length; i += PAR_LOT) {
        const r = await client.from(table).select('id, revision, donnees').in('id', ids.slice(i, i + PAR_LOT))
        verifier(r)
        blocs.push(...((r.data ?? []) as Bloc[]))
      }
      return blocs
    },
    async ajouterBloc(b) {
      const r = await client.from(table).insert({ ...b, [colonne]: proprietaire })
      if (r.error?.code === '23505') throw new Conflit()
      verifier(r)
    },
    async remplacerBloc(b) {
      const r = await client
        .from(table).update({ donnees: b.donnees, revision: b.revision })
        .eq('id', b.id).eq('revision', b.revision - 1).select('id')
      verifier(r)
      if (!r.data?.length) throw new Conflit()
    },
    fichiers: {
      async ajouter(id, numero, donnees) {
        // Déjà là = la réponse d'un premier envoi s'était perdue.
        const r = await client.from('memoire_fichiers').upsert({ id, numero, donnees, [colonne]: proprietaire }, { onConflict: 'id,numero', ignoreDuplicates: true })
        verifier(r)
      },
      async lire(id, numero) {
        const r = await client.from('memoire_fichiers').select('donnees').eq('id', id).eq('numero', numero).maybeSingle()
        verifier(r)
        return (r.data as { donnees: string } | null)?.donnees ?? null
      },
      async effacer(id) {
        verifier(await client.from('memoire_fichiers').delete().eq('id', id))
      },
      async copier(de, vers) {
        verifier(await client.rpc('memoire_fichier_copier', { p_de: de, p_vers: vers, p_commun: colonne === 'commun_id' ? proprietaire : null }))
      },
    },
  }
}

/**
 * `acces` vérifie que la connexion est valable et lève une erreur sinon. Il passe avant la lecture du coffre, qui ouvre
 * toute synchronisation : sans lui, une connexion expirée ressemblerait à une base disparue (le serveur ne montre rien).
 */
export function magasinSupabase(client: SupabaseClient, utilisateur: string, acces: () => Promise<void> = async () => {}, identite: Pick<Magasin, 'jeton' | 'confirmer'> = { jeton: async () => '', confirmer: async () => {} }): Magasin {
  const appeler = async <T = void>(fonction: string, args: Record<string, string | Enveloppe>): Promise<T> => {
    const r = await client.rpc(fonction, args)
    verifier(r)
    return r.data as T
  }
  return {
    ...blocsSupabase(client, 'memoire_blocs', 'user_id', utilisateur),
    ...identite,
    async lireCoffre() {
      await acces()
      const r = await client.from('memoire_coffres').select('sel_prf, enveloppes, revision').eq('user_id', utilisateur).maybeSingle()
      verifier(r)
      return r.data ? { selPrf: r.data.sel_prf, enveloppes: r.data.enveloppes, revision: r.data.revision } : null
    },
    async creerCoffre(c) {
      const r = await client
        .from('memoire_coffres').insert({ user_id: utilisateur, sel_prf: c.selPrf, enveloppes: c.enveloppes, revision: 1 })
      if (r.error?.code === '23505') throw new Conflit()
      // Serveur de la maison : il n'accepte que les comptes qu'on lui a désignés.
      if (r.error?.code === '23503') throw new Error(`Ton compte n’est pas encore autorisé sur ce serveur. Sur la tour, lance : ./memoire.sh autoriser ${utilisateur}`)
      verifier(r)
    },
    async changerCoffre(c) {
      const r = await client
        .from('memoire_coffres').update({ enveloppes: c.enveloppes, revision: c.revision + 1 })
        .eq('user_id', utilisateur).eq('revision', c.revision).select('revision')
      verifier(r)
      if (!r.data?.length) throw new Conflit()
    },
    async effacerTout() {
      const r = await client.from('memoire_coffres').delete().eq('user_id', utilisateur).select('user_id')
      verifier(r)
      if (!r.data?.length) throw new Error("Rien n'a été effacé. Reconnecte-toi puis réessaie.")
    },
    communs: {
      ouvrir: (id) => blocsSupabase(client, 'memoire_communs_blocs', 'commun_id', id),
      creer: (id) => appeler('memoire_commun_creer', { p_commun: id }),
      async personnes(id) {
        const r = await client.from('memoire_communs_membres').select('user_id').eq('commun_id', id)
        verifier(r)
        return r.data?.length ?? 0
      },
      inviter: (id, empreinte, enveloppe) => appeler<string>('memoire_commun_inviter', { p_commun: id, p_empreinte: empreinte, p_enveloppe: enveloppe }),
      annuler: (id) => appeler('memoire_commun_annuler', { p_commun: id }),
      async invitation(preuve) {
        const [r] = await appeler<{ commun_id: string; enveloppe: Enveloppe }[]>('memoire_commun_invitation', { p_preuve: preuve })
        return r ? { commun: r.commun_id, enveloppe: r.enveloppe } : null
      },
      rejoindre: (preuve) => appeler('memoire_commun_rejoindre', { p_preuve: preuve }),
      quitter: (id) => appeler('memoire_commun_quitter', { p_commun: id }),
    },
  }
}
