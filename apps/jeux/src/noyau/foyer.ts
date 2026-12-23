import { creer, agir, presence, tic, type Action, type Etat } from '../jeux/nid/logique'
import { nouvelleGraine } from './alea'
import type { Mot } from './salle'
import type { Reseau, Statut } from './reseau'
import type { Role } from './types'

export type VueFoyer = {
  etat: Etat | null
  statut: Statut
  autreLa: boolean
  mots: Mot[]
  /** Ouvert sur un autre appareil avec le même compte. */
  ailleurs: boolean
  /** La dernière sauvegarde n'est pas passée. */
  alerte: boolean
  /** Le foyer n'a pas pu être lu : rien ne démarre, pour ne jamais écraser la sauvegarde. */
  erreur: string | null
}
type Options = {
  /** Ouvre le canal. Appelé à chaque retour sur la page. */
  reseau: () => Reseau
  qui: Role
  lire: () => Promise<Etat | null>
  /** false : le serveur a une suite plus récente que la mienne. */
  sauver: (e: Etat) => Promise<boolean>
  maintenant?: () => number
  graine?: () => number
}
type Message = { sid: number; n: number; h: number; lignee: Etat['lignee']; /** Version dont ce message est la différence. */ de?: number; c: Partial<Etat> }

const TIC = 100
const SAUVEGARDE = 20_000
const POULS = 2000
/** Sans nouvelles de l'autre appareil pendant ce temps, on prend sa suite. */
const SILENCE = 6000

/**
 * Le foyer de « Notre nid » : un monde qui dure, joué seul ou à deux.
 * Un seul appareil fait passer le temps (`maitre`), l'autre envoie ses actions et suit. S'il s'en va, l'autre prend la suite
 * avec sa copie. Le serveur n'accepte qu'une suite directe de ce qu'il a déjà : deux copies ne peuvent pas diverger.
 */
export class Foyer {
  private vue: VueFoyer = { etat: null, statut: 'connexion', autreLa: false, mots: [], ailleurs: false, alerte: false, erreur: null }
  private abonnes = new Set<() => void>()
  private o: Options
  private r: Reseau | null = null
  private desabonner: (() => void)[] = []
  private minuteurs: ReturnType<typeof setInterval>[] = []
  private appareil = crypto.randomUUID()
  /** Vrai si c'est cet appareil qui fait passer le temps. */
  private maitre = false
  /** Sauvegarde lue, en attendant de savoir qui mène. undefined = pas encore lue. */
  private garde: Etat | null | undefined
  /** Vrai dès que j'ai une copie sûre : reçue de l'autre appareil, ou lue sur le serveur puis reprise. */
  private sur = false
  private debut = 0
  private ouvertLe = 0
  private absentLe: number | null = null
  private entenduLe = 0
  private demandeLe = 0
  /** Heure du maître moins la mienne. */
  private decalage: number | null = null
  private envoye: { n: number; sid: number; c: Record<string, string> } | null = null
  private envoyeLe = 0
  private sauve = { sid: 0, n: -1 }
  private sauveLe = 0
  private enCours = false
  private essai = 0
  private nmot = 0

  constructor(o: Options) {
    this.o = o
    this.minuteurs.push(setInterval(() => this.battre(), TIC))
    this.ouvrir()
  }

  /* ---------- Pour React ---------- */
  lire = () => this.vue
  abonner = (fn: () => void) => { this.abonnes.add(fn); return () => void this.abonnes.delete(fn) }
  /** Temps de la partie, celui de l'appareil qui mène. */
  temps = () => (this.maitre ? this.maintenant() - this.debut : this.maintenant() + (this.decalage ?? 0))
  get mene() { return this.maitre }

