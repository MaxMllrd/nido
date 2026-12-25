import type { Action, Vue } from './partie'
import OrdiWorker from './ordi.worker?worker'

/** Un seul ouvrier pour toutes les réflexions de la page, relancé s'il tombe. */
let w: Worker | null = null
let n = 0
const attente = new Map<number, { ok: (a: Action) => void; non: (e: Error) => void }>()
export function penser(v: Vue, force: number): Promise<Action> {
  if (!w) {
    w = new OrdiWorker()
    w.onmessage = (e: MessageEvent<{ id: number; a: Action }>) => { attente.get(e.data.id)?.ok(e.data.a); attente.delete(e.data.id) }
    w.onerror = () => { w?.terminate(); w = null; attente.forEach((x) => x.non(new Error('L’ordinateur s’est arrêté.'))); attente.clear() }
  }
  const id = ++n
  return new Promise((ok, non) => { attente.set(id, { ok, non }); w!.postMessage({ id, v, force }) })
}
