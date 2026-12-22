/** Une opération, telle qu'elle est rangée (chiffrée) dans le coffre. Montant en centimes, négatif = dépense. */
export type Operation = {
  id: string
  date: string // AAAA-MM-JJ
  montant: number
  libelle: string
  detail?: string
  categorie?: string
}

export type OperationLue = Omit<Operation, 'id'>

export type Compte = { id: string; nom: string }

/** Contenu en clair d'un bloc. Le serveur ne voit que sa version chiffrée, sans savoir de quel genre il s'agit. */
export type Contenu =
  | { genre: 'compte'; compte: Compte }
  | { genre: 'mois'; compte: string; mois: string; operations: Operation[] }

/** Une façon d'ouvrir le coffre : la clé du coffre, elle-même chiffrée. */
export type Enveloppe = {
  id: string
  genre: 'secours' | 'passkey'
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
export type Bloc = { id: string; revision: number; donnees: string }
