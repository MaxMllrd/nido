import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as c from './coffre'
import { creerCommun, inviter, quitter, rejoindre } from './commun'
import { deposer, emporter } from './demenagement'
import { effacer, effacerNote, enregistrer, envoyerVers, lire, nouvelleNote, ouvrirSession, rangerDiscussion, rangerTexte, reglerIa, type Session } from './depot'
import { arbre, creerDossiers, deplacerNote, lireSchema, nettoyerChemin, renommerDossier } from './dossiers'
import { fichiers, zip } from './export'
import { citees, Conversation, message, ordre, requeteDe, type Acces, type Demande, type Joint, type Offre } from './ia'
import { ouvrirZip } from './lecture'
import { localMemoire } from './local'
import { Conflit, HorsLigne, type Magasin, type MagasinBlocs } from './magasin'
import { deposerFichier, effacerFichiers, ouvrirFichier } from './fichiers'
import { choisir, decouper, relire, sommaire, suiteDe, tousLesPassages } from './passages'
import { aRanger, demandeDeRangement, lireRangement } from './rangement'
import { brut, chercher, extrait } from './recherche'
import { ecrireRiche, lireRiche } from './riche'
import { BasePerdue, rendreLaBase, synchroniser } from './synchro'
import type { Bloc, Coffre, Discussion, Enveloppe, Note } from './types'

/** Un faux serveur, avec les mêmes règles que la base : révisions qui se suivent, membres, invitations à usage unique. */
class Serveur {
  allume = true
  /** Écrit, puis perd la réponse en route. */
  perdreReponse = false
  avantEcriture: (() => Promise<void>) | null = null
  coffres = new Map<string, Coffre>()
  tables = new Map<string, Map<string, Bloc>>()
  membres = new Map<string, Set<string>>()
  /** « document/numéro » : à qui, et quoi. */
  fichiers = new Map<string, { a: string; donnees: string }>()
  invitations = new Map<string, { empreinte: string; enveloppe: Enveloppe }>()

  table(nom: string) {
    let t = this.tables.get(nom)
    if (!t) this.tables.set(nom, (t = new Map()))
    return t
  }
  private repondre() {
    if (!this.allume) throw new HorsLigne()
  }
  private async ecrire(f: () => void) {
    this.repondre()
    const avant = this.avantEcriture
    this.avantEcriture = null
    await avant?.()
    f()
    if (this.perdreReponse) {
      this.perdreReponse = false
      throw new HorsLigne()
    }
  }
  private blocs(nom: string, droit: () => boolean): MagasinBlocs {
    const voir = () => { this.repondre(); return droit() ? this.table(nom) : new Map<string, Bloc>() }
    return {
      lireIndex: async () => new Map([...voir().values()].map((b) => [b.id, b.revision])),
      lireBlocs: async (ids) => ids.flatMap((i) => voir().get(i) ?? []),
      ajouterBloc: (b) => this.ecrire(() => {
        if (!droit()) throw new Error('refusé')
        if (this.table(nom).has(b.id)) throw new Conflit()
        this.table(nom).set(b.id, b)
      }),
      remplacerBloc: (b) => this.ecrire(() => {
        if (voir().get(b.id)?.revision !== b.revision - 1) throw new Conflit()
        this.table(nom).set(b.id, b)
      }),
      fichiers: {
        ajouter: async (id, n, donnees) => { this.repondre(); if (!droit()) throw new Error('refusé'); this.fichiers.set(`${id}/${n}`, { a: nom, donnees }) },
        lire: async (id, n) => { this.repondre(); const f = this.fichiers.get(`${id}/${n}`); return f?.a === nom && droit() ? f.donnees : null },
        effacer: async (id) => { this.repondre(); for (const [k, f] of this.fichiers) if (k.startsWith(id) && f.a === nom) this.fichiers.delete(k) },
        copier: async (de, vers) => { this.repondre(); for (const [k, f] of [...this.fichiers]) if (k.startsWith(de)) this.fichiers.set(k.replace(de, vers), { a: nom, donnees: f.donnees }) },
      },
    }
  }
  magasin(u: string): Magasin {
    const membre = (id: string) => this.membres.get(id)?.has(u) ?? false
    const trouver = async (preuve: string) => {
      this.repondre()
      const o = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(preuve)))
      const h = [...o].map((x) => x.toString(16).padStart(2, '0')).join('')
      return [...this.invitations].find(([, i]) => i.empreinte === h)
    }
    return {
      ...this.blocs(u, () => true),
      jeton: async () => `jeton-${u}`,
      confirmer: async () => {},
      lireCoffre: async () => { this.repondre(); return this.coffres.get(u) ?? null },
      creerCoffre: async (x) => { this.repondre(); this.coffres.set(u, x) },
      changerCoffre: async (x) => { this.repondre(); this.coffres.set(u, { ...x, revision: x.revision + 1 }) },
      effacerTout: async () => { this.repondre(); this.coffres.delete(u); this.tables.delete(u) },
      communs: {
        ouvrir: (id) => this.blocs(id, () => membre(id)),
        creer: async (id) => { this.repondre(); if (this.membres.has(id)) throw new Error('existe'); this.membres.set(id, new Set([u])) },
        personnes: async (id) => { this.repondre(); return membre(id) ? this.membres.get(id)!.size : 0 },
        inviter: async (id, empreinte, enveloppe) => { this.invitations.set(id, { empreinte, enveloppe }); return '' },
        annuler: async (id) => void this.invitations.delete(id),
        invitation: async (p) => { const t = await trouver(p); return t ? { commun: t[0], enveloppe: t[1].enveloppe } : null },
        rejoindre: async (p) => { const t = await trouver(p); if (!t) throw new Error('expiré'); this.invitations.delete(t[0]); this.membres.get(t[0])!.add(u) },
        quitter: async (id) => { this.repondre(); this.membres.get(id)?.delete(u); if (!this.membres.get(id)?.size) { this.membres.delete(id); this.tables.delete(id) } },
      },
    }
  }
}

