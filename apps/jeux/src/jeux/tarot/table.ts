import { nouvelleGraine } from '../../noyau/alea'
import type { Action, Etat, Vue } from './partie'
import { agir, creer, passage, passer, vuePour } from './partie'
import type { Nombre } from './regles'

export type Reglages = { n: Nombre; total: number; force: number }
export type Siege = { nom: string; avatar: string }
/** Ce qui est gardé sur l'appareil, pour reprendre la partie plus tard. */
export type Monde = { reglages: Reglages; jeu: Etat }
export type VueTable = { reglages: Reglages; sieges: Siege[]; moi: number; jeu: Vue; /** Conseil demandé : ce que ferait un bon joueur. */ conseil: Action | null }
/** Fait réfléchir un ordinateur. */
export type Penseur = (v: Vue, force: number) => Promise<Action>

export const ORDIS: Siege[] = [{ nom: 'Colette', avatar: '🦆' }, { nom: 'Marius', avatar: '🦜' }, { nom: 'Suzon', avatar: '🐧' }, { nom: 'Hector', avatar: '🦚' }]
export const VITESSES = [{ nom: 'Tranquille', k: 1.5 }, { nom: 'Normale', k: 1 }, { nom: 'Rapide', k: 0.45 }]
/** Le chien reste lisible même en vitesse rapide. */
export const lenteurChien = (k: number) => Math.max(k, 0.75)
const MOI = 0

export const nouveauMonde = (reglages: Reglages, graine = nouvelleGraine()): Monde => ({ reglages, jeu: creer(reglages.n, reglages.total, graine) })

type Options = { monde: Monde; moi: Siege; penser: Penseur; sauver: (m: Monde) => void; vitesse: () => number }

/** Une table de tarot : je suis à la place 0, l'ordinateur tient les autres. Elle fait avancer tout ce qui ne dépend pas de moi. */
export class Table {
  private o: Options
  private monde: Monde
  private vue: VueTable
  private abonnes = new Set<() => void>()
  private etape: ReturnType<typeof setTimeout> | undefined
  private mort = false

  constructor(o: Options) {
    this.o = o
    this.monde = o.monde
    this.vue = this.montrer()
    this.programmer()
  }
  lire = () => this.vue
  abonner = (f: () => void) => { this.abonnes.add(f); return () => void this.abonnes.delete(f) }
  agir = (a: Action) => this.poser({ ...this.monde, jeu: agir(this.monde.jeu, a, MOI) })
  /** Relance une partie avec les mêmes réglages. */
  rejouer = () => this.poser(nouveauMonde(this.monde.reglages))
  regler = (r: Pick<Reglages, 'force'>) => {
    this.monde = { ...this.monde, reglages: { ...this.monde.reglages, ...r } }
    this.o.sauver(this.monde)
    this.publier(this.vue.conseil)
  }
  conseiller = async () => {
    const { jeu } = this.monde
    if (jeu.tour !== MOI) return
    const a = await this.o.penser(vuePour(jeu, MOI), 3).catch(() => null)
    if (a && !this.mort && this.monde.jeu === jeu) this.publier(a)
  }
  detruire() {
    this.mort = true
    clearTimeout(this.etape)
    this.abonnes.clear()
  }

  private montrer(conseil: Action | null = null): VueTable {
    const { reglages, jeu } = this.monde
    return { reglages, sieges: [this.o.moi, ...ORDIS.slice(0, reglages.n - 1)], moi: MOI, jeu: vuePour(jeu, MOI), conseil }
  }
  private publier(conseil: Action | null = null) { this.vue = this.montrer(conseil); this.abonnes.forEach((f) => f()) }
  private poser(m: Monde) {
    if (this.mort || m.jeu === this.monde.jeu) return
    this.monde = m
    this.o.sauver(m)
    this.publier()
    this.programmer()
  }
  /** Ordinateurs, plis à ramasser, donne suivante. */
  private programmer() {
    clearTimeout(this.etape)
    const { jeu, reglages } = this.monde
    const k = this.o.vitesse()
    const valable = () => !this.mort && this.monde.jeu === jeu
    const suite = (s: Etat) => { if (valable()) this.poser({ ...this.monde, jeu: s }) }
    const t = passage(jeu)
    if (t) this.etape = setTimeout(() => suite(passer(jeu, t.p)), t.ms * (t.p === 'prendre-chien' ? lenteurChien(k) : k))
    else if (jeu.phase === 'compte' && jeu.prets.includes(MOI)) this.etape = setTimeout(() => suite(passer(jeu, 'suivante')), 150)
    else if (jeu.tour > MOI) {
      const j = jeu.tour
      const debut = Date.now()
      // Un petit temps de réflexion : une réponse instantanée serait illisible.
      const pause = (jeu.phase === 'jeu' ? 620 : 950) * k
      const essayer = (n: number) => void this.o.penser(vuePour(jeu, j), reglages.force).then((a) => {
        if (valable()) this.etape = setTimeout(() => suite(agir(jeu, a, j)), Math.max(0, pause - (Date.now() - debut)))
      }, () => { if (valable() && n < 5) this.etape = setTimeout(() => essayer(n + 1), 1000) })
      essayer(0)
    }
  }
}
