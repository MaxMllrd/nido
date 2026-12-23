import { partieVide, passerTemps, reduire, tempsDe, type ActionPartie, type Partie } from './partie'
import type { Reseau, Statut } from './reseau'
import type { Jeu, Reel, Role } from './types'

export type Mot = { id: number; de: Role; texte: string; quand: number }

export type VueSalle = {
  partie: Partie
  statut: Statut
  autreLa: boolean
  mots: Mot[]
  /** Le salon a été ouvert sur un autre appareil avec le même compte : celui-ci se met en retrait. */
  ailleurs: boolean
}

type Options = {
  reseau: Reseau
  /** 0 = hôte (son appareil applique les actions), 1 = invité. */
  qui: Role
  jeux: Record<string, Jeu>
  partie?: Partie | null
  /** Range l'état sur le serveur (hôte seulement), pour reprendre après une coupure. */
  sauver?: (p: Partie) => void
  /** Manche finie : enregistrer le résultat (hôte seulement). */
  terminer?: (p: Partie) => void
  maintenant?: () => number
  /** Contenu écrit par le duo, lu au moment de lancer une manche. */
  perso?: () => Record<string, unknown>
}

const TIC = 100
const SAUVEGARDE = 15_000
const RAPPEL = 8000

/**
 * Un salon à deux. L'hôte tient la partie et l'envoie à chaque changement ; l'invité envoie ses actions.
 * Toutes les 8 s et à chaque reconnexion, chacun annonce sa version : le plus en retard reçoit la bonne.
 */
export class Salle {
  private vue: VueSalle
  private abonnes = new Set<() => void>()
  private reelAbonnes = new Set<(d: unknown) => void>()
  private nettoyer: (() => void)[] = []
  private sid = crypto.randomUUID()
  private nmot = 0
  /** Heure de l'hôte moins la mienne (invité seulement). */
  private decalage: number | null = null
  private aSauver = false
  private aEnvoyer = false
  private absentDepuis: number | null = null
  private o: Options

  constructor(o: Options) {
    this.o = o
    const jouable = o.partie && (o.partie.jeu === null || Object.hasOwn(o.jeux, o.partie.jeu))
    this.vue = { partie: jouable ? o.partie! : partieVide(), statut: 'connexion', autreLa: false, mots: [], ailleurs: false }
    this.nettoyer.push(
      o.reseau.ecouter((g, d) => this.recevoir(g, d)),
      o.reseau.presence((statut, autreLa) => {
        const arrive = (statut === 'ouvert' && this.vue.statut !== 'ouvert') || (autreLa && !this.vue.autreLa)
        this.changer({ statut, autreLa })
        if (statut === 'ouvert' && arrive && !this.vue.ailleurs) {
          o.reseau.envoyer('prise', { qui: o.qui, sid: this.sid })
          this.bonjour()
        }
      }),
    )
    const tic = setInterval(() => this.tic(), TIC)
    const rappel = setInterval(() => this.bonjour(), RAPPEL)
    const sauvegarde = setInterval(() => this.ranger(), SAUVEGARDE)
    this.nettoyer.push(() => clearInterval(tic), () => clearInterval(rappel), () => clearInterval(sauvegarde))
  }

  /* ---------- Pour React ---------- */
  lire = () => this.vue
  abonner = (fn: () => void) => {
    this.abonnes.add(fn)
    return () => void this.abonnes.delete(fn)
  }
  readonly reel: Reel = {
    envoyer: (d) => { if (!this.vue.ailleurs) this.o.reseau.envoyer('reel', d) },
    ecouter: (fn) => {
      this.reelAbonnes.add(fn)
      return () => void this.reelAbonnes.delete(fn)
    },
  }
  /** Temps de jeu, aligné sur l'horloge de l'hôte. */
  temps = () => tempsDe(this.vue.partie.horloge, this.heure())

  agir = (a: ActionPartie) => {
    if (this.vue.ailleurs) return
    if (this.o.qui === 0) this.appliquer(a, 0)
    else this.o.reseau.envoyer('action', a)
  }
  dire = (texte: string) => {
    const t = texte.trim().slice(0, 200)
    if (!t) return
    this.o.reseau.envoyer('mot', t)
    this.ajouterMot(this.o.qui, t)
  }
  fermer() {
    this.ranger()
    this.nettoyer.forEach((f) => f())
    this.o.reseau.fermer()
    this.abonnes.clear()
  }

