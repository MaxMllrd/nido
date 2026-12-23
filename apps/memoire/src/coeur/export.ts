/** Export de toutes les notes : un dossier par base, un fichier Markdown par note, lisible par Obsidian et les autres. */
import { nettoyerChemin } from './dossiers'
import type { Note } from './types'

const texte = new TextEncoder()

export function enMarkdown(n: Note): string {
  const entete = [
    `titre: ${JSON.stringify(n.titre)}`,
    ...(n.lien ? [`lien: ${JSON.stringify(n.lien)}`] : []),
    ...(n.etiquettes.length ? [`tags: ${JSON.stringify(n.etiquettes)}`] : []),
    ...(n.auteur ? [`auteur: ${JSON.stringify(n.auteur)}`] : []),
    `cree: ${n.creeLe}`,
    `modifie: ${n.modifieLe}`,
  ]
  return `---\n${entete.join('\n')}\n---\n\n${n.texte}\n`
}

export function fichiers(dossiers: { nom: string; notes: Note[] }[]): { nom: string; contenu: string }[] {
  const pris = new Set<string>()
  return dossiers.flatMap(({ nom, notes }) => notes.filter((n) => !n.supprimeeLe).map((n) => {
    // Caractères refusés par Windows retirés ; ni point ni espace au bout.
    const base = [...(n.titre || 'Sans titre').replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, 80).join('').replace(/^[. ]+|[. ]+$/g, '') || 'Sans titre'
    const dossier = [nom, nettoyerChemin(n.dossier ?? '')].filter(Boolean).join('/')
    let chemin = `${dossier}/${base}.md`
    for (let i = 2; pris.has(chemin.toLowerCase()); i++) chemin = `${dossier}/${base} (${i}).md`
    pris.add(chemin.toLowerCase())
    return { nom: chemin, contenu: enMarkdown(n) }
  }))
}

const TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})
function crc32(o: Uint8Array): number {
  let c = 0xffffffff
  for (const x of o) c = TABLE[(c ^ x) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Archive zip sans compression : assez pour du texte, et aucune bibliothèque à charger. */
export function zip(liste: { nom: string; contenu: string }[]): Blob {
  const corps: Uint8Array<ArrayBuffer>[] = []
  const sommaire: Uint8Array<ArrayBuffer>[] = []
  let place = 0
  for (const f of liste) {
    const nom = texte.encode(f.nom)
    const contenu = texte.encode(f.contenu)
    // Champs communs aux deux en-têtes : version, noms en UTF-8, sans compression, 1er janvier 1980, somme, tailles.
    const commun = new Uint8Array(26)
    const v = new DataView(commun.buffer)
    v.setUint16(0, 20, true)
    v.setUint16(2, 0x0800, true)
    v.setUint16(8, 0x0021, true)
    v.setUint32(10, crc32(contenu), true)
    v.setUint32(14, contenu.length, true)
    v.setUint32(18, contenu.length, true)
    v.setUint16(22, nom.length, true)
    corps.push(Uint8Array.of(0x50, 0x4b, 3, 4), commun, nom, contenu)
    const fin = new Uint8Array(14)
    new DataView(fin.buffer).setUint32(10, place, true)
    sommaire.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), commun, fin, nom)
    // L'en-tête du sommaire : commentaire, disque et attributs à zéro, puis la place du fichier.
    place += 30 + nom.length + contenu.length
  }
  const taille = sommaire.reduce((n, o) => n + o.length, 0)
  const bout = new Uint8Array(22)
  const v = new DataView(bout.buffer)
  v.setUint32(0, 0x06054b50, true)
  v.setUint16(8, liste.length, true)
  v.setUint16(10, liste.length, true)
  v.setUint32(12, taille, true)
  v.setUint32(16, place, true)
  return new Blob([...corps, ...sommaire, bout], { type: 'application/zip' })
}
