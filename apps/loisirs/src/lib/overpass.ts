// Serveurs Overpass publics (données OpenStreetMap, ODbL), gratuits et sans clé. Le principal
// (overpass-api.de) est souvent saturé aux heures de pointe : on passe alors au suivant.
// Liste officielle des serveurs : https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances
export const SERVEURS_OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
]

/** Erreur quand aucun serveur n'a répondu ; `sature` si c'est une question de charge (réessayer plus tard). */
export class ErreurOverpass extends Error {
  constructor(message: string, public sature: boolean) { super(message) }
}

/**
 * Envoie une requête Overpass au premier serveur qui répond. Un serveur saturé (429, 5xx) ou injoignable
 * fait passer au suivant ; une requête refusée (400) n'est pas renvoyée ailleurs : elle y serait refusée aussi.
 */
export async function overpass(requete: string, f: typeof fetch = fetch, signal?: AbortSignal): Promise<unknown> {
  let sature = false
  let dernier = ''
  for (const serveur of SERVEURS_OVERPASS) {
    try {
      const rep = await f(serveur, { method: 'POST', body: new URLSearchParams({ data: requete }), signal })
      if (rep.ok) return await rep.json()
      dernier = String(rep.status)
      if (rep.status === 429 || rep.status >= 500) { sature = true; continue }
      throw new ErreurOverpass(`Service de lieux indisponible (${rep.status}).`, false)
    } catch (e) {
      if (signal?.aborted || e instanceof ErreurOverpass) throw e
      dernier = (e as Error).message
      sature = true
    }
  }
  throw new ErreurOverpass(sature ? 'Le service de lieux est saturé, réessaie dans une minute.' : `Service de lieux indisponible (${dernier}).`, sature)
}
