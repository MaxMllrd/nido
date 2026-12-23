/** La seule fonction serveur de Nido IA (Vercel) : /ia/api/parler. */
import { waitUntil } from '@vercel/functions'
import { dejaOuverte, ouvrir } from '../serveur/machine.js'
import { connecter } from '../serveur/nido.js'
import { arreterReponse, parler } from '../serveur/parler.js'

const outils = { connecter, ouvrir, dejaOuverte, garderEnVie: waitUntil }

/** @param {Request} req */
export const POST = (req) => parler(req, outils)
/** @param {Request} req */
export const DELETE = (req) => arreterReponse(req, outils)
