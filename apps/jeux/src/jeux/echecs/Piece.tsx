/** Pièces dessinées pour Nido (45 × 45). Trait et remplissage changent selon le camp. */
const SOCLE = 'M11 39.5h23v-3.2q0-2-2.2-2H13.2q-2.2 0-2.2 2z'
const FORMES: { corps: string[]; traits?: string }[] = [
  { corps: [] },
  { corps: ['M22.5 9a5.6 5.6 0 0 1 3.7 9.8q2.6 1 2.6 2.9h-2.6q.4 7 4.8 12.6H14q4.4-5.6 4.8-12.6h-2.6q0-1.9 2.6-2.9A5.6 5.6 0 0 1 22.5 9z', SOCLE] },
  { corps: ['M14 34.3q-.6-7.3 5.8-12.3 1.5-1.2 1.2-2.6-2.7 1.9-5.5 2.2-.9 2.6-3.2 2.3-3.2-.5-3.4-3.7 3.6-4.3 5-8.2.7-2 2.7-3.5l.3-4 3.7 2.7q12.9.6 12.9 17.3 0 5-1.8 9.8z', SOCLE], traits: 'M17.6 14.8h.1M24.5 11.2q5.5 3.8 5.3 12.8' },
  { corps: ['M22.5 5.2a2.4 2.4 0 0 1 1.7 4.1q6.3 4.5 6.3 10.2 0 4-3.3 6.3h-9.4q-3.3-2.3-3.3-6.3 0-5.7 6.3-10.2a2.4 2.4 0 0 1 1.7-4.1z', 'M16.5 25.8h12v2.8h-12z', 'M18 28.6h9q.5 3.2 3.3 5.7H14.7q2.8-2.5 3.3-5.7z', SOCLE], traits: 'M24.8 13.2l-3.3 5' },
  { corps: ['M12.5 8.5h4.3v3h3.5v-3h4.4v3h3.5v-3h4.3v7l-3.3 3H15.8l-3.3-3z', 'M16.5 18.5h12l1.5 15.8H15z', SOCLE] },
  { corps: ['M9.8 13.8l5.7 7.2 1.5-10.3 5.5 9 5.5-9L29.5 21l5.7-7.2-3.7 16.7h-18z', 'M13.5 30.5h18v3.8h-18z', SOCLE, 'M9.3 14.1a2.1 2.1 0 1 1 .1 0zM16.7 11.2a2.1 2.1 0 1 1 .1 0zM28.3 11.2a2.1 2.1 0 1 1 .1 0zM35.7 14.1a2.1 2.1 0 1 1 .1 0z'] },
  { corps: ['M20.9 4.5h3.2v2.7h2.7v3.2h-2.7v3.4h-3.2v-3.4h-2.7V7.2h2.7z', 'M22.5 18.8q2.3-5 7.3-5 6 0 6 6 0 4.7-5.3 10.7h-16q-5.3-6-5.3-10.7 0-6 6-6 5 0 7.3 5z', 'M14.5 30.5h16v3.8h-16z', SOCLE], traits: 'M22.5 19v8' },
]
export function Piece({ x }: { x: number }) {
  const { corps, traits } = FORMES[Math.abs(x)]
  const blanc = x > 0
  return (
    <svg viewBox="0 0 45 45" className="piece" aria-hidden="true">
      <g fill={blanc ? '#fffaf0' : '#3b2a55'} stroke={blanc ? '#4a3a63' : '#1a1029'} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
        {corps.map((d) => <path key={d} d={d} />)}
        {traits && <path d={traits} fill="none" stroke={blanc ? '#4a3a63' : '#cbb8ea'} strokeWidth="1.7" />}
      </g>
    </svg>
  )
}
export const NOMS = ['', 'pion', 'cavalier', 'fou', 'tour', 'dame', 'roi']
