import { describe, expect, it, vi } from 'vitest'
import { JEUX } from '.'
import { alea } from '../noyau/alea'
import * as construis from './construis/logique'
import * as cuisine from './cuisine/logique'
import * as bombe from './desamorceur/logique'
import * as guide from './guide/logique'
import * as inter from './interrupteurs/logique'
import * as miroir from './miroir/logique'
import * as moities from './moities/logique'
import * as quiz from './quiz/logique'
import { retenir } from './quiz/memoire'
import { NOTRES, THEMES, TOUTES } from './quiz/questions'
import { poser } from './quiz/Vue'

const GRAINES = Array.from({ length: 150 }, (_, i) => i * 7919 + 3)

describe('catalogue', () => {
  it('dix jeux coop et les échecs, chacun rejouable avec la même graine et léger à envoyer', () => {
    expect(JEUX).toHaveLength(11)
    for (const j of JEUX) j.niveaux.forEach((_, n) => {
      const a = JSON.stringify(j.creer(n, 42))
      expect(JSON.stringify(j.creer(n, 42)), `${j.id} ${n}`).toBe(a)
      expect(a.length, j.id).toBeLessThan(20_000)
      expect(j.bilan(j.creer(n, 42), 0), `${j.id} ${n} déjà fini`).toBeNull()
    })
  })
  it('une action inconnue ou mal formée ne change rien et ne plante pas', () => {
    for (const j of JEUX) for (const a of [{ type: 'x' }, { type: 'aller', d: 9 }, { type: 'aller' }, { type: 'choisir', n: 0, r: 99 }, { type: 'poser', c: 999, couleur: 0 }, { type: 'portail' }, { type: 'couper', m: 99, fil: 0 }]) {
      const s = j.creer(0, 1)
      expect(j.agir(s, a, 0, 1000), `${j.id} ${JSON.stringify(a)}`).toBe(s)
    }
  })
})

describe('Désamorceur', () => {
  const resoudre = (s: bombe.Etat): bombe.Etat => {
    s.modules.forEach((m, i) => {
      const jouer = (a: bombe.Action, t = 1000) => { s = bombe.agir(s, a, 0, t) }
      if (m.type === 'fils') jouer({ m: i, type: 'couper', fil: bombe.filACouper(s.manuel, m.fils, s.serie) })
      if (m.type === 'symboles') for (const x of bombe.colonneDe(s.manuel, m.touches).filter((x) => m.touches.includes(x))) jouer({ m: i, type: 'touche', s: x })
      if (m.type === 'code') { const c = s.manuel.codes; jouer({ m: i, type: 'code', code: c.table[c.lampes.indexOf(m.lampe)][c.lettres.indexOf(m.lettre)] }) }
      if (m.type === 'bouton') {
        const c = String(bombe.chiffreBouton(s.manuel, m))
        let t = 1000
        while (!bombe.chrono(s.limite - t).includes(c)) t += 1000
        expect(t).toBeLessThan(61_000)
        jouer({ m: i, type: 'appuyer', reste: s.limite - t }, t)
      }
      if (m.type === 'labyrinthe') {
        const { murs } = s.manuel.labyrinthes.find((l) => l.repere === m.repere)!
        const pere = new Map<number, [number, number] | null>([[m.pos, null]])
        const file = [m.pos]
        for (const c of file) for (let d = 0; d < 4; d++) { const v = bombe.voisin(c, d); if (v >= 0 && !(murs[c] & (1 << d)) && !pere.has(v)) { pere.set(v, [c, d]); file.push(v) } }
        const chemin: number[] = []
        for (let k = pere.get(m.but); k; k = pere.get(k[0])) chemin.unshift(k[1])
        for (const d of chemin) jouer({ m: i, type: 'bouger', d: d as 0 })
      }
    })
    return s
  }
  it('toute bombe se désamorce avec son manuel, sans erreur', () => {
    for (const g of GRAINES) for (let n = 0; n < 6; n++) {
      const s = resoudre(bombe.creer(n, g))
      expect(s.erreurs).toBe(0)
      expect(bombe.bilan(s, 1000)?.gagne).toBe(true)
    }
  })
  it('une seule colonne contient les quatre symboles', () => {
    for (const g of GRAINES) {
      const s = bombe.creer(0, g)
      const m = s.modules.find((x) => x.type === 'symboles')!
      expect(s.manuel.colonnes.filter((c) => m.type === 'symboles' && m.touches.every((t) => c.includes(t)))).toHaveLength(1)
    }
  })
  it('erreurs, temps écoulé, et le manuel ne peut pas agir', () => {
    let s = bombe.creer(0, 5)
    const i = s.modules.findIndex((m) => m.type === 'code')
    expect(bombe.agir(s, { m: i, type: 'code', code: '000' }, 1, 0)).toBe(s)
    for (let k = 0; k < 3; k++) s = bombe.agir(s, { m: i, type: 'code', code: '000' }, 0, 0)
    expect(bombe.bilan(s, 0)?.gagne).toBe(false)
    expect(bombe.bilan(bombe.creer(0, 5), 240_000)?.gagne).toBe(false)
  })
})

