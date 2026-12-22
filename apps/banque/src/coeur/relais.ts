import type { SupabaseClient } from '@supabase/supabase-js'

/** Une erreur renvoyée par le relais : `code` dit quoi faire, le message est affichable. */
export class ErreurRelais extends Error {
  code: string
  secrets?: { appli: string; cle: string }
  constructor(code: string, message: string, secrets?: { appli: string; cle: string }) {
    super(message)
    this.code = code
    this.secrets = secrets
  }
}

export type BanqueProposee = { nom: string; duree: number; essai: boolean }
export type CompteBanque = { uid: string | null; cle: string; nom: string; fin: string; devise: string }
export type OperationBanque = { date: string; montant: number; libelle: string; detail?: string; virement?: boolean }

/** Ce que le relais sait faire (voir supabase/functions/banque-relais). Lecture seule. */
export interface Relais {
  banques(): Promise<BanqueProposee[]>
  autoriser(banque: string, duree: number, etat: string): Promise<string>
  ouvrir(code: string): Promise<{ session: string; jusqua: string; comptes: CompteBanque[] }>
  /** Sans `depuis` : tout l'historique que la banque accepte de donner. */
  operations(compte: string, depuis?: string, suite?: string): Promise<{ operations: OperationBanque[]; ignorees: number; suite: string | null }>
  fermer(session: string): Promise<void>
}

export function relaisSupabase(client: SupabaseClient): Relais {
  const appeler = async <T>(action: string, corps: Record<string, unknown> = {}): Promise<T> => {
    const { data, error } = await client.functions.invoke('banque-relais', { body: { action, ...corps } })
    if (!error) return data as T
    const r = error.context instanceof Response ? await error.context.json().catch(() => null) : null
    throw new ErreurRelais(r?.code ?? 'reseau', r?.message ?? 'La connexion aux banques ne répond pas. Vérifie ton réseau et réessaie.', r?.secrets)
  }
  return {
    banques: async () => (await appeler<{ banques: BanqueProposee[] }>('banques')).banques,
    autoriser: async (banque, duree, etat) => (await appeler<{ url: string }>('autoriser', { banque, duree, etat })).url,
    ouvrir: (code) => appeler('ouvrir', { code }),
    operations: (compte, depuis, suite) => appeler('operations', { compte, depuis, suite }),
    fermer: async (session) => void (await appeler('fermer', { session })),
  }
}