async function personne(serveur: Serveur, u: string) {
  const cle = await c.cleDeBlocs(c.hasard(32))
  serveur.coffres.set(u, { selPrf: '', enveloppes: [], revision: 1 })
  return { appareil: (): Session => ouvrirSession(u, serveur.magasin(u), localMemoire(), cle) }
}
const note = (titre: string, texte = ''): Note => ({ ...nouvelleNote(), titre, texte })
const titres = async (s: Session) => (await lire(s)).perso.notes.map((n) => n.titre).sort()
const communes = async (s: Session) => (await lire(s)).commun?.notes.map((n) => n.titre).sort()

async function duo() {
  const serveur = new Serveur()
  const max = (await personne(serveur, 'max')).appareil()
  const lea = (await personne(serveur, 'lea')).appareil()
  await creerCommun(max)
  const { code } = await inviter(max.magasin.communs, (await lire(max)).commun!.ref)
  await rejoindre(lea, code)
  return { serveur, max, lea, code }
}

describe('chiffrement', () => {
  it('le code de secours ouvre, un autre non', async () => {
    const brute = c.hasard(32)
    const code = c.nouveauCode()
    const env = await c.fermer(brute, c.secretDuCode(c.normaliserCode(code)!), 'max', { genre: 'secours', nom: 'x' })
    const coffre: Coffre = { selPrf: '', enveloppes: [env], revision: 1 }
    expect(await c.ouvrirAvecCode(coffre, code.toLowerCase().replaceAll('-', ' '), 'max')).toEqual(brute)
    await expect(c.ouvrirAvecCode(coffre, c.nouveauCode(), 'max')).rejects.toThrow("n'ouvre pas")
    await expect(c.ouvrirAvecCode(coffre, code, 'lea')).rejects.toThrow()
  })
  it('un bloc ne se lit ni sous un autre identifiant, ni une autre révision, ni une autre base', async () => {
    const cle = await c.cleDeBlocs(c.hasard(32))
    const b = await c.chiffrer(cle, 'max', 'a', 1, { genre: 'vide' })
    expect(await c.dechiffrer(cle, 'max', b)).toEqual({ genre: 'vide' })
    await expect(c.dechiffrer(cle, 'max', { ...b, id: 'b' })).rejects.toThrow()
    await expect(c.dechiffrer(cle, 'max', { ...b, revision: 2 })).rejects.toThrow()
    await expect(c.dechiffrer(cle, 'commun:max', b)).rejects.toThrow()
  })
  it('le serveur ne voit aucun mot', async () => {
    const serveur = new Serveur()
    const s = (await personne(serveur, 'max')).appareil()
    await enregistrer(s, s.perso, note('Anniversaire surprise', 'le lieu secret'))
    await synchroniser(s)
    const vu = [...serveur.table('max').values()].map((b) => atob(b.donnees)).join()
    expect(vu).not.toMatch(/Anniversaire|secret|note/)
  })
})