  /* ---------- Interne ---------- */
  private maintenant() { return this.o.maintenant?.() ?? Date.now() }
  private heure() { return this.maintenant() + (this.o.qui === 1 ? (this.decalage ?? 0) : 0) }
  private contexte() { return { jeux: this.o.jeux, maintenant: this.maintenant(), perso: this.o.perso?.() } }
  private changer(c: Partial<VueSalle>) {
    this.vue = { ...this.vue, ...c }
    this.abonnes.forEach((f) => f())
  }
  private ajouterMot(de: Role, texte: string) {
    this.changer({ mots: [...this.vue.mots.slice(-49), { id: ++this.nmot, de, texte, quand: Date.now() }] })
  }
  private bonjour() {
    if (this.vue.statut === 'ouvert' && !this.vue.ailleurs) this.o.reseau.envoyer('bonjour', { v: this.vue.partie.v })
  }
  private envoyerEtat() {
    this.aEnvoyer = false
    this.o.reseau.envoyer('etat', { p: this.vue.partie, h: this.heure() })
  }
  private appliquer(a: ActionPartie, qui: Role) {
    this.adopter(reduire(this.vue.partie, a, qui, this.contexte()), a.type !== 'jeu')
  }
  /** Nouvelle partie calculée chez l'hôte : affichée tout de suite, envoyée au plus 10 fois par seconde. */
  private adopter(p: Partie, urgent: boolean) {
    const avant = this.vue.partie
    if (p === avant) return
    this.changer({ partie: p })
    this.aSauver = true
    this.aEnvoyer = true
    if (urgent || p.phase !== avant.phase) this.envoyerEtat()
    if (p.phase !== avant.phase) this.ranger()
    if (p.phase === 'fin' && avant.phase !== 'fin') this.o.terminer?.(p)
  }
  private ranger() {
    if (this.o.qui !== 0 || !this.aSauver || this.vue.ailleurs) return
    this.aSauver = false
    this.o.sauver?.(this.vue.partie)
  }
  private tic() {
    if (this.o.qui !== 0 || this.vue.ailleurs) return
    // L'autre est parti ou je n'ai plus de réseau : pause automatique au bout de 3 s.
    if (this.vue.autreLa) this.absentDepuis = null
    else if (this.vue.partie.phase === 'jeu' && this.vue.partie.pause === null) {
      this.absentDepuis ??= this.maintenant()
      if (this.maintenant() - this.absentDepuis > 3000) this.appliquer({ type: 'pause', oui: true }, 1)
    }
    this.adopter(passerTemps(this.vue.partie, this.contexte()), false)
    if (this.aEnvoyer) this.envoyerEtat()
  }
  private recevoir(genre: string, d: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (genre === 'prise') {
      if (d?.qui === this.o.qui && d.sid !== this.sid) this.changer({ ailleurs: true })
      return
    }
    if (this.vue.ailleurs) return
    if (genre === 'reel') this.reelAbonnes.forEach((f) => f(d))
    else if (genre === 'mot') {
      if (typeof d === 'string') this.ajouterMot((1 - this.o.qui) as Role, d.slice(0, 200))
    } else if (genre === 'action') {
      if (this.o.qui === 0 && d && typeof d.type === 'string') this.appliquer(d as ActionPartie, 1)
    } else if (genre === 'bonjour') {
      if (this.vue.partie.v > (d?.v ?? 0)) this.envoyerEtat()
      else if (this.vue.partie.v < d?.v) this.o.reseau.envoyer('bonjour', { v: this.vue.partie.v })
    } else if (genre === 'etat') {
      const p = d?.p as Partie | undefined
      if (!p || typeof p.v !== 'number' || (p.jeu !== null && !Object.hasOwn(this.o.jeux, p.jeu))) return
      if (this.o.qui === 1) {
        // Le message le plus rapide donne l'écart d'horloge le plus juste.
        const e = d.h - this.maintenant()
        if (this.decalage === null || e > this.decalage || Math.abs(e - this.decalage) > 2000) this.decalage = e
      }
      if (p.v > this.vue.partie.v) this.changer({ partie: p })
    }
  }

  /** Reprendre sur cet appareil alors que le salon est ouvert ailleurs. */
  reprendre = () => {
    this.changer({ ailleurs: false })
    this.o.reseau.envoyer('prise', { qui: this.o.qui, sid: this.sid })
    this.bonjour()
  }
}
