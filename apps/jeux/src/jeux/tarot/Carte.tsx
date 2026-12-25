import { memo, type ReactNode } from 'react'
import { EXCUSE, famille, nomCarte, rang, type Carte } from './cartes'

/**
 * Le jeu de cartes de Nido, dessiné ici : aucune image à télécharger.
 * Les figures sont des oiseaux ; les 21 atouts racontent une journée et une année, de l'aube du printemps à la pleine lune d'hiver.
 */
const NOIR = '#22223b'
const ROUGE = '#c81e3a'
const ENCRE = [NOIR, ROUGE, NOIR, ROUGE]
/** Une couleur d'habit par famille, pour les reconnaître même de loin. */
const HABIT = [['#34457f', '#8fa6e8'], ['#b3243f', '#f6a5a5'], ['#22705a', '#8fd3b4'], ['#c4660f', '#f9c784']]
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

const G = 35, M = 50, D = 65
/** Place des signes, de 1 à 10, sur la moitié haute puis basse. */
const POINTS: [number, number][][] = [
  [[M, 85]],
  [[M, 42], [M, 128]],
  [[M, 42], [M, 85], [M, 128]],
  [[G, 42], [D, 42], [G, 128], [D, 128]],
  [[G, 42], [D, 42], [M, 85], [G, 128], [D, 128]],
  [[G, 42], [D, 42], [G, 85], [D, 85], [G, 128], [D, 128]],
  [[G, 42], [D, 42], [M, 63], [G, 85], [D, 85], [G, 128], [D, 128]],
  [[G, 42], [D, 42], [M, 63], [G, 85], [D, 85], [M, 107], [G, 128], [D, 128]],
  [[G, 38], [D, 38], [G, 69], [D, 69], [M, 85], [G, 101], [D, 101], [G, 132], [D, 132]],
  [[G, 38], [D, 38], [M, 53], [G, 69], [D, 69], [G, 101], [D, 101], [M, 117], [G, 132], [D, 132]],
]

const Coin = ({ children }: { children: ReactNode }) => <>{children}<g transform="rotate(180 50 85)">{children}</g></>

