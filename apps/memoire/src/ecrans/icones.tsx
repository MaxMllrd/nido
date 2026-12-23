const TRAITS = {
  retour: 'M15 5l-7 7 7 7',
  suite: 'M9 6l6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  envoyer: 'M12 19V5M6 11l6-6 6 6',
  loupe: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.5 4.5',
  cadenas: 'M7 11V8a5 5 0 0 1 10 0v3M6.5 11h11A1.5 1.5 0 0 1 19 12.500v6a1.5 1.5 0 0 1-1.5 1.500h-11A1.5 1.5 0 0 1 5 18.500v-6A1.5 1.5 0 0 1 6.5 11z',
  reglages: 'M4 8h9M19 8h1M4 16h1M11 16h9M16 10.500a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8 18.500a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  epingle: 'M9 4h6l-.7 6 3.2 3.500h-11L9.7 10zM12 13.500V20',
  titre: 'M6 5v14M18 5v14M6 12h12',
  gras: 'M7 5h6a3.500 3.500 0 0 1 0 7H7zM7 12h7a3.500 3.500 0 0 1 0 7H7z',
  italique: 'M10 5h7M7 19h7M14 5l-4 14',
  barre: 'M4 12h16M16.500 8c-.4-2-2-3-4.500-3-2.700 0-4.500 1.300-4.500 3.500 0 1.500.9 2.600 2.500 3.500M7.500 16c.4 2 2 3 4.500 3 2.700 0 4.500-1.300 4.500-3.500 0-.6-.1-1-.4-1.500',
  points: 'M10 6h10M10 12h10M10 18h10M5 6h.01M5 12h.01M5 18h.01',
  numeros: 'M11 6h9M11 12h9M11 18h9M4.500 5L6 4v5M4.500 14.500c0-2 3-2 3 0 0 1.200-3 2.500-3 4h3',
  cases: 'M12 7h8M12 17h8M4 7l1.500 1.500L9 5M4 17l1.500 1.500L9 15',
  decaler: 'M4 6h16M12 12h8M12 18h8M4 10l3 3-3 3',
  citation: 'M5 5v14M10 7h9M10 12h9M10 17h6',
  annuler: 'M9 7L4 12l5 5M4 12h10a5 5 0 0 1 5 5v1',
  retablir: 'M15 7l5 5-5 5M20 12H10a5 5 0 0 0-5 5v1',
  dossier: 'M3.500 7.500A1.500 1.500 0 0 1 5 6h4.200l2 2.500H19a1.500 1.500 0 0 1 1.500 1.500v7.500A1.500 1.500 0 0 1 19 19H5a1.500 1.500 0 0 1-1.500-1.500z',
  cahier: 'M7 4h10.500A1.500 1.500 0 0 1 19 5.500v13a1.500 1.500 0 0 1-1.500 1.500H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 4v16M12.500 9h3.500M12.500 12.500h3.500',
  document: 'M7 3h7l5 5v11.500A1.500 1.500 0 0 1 17.500 21h-10A1.500 1.500 0 0 1 6 19.500v-15A1.500 1.500 0 0 1 7.500 3zM14 3v5h5',
} as const
export type NomIcone = keyof typeof TRAITS

export function Icone({ nom, plein = false }: { nom: NomIcone; plein?: boolean }) {
  return (
    <svg className="mm-icone" viewBox="0 0 24 24" fill={plein ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TRAITS[nom]} />
    </svg>
  )
}
