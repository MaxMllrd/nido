const TRAITS = {
  retour: 'M15 5l-7 7 7 7',
  suite: 'M9 6l6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  envoyer: 'M12 19V5M6 11l6-6 6 6',
  loupe: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.5 4.5',
  cadenas: 'M7 11V8a5 5 0 0 1 10 0v3M6.5 11h11A1.5 1.5 0 0 1 19 12.500v6a1.5 1.5 0 0 1-1.5 1.500h-11A1.5 1.5 0 0 1 5 18.500v-6A1.5 1.5 0 0 1 6.5 11z',
  reglages: 'M4 8h9M19 8h1M4 16h1M11 16h9M16 10.500a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8 18.500a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  epingle: 'M9 4h6l-.7 6 3.2 3.500h-11L9.7 10zM12 13.500V20',
} as const

export function Icone({ nom, plein = false }: { nom: keyof typeof TRAITS; plein?: boolean }) {
  return (
    <svg className="mm-icone" viewBox="0 0 24 24" fill={plein ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TRAITS[nom]} />
    </svg>
  )
}
