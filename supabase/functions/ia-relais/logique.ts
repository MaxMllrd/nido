// Logique pure du relais, testée par index_test.ts (sans réseau).

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, anthropic-version, anthropic-beta",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export const FOURNISSEURS: Record<string, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  mistral: "https://api.mistral.ai/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
};

// Chemins autorisés par fournisseur, et méthode attendue.
export const CHEMINS: Record<string, Record<string, string>> = {
  openai: { "models": "GET", "chat/completions": "POST" },
  mistral: { "models": "GET", "chat/completions": "POST" },
  gemini: { "models": "GET", "chat/completions": "POST" },
  anthropic: { "models": "GET", "messages": "POST" },
};

export const TAILLE_MAX = 1_000_000;
const PAR_MINUTE = 30;

export function erreur(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: { message } }), {
    status,
    headers: { ...CORS, "content-type": "application/json" },
  });
}

/** Découpe /functions/v1/ia-relais/<fournisseur>/<chemin> (le préfixe varie selon l'hébergement). */
export function analyserChemin(pathname: string): { fournisseur: string; chemin: string } | null {
  const i = pathname.indexOf("/ia-relais/");
  if (i < 0) return null;
  const [fournisseur, ...reste] = pathname.slice(i + "/ia-relais/".length).split("/");
  const chemin = reste.join("/");
  if (!FOURNISSEURS[fournisseur] || !CHEMINS[fournisseur][chemin]) return null;
  return { fournisseur, chemin };
}

/** En-têtes envoyés au fournisseur : la clé, plus les seuls en-têtes utiles du client. */
export function enTetesFournisseur(fournisseur: string, cle: string, recus: Headers): Headers {
  const h = new Headers({ "content-type": "application/json" });
  if (fournisseur === "anthropic") {
    h.set("x-api-key", cle);
    h.set("anthropic-version", recus.get("anthropic-version") ?? "2023-06-01");
    const beta = recus.get("anthropic-beta");
    if (beta) h.set("anthropic-beta", beta);
  } else {
    h.set("authorization", `Bearer ${cle}`);
  }
  return h;
}

// Limite de débit simple, par instance : suffisant contre une boucle qui s'emballe.
const appels = new Map<string, number[]>();
export function autorise(userId: string, maintenant = Date.now()): boolean {
  const recents = (appels.get(userId) ?? []).filter((t) => maintenant - t < 60_000);
  if (recents.length >= PAR_MINUTE) {
    appels.set(userId, recents);
    return false;
  }
  recents.push(maintenant);
  appels.set(userId, recents);
  return true;
}