describe('Deux Moitiés', () => {
  it('les deux moitiés réunies donnent la réponse', () => {
    for (const g of GRAINES) for (let n = 0; n < 6; n++) {
      let s = moities.creer(n, g)
      for (const x of s.serrures) {
        const v = x.vues as any[] // eslint-disable-line @typescript-eslint/no-explicit-any
        const de = (k: string) => v.find((y) => y[k])[k]
        if (x.type === 'segments') {
          const r = v[0].traits.map((t: string, i: number) => moities.SEGMENTS.findIndex((q) => [...q].sort().join('') === [...t, ...v[1].traits[i]].sort().join('')))
          expect(r.join('')).toBe(x.reponse)
        }
        if (x.type === 'chiffre') expect(de('suite').map((f: string) => de('table').find((l: [string, number]) => l[0] === f)[1]).join('')).toBe(x.reponse)
        if (x.type === 'chemin') {
          let c = v.find((y) => y.pas).depart
          let mot = de('grille')[c]
          for (const p of de('pas')) { c += ({ '↑': -5, '→': 1, '↓': 5, '←': -1 } as Record<string, number>)[p]; mot += de('grille')[c] }
          expect(mot).toBe(x.reponse)
        }
        if (x.type === 'balance') expect(x.reponse).toMatch(/^[1-9]{3}$/)
        if (x.type === 'commun') expect(v[0].images.filter((i: string) => v[1].images.includes(i))).toEqual([x.reponse])
        s = moities.agir(s, { type: 'repondre', n: s.n, texte: ` ${x.reponse.toLowerCase()} ` }, 0, 0)
      }
      expect(moities.bilan(s, 0)?.gagne).toBe(true)
    }
  })
  it('une réponse arrivée en retard ne compte pas pour la serrure suivante', () => {
    const s = moities.creer(0, 1)
    expect(moities.agir(s, { type: 'repondre', n: 1, texte: 'x' }, 1, 0)).toBe(s)
  })
})

describe('Interrupteurs', () => {
  it.each(inter.PLANS.map((p, i) => [i + 1, p] as const))('niveau %i : solution de la longueur annoncée, impossible sans les plaques', (_, p) => {
    expect(inter.plusCourt(p)).toBe(p.par)
    expect(inter.plusCourt({ ...p, c: p.c.replace(/[abc]/g, '.') })).toBeNull()
  })
})

describe('Miroir', () => {
  it.each(miroir.PLANS.map((p, i) => [i, p] as const))('niveau %i : solution de la longueur annoncée, à deux', (i, p) => {
    const r = miroir.plusCourt(p.gauche, p.droite)!
    expect(r.n).toBe(p.par)
    expect(new Set(r.chemin.map((d) => d % 2)).size).toBe(2) // les deux joueurs sont utiles
    let s = miroir.creer(i)
    for (const d of r.chemin) s = miroir.agir(s, { type: 'aller', d: d as 0 }, d % 2 ? 0 : 1, 0)
    expect(miroir.bilan(s)).toMatchObject({ gagne: true, etoiles: 3 })
  })
  it('chacun ne commande que son axe', () => {
    const s = miroir.creer(0)
    expect(miroir.agir(s, { type: 'aller', d: 0 }, 0, 0)).toBe(s)
    expect(miroir.agir(s, { type: 'aller', d: 1 }, 1, 0)).toBe(s)
  })
})

