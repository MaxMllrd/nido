import { memo, type ReactNode } from 'react'
import { EXCUSE, famille, nomCarte, rang, type Carte } from './cartes'

/**
 * Un vrai jeu de tarot français : celui de B.-P. Grimaud, 1898, du domaine public.
 * Scans de la Bibliothèque nationale de France (Gallica, btv1b10510159t), à créditer « Source gallica.bnf.fr / BnF ».
 * Les cartes de 1 à 10 sont retracées ici ; les indices dans les coins sont ajoutés pour lire sa main en éventail.
 */
const NOIR = '#25222f'
const ROUGE = '#c93a2b'
const PAPIER = '#fdfaf2'
const ENCRE = [NOIR, ROUGE, NOIR, ROUGE]
/* Chaque signe tient dans un carré de 20, centré sur 0. Des tracés plutôt que ♥, que les téléphones changent en emoji. */
const SIGNE = [
  'M0-9C3-4 9-1 9 4a4.4 4.4 0 0 1-7.6 3Q1.6 9 3.4 10h-6.8Q-1.6 9-1.4 7A4.4 4.4 0 0 1-9 4C-9-1-3-4 0-9z',
  'M0 9C-4 4-9 1-9-3.6A4.7 4.7 0 0 1 0-5.4 4.7 4.7 0 0 1 9-3.6C9 1 4 4 0 9z',
  'M0-9a4.4 4.4 0 0 1 3.7 6.8A4.5 4.5 0 1 1 1.5 5Q1.7 8.6 3.4 10h-6.8Q-1.7 8.6-1.5 5a4.5 4.5 0 1 1-2.2-7.2A4.4 4.4 0 0 1 0-9z',
  'M0-10Q3-4 7.4 0 3 4 0 10-3 4-7.4 0-3-4 0-10z',
]
export const Signe = ({ f, x = 0, y = 0, t = 1, tourne }: { f: number; x?: number; y?: number; t?: number; tourne?: boolean }) =>
  <path d={SIGNE[f]} fill={ENCRE[f]} transform={`translate(${x} ${y}) scale(${t})${tourne ? ' rotate(180)' : ''}`} />
export const IconeSigne = ({ f }: { f: number }) => <svg viewBox="-11 -11 22 22" className="ta-signe" aria-hidden="true"><path d={SIGNE[f]} fill={f % 2 ? '#ef4460' : 'currentColor'} /></svg>

const IMAGES = import.meta.glob<string>('./images/*.webp', { eager: true, query: '?url', import: 'default' })
const image = (nom: string) => IMAGES[`./images/${nom}.webp`]
// Tout est demandé dès l'ouverture du tarot : aucune carte n'apparaît blanche en cours de partie.
const reserve = typeof Image === 'undefined' ? [] : Object.values(IMAGES).map((src) => Object.assign(new Image(), { src }))
void reserve

const G = 31, M = 50, D = 69
/** Place des signes, de 1 à 10, relevée sur les cartes d'origine. */
const POINTS: [number, number][][] = [
  [[M, 90]],
  [[M, 27], [M, 153]],
  [[M, 27], [M, 90], [M, 153]],
  [[G, 27], [D, 27], [G, 153], [D, 153]],
  [[G, 27], [D, 27], [M, 90], [G, 153], [D, 153]],
  [[G, 27], [D, 27], [G, 90], [D, 90], [G, 153], [D, 153]],
  [[G, 27], [D, 27], [M, 58], [G, 90], [D, 90], [G, 153], [D, 153]],
  [[G, 27], [D, 27], [M, 58], [G, 90], [D, 90], [M, 122], [G, 153], [D, 153]],
  [[G, 27], [D, 27], [G, 69], [D, 69], [M, 90], [G, 111], [D, 111], [G, 153], [D, 153]],
  [[G, 27], [D, 27], [M, 48], [G, 69], [D, 69], [G, 111], [D, 111], [M, 132], [G, 153], [D, 153]],
]
const COULEURS = ['pique', 'coeur', 'trefle', 'carreau']
const Coin = ({ children }: { children: ReactNode }) => <>{children}<g transform="rotate(180 50 90)">{children}</g></>

export const CarteTarot = memo(function CarteTarot({ c }: { c: Carte }) {
  const f = famille(c)
  const r = rang(c)
  const figure = f < 4 && r > 10
  const texte = figure ? 'VCDR'[r - 11] : String(r)
  const src = c === EXCUSE ? image('excuse') : f === 4 ? image(`atout-${r}`) : figure ? image(`${COULEURS[f]}-${r}`) : null
  return (
    <svg className="ta-face" viewBox="0 0 100 180" role="img" aria-label={nomCarte(c)}>
      <rect width="100" height="180" rx="7" fill={PAPIER} />
      {f === 4 && c !== EXCUSE && <text x="8" y="32" className="ta-indice" fontSize="26">{r}</text>}
      {src
        ? <image href={src} width="100" height="180" />
        : POINTS[r - 1].map(([x, y], i) => <Signe key={i} f={f} x={x} y={y} t={1.05} tourne={y > 90} />)}
      {c === EXCUSE && <Coin><text x="8" y="24" className="ta-indice" fontSize="19" fill={NOIR}>★</text></Coin>}
      {f < 4 && <Coin>
        <text x={figure ? 8 : 4} y={figure ? 25 : 20} className="ta-indice" fontSize="21" textLength={texte.length > 1 ? 19 : undefined} lengthAdjust="spacingAndGlyphs" fill={ENCRE[f]}>{texte}</text>
        <Signe f={f} x={figure ? 15 : 10.5} y={figure ? 35 : 30} t={0.7} />
      </Coin>}
      <rect x=".5" y=".5" width="99" height="179" rx="6.5" fill="none" stroke="#a89f8c" />
    </svg>
  )
})

export const Dos = memo(function Dos() {
  return (
    <svg className="ta-face" viewBox="0 0 100 180" aria-hidden="true">
      <rect width="100" height="180" rx="7" fill={PAPIER} />
      <image href={image('dos')} width="100" height="180" />
      <rect x=".5" y=".5" width="99" height="179" rx="6.5" fill="none" stroke="#a89f8c" />
    </svg>
  )
})
