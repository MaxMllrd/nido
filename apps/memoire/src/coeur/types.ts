/** Une note, telle qu'elle est rangée (chiffrée). Un lien est une note qui a une adresse. */
export type Note = {
  id: string
  /** Change à chaque enregistrement : permet de voir qu'une note a été modifiée ailleurs pendant qu'on l'écrivait. */
  version: string
  titre: string
  texte: string
  lien?: string
  fichiers?: Fichier[]
  etiquettes: string[]
  /** « Maison/Travaux » ; absent = pas rangée. */
  dossier?: string
  /** Jamais montrée à l'IA, ni elle, ni ses documents. */
  privee?: true
  epinglee?: true
  /** Prénom de qui l'a écrite, utile dans la base commune. */
  auteur?: string
  creeLe: string
  modifieLe: string
  /** Présent = dans la corbeille. */
  supprimeeLe?: string
}

/** Un document joint à une note. Son contenu est à part, sur le serveur seulement, chiffré avec sa propre clé. */
export type Fichier = { id: string; nom: string; type: string; taille: number; morceaux: number; cle: string
  /** Pourquoi Plume ne peut pas (tout) le lire ; absent = lu, ou pas encore essayé. */
  lecture?: 'rien' | 'impossible' | 'coupee' }

/** Un passage envoyé à l'IA : son texte n'est pas recopié, il reste dans la note ou dans le texte lu du document. */
export type NoteJointe = {
  id: string; version: string; titre: string
  /** Le document d'où vient le passage, et son nom. */
  fichier?: string; nom?: string
  /** Début et fin dans le texte ; absent = la note entière. */
  place?: [number, number]
}
export type Echange = {
  question: string
  notes: NoteJointe[]
  reponse: string
  modele?: string
  /** Le modèle voulu n'était plus disponible : celui-ci a pris la suite. */
  relais?: true
}
/** Une conversation avec son assistant. */
export type Discussion = { id: string; titre: string; creeLe: string; modifieLe: string; echanges: Echange[] }

/** Une base commune dont on est membre : sa clé, rangée dans la base personnelle. */
export type Commun = { id: string; cle: string }

/** Son propre OpenCode, sur le serveur de la maison. Rangé dans la base personnelle : tous ses appareils le retrouvent. */
export type Ia = {
  actif: boolean
  motDePasse: string
  /** Ce que la personne a choisi pour son assistant. */
  nom?: string
  couleur?: string
  /** « fournisseur/modèle » ; absent = celui choisi à l'installation. */
  modele?: string
  /** Qui continue quand le quota est épuisé ; absent = un autre fournisseur s'il y en a un, vide = personne. */
  secours?: string
  /** false : l'assistant ne peut pas chercher de lui-même d'autres passages que ceux montrés avant l'envoi. */
  autonome?: false
}

/** Contenu en clair d'un bloc. Le serveur ne voit que sa version chiffrée, sans savoir de quel genre il s'agit. */
export type Contenu =
  | { genre: 'note'; note: Note }
  | { genre: 'commun'; commun: Commun }
  | { genre: 'ia'; ia: Ia }
  | { genre: 'conversation'; conversation: Discussion }
  | { genre: 'dossier'; chemin: string }
  /** Le texte lu dans un document, par parties : il se cherche sur l'appareil, sans rouvrir le document. */
  | { genre: 'texte'; fichier: string; partie: number; texte: string }
  /** Note effacée pour de bon : le contenu a disparu, la place reste. Un bloc absent du serveur n'est donc jamais une suppression. */
  | { genre: 'vide' }

/** Ce que le serveur garde : un identifiant, une révision et du chiffré. */
export type Bloc = { id: string; revision: number; donnees: string }

/** La clé de la base, enfermée : par une clé d'accès, par le code de secours, ou par un code d'invitation. */
export type Enveloppe = {
  id: string
  genre: 'passkey' | 'secours' | 'invitation'
  nom: string
  sel: string
  iv: string
  cle: string
  /** Identifiant public de la clé d'accès (genre « passkey »). */
  credential?: string
  /** Domaine où la clé d'accès a été créée : elle ne marche que là. */
  domaine?: string
}

export type Coffre = { selPrf: string; enveloppes: Enveloppe[]; revision: number }