function Figure({ f, r }: { f: number; r: number }) {
  const [fonce, clair] = HABIT[f]
  const or = '#e9b949'
  const plume = ['#a8774a', '#7a5c48', '#fbf4ea', '#8a6a4f'][r - 11]
  const ventre = ['#e9cfa9', '#d9bd9a', '#ffffff', '#ddc4a2'][r - 11]
  return (
    <g>
      {/* buste, manteau et col */}
      <path d="M22 85V73q2-14 17-17h22q15 3 17 17v12z" fill={fonce} />
      <path d="M41 56h18l-3 29H44z" fill={clair} />
      <path d="M50 62v23M44 68h12M43.5 77h13" stroke={or} strokeWidth="1.6" fill="none" />
      <path d="M22 78q8-3 10 7M78 78q-8-3-10 7" stroke={or} strokeWidth="1.6" fill="none" />
      {r === 14 && <path d="M30 60q20 13 40 0l3 7q-23 14-46 0z" fill="#fff" stroke="#d8d0c0" strokeWidth=".6" />}
      {r === 14 && [36, 46, 56, 65].map((x, i) => <path key={x} d={`M${x} ${i % 3 ? 69 : 66.5}v3`} stroke={NOIR} strokeWidth="1.6" strokeLinecap="round" />)}
      {r === 13 && <path d="M34 57q16 11 32 0l2 5q-18 12-36 0z" fill={or} />}
      {/* cheval du cavalier */}
      {r === 12 && <g><path d="M63 85q-3-15 5-23l1-6 4 4q8 5 9 15l-5 3-4-3q-1 5 1 10z" fill="#efe3d0" stroke="#b99f7d" strokeWidth=".8" /><circle cx="73" cy="66" r="1.3" fill={NOIR} /><path d="M65 64q-5 8-3 21" stroke={fonce} strokeWidth="3" fill="none" /></g>}
      {/* tête d'oiseau */}
      <ellipse cx="48" cy="44" rx="14" ry="14.5" fill={plume} />
      <ellipse cx="50" cy="47.5" rx="9.5" ry="9.5" fill={ventre} />
      {r === 14 ? <>
        <circle cx="43" cy="43" r="5" fill="#fff" /><circle cx="55" cy="43" r="5" fill="#fff" /><circle cx="43.5" cy="43.3" r="2.4" fill={NOIR} /><circle cx="54.5" cy="43.3" r="2.4" fill={NOIR} />
        <path d="M46 48h6l-3 5z" fill="#f08c1e" /><path d="M39 52q10 13 20 0-2 14-10 15-8-1-10-15z" fill="#f3ede2" stroke="#cfc3ad" strokeWidth=".6" />
      </> : <>
        <path d="M58 43l11 3.5-11 3.500z" fill="#f08c1e" /><circle cx="53" cy="41.5" r="3.5" fill="#fff" /><circle cx="54" cy="41.6" r="1.9" fill={NOIR} />
        {r === 13 && <><path d="M50.5 38.300q3-2.5 6-.6" stroke={NOIR} strokeWidth="1" fill="none" /><circle cx="46" cy="49" r="2.4" fill="#f7a8a8" /><circle cx="37" cy="51" r="1.7" fill={or} /></>}
      </>}
      {/* coiffes */}
      {r === 11 && <><path d="M33 36q2-13 17-13 14 0 14 10-14-3-31 3z" fill={fonce} /><path d="M38 27q-9-6-13 1 8 0 11 6z" fill={clair} /><circle cx="50" cy="23" r="2" fill={or} /></>}
      {r === 12 && <><path d="M33 40q-1-17 15-17 14 0 14 14l-7-3q-10-2-15 8z" fill="#b8c1cf" /><path d="M46 23q-3-9-14-6 5 2 6 9z" fill={fonce} /><path d="M34 38q12-7 27-1" stroke={or} strokeWidth="1.6" fill="none" /></>}
      {r >= 13 && <><path d={r === 13 ? 'M36 34l-2-11 8 5 7-8 7 8 7-5-2 11q-12-4-25 0z' : 'M34 34V20l8 6 7-9 7 9 8-6v14q-15-4-30 0z'} fill={or} stroke="#b98517" strokeWidth=".8" /><circle cx="49" cy="28.5" r="2" fill={r === 13 ? '#c81e3a' : fonce} /></>}
    </g>
  )
}