describe('synchronisation', () => {
  it('écrire serveur éteint, puis tout retrouver sur un autre appareil', async () => {
    const serveur = new Serveur()
    const max = await personne(serveur, 'max')
    const [a, b] = [max.appareil(), max.appareil()]
    serveur.allume = false
    const { note: n } = await enregistrer(a, a.perso, note('Un'))
    await enregistrer(a, a.perso, { ...n, texte: 'suite' })
    await expect(synchroniser(a)).rejects.toBeInstanceOf(HorsLigne)
    expect(await lire(a)).toMatchObject({ enAttente: 1, perso: { notes: [{ titre: 'Un', texte: 'suite' }] } })
    serveur.allume = true
    await synchroniser(a)
    await synchroniser(b)
    expect((await lire(a)).enAttente).toBe(0)
    expect((await lire(b)).perso.notes[0]).toMatchObject({ titre: 'Un', texte: 'suite' })
  })
  it('deux appareils changent la même note : les deux versions restent', async () => {
    const serveur = new Serveur()
    const max = await personne(serveur, 'max')
    const [a, b] = [max.appareil(), max.appareil()]
    const { note: n } = await enregistrer(a, a.perso, note('Liste', 'départ'))
    await synchroniser(a)
    await synchroniser(b)
    await enregistrer(a, a.perso, { ...n, texte: 'version A' })
    await enregistrer(b, b.perso, { ...n, texte: 'version B' })
    await synchroniser(a)
    await synchroniser(b)
    await synchroniser(a)
    for (const s of [a, b]) {
      expect((await lire(s)).perso.notes.map((x) => `${x.titre} : ${x.texte}`).sort()).toEqual(['Liste (copie) : version B', 'Liste : version A'])
      expect((await lire(s)).enAttente).toBe(0)
    }
  })
  it('réponse perdue en route : pas de copie en double', async () => {
    const serveur = new Serveur()
    const a = (await personne(serveur, 'max')).appareil()
    const { note: n } = await enregistrer(a, a.perso, note('Une'))
    serveur.perdreReponse = true
    await expect(synchroniser(a)).rejects.toBeInstanceOf(HorsLigne)
    await synchroniser(a)
    await enregistrer(a, a.perso, { ...n, titre: 'Une bis' })
    serveur.perdreReponse = true
    await expect(synchroniser(a)).rejects.toBeInstanceOf(HorsLigne)
    await synchroniser(a)
    expect(await titres(a)).toEqual(['Une bis'])
  })
  it('écrire pendant l’envoi ne perd rien', async () => {
    const serveur = new Serveur()
    const max = await personne(serveur, 'max')
    const [a, b] = [max.appareil(), max.appareil()]
    const { note: n } = await enregistrer(a, a.perso, note('Une'))
    serveur.avantEcriture = async () => void (await enregistrer(a, a.perso, { ...n, texte: 'tapé pendant' }))
    await synchroniser(a)
    expect(await lire(a)).toMatchObject({ enAttente: 1, perso: { notes: [{ texte: 'tapé pendant' }] } })
    await synchroniser(a)
    await synchroniser(b)
    expect((await lire(b)).perso.notes).toMatchObject([{ titre: 'Une', texte: 'tapé pendant' }])
  })
  it('effacée ici, modifiée là-bas : la version modifiée reste ; l’inverse aussi', async () => {
    const serveur = new Serveur()
    const max = await personne(serveur, 'max')
    const [a, b] = [max.appareil(), max.appareil()]
    const { note: n } = await enregistrer(a, a.perso, note('Une'))
    const { note: m } = await enregistrer(a, a.perso, note('Deux'))
    await synchroniser(a)
    await synchroniser(b)
    await effacer(a, a.perso, n.id)
    await effacer(a, a.perso, m.id)
    await enregistrer(b, b.perso, { ...n, texte: 'important' })
    await synchroniser(b)
    await enregistrer(b, b.perso, { ...m, texte: 'aussi' })
    await synchroniser(a)
    await synchroniser(b)
    await synchroniser(a)
    expect(await titres(a)).toEqual(['Deux', 'Une'])
    expect(await titres(b)).toEqual(['Deux', 'Une'])
  })
  it('une note ouverte puis changée ailleurs devient une copie', async () => {
    const a = (await personne(new Serveur(), 'max')).appareil()
    const { note: ouverte } = await enregistrer(a, a.perso, note('Une'))
    await enregistrer(a, a.perso, { ...ouverte, texte: 'ailleurs' })
    const r = await enregistrer(a, a.perso, { ...ouverte, texte: 'ici' })
    expect(r.copie).toBe(true)
    expect(await titres(a)).toEqual(['Une', 'Une (copie)'])
  })
  it('continuer d’écrire après un désaccord : une seule copie, qui suit', async () => {
    const serveur = new Serveur()
    const max = await personne(serveur, 'max')
    const [a, b] = [max.appareil(), max.appareil()]
    const { note: n } = await enregistrer(a, a.perso, note('Une'))
    await synchroniser(a)
    await synchroniser(b)
    await enregistrer(a, a.perso, { ...n, texte: 'A' })
    await synchroniser(a)
    const { note: ouverte } = await enregistrer(b, b.perso, { ...n, texte: 'B' })
    await synchroniser(b)
    await enregistrer(b, b.perso, { ...ouverte, texte: 'B suite' })
    expect((await lire(b)).perso.notes.map((x) => `${x.titre} : ${x.texte}`).sort()).toEqual(['Une (copie) : B suite', 'Une : A'])
  })
  it('le serveur a perdu des notes (vieille sauvegarde) : l’appareil les lui rend', async () => {
    const serveur = new Serveur()
    const max = await personne(serveur, 'max')
    const [a, b] = [max.appareil(), max.appareil()]
    const { note: n } = await enregistrer(a, a.perso, note('Une', '1'))
    await synchroniser(a)
    const sauvegarde = new Map(serveur.table('max'))
    await enregistrer(a, a.perso, { ...n, texte: '2' })
    await enregistrer(a, a.perso, note('Deux'))
    await synchroniser(a)
    serveur.tables.set('max', sauvegarde)
    await synchroniser(a)
    await synchroniser(b)
    expect((await lire(b)).perso.notes.map((x) => x.titre + x.texte).sort()).toEqual(['Deux', 'Une2'])
  })
  it('deux appareils rendent la même note : la plus récente gagne, l’écriture en attente devient une copie', async () => {
    const serveur = new Serveur()
    const max = await personne(serveur, 'max')
    const [a, b] = [max.appareil(), max.appareil()]
    let n = (await enregistrer(a, a.perso, note('Une', '0'))).note
    for (let i = 1; i < 4; i++) {
      await synchroniser(a)
      n = (await enregistrer(a, a.perso, { ...n, texte: `${i}` })).note
    }
    await synchroniser(a)
    await synchroniser(b)
    serveur.table('max').clear()
    await synchroniser(a)
    await new Promise((r) => setTimeout(r, 2))
    await enregistrer(a, a.perso, { ...n, texte: 'après la panne' })
    await synchroniser(a)
    const c2 = max.appareil()
    await c2.local.garder('perso', await b.local.blocs('perso'))
    await enregistrer(c2, c2.perso, { ...n, texte: 'en attente' })
    await synchroniser(b)
    expect((await lire(b)).perso.notes.map((x) => x.texte)).toEqual(['après la panne'])
    await synchroniser(c2)
    expect((await lire(c2)).perso.notes.map((x) => x.texte).sort()).toEqual(['après la panne', 'en attente'])
  })
  it('serveur vide : rien n’est effacé, la base se remet depuis l’appareil', async () => {
    const { serveur, max, lea } = await duo()
    await enregistrer(max, max.perso, note('À moi'))
    await enregistrer(max, (await lire(max)).commun!.espace, note('À nous'))
    await synchroniser(max)
    await synchroniser(lea)
    const vide = new Serveur()
    Object.assign(serveur, { coffres: vide.coffres, tables: vide.tables, membres: vide.membres })
    await expect(synchroniser(max)).rejects.toBeInstanceOf(BasePerdue)
    expect(await titres(max)).toEqual(['À moi'])
    await rendreLaBase(max, 'perso')
    expect(serveur.table('max').size).toBe(2)
    expect(await communes(max)).toEqual(['À nous'])
  })
})

