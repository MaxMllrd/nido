import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'

export type Genre = 'etat' | 'action' | 'bonjour' | 'reel' | 'mot' | 'prise'
/** Le salon des mini-jeux et « Notre nid » partagent le canal du duo, mais pas leurs messages. */
export type Lieu = 'salon' | 'nid'
export type Statut = 'connexion' | 'ouvert' | 'coupe'

/** Tuyau entre les deux appareils d'un salon. */
export type Reseau = {
  envoyer(genre: Genre, donnees: unknown): void
  ecouter(fn: (genre: Genre, donnees: any) => void): () => void // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Appelé à chaque changement : ma connexion, et si l'autre personne est là. */
  presence(fn: (statut: Statut, autreLa: boolean) => void): () => void
  fermer(): void
}

function diffuseur() {
  const recus = new Set<(g: Genre, d: unknown) => void>()
  const presents = new Set<(s: Statut, a: boolean) => void>()
  let statut: Statut = 'connexion'
  let la = false
  return {
    recevoir: (g: Genre, d: unknown) => recus.forEach((f) => f(g, d)),
    etat(s: Statut, a: boolean) {
      if (s === statut && a === la) return
      statut = s
      la = a
      presents.forEach((f) => f(s, a))
    },
    get statut() { return statut },
    get la() { return la },
    ecouter(fn: (g: Genre, d: unknown) => void) {
      recus.add(fn)
      return () => void recus.delete(fn)
    },
    presence(fn: (s: Statut, a: boolean) => void) {
      presents.add(fn)
      fn(statut, la)
      return () => void presents.delete(fn)
    },
  }
}

/**
 * Temps réel Supabase : canal PRIVÉ « jeux:<salon> ». Seules les deux personnes du salon peuvent le rejoindre
 * (policies sur realtime.messages, voir la migration …_jeux_coop.sql).
 */
export function reseauSupabase(client: SupabaseClient, salon: string, moi: string, lui: string, lieu: Lieu = 'salon'): Reseau {
  const d = diffuseur()
  let canal: RealtimeChannel | null = null
  let ferme = false
  let essai: ReturnType<typeof setTimeout> | undefined
  let attente = 1000

  const ouvrir = async () => {
    // Le canal privé a besoin du jeton de la personne connectée.
    await client.realtime.setAuth().catch(() => {})
    if (ferme) return
    const c = client.channel(`jeux:${salon}`, { config: { private: true, broadcast: { self: false }, presence: { key: moi } } })
    canal = c
    c.on('broadcast', { event: 'm' }, ({ payload }) => {
      const m = payload as { g: Genre; d: unknown; l?: Lieu }
      if (canal === c && (m.l ?? 'salon') === lieu) d.recevoir(m.g, m.d)
    })
    c.on('presence', { event: 'sync' }, () => {
      if (canal === c) d.etat(d.statut, (c.presenceState<{ lieu?: Lieu }>()[lui] ?? []).some((p) => (p.lieu ?? 'salon') === lieu))
    })
    c.subscribe((s) => {
      if (canal !== c || ferme) return
      if (s === 'SUBSCRIBED') {
        attente = 1000
        d.etat('ouvert', d.la)
        void c.track({ depuis: Date.now(), lieu })
      } else {
        // Coupure : on referme et on rouvre un canal neuf, de plus en plus lentement.
        d.etat('coupe', false)
        canal = null
        void client.removeChannel(c)
        clearTimeout(essai)
        essai = setTimeout(() => void ouvrir(), attente)
        attente = Math.min(attente * 2, 15_000)
      }
    })
  }
  void ouvrir()

  return {
    envoyer(g, donnees) {
      if (canal && d.statut === 'ouvert') void canal.send({ type: 'broadcast', event: 'm', payload: { g, d: donnees, l: lieu } })
    },
    ecouter: d.ecouter,
    presence: d.presence,
    fermer() {
      ferme = true
      clearTimeout(essai)
      const c = canal
      canal = null
      if (c) void client.removeChannel(c)
    },
  }
}

/** Deux onglets du même navigateur, sans serveur : démo et tests en local. `retard` simule la latence d'internet. */
export function reseauLocal(salon: string, moi: string, retard = 0): Reseau {
  const d = diffuseur()
  const bc = new BroadcastChannel(`jeux-demo:${salon}`)
  let vu = 0
  const poster = (m: unknown) => (retard ? void setTimeout(() => ouvert && bc.postMessage(m), retard) : bc.postMessage(m))
  let ouvert = true
  bc.onmessage = (e) => {
    const m = e.data as { de: string; g: Genre | 'la' | 'parti'; d: unknown }
    if (m.de === moi && m.g !== 'prise') return
    if (m.de !== moi) {
      vu = m.g === 'parti' ? 0 : Date.now()
      d.etat('ouvert', vu > 0)
    }
    if (m.g !== 'la' && m.g !== 'parti') d.recevoir(m.g, m.d)
  }
  const battre = () => {
    if (!ouvert) return
    poster({ de: moi, g: 'la' })
    if (vu && Date.now() - vu > 4000) d.etat('ouvert', false)
  }
  const pouls = setInterval(battre, 700)
  setTimeout(() => { d.etat('ouvert', d.la); battre() }, 0)
  const partir = () => ouvert && bc.postMessage({ de: moi, g: 'parti' })
  addEventListener('pagehide', partir)
  return {
    envoyer: (g, donnees) => poster({ de: moi, g, d: donnees }),
    ecouter: d.ecouter,
    presence: d.presence,
    fermer() {
      partir()
      ouvert = false
      clearInterval(pouls)
      removeEventListener('pagehide', partir)
      bc.close()
    },
  }
}
