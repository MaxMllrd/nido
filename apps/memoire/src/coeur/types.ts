/** Une note, telle qu'elle est rangée (chiffrée). Un lien est une note qui a une adresse. */
export type Note = {
  id: string
  /** Change à chaque enregistrement : permet de voir qu'une note a été modifiée ailleurs pendant qu'on l'écrivait. */
  version: string
  titre: string
  texte: string
  lien?: string
  etiquettes: string[]
  epinglee?: true
  /** Prénom de qui l'a écrite, utile dans la base commune. */
  auteur?: string
  creeLe: string
  modifieLe: string
  /** Présent = dans la corbeille. */
  supprimeeLe?: string
}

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
}

/** Contenu en clair d'un bloc. Le serveur ne voit que sa version chiffrée, sans savoir de quel genre il s'agit. */
export type Contenu =
  | { genre: 'note'; note: Note }
  | { genre: 'commun'; commun: Commun }
  | { genre: 'ia'; ia: Ia }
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