describe('trois bases', () => {
  it('chacun la sienne, plus la commune', async () => {
    const { serveur, max, lea, code } = await duo()
    await enregistrer(max, max.perso, note('Cadeau pour Léa'))
    await enregistrer(max, (await lire(max)).commun!.espace, note('Vacances'))
    await synchroniser(max)
    await synchroniser(lea)
    expect(await titres(lea)).toEqual([])
    expect(await communes(lea)).toEqual(['Vacances'])
    const intrus = (await personne(serveur, 'intrus')).appareil()
    await expect(rejoindre(intrus, code)).rejects.toThrow('déjà utilisé')
  })
  it('déplacer : l’original ne part qu’une fois la copie arrivée', async () => {
    const { serveur, max, lea } = await duo()
    const { note: n } = await enregistrer(max, max.perso, note('À partager'))
    await synchroniser(max)
    await envoyerVers(max, max.perso, (await lire(max)).commun!.espace, n, true)
    expect(await titres(max)).toEqual([])
    // La copie n'arrive pas : l'original doit rester lisible sur le serveur.
    serveur.membres.get((await lire(max)).commun!.ref.id)!.delete('max')
    await expect(synchroniser(max)).rejects.toBeInstanceOf(BasePerdue)
    const b = ouvrirSession('max', max.magasin, localMemoire(), max.perso.cle)
    await synchroniser(b).catch(() => {})
    expect(await titres(b)).toEqual(['À partager'])
    serveur.membres.get((await lire(max)).commun!.ref.id)!.add('max')
    await synchroniser(max)
    await synchroniser(b)
    await synchroniser(lea)
    expect(await titres(b)).toEqual([])
    expect(await communes(lea)).toEqual(['À partager'])
    expect((await lire(max)).enAttente).toBe(0)
  })
  it('quitter : plus rien ici, tout reste à l’autre', async () => {
    const { max, lea } = await duo()
    await enregistrer(max, (await lire(max)).commun!.espace, note('Vacances'))
    await synchroniser(max)
    await quitter(max, (await lire(max)).commun!.ref.id)
    expect((await lire(max)).commun).toBeNull()
    await synchroniser(lea)
    expect(await communes(lea)).toEqual(['Vacances'])
  })
  it('création qui échoue : aucune clé ne traîne', async () => {
    const s = (await personne(new Serveur(), 'max')).appareil()
    s.magasin.communs.creer = async () => { throw new Error('non') }
    await expect(creerCommun(s)).rejects.toThrow('non')
    await synchroniser(s)
    expect((await lire(s)).commun).toBeNull()
  })
})

describe('déménagement par fichier', () => {
  it('chacun dépose son fichier sur un serveur neuf : les trois bases reviennent', async () => {
    const { max, lea } = await duo()
    await enregistrer(max, max.perso, note('À moi'))
    await enregistrer(max, (await lire(max)).commun!.espace, note('À nous'))
    await synchroniser(max)
    await enregistrer(max, max.perso, note('Pas encore envoyée', 'cadeau-secret'))
    await enregistrer(lea, lea.perso, note('À Léa'))
    await synchroniser(lea)
    const tour = new Serveur()
    const arriver = async (s: Session) => {
      const contenu = await (await emporter(s)).text()
      expect(contenu).not.toMatch(/cadeau-secret|envoyée/)
      const local = localMemoire()
      await expect(deposer(contenu, 'autre', local)).rejects.toThrow('autre compte')
      await expect(deposer('{}', s.utilisateur, local)).rejects.toThrow('abîmé')
      expect(await local.lireCoffre()).toBeNull()
      await deposer(contenu, s.utilisateur, local)
      return ouvrirSession(s.utilisateur, tour.magasin(s.utilisateur), local, s.perso.cle)
    }
    const max2 = await arriver(max)
    await rendreLaBase(max2, 'perso')
    const lea2 = await arriver(lea)
    await expect(rendreLaBase(lea2, 'perso')).rejects.toThrow('invitation')
    const { code } = await inviter(max2.magasin.communs, (await lire(max2)).commun!.ref)
    await rejoindre(lea2, code)
    expect(await titres(max2)).toEqual(['Pas encore envoyée', 'À moi'])
    expect(await titres(lea2)).toEqual(['À Léa'])
    await enregistrer(lea2, (await lire(lea2)).commun!.espace, note('Bienvenue'))
    await synchroniser(lea2)
    await synchroniser(max2)
    expect(await communes(max2)).toEqual(['Bienvenue', 'À nous'])
  })
})

describe('recherche', () => {
  const l = [note('Perceuse', 'prêtée à Hugo'), note('Idées', 'Œuvres et perceuses à voir'), { ...note('Site'), lien: 'https://exemple.fr/velo', etiquettes: ['Été'] }].map((n) => ({ note: n }))
  const t = (q: string) => chercher(l, q).map((x) => x.note.titre)
  it('accents, pluriels, étiquettes, adresses, et le titre d’abord', () => {
    expect(t('perceuses')).toEqual(['Perceuse', 'Idées'])
    expect(t('oeuvre')).toEqual(['Idées'])
    expect(t('ete')).toEqual(['Site'])
    expect(t('vélo')).toEqual(['Site'])
    expect(t('perceuse hugo')).toEqual(['Perceuse'])
    expect(t('perceuse xyz')).toEqual([])
    expect(t('  ')).toHaveLength(3)
  })
  it('extrait autour du mot trouvé', () => {
    expect(extrait(note('x', `${'a '.repeat(200)}trésor caché`), 'tresor')).toMatch(/^….*trésor caché$/)
  })
})

