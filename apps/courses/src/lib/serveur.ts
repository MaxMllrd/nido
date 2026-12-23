/**
 * Le serveur a raison : ce qui est affiché est relu dans Supabase, régulièrement et après chaque écriture.
 *
 * Fichier commun : la référence est apps/_modele/src/lib/serveur.ts, les applis en gardent une copie identique
 * (portail, Parley, Loisirs…). Pour le changer, modifier la référence puis recopier (voir docs/serveur-verite.md).
 *
 * Une « surveillance » relit les données :
 *  1. au démarrage ;
 *  2. en direct quand une table écoutée change (temps réel Supabase, si la table est publiée) ;
 *  3. au retour sur l'appli (onglet de nouveau visible, fenêtre au premier plan, réseau revenu) ;
 *  4. de temps en temps tant que l'appli est visible (jamais en arrière-plan : limites gratuites) ;
 *  5. après une écriture, grâce à `apresEcriture` (aussi dans les autres onglets du même appareil).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'

export type Ecoute = { table: string; schema?: string; filtre?: string }

export type OptionsSurveillance = {
  /** Client Supabase, nécessaire seulement pour le temps réel. */
  client?: SupabaseClient<any, any, any> // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Tables à écouter en direct (elles doivent être dans la publication supabase_realtime). */
  ecoutes?: Ecoute[]
  /** Noms de données relues quand `signaler(nom)` ou `apresEcriture(…, nom)` est appelé, ici ou dans un autre onglet. */
  sujets?: string[]
  /** Relecture périodique en ms, seulement appli visible. Défaut : 10 min avec temps réel, 3 min sans. 0 = jamais. */
  periode?: number
  /** Délai minimal entre deux relectures déclenchées par un retour sur l'appli. Défaut : 15 s. */
  ecartRetour?: number
}

export type Surveillance = {
  /** Relit maintenant ; la promesse se termine quand une lecture commencée après l'appel est finie. */
  recharger(): Promise<void>
  arreter(): void
}

export const PERIODE_SANS_DIRECT = 3 * 60_000
export const PERIODE_AVEC_DIRECT = 10 * 60_000
export const ECART_RETOUR = 15_000

/* ---------- Signaux « cette donnée a changé » ---------- */

const abonnes = new Map<string, Set<() => void>>()
const diffusion: BroadcastChannel | null =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('nido-serveur') : null
diffusion?.addEventListener('message', (e: MessageEvent) => {
  if (typeof e.data === 'string') abonnes.get(e.data)?.forEach((f) => f())
})

/** Prévient toutes les surveillances du sujet (dans cet onglet et les autres) qu'il faut relire. */
export function signaler(...sujets: string[]): void {
  for (const s of sujets) {
    abonnes.get(s)?.forEach((f) => f())
    diffusion?.postMessage(s)
  }
}

/**
 * Lance une écriture, puis force la relecture des sujets donnés, même si l'écriture échoue :
 * l'écran montre alors la vraie valeur du serveur et pas celle qu'on a cru enregistrer.
 */
export async function apresEcriture<T>(ecriture: PromiseLike<T> | (() => PromiseLike<T>), ...sujets: string[]): Promise<T> {
  try {
    return await (typeof ecriture === 'function' ? ecriture() : ecriture)
  } finally {
    signaler(...sujets)
  }
}

/* ---------- Surveillance ---------- */

let numero = 0

