import type { Position } from './moteur'
import { chercher, FORCES } from './ordi'

/** La réflexion tourne à part, pour que l'écran ne se fige jamais. */
self.onmessage = (e: MessageEvent<{ id: number; p: Position; force: number; vues: string[] }>) => {
  const { id, p, force, vues } = e.data
  self.postMessage({ id, coup: chercher(p, FORCES[force], vues) })
}