describe('IA', () => {
  const joint = (titre: string, texte = 'texte'): Joint => ({ ref: { id: titre, version: 'v', titre }, infos: 'i', texte })
  it('numérote les passages à la suite, et retrouve ceux que la réponse cite', () => {
    const l = ['Un', 'Deux', 'Trois'].map((t) => joint(t))
    expect(message('Et après ?', [l[2]], 3)).toMatch(/^Passages de ma mémoire :\n\n\[3\] Trois[^]*Ma question : Et après \?$/)
    expect(message('Merci', [], 4)).toBe('Ma question : Merci')
    expect(citees('Voir [3], puis [1, 3] et [9].', l).map(({ numero, note: n }) => `${numero} ${n.ref.titre}`)).toEqual(['1 Un', '3 Trois'])
  })
  it('ne prend pour une demande que ce qui en est une', () => {
    expect(requeteDe('CHERCHER : franchise, sinistre')).toEqual({ quoi: 'chercher', mots: 'franchise, sinistre' })
    expect(requeteDe('**SUITE** : [3]')).toEqual({ quoi: 'suite', numero: 3 })
    expect(requeteDe('SOMMAIRE')).toEqual({ quoi: 'sommaire' })
    for (const t of ['La franchise est de 150 € [1].', 'CHERCHER :', 'CHERCHER : a\nLa réponse est b', 'Je vais CHERCHER : a']) expect(requeteDe(t), t).toBeNull()
  })
  it('le réglage suit sur les autres appareils ; le dernier geste gagne', async () => {
    const max = await personne(new Serveur(), 'max')
    const [a, b] = [max.appareil(), max.appareil()]
    await reglerIa(a, { actif: true, motDePasse: 'x' })
    await synchroniser(a)
    await synchroniser(b)
    await reglerIa(a, { actif: false, motDePasse: 'x' })
    await synchroniser(a)
    await reglerIa(b, null)
    await synchroniser(b)
    await synchroniser(a)
    expect((await lire(b)).ia).toEqual((await lire(a)).ia)
    await reglerIa(b, { actif: true, motDePasse: 'y' })
    await synchroniser(b)
    await synchroniser(a)
    expect((await lire(a)).ia).toEqual({ actif: true, motDePasse: 'y' })
  })
})

describe('mise en forme', () => {
  const tour = (m: string) => ecrireRiche(lireRiche(m))
  it('l’aller-retour ne change rien, avec ou sans mise en forme', () => {
    for (const m of ['Un\ndeux\n\ntrois', '# Titre\n\n**gras** et *penché* et ~~barré~~', '- a\n- b\n  - c\n\n1. un\n2. deux', '- [ ] pain\n- [x] lait',
      '> cité\n> suite', 'https://a.fr/_x_y?b=1&c=[2]', 'a\n\n\u00a0\n\nb', '- [ ] un\n- [ ] \u00a0\n- [ ] deux', '']) expect(tour(tour(m))).toBe(tour(m))
    for (const m of ['Un\ndeux\n\ntrois', '**gras** et *penché* et ~~barré~~', '- [ ] pain\n- [x] lait', 'a\n\n\u00a0\n\nb']) expect(tour(m)).toBe(m)
  })
  it('des signes tapés tels quels restent des signes', () => {
    const p = lireRiche('x').type.schema
    const doc = p.node('doc', null, [p.node('paragraph', null, [p.text('- 2*3*4 [x] <b>'), p.node('hard_break'), p.text('# pas un titre')])])
    expect(lireRiche(ecrireRiche(doc)).toJSON()).toEqual(doc.toJSON())
    expect(brut(ecrireRiche(doc))).toBe('- 2*3*4 [x] <b>\n# pas un titre')
  })
  it('ni image, ni HTML', () => {
    expect(JSON.stringify(lireRiche('![x](https://a.fr/i.png) <img src=x>').toJSON())).not.toContain('"image"')
  })
  it('la recherche et l’extrait ignorent les signes', () => {
    expect(brut('## Courses\n- [ ] **pain** complet\n- [x] lait')).toBe('Courses\npain complet\n✓ lait')
    expect(chercher([{ note: note('x', 'le **pa**in') }], 'pain')).toHaveLength(1)
  })
})

describe('documents', () => {
  const doc = () => { const o = new Uint8Array(2_500_000); for (let i = 0; i < o.length; i += 65536) crypto.getRandomValues(o.subarray(i, i + 65536)); return new File([o], 'facture.pdf', { type: 'application/pdf' }) }
  it('chiffré, par morceaux, relu à l’identique ; un morceau échangé se voit', async () => {
    const { serveur, max } = await duo()
    const f = doc()
    const r = await deposerFichier(max.perso, f)
    expect(r.morceaux).toBe(3)
    expect(new Uint8Array(await (await ouvrirFichier(max.perso, r)).arrayBuffer())).toEqual(new Uint8Array(await f.arrayBuffer()))
    const [a, b] = [serveur.fichiers.get(`${r.id}/0`)!, serveur.fichiers.get(`${r.id}/1`)!]
    serveur.fichiers.set(`${r.id}/0`, b).set(`${r.id}/1`, a)
    await expect(ouvrirFichier(max.perso, r)).rejects.toThrow('abîmé')
  })
  it('déplacé dans la commune : l’autre l’ouvre, l’original part ; effacer la note l’efface', async () => {
    const { serveur, max, lea } = await duo()
    const n = { ...note('Facture'), fichiers: [await deposerFichier(max.perso, doc())] }
    const { note: rangee } = await enregistrer(max, max.perso, n)
    await synchroniser(max)
    await envoyerVers(max, max.perso, (await lire(max)).commun!.espace, rangee, true)
    await synchroniser(max)
    await synchroniser(lea)
    const { commun } = await lire(lea)
    expect((await ouvrirFichier(commun!.espace, commun!.notes[0].fichiers![0])).size).toBe(2_500_000)
    expect(serveur.fichiers.size).toBe(3)
    await effacerNote(lea, commun!.espace, commun!.notes[0])
    expect(serveur.fichiers.size).toBe(0)
  })
  it('gardé tant qu’une autre note l’utilise ; serveur éteint, la note reste', async () => {
    const { serveur, max } = await duo()
    const fichiers = [await deposerFichier(max.perso, doc())]
    const { note: a } = await enregistrer(max, max.perso, { ...note('A'), fichiers })
    const { note: b } = await enregistrer(max, max.perso, { ...note('B'), fichiers })
    await effacerNote(max, max.perso, a)
    expect(serveur.fichiers.size).toBe(3)
    serveur.allume = false
    await expect(effacerNote(max, max.perso, b)).rejects.toThrow('ne répond pas')
    expect(await titres(max)).toEqual(['B'])
  })
})

