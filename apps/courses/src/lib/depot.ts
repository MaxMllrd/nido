// Une donnée du serveur qu'on modifie sans attendre, même sans réseau (au fond d'un magasin).
//  - chaque geste est une petite opération : affichée tout de suite, gardée dans une file sur l'appareil ;
//  - la file part vers le serveur dès que possible, rejouée sur SA dernière version (rien n'est écrasé) ;
//  - l'affichage = ce que le serveur a dit en dernier + ce qui n'est pas encore parti.
import { useEffect, useMemo, useState } from 'react'
import { signaler, surveiller, type OptionsSurveillance } from './serveur'

export type Source<D> = {
  lire(): Promise<D>
  /** Applique `changer` à la dernière version du serveur, l'écrit, et renvoie la version écrite. */
  ecrire(changer: (d: D) => D, depart: D | null): Promise<D>
}
type Stockage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** Refus du serveur (droits, donnée invalide) : recommencer n'y changera rien, contrairement à une coupure. */
export const refusDefinitif = (e: unknown) => /^(22|23|42501)/.test((e as { code?: string } | null)?.code ?? '')

export class Depot<D, Op> {
  serveur: D | null = null
  file: Op[] = []
  erreur = ''
  /** Dernier contact manqué : on travaille sur l'appareil. */
  horsLigne = false
  private occupe = false
  private ecritures = 0
  private reprise: ReturnType<typeof setTimeout> | undefined
  private ecouteurs = new Set<() => void>()

  constructor(
    private cle: string, private source: Source<D>, private appliquer: (d: D, op: Op) => D, private vide: D,
    private stockage: Stockage = localStorage, private apres: () => void = () => {},
  ) {
    this.serveur = this.charger<D>('cache')
    this.file = this.charger<Op[]>('file') ?? []
  }

  private charger<T>(quoi: string): T | null {
    try { return JSON.parse(this.stockage.getItem(`${this.cle}.${quoi}`) ?? 'null') as T | null } catch { return null }
  }
  private garder() {
    try {
      this.stockage.setItem(`${this.cle}.cache`, JSON.stringify(this.serveur))
      if (this.file.length) this.stockage.setItem(`${this.cle}.file`, JSON.stringify(this.file))
      else this.stockage.removeItem(`${this.cle}.file`)
    } catch { /* stockage plein ou refusé : la liste marche, sans la copie sur l'appareil */ }
  }
  private prevenir() { this.ecouteurs.forEach((f) => f()) }
  ecouter(f: () => void) { this.ecouteurs.add(f); return () => { this.ecouteurs.delete(f) } }

  etat(): D { return this.file.reduce(this.appliquer, this.serveur ?? this.vide) }

  faire(...ops: Op[]) {
    if (!ops.length) return
    this.file = [...this.file, ...ops]
    this.erreur = ''
    this.garder()
    this.prevenir()
    void this.envoyer()
  }

  async relire(): Promise<void> {
    const avant = this.ecritures
    try {
      const d = await this.source.lire()
      this.horsLigne = false
      // Une écriture s'est terminée pendant cette lecture : la réponse est peut-être déjà vieille.
      if (avant === this.ecritures && !this.occupe) this.serveur = d
      this.garder()
    } catch (e) {
      this.horsLigne = true
      console.warn('[courses] lecture impossible', e)
    }
    this.prevenir()
    if (this.file.length) void this.envoyer()
  }

  async envoyer(): Promise<void> {
    if (this.occupe) return
    this.occupe = true
    clearTimeout(this.reprise)
    let ecrit = false
    try {
      while (this.file.length) {
        const lot = this.file
        try {
          const d = await this.source.ecrire((x) => lot.reduce(this.appliquer, x), this.serveur)
          this.ecritures++
          this.serveur = d
          this.file = this.file.slice(lot.length)
          this.horsLigne = false
          ecrit = true
        } catch (e) {
          console.warn('[courses] écriture impossible', e)
          if (!refusDefinitif(e)) {
            this.horsLigne = true
            this.reprise = setTimeout(() => void this.envoyer(), 15_000)
            break
          }
          this.file = this.file.slice(lot.length)
          this.erreur = "Le serveur a refusé cette modification, elle n'a pas été gardée."
        }
        this.garder()
        this.prevenir()
      }
    } finally {
      this.occupe = false
      this.prevenir()
    }
    if (ecrit) this.apres()
  }
}

export type Etat<D, Op> = { etat: D; pret: boolean; horsLigne: boolean; enAttente: number; erreur: string; faire: (...ops: Op[]) => void }

/** Branche un dépôt sur l'écran : relecture régulière, au retour sur l'appli, en direct si la table l'est. */
export function useDepot<D, Op>(
  cle: string, source: Source<D>, appliquer: (d: D, op: Op) => D, vide: D, sujet: string, options: OptionsSurveillance = {},
): Etat<D, Op> {
  const depot = useMemo(
    () => new Depot<D, Op>(cle, source, appliquer, vide, localStorage, () => signaler(sujet)),
    [cle], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const [, redessiner] = useState(0)
  useEffect(() => {
    const stop = depot.ecouter(() => redessiner((n) => n + 1))
    const s = surveiller(() => depot.relire(), { ...options, sujets: [sujet] })
    const enLigne = () => void depot.envoyer()
    window.addEventListener('online', enLigne)
    return () => { stop(); s.arreter(); window.removeEventListener('online', enLigne) }
  }, [depot]) // eslint-disable-line react-hooks/exhaustive-deps
  return {
    etat: depot.etat(), pret: depot.serveur !== null, horsLigne: depot.horsLigne, enAttente: depot.file.length, erreur: depot.erreur,
    faire: (...ops) => depot.faire(...ops),
  }
}
