// Thèmes de la répartition annuelle (l'id est rangé en base, dans homy_categories.theme).
export const THEMES: Record<string, { nom: string; couleur: string }> = {
  logement: { nom: 'Logement', couleur: 'sable' },
  energie: { nom: 'Énergie', couleur: 'citron' },
  abonnements: { nom: 'Abonnements', couleur: 'lilas' },
  alimentation: { nom: 'Alimentation', couleur: 'peche' },
  animaux: { nom: 'Animaux', couleur: 'menthe' },
  transport: { nom: 'Transport', couleur: 'glacier' },
  loisirs: { nom: 'Loisirs', couleur: 'rose' },
  banque: { nom: 'Banque et crédits', couleur: 'sauge' },
  epargne: { nom: 'Épargne', couleur: 'sauge' },
  autres: { nom: 'Autres', couleur: 'gris' },
}
export const theme = (id: string) => THEMES[id] ?? THEMES.autres