describe('conversations', () => {
  const vide = (): Discussion => ({ id: crypto.randomUUID(), titre: 't', creeLe: '1', modifieLe: '1', echanges: [] })
  afterEach(() => vi.unstubAllGlobals())
  /** Un faux OpenCode : `epuises` répond 402, et `recus` garde ce qui est parti. */
  function opencode() {
    const o = { epuises: new Set<string>(), recus: [] as { session: string; modele: string; texte: string }[], sessions: new Set<string>(), jetons: new Set<string>(), reponses: [] as string[], n: 0 }
    vi.stubGlobal('fetch', async (u: string, q: RequestInit) => {
      const [, , , , session, reste] = u.split('/')
      o.jetons.add((q.headers as Record<string, string>)['x-nido-session'])
      if (q.method === 'POST' && !session) { const id = `s${++o.n}`; o.sessions.add(id); return Response.json({ id }) }
      if (q.method === 'DELETE') { o.sessions.delete(session); return Response.json(true) }
      if (!o.sessions.has(session)) return new Response('{}', { status: 404 })
      const c = JSON.parse(q.body as string) as { model: { modelID: string }; parts: { text: string }[] }
      const m = c.model.modelID
      if (reste && o.epuises.has(m)) return Response.json({ info: { error: { data: { statusCode: 402 } } }, parts: [] })
      o.recus.push({ session, modele: m, texte: c.parts[0].text })
      return Response.json({ info: { tokens: { input: 10 } }, parts: [{ type: 'text', text: o.reponses.shift() ?? `réponse ${o.recus.length}` }] })
    })
    return o
  }
  const offre: Offre = { defauts: ['mistral/a', 'google/b'], modeles: [] }
  const acces: Acces = { utilisateur: 'max', motDePasse: 'x', jeton: async () => 'jeton-max' }
  const joint = (titre: string, texte: string): Joint => ({ ref: { id: titre, version: 'v', titre }, infos: 'i', texte })
  const [un, deux] = [joint('Un', 'texte un'), joint('Deux', 'texte deux')]
  const demande = (question: string, joints: Joint[], plus: Partial<Demande> = {}): Demande =>
    ({ question, joints, nom: 'Plume', offre, modeles: ordre({ actif: true, motDePasse: 'x' }, offre), relire: (n) => [un, deux].find((x) => x.ref.id === n.id), ...plus })

  it('quota épuisé : le modèle suivant reçoit tout le fil, avec les mêmes numéros de passages', async () => {
    const o = opencode()
    const d = vide()
    const c1 = new Conversation(acces)
    d.echanges.push((await c1.demander(d, demande('Q1', [un]))).echange)
    d.echanges.push((await c1.demander(d, demande('Q2', []))).echange)
    expect(o.recus[1].texte).toBe('Ma question : Q2')
    expect(o.jetons).toEqual(new Set(['jeton-max']))
    o.epuises.add('a')
    const { echange } = await c1.demander(d, demande('Q3', [deux]))
    expect(echange).toMatchObject({ modele: 'google/b', relais: true, notes: [{ titre: 'Deux' }] })
    const recu = o.recus[2].texte
    for (const m of ['[1] Un', 'texte un', 'Q1', 'réponse 1', 'Q2', 'réponse 2', '[2] Deux', 'Q3']) expect(recu).toContain(m)
    d.echanges.push(echange)
    // Suite : même modèle, sans tout renvoyer.
    await c1.demander(d, demande('Q4', []))
    expect(o.recus[3]).toMatchObject({ modele: 'b', texte: 'Ma question : Q4' })
    o.epuises.add('b')
    await expect(c1.demander(d, demande('Q5', []))).rejects.toThrow('épuisé')
    c1.fermer()
    expect(o.sessions.size).toBe(0)
  })
  it('la tour a redémarré : la conversation reprend toute seule', async () => {
    const o = opencode()
    const d = vide()
    const c1 = new Conversation(acces)
    const q = (t: string) => demande(t, [], { modeles: ['mistral/z'] })
    d.echanges.push((await c1.demander(d, q('Q1'))).echange)
    o.sessions.clear()
    await c1.demander(d, q('Q2'))
    expect(o.recus[1].texte).toMatch(/Q1[^]*réponse 1[^]*Q2/)
  })
  it('l’IA demande d’autres passages, l’appareil les donne ; elle ne peut pas tourner sans fin', async () => {
    const o = opencode()
    const modeles = ['mistral/r']
    o.reponses.push('CHERCHER : deux', 'C’est le [2].')
    const demandes: unknown[] = []
    const { echange } = await new Conversation(acces).demander(vide(), demande('Q', [un], { modeles, trouver: (r, deja) => { demandes.push(r, deja.length); return { joints: [deux] } } }))
    expect(demandes).toEqual([{ quoi: 'chercher', mots: 'deux' }, 1])
    expect(o.recus[1].texte).toContain('[2] Deux')
    expect(echange).toMatchObject({ reponse: 'C’est le [2].', notes: [{ titre: 'Un' }, { titre: 'Deux' }] })

    o.reponses.push(...Array.from({ length: 9 }, () => 'CHERCHER : encore'))
    const avant = o.recus.length
    await expect(new Conversation(acces).demander(vide(), demande('Q', [], { modeles, trouver: () => ({ joints: [] }) }))).rejects.toThrow('n’a pas trouvé')
    expect(o.recus.length - avant).toBe(5)
  })
  it('quota épuisé au milieu d’une recherche : le suivant a la question et tous les passages', async () => {
    const o = opencode()
    o.reponses.push('CHERCHER : deux')
    const r = new Conversation(acces).demander(vide(), demande('Q', [un], { modeles: ['mistral/m1', 'google/m2'], trouver: () => { o.epuises.add('m1'); return { joints: [deux] } } }))
    expect((await r).echange).toMatchObject({ modele: 'google/m2', notes: [{ titre: 'Un' }, { titre: 'Deux' }] })
    for (const m of ['texte un', 'texte deux', 'Ma question : Q']) expect(o.recus.at(-1)!.texte).toContain(m)
  })
  it('l’ordre des modèles suit le réglage', () => {
    const ia = { actif: true, motDePasse: 'x' }
    expect(ordre(ia, offre)).toEqual(['mistral/a', 'google/b'])
    expect(ordre({ ...ia, modele: 'google/c' }, offre)).toEqual(['google/c', 'mistral/a'])
    expect(ordre({ ...ia, secours: '' }, offre)).toEqual(['mistral/a'])
    expect(ordre({ ...ia, secours: 'mistral/d' }, offre)).toEqual(['mistral/a', 'mistral/d'])
    // Clé Mistral retirée : les modèles choisis chez Mistral ne servent plus.
    const sansMistral: Offre = { defauts: ['google/b'], modeles: [] }
    expect(ordre({ ...ia, modele: 'mistral/c', secours: 'mistral/d' }, sansMistral)).toEqual(['google/b'])
  })
  it('sans clé, on dit où l’ajouter au lieu de poser la question', async () => {
    const o = opencode()
    await expect(new Conversation(acces).demander(vide(), demande('Q', [], { offre: { defauts: [], modeles: [] } }))).rejects.toThrow('pas encore de clé')
    expect(o.recus).toEqual([])
  })
  it('retrouvée ailleurs ; continuée des deux côtés, les deux restent', async () => {
    const max = await personne(new Serveur(), 'max')
    const [a, b] = [max.appareil(), max.appareil()]
    const d = await rangerDiscussion(a, { ...vide(), modifieLe: '2026-01-01' }, null)
    await synchroniser(a)
    await synchroniser(b)
    expect((await lire(b)).discussions).toEqual([d])
    const suite = (s: Session, m: string) => rangerDiscussion(s, { ...d, titre: m, modifieLe: m }, d.modifieLe)
    await suite(a, '2026-01-02')
    await suite(b, '2026-01-03')
    await synchroniser(a)
    await synchroniser(b)
    await synchroniser(a)
    for (const s of [a, b]) expect((await lire(s)).discussions.map((x) => x.titre)).toEqual(['2026-01-03', '2026-01-02'])
    // Ouverte ici, continuée là-bas et déjà synchronisée : la nôtre est rangée à part.
    expect((await suite(a, '2026-01-04')).id).not.toBe(d.id)
  })
})