describe('Guide aveugle', () => {
  it('toute carte tirée au sort peut être finie, garde compris', () => {
    for (const g of GRAINES.slice(0, 60)) for (let n = 0; n < 6; n++) {
      const s = guide.creer(n, g)
      expect(guide.faisable(s)).toBe(true)
      expect(new Set([s.sortie, s.depart, ...s.cles, ...s.pieges]).size).toBe(2 + s.cles.length + s.pieges.length)
    }
  }, 30_000)
  it('un piège coûte un cœur et ramène au départ ; le guide ne marche pas', () => {
    const s = guide.creer(0, 9)
    const [p] = s.pieges
    const d = [-s.l, 1, s.l, -1].findIndex((v) => s.murs[p + v] === '.')
    const a = guide.agir({ ...s, pos: p + [-s.l, 1, s.l, -1][d] }, { type: 'aller', d: ((d + 2) % 4) as 0 }, 0, 1000)
    expect(a).toMatchObject({ coeurs: 2, pos: s.depart })
    expect(guide.agir(s, { type: 'aller', d: 1 }, 1, 1000)).toBe(s)
  })
})

describe('Construis-le', () => {
  it('copie juste = gagné, et seul le bâtisseur touche aux blocs', () => {
    let s = construis.creer(3, 4)
    expect(construis.agir(s, { type: 'poser', c: 0, couleur: 0 }, 0)).toBe(s)
    s.modele.forEach((p, c) => p.forEach((couleur) => { s = construis.agir(s, { type: 'poser', c, couleur }, 1) }))
    s = construis.agir(s, { type: 'verifier' }, 1)
    expect(construis.bilan(s, 1000)).toMatchObject({ gagne: true, etoiles: 3 })
  })
  it('cinq essais ratés = perdu', () => {
    let s = construis.creer(0, 4)
    for (let i = 0; i < 5; i++) {
      s = construis.agir(s, { type: i % 2 ? 'retirer' : 'poser', c: 0, couleur: 0 }, 1)
      if (!s.piles[0].length) s = construis.agir(s, { type: 'poser', c: 1, couleur: 0 }, 1)
      s = construis.agir(s, { type: 'verifier' }, 1)
    }
    expect(construis.bilan(s, 1000)?.gagne).toBe(false)
  })
})

