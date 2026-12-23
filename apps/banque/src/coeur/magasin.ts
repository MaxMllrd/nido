import type { SupabaseClient } from '@supabase/supabase-js'
import type { Bloc, Coffre } from './types'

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
export interface Magasin {
  lireCoffre(): Promise<Coffre | null>
  creerCoffre(c: Coffre): Promise<void>
  /** Remplace les enveloppes ; `c.revision` est la révision lue. Lève Conflit si elle n'est plus la bonne. */
  changerCoffre(c: Coffre): Promise<void>
  /** Efface le coffre et tous ses blocs. */
  effacerTout(): Promise<void>
  lireBlocs(): Promise<Bloc[]>
  ajouterBloc(b: Bloc): Promise<void>
  /** Écrit la révision `b.revision` à la place de la précédente. Lève Conflit si quelqu'un l'a fait avant. */
  remplacerBloc(b: Bloc): Promise<void>
  supprimerBlocs(ids: string[]): Promise<void>
}

const PAGE = 500

export function magasinSupabase(client: SupabaseClient, utilisateur: string): Magasin {
  const verifier = (error: { message: string } | null) => {
    if (error) throw new Error(error.message)
  }
  return {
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
    async lireBlocs() {
      const blocs: Bloc[] = []
      for (let debut = 0; ; debut += PAGE) {
        const { data, error } = await client
          .from('banque_blocs').select('id, revision, donnees').eq('user_id', utilisateur)
          .order('id').range(debut, debut + PAGE - 1)
        verifier(error)
        blocs.push(...((data ?? []) as Bloc[]))
        if ((data?.length ?? 0) < PAGE) return blocs
      }
    },
    async ajouterBloc(b) {
      const { error } = await client.from('banque_blocs').insert({ ...b, user_id: utilisateur })
      verifier(error)
    },
    async remplacerBloc(b) {
      const { data, error } = await client
        .from('banque_blocs').update({ donnees: b.donnees, revision: b.revision })
        .eq('id', b.id).eq('revision', b.revision - 1).select('id')
      verifier(error)
      if (!data?.length) throw new Conflit()
    },
    async supprimerBlocs(ids) {
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await client.from('banque_blocs').delete().in('id', ids.slice(i, i + 100))
        verifier(error)
      }
    },
  }
}