describe('export', () => {
  it('un zip lisible, noms sans doublon ni caractère interdit, sans la corbeille', async () => {
    const f = fichiers([{ nom: 'Ma base', notes: [note('A/B: "été"', 'œuf'), note('a b  été', 'x'), note('..'), { ...note('Jetée'), supprimeeLe: 'x' }] }])
    expect(f.map((x) => x.nom)).toEqual(['Ma base/A B été.md', 'Ma base/a b été (2).md', 'Ma base/Sans titre.md'])
    const d = mkdtempSync(join(tmpdir(), 'memoire-'))
    writeFileSync(join(d, 'x.zip'), new Uint8Array(await zip(f).arrayBuffer()))
    execFileSync('python3', ['-I', '-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; z.extractall(sys.argv[2])', join(d, 'x.zip'), d])
    expect(readFileSync(join(d, f[0].nom), 'utf8')).toContain('\n\nœuf\n')
  })
})

describe('dossiers', () => {
  it('lit un plan en retrait, en arbre, en titres, en chemins ou en JSON', () => {
    const attendu = ['Maison', 'Maison/Travaux', 'Maison/Travaux/Salon', 'Voiture']
    for (const plan of [
      'Maison\n  Travaux\n    Salon\nVoiture',
      '- Maison\n\t- Travaux\n\t\t- Salon\n- Voiture',
      'Maison/\n├── Travaux/\n│   └── Salon/\nVoiture/',
      '# Maison\n## Travaux\n### Salon\n# Voiture',
      'Maison/Travaux/Salon\nVoiture',
      '{"Maison":{"Travaux":["Salon"]},"Voiture":{}}',
    ]) expect(lireSchema(plan).sort(), plan).toEqual(attendu)
    expect(nettoyerChemin(' /Maison//  Travaux / ')).toBe('Maison/Travaux')
  })
  it('créer, ranger, renommer, retirer : rien ne se perd et la date ne bouge pas', async () => {
    const s = (await personne(new Serveur(), 'max')).appareil()
    const base = async () => (await lire(s)).perso
    expect(await creerDossiers(s, await base(), ['Maison/Travaux', 'Voiture'])).toBeGreaterThan(0)
    expect([...arbre([await base()]).keys()].sort()).toEqual(['Maison', 'Maison/Travaux', 'Voiture'])
    expect(await creerDossiers(s, await base(), ['Voiture'])).toBe(0)
    await enregistrer(s, s.perso, note('Peinture', 'RAL 9010'))
    const avant = (await base()).notes[0]
    await deplacerNote(s, await base(), avant, 'Maison/Travaux')
    expect((await base()).notes[0]).toMatchObject({ dossier: 'Maison/Travaux', texte: 'RAL 9010', modifieLe: avant.modifieLe })
    await renommerDossier(s, await base(), 'Maison', 'Appartement')
    expect((await base()).notes[0].dossier).toBe('Appartement/Travaux')
    expect([...arbre([await base()]).keys()]).not.toContain('Maison')
    await renommerDossier(s, await base(), 'Appartement/Travaux', '')
    expect((await base()).notes[0].dossier).toBe('Appartement')
    await renommerDossier(s, await base(), 'Appartement', '')
    const fin = await base()
    expect(fin.notes[0].dossier).toBeFalsy()
    expect([...arbre([fin]).keys()]).toEqual(['Voiture'])
  })
  it('le rangement proposé par l’IA est relu avant d’être montré', () => {
    const l = [note('A'), { ...note('B'), etiquettes: ['mien'], dossier: 'X' }, note('C')]
    const p = lireRangement('Voici :\n```json\n{"rangement":[{"n":1,"dossier":"/Maison//Travaux/","etiquettes":["Peinture","#a,b",3,"x","y"]},{"n":1,"dossier":"Autre"},{"n":2,"dossier":"X","etiquettes":["ia"]},{"n":9,"dossier":"Z"},null,{"n":3,"dossier":5}]}\n```', l)
    expect(p.map(({ note: n, dossier, etiquettes }) => [n.titre, dossier, etiquettes.length])).toEqual([['A', 'Maison/Travaux', 3]])
    expect(() => lireRangement('désolé', l)).toThrow('pas lisible')
  })
})