export function surveiller(charger: () => unknown, o: OptionsSurveillance = {}): Surveillance {
  let actif = true
  let enCours: Promise<void> | null = null
  let encore = false
  let derniere = 0
  let rebond: ReturnType<typeof setTimeout> | undefined

  const recharger = (): Promise<void> => {
    if (!actif) return Promise.resolve()
    if (enCours) {
      // Une lecture tourne déjà : on en refait une juste après, pour ne rien rater.
      encore = true
      return enCours
    }
    enCours = (async () => {
      try {
        do {
          encore = false
          derniere = Date.now()
          try {
            await charger()
          } catch (e) {
            console.warn('[nido] relecture du serveur impossible', e)
          }
        } while (encore && actif)
      } finally {
        enCours = null
      }
    })()
    return enCours
  }
  const bientot = () => {
    clearTimeout(rebond)
    rebond = setTimeout(() => void recharger(), 400)
  }

  const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible'
  const ecartRetour = o.ecartRetour ?? ECART_RETOUR
  const auRetour = () => {
    if (visible() && Date.now() - derniere > ecartRetour) void recharger()
  }
  const nettoyages: (() => void)[] = []
  if (typeof window !== 'undefined') {
    document.addEventListener('visibilitychange', auRetour)
    window.addEventListener('focus', auRetour)
    window.addEventListener('online', auRetour)
    nettoyages.push(() => {
      document.removeEventListener('visibilitychange', auRetour)
      window.removeEventListener('focus', auRetour)
      window.removeEventListener('online', auRetour)
    })
  }

  // Temps réel : une table écoutée a changé → relecture. Après une coupure, on relit (événements perdus).
  let canal: RealtimeChannel | null = null
  if (o.client && o.ecoutes?.length) {
    let coupe = false
    canal = o.client.channel(`nido-serveur-${++numero}`)
    for (const e of o.ecoutes) {
      canal.on(
        'postgres_changes' as never,
        { event: '*', schema: e.schema ?? 'public', table: e.table, ...(e.filtre ? { filter: e.filtre } : {}) } as never,
        bientot as never,
      )
    }
    canal.subscribe((statut: string) => {
      if (statut === 'SUBSCRIBED') {
        if (coupe) bientot()
        coupe = false
      } else coupe = true
    })
  }

  const periode = o.periode ?? (canal ? PERIODE_AVEC_DIRECT : PERIODE_SANS_DIRECT)
  if (periode > 0) {
    const t = setInterval(() => {
      if (visible() && Date.now() - derniere >= periode - 1000) void recharger()
    }, periode)
    nettoyages.push(() => clearInterval(t))
  }

  for (const s of o.sujets ?? []) {
    let set = abonnes.get(s)
    if (!set) abonnes.set(s, (set = new Set()))
    set.add(bientot)
    nettoyages.push(() => set.delete(bientot))
  }

  void recharger()

  return {
    recharger,
    arreter() {
      actif = false
      clearTimeout(rebond)
      nettoyages.forEach((f) => f())
      if (canal) void o.client?.removeChannel(canal)
    },
  }
}

/* ---------- Pour React ---------- */

const VIDE = { cle: null, donnees: undefined, erreur: undefined, pret: false }

export type EtatServeur<T> = {
  /** Dernière valeur lue sur le serveur (undefined avant la première lecture). */
  donnees: T | undefined
  /** Erreur de la dernière lecture, effacée à la lecture suivante réussie. */
  erreur: unknown
  /** true après la première lecture (réussie ou non). */
  pret: boolean
  /** Relit tout de suite et attend le résultat. */
  recharger(): Promise<void>
  /** Change l'affichage tout de suite (affichage optimiste) ; la prochaine relecture le corrigera au besoin. */
  remplacer(f: (d: T | undefined) => T | undefined): void
}

/**
 * Lit des données sur le serveur et les garde alignées (voir `surveiller`).
 * `cle` : quand elle change, on repart de zéro (ex. l'id de l'utilisateur). `null` = ne rien lire.
 */
export function useServeur<T>(cle: string | null, charger: () => Promise<T>, o: OptionsSurveillance = {}): EtatServeur<T> {
  // L'état garde la clé pour laquelle il a été lu : une autre clé = rien de lu encore (pas de reset dans l'effet).
  const [etat, setEtat] = useState<{ cle: string | null; donnees: T | undefined; erreur: unknown; pret: boolean }>(VIDE)
  const chargerRef = useRef(charger)
  useEffect(() => {
    chargerRef.current = charger
  })
  const surv = useRef<Surveillance | null>(null)
  const config = JSON.stringify([o.ecoutes ?? [], o.sujets ?? [], o.periode ?? null, o.ecartRetour ?? null])
  const client = o.client

  useEffect(() => {
    if (cle === null) return
    let vivant = true
    const [ecoutes, sujets, periode, ecartRetour] = JSON.parse(config) as [Ecoute[], string[], number | null, number | null]
    const s = surveiller(
      async () => {
        try {
          const donnees = await chargerRef.current()
          if (vivant) setEtat({ cle, donnees, erreur: undefined, pret: true })
        } catch (erreur) {
          if (vivant) setEtat((e) => ({ ...(e.cle === cle ? e : VIDE), cle, erreur, pret: true }))
          throw erreur
        }
      },
      { client, ecoutes, sujets, periode: periode ?? undefined, ecartRetour: ecartRetour ?? undefined },
    )
    surv.current = s
    return () => {
      vivant = false
      s.arreter()
      if (surv.current === s) surv.current = null
    }
  }, [cle, config, client])

  const recharger = useCallback(() => surv.current?.recharger() ?? Promise.resolve(), [])
  const remplacer = useCallback(
    (f: (d: T | undefined) => T | undefined) =>
      setEtat((e) => (e.cle === cle ? { ...e, donnees: f(e.donnees) } : { ...VIDE, cle, donnees: f(undefined) })),
    [cle],
  )
  const { donnees, erreur, pret } = etat.cle === cle && cle !== null ? etat : VIDE
  return { donnees: donnees as T | undefined, erreur, pret, recharger, remplacer }
}