const melange = (a: number[], b: number[], t: number) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join()})`
/** Ciel à chaque atout : haut et bas du dégradé. */
const CIELS: [number, number[], number[]][] = [
  [1, [112, 98, 160], [255, 190, 150]], [5, [120, 185, 235], [230, 240, 235]], [10, [70, 160, 235], [190, 230, 250]], [14, [120, 110, 190], [255, 175, 110]], [16, [70, 50, 120], [225, 110, 110]], [18, [28, 30, 80], [80, 70, 140]], [21, [10, 14, 44], [48, 52, 110]],
]
/** Sol par saison : printemps, été, automne, hiver. */
const SOLS = [['#7fbf6a', '#4f9a55', '#f7b9d2'], ['#a9c552', '#6f9c3a', '#ffd84d'], ['#d59a4a', '#a8642f', '#d9532c'], ['#dfe8f5', '#aebfdd', '#ffffff']]
function Paysage({ n }: { n: number }) {
  const i = Math.max(0, CIELS.findIndex(([k]) => k >= n))
  const [k1, h1, b1] = CIELS[i]
  const [k0, h0, b0] = CIELS[Math.max(0, i - 1)]
  const t = k1 === k0 ? 0 : (n - k0) / (k1 - k0)
  const saison = Math.min(3, Math.floor((n - 1) / 5.3))
  const [sol, sol2, touche] = SOLS[saison]
  const nuit = n >= 17
  const p = nuit ? (n - 16) / 5 : (n - 1) / 15
  const [ax, ay] = nuit ? [28 + p * 30, 72 - p * 24] : [18 + p * 64, 98 - Math.sin(Math.PI * Math.min(1, p)) * 48]
  const id = `ta-ciel-${n}`
  return (
    <g clipPath="url(#ta-cadre)">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={melange(h0, h1, t)} /><stop offset=".8" stopColor={melange(b0, b1, t)} /></linearGradient><clipPath id="ta-cadre"><rect x="9" y="33" width="82" height="104" rx="6" /></clipPath></defs>
      <rect x="9" y="33" width="82" height="104" fill={`url(#${id})`} />
      {n >= 16 && Array.from({ length: (n - 15) * 5 }, (_, s) => <circle key={s} cx={12 + ((s * 37) % 77)} cy={36 + ((s * 23) % 52)} r={s % 4 ? 0.6 : 1.1} fill="#fff" opacity=".9" />)}
      {nuit
        ? <><circle cx={ax} cy={ay} r={n === 21 ? 16 : 10} fill="#fff" opacity=".12" />{n < 21
          ? <path d={`M${ax} ${ay - 7}a7 7 0 0 1 0 14a${[4.5, 0.1, 3, 5.5][n - 17]} 7 0 0 ${n < 19 ? 0 : 1} 0-14z`} fill="#fdf6d8" />
          : <circle cx={ax} cy={ay} r="12" fill="#fdf6d8" />}{n === 21 && <><circle cx={ax - 4} cy={ay - 2} r="2" fill="#e9dfb4" /><circle cx={ax + 4} cy={ay + 4} r="2.6" fill="#e9dfb4" /></>}</>
        : <><circle cx={ax} cy={ay} r="15" fill="#fff" opacity=".22" /><circle cx={ax} cy={ay} r="8.5" fill={n < 4 || n > 12 ? '#ffd9a0' : '#fff3b0'} /></>}
      {n % 3 === 0 && !nuit && <path d="M20 62q2-7 9-5 5-6 11 0 8-1 8 5z" fill="#fff" opacity=".85" />}
      <path d="M9 108q22-18 44-4t38-8v41H9z" fill={sol2} />
      <path d="M9 120q26-14 50-2t32-4v23H9z" fill={sol} />
      {/* l'arbre, sa saison et son nid */}
      <path d="M68 124q2-16 0-27l3-1q4 15 3 28z" fill="#5b3a29" /><path d="M70 104l-10-8M72 100l8-9" stroke="#5b3a29" strokeWidth="2" />
      {saison < 3 ? <><circle cx="62" cy="88" r="10" fill={saison === 2 ? '#c8551f' : sol2} /><circle cx="78" cy="86" r="11" fill={saison === 2 ? '#e08a2e' : '#5fa857'} /><circle cx="70" cy="77" r="11" fill={saison === 0 ? '#f7b9d2' : saison === 1 ? '#4f9a55' : '#d9702a'} /></>
        : <><path d="M70 100l-3-18M71 98l6-15M67 88l-6-6M77 87l6-3" stroke="#5b3a29" strokeWidth="1.6" /><path d="M58 95q3-2 5 0M76 90q4-2 6 0" stroke="#fff" strokeWidth="2" /></>}
      <path d="M62 101q8 6 16 0-1 7-8 7t-8-7z" fill="#8a5a34" />
      {Array.from({ length: 7 }, (_, s) => <circle key={s} cx={14 + s * 7.5} cy={123 + ((s * 5) % 9)} r={saison === 3 ? 1.7 : 1.3} fill={touche} />)}
      {/* autant d'oiseaux que l'heure en réveille */}
      {Array.from({ length: nuit ? 1 : 1 + (n % 5) }, (_, s) => <path key={s} d={`M${18 + s * 9} ${76 - ((s * 7) % 15)}q2.5-4 5 0 2.5-4 5 0`} stroke={nuit ? '#fff' : '#2b2b45'} strokeWidth="1.3" fill="none" strokeLinecap="round" />)}
    </g>
  )
}