describe('Quiz', () => {
  it('assez de questions, toutes avec un prénom à placer', () => {
    for (const t of THEMES) {
      expect(t.questions.length).toBeGreaterThanOrEqual(quiz.NB)
      for (const q of t.questions) {
        expect(q.q.split('…'), q.q).toHaveLength(2)
        expect(q.q, q.q).toMatch(/^\p{Lu}.*\s\?$/u)
        expect(q.r, q.q).toHaveLength(4)
        expect(new Set(q.r).size, q.q).toBe(4)
        // Une réponse ne contient jamais « … » : le prénom n'y serait pas mis. Pas de « (e) » non plus.
        for (const r of [q.q, ...q.r]) expect(r, q.q).not.toMatch(/\(e\)|'|\s{2}/)
        for (const r of q.r) expect(r, q.q).not.toContain('…')
      }
    }
    expect(new Set(TOUTES.map((q) => q.q)).size).toBe(TOUTES.length)
    expect(TOUTES.length).toBeGreaterThanOrEqual(350)
  })
  it('met le prénom avec l’élision', () => {
    expect(poser('Quelle est la saison préférée de … ?', 'Anna')).toBe('Quelle est la saison préférée d’Anna ?')
    expect(poser('Où est-ce que … se sent le mieux ?', 'Hugo')).toBe('Où est-ce qu’Hugo se sent le mieux ?')
    expect(poser('Où est-ce que … se sent le mieux ?', 'Max')).toBe('Où est-ce que Max se sent le mieux ?')
  })
  it('ne repose pas une question avant d’avoir fait le tour du thème', () => {
    const boite = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => boite.get(k) ?? null, setItem: (k: string, v: string) => void boite.set(k, v) })
    try {
      const vues = new Set<string>()
      const parties = Math.floor(THEMES[0].questions.length / quiz.NB)
      for (let g = 0; g < parties; g++) for (const m of quiz.creer(0, g).manches) { vues.add(m.q.q); retenir(m.q.q) }
      expect(vues.size).toBe(parties * quiz.NB)
      // Le tour fini, la partie d'après reste complète et reprend par les plus anciennes.
      expect(quiz.creer(0, 99).manches).toHaveLength(quiz.NB)
    } finally { vi.unstubAllGlobals() }
  })
  it('« Nos questions » : d’abord celles du duo, complétées jusqu’à dix', () => {
    const perso = (n: number) => Array.from({ length: n }, (_, i) => ({ q: `Question ${i} ?`, r: ['Oui', 'Non'] }))
    const miennes = (n: number) => quiz.creer(NOTRES, 5, perso(n)).manches.filter((m) => m.q.r.length === 2 && m.q.q.startsWith('Question ')).length
    expect([0, 1, 9, 10, 30].map(miennes)).toEqual([0, 1, 9, 10, 10])
    for (const p of [undefined, perso(3)]) expect(new Set(quiz.creer(NOTRES, 5, p).manches.map((m) => m.q.q)).size).toBe(quiz.NB)
    expect(JEUX.find((j) => j.id === 'quiz')!.niveaux[NOTRES]).toBe('Nos questions')
  })
  it('compte les accords, une seule réponse par personne', () => {
    let s = quiz.creer(0, 1)
    for (let i = 0; i < quiz.NB; i++) {
      s = quiz.agir(s, { type: 'choisir', n: i, r: 1 }, 0)
      expect(quiz.agir(s, { type: 'choisir', n: i, r: 2 }, 0)).toBe(s)
      expect(quiz.agir(s, { type: 'suite', n: i }, 0)).toBe(s)
      s = quiz.agir(s, { type: 'choisir', n: i, r: i < 8 ? 1 : 0 }, 1)
      s = quiz.agir(s, { type: 'suite', n: i }, 1)
    }
    expect(quiz.bilan(s)).toMatchObject({ gagne: true, etoiles: 3, score: 80 })
  })
})

