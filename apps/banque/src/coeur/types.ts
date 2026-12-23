/** Une opération, telle qu'elle est rangée (chiffrée) dans le coffre. Montant en centimes, négatif = dépense. */
export type Operation = {
  id: string
  date: string // AAAA-MM-JJ
  montant: number
  libelle: string
  detail?: string
  categorie?: string
  /** Lue directement à la banque (sinon : dans un fichier). */
  banque?: true
}

export type OperationLue = Omit<Operation, 'id'>

export type Compte = { id: string; nom: string }

/** Un compte tel que la banque le donne, et le compte du coffre où ranger ses opérations. */
export type CompteLie = {
  uid: string | null
  /** Empreinte du numéro de compte : la même d'une autorisation à l'autre. */
  cle: string
  nom: string
  fin: string
  devise: string
  compte?: string
  ignore?: boolean
  /** Jour de la dernière lecture réussie. */
  dernier?: string
}

/** Une banque connectée. `session` est l'autorisation de lecture : elle n'existe que dans le coffre. */
export type Lien = {
  id: string
  banque: string
  duree: number
  masquer: boolean
  comptes: CompteLie[]
  /** Demande en cours, pour reconnaître le retour de la banque. */
  etat?: string
  session?: string
  jusqua?: string
}

/** Un coffre commun dont on est membre : sa clé, rangée dans le coffre personnel. */
export type Commun = { id: string; cle: string }

/** Contenu en clair d'un bloc. Le serveur ne voit que sa version chiffrée, sans savoir de quel genre il s'agit. */
export type Contenu =
  | { genre: 'compte'; compte: Compte }
  | { genre: 'lien'; lien: Lien }
  | { genre: 'commun'; commun: Commun }
  | { genre: 'mois'; compte: string; mois: string; operations: Operation[] }

/** Une façon d'ouvrir le coffre : la clé du coffre, elle-même chiffrée. */
export type Enveloppe = {
  id: string
  genre: 'secours' | 'passkey' | 'invitation'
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
