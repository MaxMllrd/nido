import { alea, nouvelleGraine } from '../../noyau/alea'
import type { Action, Etat, Vue } from './partie'
import { agir, creer, passage, passer, vuePour } from './partie'
import { tirer, type Siege } from './personnages'
import { appelables, ecartables, type Nombre } from './regles'

export type Reglages = { n: Nombre; total: number; force: number }
/** Ce qui est gardé sur l'appareil, pour reprendre la partie plus tard. */
export type Monde = { reglages: Reglages; jeu: Etat; /** Ceux que tient l'ordinateur, dans l'ordre des places. */ joueurs: Siege[] }
/** Que faire quand le temps est écoulé : l'ordinateur joue pour moi, une carte au hasard, ou pas de délai. */
export type Delai = 'ordi' | 'hasard' | 'non'
export const DELAIS: { id: Delai; nom: string; court: string; note: string }[] = [
  { id: 'ordi', nom: 'L’ordinateur', court: 'joue après 30 s', note: 'Après 30 secondes, il choisit une bonne carte pour toi.' },
  { id: 'hasard', nom: 'Au hasard', court: 'carte après 30 s', note: 'Après 30 secondes, une carte permise part toute seule.' },
  { id: 'non', nom: 'Sans limite', court: 'aucun délai', note: 'Tu prends tout ton temps.' },
]
/** L'écart demande plusieurs choix : il a droit à une minute. */
export const tempsPour = (phase: Etat['phase']) => (phase === 'ecart' ? 60_000 : 30_000)
export type VueTable = { /** Fin de mon temps, si un délai court. */ limite: { fin: number; duree: number } | null; /** Ce qui vient d'être joué à ma place. */ secours: { n: number; par: Delai } | null;  reglages: Reglages; sieges: Siege[]; moi: number; jeu: Vue; /** Conseil demandé : ce que ferait un bon joueur. */ conseil: Action | null }
/** Fait réfléchir un ordinateur. */
export type Penseur = (v: Vue, force: number) => Promise<Action>

export const VITESSES = [{ nom: 'Tranquille', k: 1.5 }, { nom: 'Normale', k: 1 }, { nom: 'Rapide', k: 0.45 }]
/** Le chien reste lisible même en vitesse rapide. */
export const lenteurChien = (k: number) => Math.max(k, 0.75)
const MOI = 0

export const nouveauMonde = (reglages: Reglages, moi = '', graine = nouvelleGraine()): Monde => ({ reglages, jeu: creer(reglages.n, reglages.total, graine), joueurs: tirer(reglages.n - 1, moi) })

type Options = { monde: Monde; moi: Siege; penser: Penseur; sauver: (m: Monde) => void; vitesse: () => number; delai?: () => Delai }

/** Une action permise, tirée au sort ; aux enchères, on passe. */
export function auHasard(v: Vue, a = alea(nouvelleGraine())): Action {
  if (v.phase === 'encheres') return { type: 'encherir', e: 0 }
  if (v.phase === 'appel') return { type: 'appeler', c: a.melange(appelables(v.main))[0] }
  if (v.phase === 'ecart') {
    if (v.contrat > 2) return { type: 'ecarter', cartes: [] }
    const x = ecartables(v.main, v.chien.length, v.appelee)
    return { type: 'ecarter', cartes: [...a.melange(x.atouts).slice(0, x.atoutsRequis), ...a.melange(x.libres).slice(0, v.chien.length - x.atoutsRequis)] }
  }
  return { type: 'jouer', c: a.melange(v.ok)[0] }
}

/** Une table de tarot : je suis à la place 0, l'ordinateur tient les autres. Elle fait avancer tout ce qui ne dépend pas de moi. */
export class Table {
  private o: Options
  private monde: Monde
  private vue: VueTable
  private abonnes = new Set<() => void>()
  private etape: ReturnType<typeof setTimeout> | undefined
  private mort = false
  private limite: VueTable['limite'] = null
  private secours: VueTable['secours'] = null
  private pause = false

  constructor(o: Options) {
    this.o = o
    // Une partie gardée avant l'arrivée des personnages n'en a pas encore.
    this.monde = o.monde.joueurs?.length === o.monde.reglages.n - 1 ? o.monde : { ...o.monde, joueurs: tirer(o.monde.reglages.n - 1, o.moi.nom) }
    this.vue = this.montrer()
    this.programmer()
    this.publier()
  }
  lire = () => this.vue
  abonner = (f: () => void) => { this.abonnes.add(f); return () => void this.abonnes.delete(f) }
  agir = (a: Action) => this.poser({ ...this.monde, jeu: agir(this.monde.jeu, a, MOI) })
  /** Relance une partie avec les mêmes réglages. */
  rejouer = () => this.poser(nouveauMonde(this.monde.reglages, this.o.moi.nom))
  regler = (r: Pick<Reglages, 'force'>) => {
    this.monde = { ...this.monde, reglages: { ...this.monde.reglages, ...r } }
    this.o.sauver(this.monde)
    this.publier(this.vue.conseil)
  }
  /** Mon temps s'arrête (réglages ouverts, téléphone verrouillé) ; il repart de zéro ensuite. */
  suspendre = (pause: boolean) => { if (pause !== this.pause) { this.pause = pause; this.relancer() } }
  /** À appeler aussi quand le choix du délai change. */
  relancer = () => { if (!this.mort && this.monde.jeu.tour === MOI) { this.programmer(); this.publier(this.vue.conseil) } }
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
    const { reglages, jeu, joueurs } = this.monde
    return { limite: this.limite, secours: this.secours, reglages, sieges: [this.o.moi, ...joueurs], moi: MOI, jeu: vuePour(jeu, MOI), conseil }
  }
  private publier(conseil: Action | null = null) { this.vue = this.montrer(conseil); this.abonnes.forEach((f) => f()) }
  private poser(m: Monde) {
    if (this.mort || m.jeu === this.monde.jeu) return
    this.monde = m
    this.o.sauver(m)
    this.programmer()
    this.publier()
  }
  /** Ordinateurs, plis à ramasser, donne suivante. */
  private programmer() {
    clearTimeout(this.etape)
    this.limite = null
    const { jeu, reglages } = this.monde
    const k = this.o.vitesse()
    const valable = () => !this.mort && this.monde.jeu === jeu
    const suite = (s: Etat) => { if (valable()) this.poser({ ...this.monde, jeu: s }) }
    const t = passage(jeu)
    if (t) this.etape = setTimeout(() => suite(passer(jeu, t.p)), t.ms * (t.p === 'prendre-chien' ? lenteurChien(k) : k))
    else if (jeu.phase === 'compte' && jeu.prets.includes(MOI)) this.etape = setTimeout(() => suite(passer(jeu, 'suivante')), 150)
    else if (jeu.tour === MOI) {
      const delai = this.o.delai?.() ?? 'non'
      if (delai === 'non' || this.pause) return
      const duree = tempsPour(jeu.phase)
      this.limite = { fin: Date.now() + duree, duree }
      this.etape = setTimeout(() => {
        const v = vuePour(jeu, MOI)
        const jouer = (a: Action) => {
          if (!valable() || this.pause) return
          this.secours = { n: (this.secours?.n ?? 0) + 1, par: delai }
          suite(agir(jeu, a, MOI))
        }
        if (delai === 'hasard') jouer(auHasard(v))
        else this.o.penser(v, 3).then(jouer, () => jouer(auHasard(v)))
      }, duree)
    } else if (jeu.tour > MOI) {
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
