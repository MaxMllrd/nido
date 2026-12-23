import type { Partie } from '../noyau/partie'
import type { Ambiance, Son } from '../noyau/sons'
import type { Role } from '../noyau/types'
import type { Etat as Construis } from './construis/logique'
import type { Etat as Cuisine } from './cuisine/logique'
import type { Etat as Bombe } from './desamorceur/logique'
import type { Etat as Echecs } from './echecs/logique'
import type { Etat as Guide } from './guide/logique'
import { appui, PLANS, type Etat as Interrupteurs } from './interrupteurs/logique'
import type { Etat as Miroir } from './miroir/logique'
import type { Etat as Moities } from './moities/logique'
import type { Etat as Quiz } from './quiz/logique'
import type { Etat as Plateforme } from '../plateforme/partie'

const plateforme = (a: Plateforme, b: Plateforme): Son | null =>
  b.morts > a.morts ? 'chute' : b.pelotes.length > a.pelotes.length ? 'pelote' : b.portails !== a.portails && b.portails.some((p, i) => p && p !== a.portails[i]) ? 'portail'
    : b.reprise > a.reprise || b.dedans.some((d, i) => d && !a.dedans[i]) ? 'plaque' : null

/** Ce qu'on entend quand l'état d'un jeu passe de `a` à `b`. */
const PAR_JEU: Record<string, (a: any, b: any) => Son | null> = { // eslint-disable-line @typescript-eslint/no-explicit-any
  fil: plateforme,
  portails: plateforme,
  desamorceur: (a: Bombe, b: Bombe) => (b.erreurs > a.erreurs ? 'faux' : b.modules.filter((m) => m.ok).length > a.modules.filter((m) => m.ok).length ? 'bon' : 'clic'),
  moities: (a: Moities, b: Moities) => (b.n > a.n ? 'bon' : b.erreurs > a.erreurs ? 'faux' : null),
  interrupteurs: (a: Interrupteurs, b: Interrupteurs) => (appui(PLANS[b.niveau], b.pos) !== appui(PLANS[a.niveau], a.pos) ? 'plaque' : 'pas'),
  miroir: (a: Miroir, b: Miroir) => (b.chutes > a.chutes ? 'chute' : 'pas'),
  guide: (a: Guide, b: Guide) => (b.coeurs < a.coeurs ? 'chute' : b.prises.length > a.prises.length ? 'pelote' : b.pos !== a.pos ? 'pas' : 'clic'),
  construis: (a: Construis, b: Construis) => (b.essais > a.essais ? 'faux' : 'poser'),
  cuisine: (a: Cuisine, b: Cuisine) =>
    b.info && b.info.t !== a.info?.t ? (b.info.bon ? 'bon' : 'faux') : b.nid > a.nid ? 'cloche'
      : b.cuisiniers.some((c, i) => JSON.stringify(c.main) !== JSON.stringify(a.cuisiniers[i].main)) ? 'poser' : JSON.stringify(b.objets) !== JSON.stringify(a.objets) ? 'clic' : null,
  quiz: (a: Quiz, b: Quiz) => (b.montre && !a.montre ? (b.manches[b.n].choix[0] === b.manches[b.n].choix[1] ? 'bon' : 'faux') : 'clic'),
  echecs: (a: Echecs, b: Echecs) => (b.coups.length > a.coups.length ? 'poser' : null),
}

export function sonDe(a: Partie, b: Partie, role: Role): Son | null {
  if (a === b) return null
  if (b.phase === 'jeu' && (a.phase !== 'jeu' || a.manche !== b.manche)) return 'depart'
  if (b.phase === 'fin' && a.phase === 'jeu' && b.bilan) return b.bilan.gagnant === undefined ? (b.bilan.gagne ? 'gagne' : 'perdu') : b.bilan.gagnant === null ? 'depart' : b.bilan.gagnant === role ? 'gagne' : 'perdu'
  if (b.phase === 'regles' && a.phase === 'regles') return b.prets.some((p, i) => p && !a.prets[i]) ? 'plaque' : 'clic'
  if (b.phase !== 'jeu' || a.etat === b.etat || !a.etat || !b.etat || !b.jeu) return null
  return PAR_JEU[b.jeu]?.(a.etat, b.etat) ?? null
}

/** Aux échecs et au quiz on réfléchit : musique douce. Quand le temps presse, elle s'anime. */
export const ambianceDe = (jeu: string): Ambiance => (jeu === 'desamorceur' || jeu === 'cuisine' || jeu === 'guide' ? 'pressee' : 'douce')