describe('Cuisine', () => {
  /** Deux cuisiniers automatiques, lents (un geste toutes les 350 ms), qui se passent les choses par le milieu. */
  const robots = (niveau: number, graine: number) => {
    const n = cuisine.NIVEAUX[niveau]
    let s = cuisine.creer(niveau, graine)
    const hasard = alea(graine)
    const D = [-n.l, 1, n.l, -1]
    const zone = (r: number) => {
      const v = new Set([n.departs[r]])
      for (const c of v) for (const d of D) if (n.c[c + d] === '.') v.add(c + d)
      return v
    }
    const zones = [zone(0), zone(1)]
    const atteint = (r: number, f: number) => D.some((d) => zones[r].has(f - d))
    /** Un pas vers la case d'où l'on touche `f`, ou l'action si on y est. */
    const vers = (r: 0 | 1, f: number): cuisine.Action | null => {
      const moi = s.cuisiniers[r]
      const autre = s.cuisiniers[1 - r].pos
      const direct = D.findIndex((d) => moi.pos + d === f)
      if (direct >= 0) return moi.d === direct ? { type: 'agir' } : { type: 'aller', d: direct as 0 }
      const prem = new Map<number, number>([[moi.pos, -1]])
      for (const c of prem.keys()) {
        if (c !== moi.pos && D.some((d) => c + d === f)) return { type: 'aller', d: prem.get(c) as 0 }
        for (let k = 0; k < 4; k++) { const v = c + D[k]; if (n.c[v] === '.' && v !== autre && !prem.has(v)) prem.set(v, c === moi.pos ? k : prem.get(c)!) }
      }
      return null
    }
    const cases = (c: string) => [...n.c].flatMap((x, i) => (x === c ? [i] : []))
    const plans = cases('#')
    const commun = plans.filter((i) => atteint(0, i) && atteint(1, i))
    const vide = (l: number[], r: number) => l.filter((i) => !s.objets[i] && atteint(r, i))
    for (let t = 0; t < cuisine.DUREE; t += 175) {
      s = cuisine.tic(s, t)
      const r = ((t / 175) % 2) as 0 | 1
      const cmd = s.commandes[0]
      if (!cmd) continue
      const plat = cuisine.RECETTES[cmd.r].plat
      const main = s.cuisiniers[r].main
      const surPlans = Object.entries(s.objets).map(([i, o]) => ({ i: +i, o }))
      const assiette = surPlans.find((x) => x.o.k === 'assiette')
      const mainAssiette = s.cuisiniers.some((c) => c.main?.k === 'assiette')
      const dedans = (assiette?.o ?? s.cuisiniers.find((c) => c.main?.k === 'assiette')?.main) as { plat: string[] } | undefined
      let but: number | undefined
      if (main?.k === 'assiette') {
        const fini = plat.every((x) => main.plat.includes(x))
        const e = cases('E').find((i) => atteint(r, i))
        but = fini && e !== undefined ? e : vide(commun.length ? commun : plans, r)[0]
      } else if (main) {
        const E = main
        if (E.coups < 0 || (dedans && dedans.plat.includes(E.i))) but = cases('X').find((i) => atteint(r, i)) ?? vide(commun, r)[0]
        else if (E.pret) but = assiette && atteint(r, assiette.i) ? assiette.i : vide(commun, r)[0]
        else but = vide(cases(E.i === 'steak' ? 'F' : 'B'), r)[0] ?? vide(commun, r)[0]
      } else {
        const complet = assiette && plat.every((x) => (assiette.o as { plat: string[] }).plat.includes(x as never))
        const manque = plat.filter((x) => !dedans?.plat.includes(x))
        const deja = (x: string) => surPlans.some((y) => y.o.k === 'ing' && y.o.i === x) || s.cuisiniers.some((c) => c.main?.k === 'ing' && c.main.i === x)
        const planche = surPlans.find((x) => n.c[x.i] === 'B' && atteint(r, x.i))
        const cuit = surPlans.find((x) => n.c[x.i] === 'F' && cuisine.cuisson(x.o, t) !== 'cru' && atteint(r, x.i))
        const pose = surPlans.find((x) => x.o.k === 'ing' && n.c[x.i] === '#' && atteint(r, x.i) && (x.o.pret ? assiette && atteint(r, assiette.i) : (x.o.i === 'steak' ? vide(cases('F'), r) : vide(cases('B'), r)).length))
        if (complet && atteint(r, assiette.i) && cases('E').some((i) => atteint(r, i))) but = assiette.i
        else if (!assiette && !mainAssiette) but = cases('A').find((i) => atteint(r, i))
        else if (planche) but = planche.i
        else if (cuit) but = cuit.i
        else if (pose) but = pose.i
        else for (const x of manque) if (!deja(x)) { const c = Object.entries(cuisine.CAISSES).find(([, v]) => v === x)![0]; but = cases(c).find((i) => atteint(r, i)); if (but !== undefined) break }
      }
      // Rien à faire ou passage bouché : un pas de côté au hasard, pour ne pas gêner l'autre.
      const a = (but === undefined ? null : vers(r, but)) ?? { type: 'aller' as const, d: hasard.entier(4) as 0 }
      s = cuisine.agir(s, a, r, t)
    }
    return s
  }
  it.each(cuisine.NIVEAUX.map((_, i) => i))('cuisine %i : deux robots lents servent assez pour une étoile', (n) => {
    const points = [1, 2, 3].map((g) => robots(n, g).points)
    expect(Math.min(...points), points.join()).toBeGreaterThanOrEqual(cuisine.NIVEAUX[n].paliers[0])
  })
  it('un steak oublié brûle', () => {
    const o: cuisine.Objet = { k: 'ing', i: 'steak', pret: false, coups: 0, feu: 0 }
    expect([1000, 6000, 14_000].map((t) => cuisine.cuisson(o, t))).toEqual(['cru', 'cuit', 'brule'])
  })
})

it('chaque niveau d’un jeu a son propre nom', () => {
  for (const j of JEUX) expect(new Set(j.niveaux).size, j.nom).toBe(j.niveaux.length)
})