describe('ce que l’IA peut lire', () => {
  const pdf = () => new File([new Uint8Array(100)], 'contrat.pdf', { type: 'application/pdf' })
  /** Une note avec un document déjà lu. */
  async function avecDocument(s: Session, titre: string, texte: string) {
    const n = note(titre)
    const f = await deposerFichier(s.perso, pdf())
    await rangerTexte(s, s.perso, f.id, texte)
    return (await enregistrer(s, s.perso, { ...n, fichiers: [f] })).note
  }
  const contrat = `${'Conditions générales du contrat. '.repeat(120)}\n\n[page 7]\nLa franchise en cas de dégât des eaux est de 150 euros.\n\n${'Autres clauses sans rapport. '.repeat(120)}`

  it('découpe sans perdre un mot', () => {
    const b = decouper(contrat)
    expect(b.length).toBeGreaterThan(3)
    expect(b[0].debut).toBe(0)
    expect(b.at(-1)!.fin).toBe(contrat.length)
    for (let i = 1; i < b.length; i++) { expect(b[i].debut).toBeLessThanOrEqual(b[i - 1].fin); expect(b[i].debut).toBeGreaterThan(b[i - 1].debut) }
  })
  it('trouve la bonne page d’un document, sa suite, et la recherche aussi', async () => {
    const s = (await personne(new Serveur(), 'max')).appareil()
    await avecDocument(s, 'Assurance', contrat)
    await enregistrer(s, s.perso, note('Recette', 'farine, œufs'))
    const d = await lire(s)
    const tous = tousLesPassages(d)
    const [p] = choisir(tous, 'Quelle est la franchise pour un dégât des eaux ?', 2500)
    expect(p).toMatchObject({ ref: { titre: 'Assurance', nom: 'contrat.pdf' } })
    expect(p.texte).toContain('150 euros')
    expect(relire(d, p.ref)!.texte).toBe(p.texte)
    expect(suiteDe(tous, p.ref, 50_000).at(-1)!.texte).toContain('Autres clauses')
    expect(choisir(tous, 'où est-ce que je dois être ?', 9000)).toEqual([])
    const documents = (n: Note) => { const t = n.fichiers && d.perso.textes.get(n.fichiers[0].id); return t ? { nom: 'contrat.pdf', texte: t } : null }
    expect(chercher(d.perso.notes.map((x) => ({ note: x })), 'franchise', documents).map((x) => x.note.titre)).toEqual(['Assurance'])
  })
  it('jamais une note privée, ni ses documents, ni son titre, même déjà envoyée', async () => {
    const s = (await personne(new Serveur(), 'max')).appareil()
    const n = await avecDocument(s, 'Secret médical', 'ordonnance franchise')
    const avant = await lire(s)
    const ref = tousLesPassages(avant).find((p) => p.ref.fichier)!.ref
    expect(relire(avant, ref)).toBeDefined()
    await enregistrer(s, s.perso, { ...n, privee: true })
    const d = await lire(s)
    expect(tousLesPassages(d)).toEqual([])
    expect(sommaire(d, new Set())).toBe('')
    expect(relire(d, ref)).toBeUndefined()
    expect(aRanger(d.perso, true)).toEqual([])
    expect(demandeDeRangement(aRanger(d.perso, true), [])).not.toContain('Secret')
  })
  it('le texte d’un document suit la note dans la base commune, et disparaît avec le document', async () => {
    const { max, lea } = await duo()
    const n = await avecDocument(max, 'Bail', 'loyer '.repeat(20_000))
    const { perso, commun } = await lire(max)
    expect(perso.textes.get(n.fichiers![0].id)).toHaveLength(120_000)
    await envoyerVers(max, max.perso, commun!.espace, n, true)
    await synchroniser(max)
    await synchroniser(lea)
    const chez = (await lire(lea)).commun!
    const f = chez.notes[0].fichiers!
    expect(chez.textes.get(f[0].id)).toHaveLength(120_000)
    expect((await lire(max)).perso.textes.size).toBe(0)
    await effacerFichiers(lea, chez.espace, f, chez.notes[0].id)
    expect((await lire(lea)).commun!.textes.size).toBe(0)
  })
  it('ouvre un zip (Word, Excel), et refuse le reste', async () => {
    const z = await ouvrirZip(zip([{ nom: 'a/b.txt', contenu: 'bonjour' }]))
    expect(await z.lire('a/b.txt')).toBe('bonjour')
    await expect(ouvrirZip(new Blob(['pas un zip']))).rejects.toThrow()
  })
})
