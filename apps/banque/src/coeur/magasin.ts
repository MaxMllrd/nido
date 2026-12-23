import type { SupabaseClient } from '@supabase/supabase-js'
import type { Bloc, Coffre, Enveloppe } from './types'

/** Le bloc ou le coffre a changé sur un autre appareil depuis la dernière lecture. */
export class Conflit extends Error {
  constructor() {
    super('Tes données ont changé sur un autre appareil. Réessaie.')
  }
}

/**
 * Où sont rangées les données chiffrées. Tout le module passe par ici : pour l'intégrer dans une autre appli,
 * il suffit de fournir un Magasin (voir README).
 */
export interface Magasin extends MagasinBlocs {
  lireCoffre(): Promise<Coffre | null>
  creerCoffre(c: Coffre): Promise<void>
  /** Remplace les enveloppes ; `c.revision` est la révision lue. Lève Conflit si elle n'est plus la bonne. */
  changerCoffre(c: Coffre): Promise<void>
  /** Efface le coffre et tous ses blocs. */
  effacerTout(): Promise<void>
  /** Coffres communs, si l'appli les propose. */
  communs?: Communs
}

export interface MagasinBlocs {
  lireBlocs(): Promise<Bloc[]>
  ajouterBloc(b: Bloc): Promise<void>
  /** Écrit la révision `b.revision` à la place de la précédente. Lève Conflit si quelqu'un l'a fait avant. */
  remplacerBloc(b: Bloc): Promise<void>
  supprimerBlocs(ids: string[]): Promise<void>
}

/** Coffres communs : le serveur vérifie qui en est membre, et ne voit jamais leur clé. */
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

const PAGE = 500

const verifier = (error: { message: string } | null) => {
  if (error) throw new Error(error.message)
}

/** Les blocs d'un coffre, personnel ou commun : même forme, table et propriétaire différents. */
function blocsSupabase(client: SupabaseClient, table: string, colonne: string, proprietaire: string): MagasinBlocs {
  return {
    async lireBlocs() {
      const blocs: Bloc[] = []
      for (let debut = 0; ; debut += PAGE) {
        const { data, error } = await client
          .from(table).select('id, revision, donnees').eq(colonne, proprietaire)
          .order('id').range(debut, debut + PAGE - 1)
        verifier(error)
        blocs.push(...((data ?? []) as Bloc[]))
        if ((data?.length ?? 0) < PAGE) return blocs
      }
    },
    async ajouterBloc(b) {
      const { error } = await client.from(table).insert({ ...b, [colonne]: proprietaire })
      verifier(error)
    },
    async remplacerBloc(b) {
      const { data, error } = await client
        .from(table).update({ donnees: b.donnees, revision: b.revision })
        .eq('id', b.id).eq('revision', b.revision - 1).select('id')
      verifier(error)
      if (!data?.length) throw new Conflit()
    },
    async supprimerBlocs(ids) {
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await client.from(table).delete().in('id', ids.slice(i, i + 100))
        verifier(error)
      }
    },
  }
}

export function magasinSupabase(client: SupabaseClient, utilisateur: string): Magasin {
  const appeler = async <T = void>(fonction: string, args: Record<string, string | Enveloppe>): Promise<T> => {
    const { data, error } = await client.rpc(fonction, args)
    verifier(error)
    return data as T
  }
  return {
    ...blocsSupabase(client, 'banque_blocs', 'user_id', utilisateur),
    async lireCoffre() {
      const { data, error } = await client
        .from('banque_coffres').select('sel_prf, enveloppes, revision').eq('user_id', utilisateur).maybeSingle()
      verifier(error)
      return data ? { selPrf: data.sel_prf, enveloppes: data.enveloppes, revision: data.revision } : null
    },
    async creerCoffre(c) {
      const { error } = await client
        .from('banque_coffres').insert({ user_id: utilisateur, sel_prf: c.selPrf, enveloppes: c.enveloppes, revision: 1 })
      if (error?.code === '23505') throw new Conflit()
      verifier(error)
    },
    async changerCoffre(c) {
      const { data, error } = await client
        .from('banque_coffres').update({ enveloppes: c.enveloppes, revision: c.revision + 1 })
        .eq('user_id', utilisateur).eq('revision', c.revision).select('revision')
      verifier(error)
      if (!data?.length) throw new Conflit()
    },
    async effacerTout() {
      const { data, error } = await client.from('banque_coffres').delete().eq('user_id', utilisateur).select('user_id')
      verifier(error)
      if (!data?.length) throw new Error("Rien n'a été effacé. Reconnecte-toi puis réessaie.")
    },
    communs: {
      ouvrir: (id) => blocsSupabase(client, 'banque_communs_blocs', 'commun_id', id),
      creer: (id) => appeler('banque_commun_creer', { p_commun: id }),
      async personnes(id) {
        const { count, error } = await client.from('banque_communs_membres').select('user_id', { count: 'exact', head: true }).eq('commun_id', id)
        verifier(error)
        return count ?? 0
      },
      inviter: (id, empreinte, enveloppe) => appeler<string>('banque_commun_inviter', { p_commun: id, p_empreinte: empreinte, p_enveloppe: enveloppe }),
      annuler: (id) => appeler('banque_commun_annuler', { p_commun: id }),
      async invitation(preuve) {
        const [r] = await appeler<{ commun_id: string; enveloppe: Enveloppe }[]>('banque_commun_invitation', { p_preuve: preuve })
        return r ? { commun: r.commun_id, enveloppe: r.enveloppe } : null
      },
      rejoindre: (preuve) => appeler('banque_commun_rejoindre', { p_preuve: preuve }),
      quitter: (id) => appeler('banque_commun_quitter', { p_commun: id }),
    },
  }
}
