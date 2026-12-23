import { createElement } from 'react'
import type { Jeu, PropsVue } from '../noyau/types'
import { VuePlateforme } from '../plateforme/Vue'
import { regles, type Action as ActionP, type Etat as EtatP } from '../plateforme/partie'
import * as construis from './construis/logique'
import { Vue as VueConstruis } from './construis/Vue'
import * as cuisine from './cuisine/logique'
import { Vue as VueCuisine } from './cuisine/Vue'
import * as desamorceur from './desamorceur/logique'
import { Vue as VueDesamorceur } from './desamorceur/Vue'
import * as echecs from './echecs/logique'
import { Vue as VueEchecs } from './echecs/Vue'
import { NIVEAUX as FIL } from './fil/niveaux'
import * as guide from './guide/logique'
import { Vue as VueGuide } from './guide/Vue'
import * as interrupteurs from './interrupteurs/logique'
import { NIVEAUX as INTERRUPTEURS } from './interrupteurs/niveaux'
import { Vue as VueInterrupteurs } from './interrupteurs/Vue'
import * as miroir from './miroir/logique'
import { NIVEAUX as MIROIR } from './miroir/niveaux'
import { Vue as VueMiroir } from './miroir/Vue'
import * as moities from './moities/logique'
import { Vue as VueMoities } from './moities/Vue'
import { NIVEAUX as PORTAILS } from './portails/niveaux'
import * as quiz from './quiz/logique'
import { THEMES } from './quiz/questions'
import { Vue as VueQuiz } from './quiz/Vue'

const VueFil = (p: PropsVue<EtatP, ActionP>) => createElement(VuePlateforme, { ...p, niveaux: FIL, fil: true })
const VuePortails = (p: PropsVue<EtatP, ActionP>) => createElement(VuePlateforme, { ...p, niveaux: PORTAILS, fil: false })

