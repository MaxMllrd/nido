// Appel à l'IA de l'utilisateur, sans que sa clé passe par le navigateur :
//  - clé rangée dans Nido (Réglages › Clés API) → Edge Function ia-relais, qui ajoute la clé côté serveur ;
//  - IA locale (Ollama, LM Studio, réglée dans l'onglet IA du portail) → appel direct sur l'ordinateur.
import { supabase, SUPABASE_CLE, SUPABASE_URL } from './supabase'

export type Fournisseur = 'gemini' | 'mistral' | 'openai' | 'anthropic'
export type IaLocale = { outil: 'ollama' | 'lmstudio'; url: string; modele: string }
export type SourceIa = { genre: 'cle'; fournisseur: Fournisseur } | { genre: 'locale'; locale: IaLocale }

export const NOMS: Record<Fournisseur, string> = {
  gemini: 'Google Gemini',
  mistral: 'Mistral',
  openai: 'OpenAI',
  anthropic: 'Anthropic Claude',
}

// Modèles rapides et bon marché d'abord (quotas gratuits plus larges) ; repli sur le suivant si refusé.
export const MODELES: Record<Fournisseur, string[]> = {
  gemini: ['gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'],
  mistral: ['mistral-small-latest', 'mistral-large-latest'],
  openai: ['gpt-5-mini', 'gpt-4.1-mini'],
  anthropic: ['claude-haiku-5-5', 'claude-sonnet-5-5'],
}
const ORDRE: Fournisseur[] = ['gemini', 'mistral', 'openai', 'anthropic']

export function libelle(s: SourceIa): string {
  return s.genre === 'cle' ? NOMS[s.fournisseur] : `${s.locale.outil === 'ollama' ? 'Ollama' : 'LM Studio'} · ${s.locale.modele}`
}
export const idSource = (s: SourceIa) => (s.genre === 'cle' ? s.fournisseur : 'locale')

/** Les IA disponibles pour cette personne, lues sur le serveur (clés rangées, IA locale choisie). */
export async function sourcesDisponibles(): Promise<SourceIa[]> {
  const [cles, profil] = await Promise.all([
    supabase.from('portail_api_keys').select('fournisseur'),
    supabase.from('portail_profiles').select('preferences').maybeSingle(),
  ])
  if (cles.error) throw cles.error
  const presentes = new Set((cles.data ?? []).map((c: { fournisseur: string }) => c.fournisseur))
  const sources: SourceIa[] = ORDRE.filter((f) => presentes.has(f)).map((f) => ({ genre: 'cle', fournisseur: f }))
  const locale = (profil.data?.preferences as { ia_locale?: IaLocale | null } | null)?.ia_locale
  if (locale?.url && locale.modele) sources.push({ genre: 'locale', locale })
  return sources
}

type Reponse = { status: number; json: unknown }

async function poster(url: string, corps: unknown, entetes: Record<string, string>): Promise<Reponse> {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...entetes },
    body: JSON.stringify(corps),
    signal: AbortSignal.timeout(120_000),
  })
  let json: unknown = null
  try {
    json = await r.json()
  } catch {
    /* réponse vide */
  }
  return { status: r.status, json }
}

const messageErreur = (j: unknown): string =>
  ((j as { error?: { message?: string } } | null)?.error?.message ?? '').slice(0, 300)

function texteOpenAi(j: unknown): string {
  return (j as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content ?? ''
}
function texteAnthropic(j: unknown): string {
  return ((j as { content?: { type: string; text?: string }[] })?.content ?? [])
    .filter((c) => c.type === 'text')
    .map((c) => c.text ?? '')
    .join('')
}

/** Message utilisateur avec images (data URL JPEG), au format OpenAI ou Anthropic. */
export function contenu(format: 'openai' | 'anthropic', texte: string, images: string[]): unknown {
  if (!images.length) return texte
  if (format === 'anthropic') {
    return [
      ...images.map((d) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: d.slice(d.indexOf(',') + 1) } })),
      { type: 'text', text: texte },
    ]
  }
  return [{ type: 'text', text: texte }, ...images.map((d) => ({ type: 'image_url', image_url: { url: d } }))]
}

/**
 * Envoie la consigne, le texte et les images à l'IA choisie, et renvoie sa réponse brute (texte).
 * Si l'IA refuse les images (modèle sans vision), on réessaie avec le texte seul : `avecImages` le dit.
 */
export async function demander(
  source: SourceIa, consigne: string, texte: string, images: string[] = [],
): Promise<{ texte: string; avecImages: boolean }> {
  if (images.length) {
    try {
      return { texte: await demanderUneFois(source, consigne, texte, images), avecImages: true }
    } catch (e) {
      if (/session|clé|trop de demandes/i.test((e as Error).message)) throw e
      console.warn('[recettes] IA sans images', e)
    }
  }
  return { texte: await demanderUneFois(source, consigne, texte, []), avecImages: false }
}

async function demanderUneFois(source: SourceIa, consigne: string, texte: string, images: string[]): Promise<string> {
  if (source.genre === 'locale') {
    const base = source.locale.url.replace(/\/+$/, '')
    const url = source.locale.outil === 'ollama' ? `${base}/v1/chat/completions` : `${base}/chat/completions`
    let r: Reponse
    try {
      r = await poster(url, {
        model: source.locale.modele,
        temperature: 0.2,
        messages: [{ role: 'system', content: consigne }, { role: 'user', content: contenu('openai', texte, images) }],
      }, {})
    } catch {
      throw new Error(`L'IA locale ne répond pas (${base}). Lance ${source.locale.outil === 'ollama' ? 'Ollama' : 'LM Studio'} sur cet ordinateur.`)
    }
    if (r.status >= 400) throw new Error(messageErreur(r.json) || `L'IA locale a refusé (erreur ${r.status}).`)
    return texteOpenAi(r.json)
  }

  const { data } = await supabase.auth.getSession()
  const jeton = data.session?.access_token
  if (!jeton) throw new Error('Session expirée, reconnecte-toi à Nido.')
  const f = source.fournisseur
  const chemin = f === 'anthropic' ? 'messages' : 'chat/completions'
  const url = `${SUPABASE_URL}/functions/v1/ia-relais/${f}/${chemin}`
  const entetes = { authorization: `Bearer ${jeton}`, apikey: SUPABASE_CLE }
  let derniere = ''
  for (const modele of MODELES[f]) {
    const corps =
      f === 'anthropic'
        ? { model: modele, max_tokens: 4000, temperature: 0.2, system: consigne, messages: [{ role: 'user', content: contenu('anthropic', texte, images) }] }
        : { model: modele, temperature: 0.2, messages: [{ role: 'system', content: consigne }, { role: 'user', content: contenu('openai', texte, images) }] }
    const r = await poster(url, corps, entetes)
    if (r.status < 400) return f === 'anthropic' ? texteAnthropic(r.json) : texteOpenAi(Array.isArray(r.json) ? r.json[0] : r.json)
    derniere = messageErreur(Array.isArray(r.json) ? r.json[0] : r.json) || `erreur ${r.status}`
    // Clé absente, session expirée ou demande trop longue : changer de modèle n'y changera rien.
    if ([400, 401, 413].includes(r.status) && !/model/i.test(derniere)) break
  }
  throw new Error(`${NOMS[f]} a refusé : ${derniere}`)
}