  agir = (a: Action) => {
    if (this.vue.ailleurs || !this.vue.etat || this.vue.statut !== 'ouvert') return
    if (this.maitre) this.appliquer(a, this.o.qui)
    else this.r?.envoyer('action', a)
  }
  dire = (texte: string) => {
    const t = texte.trim().slice(0, 200)
    if (!t) return
    this.r?.envoyer('mot', t)
    this.ajouterMot(this.o.qui, t)
  }
  /** Page cachée ou quittée : on range et on laisse la main. */
  fermer = () => {
    if (!this.r) return
    if (this.maitre && this.vue.etat && !this.vue.ailleurs) {
      const la: [boolean, boolean] = [...this.vue.etat.la]
      la[this.o.qui] = false
      const e = presence(this.vue.etat, la, this.temps())
      this.changer({ etat: e })
      this.envoyer(true)
      // Après celle qui est peut-être déjà en route.
      if (e.gens.some(Boolean)) this.derniere = this.derniere.catch(() => {}).then(() => this.o.sauver(e)).catch(() => {})
    }
    this.essai++
    this.maitre = this.sur = false
    this.garde = undefined
    this.desabonner.forEach((f) => f())
    this.desabonner = []
    this.r.fermer()
    this.r = null
    this.changer({ statut: 'connexion', autreLa: false })
  }
  /** Retour sur la page : on relit le serveur, puis on se met d'accord avec l'autre appareil. */
  ouvrir = () => {
    if (this.r) return
    const essai = ++this.essai
    this.maitre = this.sur = false
    this.garde = undefined
    this.decalage = null
    this.envoye = null
    this.absentLe = null
    this.ouvertLe = 0
    this.changer({ ailleurs: false, erreur: null, statut: 'connexion', autreLa: false })
    // Une sauvegarde encore en route doit arriver avant la lecture.
    void this.derniere.catch(() => {}).then(() => this.o.lire()).then(
      (e) => { if (essai === this.essai && !this.sur) this.garde = e },
      (e) => { if (essai === this.essai && !this.sur) this.changer({ erreur: e instanceof Error ? e.message : String(e) }) },
    )
    const r = this.o.reseau()
    this.r = r
    this.desabonner = [
      r.ecouter((g, d) => { if (this.r === r) this.recevoir(g, d) }),
      r.presence((statut, autreLa) => { if (essai === this.essai) this.connexion(statut, autreLa) }),
    ]
  }
  reprendre = () => { this.fermer(); this.ouvrir() }
  detruire() {
    this.fermer()
    this.minuteurs.forEach(clearInterval)
    this.abonnes.clear()
  }

  /* ---------- Qui mène ? ---------- */
  private derniere: Promise<unknown> = Promise.resolve()
  private maintenant() { return this.o.maintenant?.() ?? Date.now() }
  private changer(c: Partial<VueFoyer>) {
    this.vue = { ...this.vue, ...c }
    this.abonnes.forEach((f) => f())
  }
  private ajouterMot(de: Role, texte: string) {
    this.changer({ mots: [...this.vue.mots.slice(-49), { id: ++this.nmot, de, texte, quand: Date.now() }] })
  }
  private connexion(statut: Statut, autreLa: boolean) {
    const arrive = statut === 'ouvert' && this.vue.statut !== 'ouvert'
    this.changer({ statut, autreLa })
    if (arrive) {
      this.ouvertLe = this.entenduLe = this.maintenant()
      if (!this.maitre) this.r?.envoyer('prise', { qui: this.o.qui, app: this.appareil })
      this.r?.envoyer('bonjour', null)
      // De retour après une coupure : la suite de l'autre appareil, s'il y en a une, arrivera en réponse.
      this.envoye = null
    }
  }
  /** Prend la suite de `base` : c'est désormais cet appareil qui fait passer le temps. */
  private prendre(base: Etat | null) {
    this.maitre = this.sur = true
    this.debut = this.maintenant()
    this.envoye = null
    this.garde = undefined
    const e = creer(0, (this.o.graine ?? nouvelleGraine)(), base)
    this.changer({ etat: presence(e, this.presents(), 0) })
    this.sauveLe = this.maintenant()
    this.envoyer(true)
    if (base) void this.ranger()
  }
  private presents(): [boolean, boolean] {
    return this.o.qui === 0 ? [true, this.vue.autreLa] : [this.vue.autreLa, true]
  }

  private battre() {
    const m = this.maintenant()
    if (!this.r || this.vue.ailleurs || this.vue.erreur || this.vue.statut !== 'ouvert') return
    if (this.vue.autreLa) this.absentLe = null
    else this.absentLe ??= m
    if (this.maitre) {
      // L'absence n'est retenue qu'au bout de 2,5 s : une micro-coupure ne change rien.
      const la = this.presents()
      const e = this.vue.etat!
      const parti = this.absentLe !== null && m - this.absentLe < 2500
      let s = parti ? e : presence(e, la, this.temps())
      s = tic(s, this.temps())
      if (s !== e) this.changer({ etat: s })
      if (this.vue.autreLa && (s !== e || m - this.envoyeLe > POULS)) this.envoyer(false)
      if (m - this.sauveLe > SAUVEGARDE) void this.ranger()
      return
    }
    if (this.garde !== undefined) { // je viens d'arriver
      const attente = this.vue.autreLa ? (this.o.qui === 0 ? 2500 : 5000) : 1500
      if (m - this.ouvertLe > attente) this.prendre(this.garde)
      return
    }
    if (!this.sur || !this.vue.etat) return
    if (this.absentLe !== null && m - this.absentLe > 2500) this.prendre(this.vue.etat)
    else if (m - this.entenduLe > SILENCE) this.prendre(this.vue.etat)
    else if (m - this.entenduLe > POULS * 2 && m - this.demandeLe > POULS) { this.demandeLe = m; this.r.envoyer('bonjour', null) }
  }
  private appliquer(a: Action, qui: Role) {
    const e = this.vue.etat
    if (!e || typeof a?.type !== 'string') return
    const s = agir(e, a, qui, this.temps())
    if (s === e) return
    this.changer({ etat: s })
    if (this.vue.autreLa) this.envoyer(false)
  }