/** Les identifiants sont aussi dans la fonction SQL jeux_terminer : les garder identiques. */
export const JEUX: Jeu[] = [
  {
    id: 'desamorceur', nom: 'Le Désamorceur', emoji: '💣', couleur: '#ef4444', duree: '4 min', asymetrique: true,
    accroche: 'L’un voit la bombe, l’autre a le manuel.', roles: ['Devant la bombe', 'Le manuel'],
    regles: ['Celui qui est devant la bombe décrit ce qu’il voit, sans voir le manuel.', 'Celui qui a le manuel cherche la solution et donne les ordres.', 'Trop d’erreurs, ou plus de temps : boum !'],
    niveaux: ['Apprenti', 'Démineur', 'Expert', 'Tête brûlée', 'Huit d’un coup', 'Zéro droit à l’erreur'], Vue: VueDesamorceur, ...desamorceur,
  },
  {
    id: 'moities', nom: 'Deux Moitiés', emoji: '🗝️', couleur: '#0ea5e9', duree: '5 min', asymetrique: false,
    accroche: 'Chacun a la moitié des indices.', roles: ['Moitié gauche', 'Moitié droite'],
    regles: ['Vos écrans ne montrent pas la même chose : dites-vous ce que vous voyez.', 'N’importe qui peut entrer la réponse.', 'Une erreur coûte 15 secondes.'],
    niveaux: ['Le vestibule', 'La bibliothèque', 'Le grenier', 'Le coffre', 'Le manoir', 'La chambre forte'], Vue: VueMoities, ...moities,
  },
  {
    id: 'fil', nom: 'Fil Rouge', emoji: '🧶', couleur: '#e11d48', duree: '3 à 10 min', asymetrique: false, enchaine: true,
    accroche: 'Reliés par un fil : l’un tient, l’autre grimpe.', roles: ['Miel', 'Prune'],
    regles: ['Tenir le fil (Maj, E ou ✊) te cloue au sol et fait de toi l’ancre de l’autre.', 'En l’air, garde « haut » pour grimper au fil tenu par l’autre.', 'Vous pouvez monter sur la tête l’un de l’autre.', 'Rejoignez le nid tous les deux, avec la pelote si possible.'],
    niveaux: FIL.map((n) => n.nom), Vue: VueFil, ...regles(FIL, true),
  },
  {
    id: 'portails', nom: 'Portails', emoji: '🌀', couleur: '#6366f1', duree: '3 à 10 min', asymetrique: false, enchaine: true,
    accroche: 'Un portail chacun, et ça communique.', roles: ['Portail miel', 'Portail prune'],
    regles: ['Clique ou touche un panneau blanc pour y poser ton portail.', 'On entre dans l’un, on sort de l’autre, à la même vitesse.', 'Les plaques ouvrent les portes de leur couleur tant qu’on reste dessus.', 'Rejoignez le nid tous les deux.'],
    niveaux: PORTAILS.map((n) => n.nom), Vue: VuePortails, ...regles(PORTAILS, false),
  },
  {
    id: 'interrupteurs', nom: 'Interrupteurs', emoji: '🔘', couleur: '#14b8a6', duree: '2 à 8 min', asymetrique: false, enchaine: true,
    accroche: 'Reste sur la plaque, j’ouvre la suite.', roles: ['Miel', 'Prune'],
    regles: ['Une porte est ouverte tant que quelqu’un est sur une plaque de sa couleur.', 'Une dalle ♦ ne laisse passer que l’oiseau de sa couleur.', 'Allez tous les deux jusqu’à un nid, en peu de pas.'],
    niveaux: INTERRUPTEURS.map((n) => n.nom), Vue: VueInterrupteurs, ...interrupteurs,
  },
  {
    id: 'cuisine', nom: 'Cuisine en panique', emoji: '🍔', couleur: '#f97316', duree: '3 min', asymetrique: false,
    accroche: 'Couper, cuire, servir… avant que ça brûle.', roles: ['Miel', 'Prune'],
    regles: ['Tomate et salade : à couper 3 fois sur la planche 🔪. Steak : sur le feu 🔥, puis à retirer avant qu’il brûle.', 'Assemblez tout dans une assiette 🍽️ et servez-la au passe 🛎️.', 'Vous pouvez poser les choses sur les plans de travail pour vous les passer.'],
    niveaux: cuisine.NIVEAUX.map((n) => n.nom), Vue: VueCuisine, ...cuisine,
  },
  {
    id: 'miroir', nom: 'Miroir', emoji: '🪞', couleur: '#a855f7', duree: '1 à 8 min', asymetrique: true, enchaine: true,
    accroche: 'Deux salles, un seul mouvement.', roles: ['Gauche et droite', 'Haut et bas'],
    regles: ['Chaque mouvement déplace les deux oiseaux, en miroir.', 'L’un commande gauche et droite, l’autre haut et bas.', 'Un trou, et tout recommence. Il faut arriver aux deux nids en même temps.'],
    niveaux: MIROIR.map((n) => n.nom), Vue: VueMiroir, ...miroir,
  },
  {
    id: 'guide', nom: 'Le Guide aveugle', emoji: '🔦', couleur: '#475569', duree: '3 à 5 min', asymetrique: true,
    accroche: 'L’un marche dans le noir, l’autre voit tout.', roles: ['Dans le noir', 'Le guide'],
    regles: ['Celui qui est dans le noir ramasse les clés, puis rejoint le nid.', 'Le guide voit les pièges et parle, ou envoie des flèches.', 'Trois cœurs pour vous deux.'],
    niveaux: ['Le couloir', 'La cave', 'Le renard', 'Le terrier', 'Les catacombes', 'Le cœur du dédale'], Vue: VueGuide, ...guide,
  },
  {
    id: 'construis', nom: 'Construis-le', emoji: '🧱', couleur: '#eab308', duree: '4 à 7 min', asymetrique: true,
    accroche: 'Décris le modèle, l’autre le bâtit.', roles: ['Voit le modèle', 'Construit'],
    regles: ['L’un voit le modèle et le décrit, l’autre construit sans le voir.', 'Le côté « devant » est le même pour vous deux.', 'Cinq vérifications au plus.'],
    niveaux: ['Six blocs', 'Dix blocs', 'Quatorze blocs', 'Vingt blocs', 'Vingt-six blocs', 'Trente-quatre blocs'], Vue: VueConstruis, ...construis,
  },
  {
    id: 'quiz', nom: 'Quiz de couple', emoji: '💞', couleur: '#ec4899', duree: '5 min', asymetrique: false,
    accroche: 'Vous connaissez-vous si bien ?', roles: ['Miel', 'Prune'],
    regles: ['À chaque question, l’un répond pour lui et l’autre devine.', 'Même réponse : un accord. Trois accords suffisent, huit font des âmes sœurs.', 'Vos réponses ne sont pas gardées, seulement le score.'],
    niveaux: [...THEMES.map((t) => t.nom), 'Nos questions'], Vue: VueQuiz, ...quiz,
  },
  {
    id: 'echecs', nom: 'Échecs', emoji: '♟️', couleur: '#64748b', duree: '5 min et plus', asymetrique: true, duel: true,
    accroche: 'L’un contre l’autre, ou seul contre l’ordinateur.', roles: ['Les blancs', 'Les noirs'],
    regles: ['Ici, on joue l’un contre l’autre. Les blancs commencent.', 'Touche une pièce pour voir ses coups, puis touche la case d’arrivée, ou fais glisser la pièce.', 'Les camps s’échangent à chaque nouvelle partie. Si l’un de vous part, la partie est gardée.'],
    niveaux: ['Sans pendule', '10 minutes chacun', '5 minutes chacun'], Vue: VueEchecs, ...echecs,
  },
]
export const PAR_ID: Record<string, Jeu> = Object.fromEntries(JEUX.map((j) => [j.id, j]))
