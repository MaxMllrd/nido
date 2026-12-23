/**
 * Les questions déjà posées sur cet appareil, de la plus ancienne à la plus récente, pour ne pas retomber dessus.
 * On garde l'intitulé des questions, jamais les réponses. Sans stockage (navigation privée), le tirage reste au hasard.
 */
const CLE = 'nido.jeux.quiz.vues'

export function dejaVues(): string[] {
  try {
    const l: unknown = JSON.parse(localStorage.getItem(CLE) ?? '[]')
    return Array.isArray(l) ? l.filter((q) => typeof q === 'string') : []
  } catch { return [] }
}
export function retenir(q: string) {
  try { localStorage.setItem(CLE, JSON.stringify([...dejaVues().filter((x) => x !== q), q])) } catch { /* pas de stockage */ }
}
