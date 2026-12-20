export interface Domain { key: string; label: string; emoji: string }
export interface DomainGroup { key: 'daily' | 'supply_chain' | 'creative'; label: string; emoji: string; domains: Domain[] }

export const GROUPS: DomainGroup[] = [
  { key: 'daily', label: 'Vie courante', emoji: '☕', domains: [{ key: 'daily', label: 'Vie courante & voyage', emoji: '✈️' }] },
  { key: 'supply_chain', label: 'Supply chain', emoji: '📦', domains: [{ key: 'supply_chain', label: 'Supply chain & logistique', emoji: '🚚' }] },
  {
    key: 'creative', label: 'Créatif & digital', emoji: '🎨', domains: [
      { key: 'visual', label: 'Création visuelle', emoji: '🖌️' },
      { key: 'uxui', label: 'Design UX/UI', emoji: '📱' },
      { key: 'webdesign', label: 'Web design', emoji: '🌐' },
      { key: 'marketing', label: 'Marketing', emoji: '📣' },
      { key: 'social', label: 'Réseaux sociaux', emoji: '💬' },
      { key: 'sales', label: 'Sales enablement', emoji: '🤝' },
      { key: 'scenography', label: 'Scénographie', emoji: '🎭' },
      { key: 'motion', label: 'Motion design', emoji: '🎬' },
    ],
  },
]

export const ALL_DOMAINS = GROUPS.flatMap((g) => g.domains)
export const groupOf = (domain: string) => GROUPS.find((g) => g.domains.some((d) => d.key === domain))?.key ?? 'daily'
export const domainLabel = (k: string) => ALL_DOMAINS.find((d) => d.key === k)?.label ?? k
