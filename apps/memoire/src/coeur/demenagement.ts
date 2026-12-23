/**
 * Toute sa mémoire dans un seul fichier, à déposer dans l'appli d'un autre serveur. Le fichier est aussi chiffré que la
 * base : sans clé d'accès ni code de secours, il ne dit rien. C'est aussi une sauvegarde à garder où l'on veut.
 */
import { lire, type Session } from './depot'
import type { Local } from './local'
import type { Bloc, Coffre } from './types'

type Fichier = { format: 'nido-memoire'; version: 1; utilisateur: string; coffre: Coffre; bases: { nom: string; blocs: Bloc[] }[] }

export async function emporter(s: Session): Promise<Blob> {
  const coffre = await s.local.lireCoffre()
  if (!coffre) throw new Error('Cet appareil n’a pas encore de copie de ta mémoire. Attends que le serveur réponde.')
  const { commun } = await lire(s)
  const bases = await Promise.all([s.perso.nom, ...(commun ? [commun.ref.id] : [])].map(async (nom) => {
    const blocs = new Map((await s.local.blocs(nom)).map((b) => [b.id, b]))
    for (const a of await s.local.attentes(nom)) blocs.set(a.id, a.bloc)
    return { nom, blocs: [...blocs.values()] }
  }))
  return new Blob([JSON.stringify({ format: 'nido-memoire', version: 1, utilisateur: s.utilisateur, coffre, bases } satisfies Fichier)], { type: 'application/json' })
}

const estBloc = (b: Bloc) => typeof b?.id === 'string' && Number.isInteger(b.revision) && b.revision > 0 && typeof b.donnees === 'string'

/** Range le contenu du fichier sur cet appareil. Le serveur le reçoit ensuite par `rendreLaBase`. */
export async function deposer(contenu: string, utilisateur: string, local: Local): Promise<void> {
  let f: Fichier | null = null
  try { f = JSON.parse(contenu) as Fichier } catch { /* message plus bas */ }
  if (f?.format !== 'nido-memoire' || f.version !== 1 || !Array.isArray(f.coffre?.enveloppes) || typeof f.coffre.selPrf !== 'string'
    || !Array.isArray(f.bases) || !f.bases.every((b) => typeof b?.nom === 'string' && Array.isArray(b.blocs) && b.blocs.every(estBloc))) {
    throw new Error('Ce n’est pas un fichier de Nido Mémoire, ou il est abîmé.')
  }
  if (f.utilisateur !== utilisateur) throw new Error('Ce fichier appartient à un autre compte Nido.')
  await local.vider()
  for (const b of f.bases) await local.garder(b.nom, b.blocs)
  // En dernier : c'est lui qui dit à l'appli qu'une mémoire est là.
  await local.garderCoffre(f.coffre)
}