const Fou = () => (
  <g>
    <defs><clipPath id="ta-cadre-x"><rect x="9" y="24" width="82" height="122" rx="6" /></clipPath></defs>
    <g clipPath="url(#ta-cadre-x)">
      <rect x="9" y="24" width="82" height="122" fill="#fbe3b5" />
      {Array.from({ length: 28 }, (_, i) => <path key={i} d="M0-11 9 0 0 11-9 0z" transform={`translate(${14 + (i % 4) * 24 + (Math.floor(i / 4) % 2) * 12} ${26 + Math.floor(i / 4) * 20})`} fill={i % 2 ? '#f3c5d8' : '#cfc4f4'} opacity=".75" />)}
      <path d="M24 146q0-32 26-34 26 2 26 34z" fill="#6d5efc" /><path d="M50 112q26 2 26 34H50z" fill="#f59e0b" />
      <path d="M30 116l8 10 7-10 5 11 6-11 7 10 8-10q-20-12-41 0z" fill="#e2638f" />
      <circle cx="50" cy="84" r="23" fill="#8b5cf6" /><ellipse cx="53" cy="91" rx="15" ry="14" fill="#efe7ff" />
      <path d="M66 82l15 5-15 6z" fill="#f08c1e" /><circle cx="58" cy="79" r="5.5" fill="#fff" /><circle cx="59.5" cy="79" r="2.9" fill="#22223b" /><circle cx="42" cy="79" r="5.5" fill="#fff" /><circle cx="43.5" cy="79" r="2.9" fill="#22223b" /><path d="M47 98q7 5 13-1" stroke="#22223b" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M28 70Q18 46 26 36q8 8 24 10V66q-14-2-22 4z" fill="#e2638f" /><path d="M72 70Q82 46 74 36q-8 8-24 10V66q14-2 22 4z" fill="#14b8a6" /><path d="M38 64q6-26 12-30 6 4 12 30-12-5-24 0z" fill="#f5c542" />
      {[[26, 35], [50, 33], [74, 35]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="4" fill="#fff" stroke="#b98517" strokeWidth="1.2" />)}
    </g>
  </g>
)

export const CarteTarot = memo(function CarteTarot({ c }: { c: Carte }) {
  const f = famille(c)
  const r = rang(c)
  const texte = f === 4 ? String(r) : r > 10 ? 'VCDR'[r - 11] : String(r)
  return (
    <svg className="ta-face" viewBox="0 0 100 170" role="img" aria-label={nomCarte(c)}>
      <rect x=".75" y=".75" width="98.5" height="168.5" rx="9" fill="#fffdf6" stroke="#cbbfa6" strokeWidth="1.5" />
      {c === EXCUSE ? <Fou /> : f === 4 ? <Paysage n={r} /> : r > 10
        ? <><rect x="19" y="13" width="62" height="144" rx="5" fill={HABIT[f][1]} opacity=".22" stroke={HABIT[f][0]} strokeWidth=".8" /><Coin><Figure f={f} r={r} /></Coin><path d="M19 85h62" stroke="#e9b949" strokeWidth="2" /></>
        : POINTS[r - 1].map(([x, y], i) => <Signe key={i} f={f} x={x} y={y} t={r === 1 ? 2.3 : 0.950} tourne={y > 85} />)}
      {c === EXCUSE
        ? <Coin><text x="6" y="18" className="ta-indice" fontSize="17" fill="#6d28d9">★</text></Coin>
        : <Coin>
          <text x={f === 4 ? 7 : 4} y={f === 4 ? 27 : 22} className="ta-indice" fontSize={f === 4 ? 27 : 23} textLength={texte.length > 1 ? (f === 4 ? 27 : 21) : undefined} lengthAdjust="spacingAndGlyphs" fill={f === 4 ? '#5b21b6' : ENCRE[f]}>{texte}</text>
          {f < 4 && <Signe f={f} x={11.5} y={33} t={0.780} />}
        </Coin>}
    </svg>
  )
})

export const Dos = memo(function Dos() {
  return (
    <svg className="ta-face" viewBox="0 0 100 170" aria-hidden="true">
      <rect x=".75" y=".75" width="98.5" height="168.5" rx="9" fill="#fffdf6" stroke="#cbbfa6" strokeWidth="1.5" />
      <rect x="7" y="7" width="86" height="156" rx="6" fill="#4c3a9e" />
      {Array.from({ length: 28 }, (_, i) => <path key={i} d="M0-9 8 0 0 9-8 0z" transform={`translate(${17 + (i % 4) * 22} ${19 + Math.floor(i / 4) * 22})`} fill="none" stroke="#8d7be8" strokeWidth="1.5" />)}
      <circle cx="50" cy="85" r="20" fill="#4c3a9e" stroke="#f5c542" strokeWidth="2" /><path d="M36 86q14 9 28 0-2 13-14 13T36 86z" fill="#f5c542" /><circle cx="44" cy="82" r="5" fill="#fbf4ea" /><circle cx="54" cy="81" r="5.5" fill="#fbf4ea" />
    </svg>
  )
})
