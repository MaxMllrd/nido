import { nouvelleGraine } from './alea'
import type { Bilan, Jeu, Role } from './types'

/** Horloge du jeu : elle s'arrête pendant une pause. `depuis` = heure de l'hôte au dernier départ. */
export type Horloge = { cumul: number; depuis: number | null }
export const tempsDe = (h: Horloge, maintenant: number) => h.cumul + (h.depuis === null ? 0 : Math.max(0, maintenant - h.depuis))

export type Partie = {
  /** Numéro de version, toujours croissant : le plus grand a raison. */
  v: number
  phase: 'choix' | 'regles' | 'jeu' | 'fin'
  jeu: string | null
  niveau: number
  /** true : l'invité joue le rôle 0. */
  inverse: boolean
  prets: [boolean, boolean]
  /** Identifiant de la manche, pour n'enregistrer son résultat qu'une fois. */
  manche: string | null
  horloge: Horloge
  /** Qui a mis en pause (0 hôte, 1 invité), ou null. */
  pause: Role | null
  etat: unknown
  bilan: (Bilan & { duree: number }) | null
}

export type ActionPartie =
  | { type: 'choisir'; jeu: string; niveau?: number }
  | { type: 'niveau'; niveau: number }
  | { type: 'inverser' }
  | { type: 'pret'; oui: boolean }
  | { type: 'pause'; oui: boolean }
  | { type: 'rejouer' }
  | { type: 'suivant' }
  | { type: 'menu' }
  | { type: 'jeu'; a: unknown }

export type Contexte = { jeux: Record<string, Jeu>; maintenant: number; graine?: () => number; id?: () => string; /** Contenu écrit par le duo, par jeu. */ perso?: Record<string, unknown> }

export const partieVide = (): Partie => ({
  v: 0, phase: 'choix', jeu: null, niveau: 0, inverse: false, prets: [false, false],
  manche: null, horloge: { cumul: 0, depuis: null }, pause: null, etat: null, bilan: null,
})

export const roleDansJeu = (p: Partie, qui: Role): Role => (p.inverse ? ((1 - qui) as Role) : qui)

const lancer = (p: Partie, c: Contexte): Partie => ({
  ...p,
  phase: 'jeu',
  prets: [false, false],
  manche: (c.id ?? (() => crypto.randomUUID()))(),
  horloge: { cumul: 0, depuis: c.maintenant },
  pause: null,
  etat: c.jeux[p.jeu!].creer(p.niveau, (c.graine ?? nouvelleGraine)(), c.perso?.[p.jeu!]),
  bilan: null,
})

const verifierFin = (p: Partie, c: Contexte): Partie => {
  const t = tempsDe(p.horloge, c.maintenant)
  const b = c.jeux[p.jeu!].bilan(p.etat, t)
  return b ? { ...p, phase: 'fin', horloge: { cumul: t, depuis: null }, bilan: { ...b, duree: Math.round(t / 1000) } } : p
}

const suite = (avant: Partie, apres: Partie): Partie => (apres === avant ? avant : { ...apres, v: avant.v + 1 })

/** Applique l'action d'une des deux personnes. `qui` : 0 = hôte du salon, 1 = invité. */
export function reduire(p: Partie, a: ActionPartie, qui: Role, c: Contexte): Partie {
  const jeu = p.jeu ? c.jeux[p.jeu] : null
  const borne = (n: number) => Math.min(Math.max(0, Math.floor(Number(n) || 0)), (jeu?.niveaux.length ?? 1) - 1)
  switch (a.type) {
    case 'choisir': {
      const j = Object.hasOwn(c.jeux, a.jeu) ? c.jeux[a.jeu] : null
      if (!j || p.phase === 'jeu') return p
      const niveau = Math.min(Math.max(0, Math.floor(a.niveau ?? 0)), j.niveaux.length - 1)
      return suite(p, { ...p, phase: 'regles', jeu: j.id, niveau, prets: [false, false], etat: null, bilan: null })
    }
    case 'niveau':
      return p.phase === 'regles' && borne(a.niveau) !== p.niveau ? suite(p, { ...p, niveau: borne(a.niveau), prets: [false, false] }) : p
    case 'inverser':
      return p.phase === 'regles' ? suite(p, { ...p, inverse: !p.inverse, prets: [false, false] }) : p
    case 'pret': {
      if (p.phase !== 'regles' || !jeu || p.prets[qui] === a.oui) return p
      const prets: [boolean, boolean] = qui === 0 ? [a.oui, p.prets[1]] : [p.prets[0], a.oui]
      return suite(p, prets[0] && prets[1] ? lancer({ ...p, prets }, c) : { ...p, prets })
    }
    case 'pause': {
      if (p.phase !== 'jeu' || (p.pause !== null) === a.oui) return p
      const t = tempsDe(p.horloge, c.maintenant)
      return suite(p, { ...p, pause: a.oui ? qui : null, horloge: { cumul: t, depuis: a.oui ? null : c.maintenant } })
    }
    case 'rejouer':
      // Les rôles tournent à chaque nouvelle manche d'un jeu où l'on ne fait pas la même chose.
      return p.phase === 'fin' && jeu
        ? suite(p, lancer({ ...p, inverse: jeu.duel || (jeu.asymetrique && p.bilan?.gagne) ? !p.inverse : p.inverse }, c))
        : p.phase === 'jeu' && jeu ? suite(p, lancer(p, c)) : p
    case 'suivant':
      return p.phase === 'fin' && jeu && !jeu.duel && p.niveau + 1 < jeu.niveaux.length
        ? suite(p, lancer({ ...p, niveau: p.niveau + 1, inverse: jeu.asymetrique ? !p.inverse : p.inverse }, c))
        : p
    case 'menu':
      return p.phase === 'choix' ? p : suite(p, { ...p, phase: 'choix', jeu: null, prets: [false, false], etat: null, bilan: null, pause: null, horloge: { cumul: 0, depuis: null } })
    case 'jeu': {
      if (p.phase !== 'jeu' || p.pause !== null || !jeu) return p
      const etat = jeu.agir(p.etat, a.a, roleDansJeu(p, qui), tempsDe(p.horloge, c.maintenant))
      return etat === p.etat ? p : suite(p, verifierFin({ ...p, etat }, c))
    }
    default:
      return p
  }
}

/** Le temps qui passe (minuteurs, cuisson, garde qui marche…), appelé régulièrement chez l'hôte. */
export function passerTemps(p: Partie, c: Contexte): Partie {
  if (p.phase !== 'jeu' || p.pause !== null || !p.jeu) return p
  const jeu = c.jeux[p.jeu]
  const etat = jeu.tic ? jeu.tic(p.etat, tempsDe(p.horloge, c.maintenant)) : p.etat
  const q = verifierFin(etat === p.etat ? p : { ...p, etat }, c)
  return suite(p, q)
}