  /* ---------- Échanges ---------- */
  /** Envoie ce qui a changé depuis le dernier envoi, ou tout. */
  private envoyer(tout: boolean) {
    const e = this.vue.etat
    if (!e || !this.r) return
    const avant = !tout && this.envoye?.sid === e.sid ? this.envoye : null
    const c: Record<string, string> = {}
    const diff: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(e)) {
      c[k] = JSON.stringify(v)
      if (avant?.c[k] !== c[k]) diff[k] = v
    }
    this.envoye = { n: e.n, sid: e.sid, c }
    this.envoyeLe = this.maintenant()
    this.r.envoyer('etat', { sid: e.sid, n: e.n, h: this.temps(), lignee: e.lignee, ...(avant && { de: avant.n }), c: diff } satisfies Message)
  }
  private recevoir(genre: string, d: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (genre === 'prise') {
      if (d?.qui !== this.o.qui || d.app === this.appareil || this.vue.ailleurs) return
      // Le même compte sur un autre appareil : il reçoit la copie la plus fraîche, celui-ci s'efface.
      if (this.maitre) { this.envoyer(true); void this.ranger() }
      this.maitre = false
      this.changer({ ailleurs: true })
      return
    }
    if (this.vue.ailleurs) return
    if (genre === 'mot') { if (typeof d === 'string') this.ajouterMot((1 - this.o.qui) as Role, d.slice(0, 200)) }
    else if (genre === 'action') { if (this.maitre) this.appliquer(d as Action, (1 - this.o.qui) as Role) }
    else if (genre === 'bonjour') { if (this.maitre) this.envoyer(true) }
    else if (genre === 'etat' && d?.c && Number.isFinite(d.n)) this.suivre(d as Message)
  }
  private suivre(d: Message) {
    const moi = this.vue.etat
    if (this.maitre && moi) {
      const suiteDeMoi = d.lignee.some((l) => l.s === moi.sid)
      const suiteDeLui = moi.lignee.some((l) => l.s === d.sid)
      // Deux appareils mènent : le plus récent dans la lignée garde la main ; à égalité, l'hôte du salon.
      if (!suiteDeMoi && (suiteDeLui || this.o.qui === 0)) { if (d.de === undefined) this.envoyer(true); return }
      this.maitre = false
      this.decalage = null
    }
    this.entenduLe = this.maintenant()
    // Le message le plus rapide donne l'écart d'horloge le plus juste.
    const e = d.h - this.entenduLe
    if (this.decalage === null || e > this.decalage || Math.abs(e - this.decalage) > 2000 || moi?.sid !== d.sid) this.decalage = e
    if (d.de !== undefined && (!this.sur || moi?.sid !== d.sid || moi.n !== d.de)) { // il me manque un morceau
      if (moi?.sid === d.sid && moi.n >= d.n) return
      if (this.maintenant() - this.demandeLe > 500) { this.demandeLe = this.maintenant(); this.r?.envoyer('bonjour', null) }
      return
    }
    this.garde = undefined
    this.sur = true
    this.changer({ erreur: null, etat: { ...(d.de === undefined ? null : moi), ...d.c } as Etat })
  }

  /* ---------- Sauvegarde ---------- */
  private ranger(): Promise<void> {
    const e = this.vue.etat
    if (!e || !this.maitre || this.enCours || !e.gens.some(Boolean) || (this.sauve.sid === e.sid && this.sauve.n === e.n)) return Promise.resolve()
    this.enCours = true
    this.sauveLe = this.maintenant()
    const p = this.o.sauver(e).then(
      (ok) => {
        if (ok) {
          this.sauve = { sid: e.sid, n: e.n }
          if (this.vue.alerte) this.changer({ alerte: false })
        } else if (this.maitre) this.reprendre() // le serveur a raison : on repart de sa version
      },
      () => { if (!this.vue.alerte) this.changer({ alerte: true }) },
    ).finally(() => { this.enCours = false })
    this.derniere = p
    return p
  }
  /** Après un moment important (chantier terminé, personnage créé), sans attendre les 20 s. */
  garder = () => void this.ranger()
}
