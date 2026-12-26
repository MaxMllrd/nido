import { alea, nouvelleGraine } from '../../noyau/alea'
import { decider } from './ordi'
import type { Vue } from './partie'

/** Les ordinateurs réfléchissent à part, pour que l'écran ne se fige jamais. */
const hasard = alea(nouvelleGraine())
self.onmessage = (e: MessageEvent<{ id: number; v: Vue; force: number }>) => {
  const { id, v, force } = e.data
  self.postMessage({ id, a: decider(v, force, hasard) })
}
