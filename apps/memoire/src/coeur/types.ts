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
  epinglee?: true
  /** Prénom de qui l'a écrite, utile dans la base commune. */
  auteur?: string
  creeLe: string
  modifieLe: string
  /** Présent = dans la corbeille. */
  supprimeeLe?: string
}

/** Un document joint à une note. Son contenu est à part, sur le serveur seulement, chiffré avec sa propre clé. */
export type Fichier = { id: string; nom: string; type: string; taille: number; morceaux: number; cle: string }

/** Une note envoyée à l'IA : son texte n'est pas recopié, il reste dans la note. */
export type NoteJointe = { id: string; version: string; titre: string }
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
}

/** Contenu en clair d'un bloc. Le serveur ne voit que sa version chiffrée, sans savoir de quel genre il s'agit. */
export type Contenu =
  | { genre: 'note'; note: Note }
  | { genre: 'commun'; commun: Commun }
  | { genre: 'ia'; ia: Ia }
  | { genre: 'conversation'; conversation: Discussion }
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
