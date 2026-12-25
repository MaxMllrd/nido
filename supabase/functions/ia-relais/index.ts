// Edge Function « ia-relais » : appelle l'API d'IA d'un utilisateur avec SA clé, sans que
// la clé quitte le serveur. La clé reste dans le coffre-fort Supabase (Vault), lue ici avec
// portail_get_api_key_for (service_role). Le navigateur n'envoie que son jeton de session.
//
// Appel : <SUPABASE_URL>/functions/v1/ia-relais/<fournisseur>/<chemin>
//   fournisseur : openai, anthropic, mistral, gemini
//   chemin      : models, chat/completions (format OpenAI) ou messages (Anthropic)
// Le corps et la réponse (y compris le streaming) passent tels quels.
//
// Sécurité : liste fermée de fournisseurs et de chemins (pas de SSRF), session vérifiée,
// corps limité à 1 Mo, limite de débit par utilisateur, aucune clé ni contenu dans les journaux.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { autorise, CHEMINS, CORS, erreur, FOURNISSEURS, TAILLE_MAX, analyserChemin, enTetesFournisseur } from "./logique.ts";

async function utilisateur(auth: string): Promise<string | null> {
  if (!auth.toLowerCase().startsWith("bearer ")) return null;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "" },
  });
  if (!res.ok) return null;
  return ((await res.json()) as { id?: string }).id ?? null;
}

/** Porte de Nido passée pour cette session (clé de l'appareil ou code frais, voir la migration porte_blindee). */
async function portePassee(auth: string): Promise<boolean> {
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/nido_porte_passee`, {
    method: "POST",
    headers: { authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "", "content-type": "application/json" },
    body: "{}",
  });
  return res.ok && (await res.json()) === true;
}

async function cleDe(userId: string, fournisseur: string): Promise<string | null> {
  const url = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const res = await fetch(`${url}/rest/v1/rpc/portail_get_api_key_for`, {
    method: "POST",
    headers: { apikey: service, authorization: `Bearer ${service}`, "content-type": "application/json" },
    body: JSON.stringify({ p_user: userId, p_fournisseur: fournisseur }),
  });
  if (!res.ok) return null;
  const cle = await res.json();
  return typeof cle === "string" && cle.trim() ? cle.trim() : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const cible = analyserChemin(new URL(req.url).pathname);
  if (!cible) return erreur(404, "Fournisseur ou chemin non pris en charge.");
  if (req.method !== CHEMINS[cible.fournisseur][cible.chemin]) return erreur(405, "Méthode non autorisée.");

  const userId = await utilisateur(req.headers.get("authorization") ?? "");
  if (!userId) return erreur(401, "Session expirée, reconnecte-toi à Nido.");
  if (!(await portePassee(req.headers.get("authorization") ?? ""))) return erreur(403, "Nido est verrouillé : déverrouille-le puis réessaie.");
  if (!autorise(userId)) return erreur(429, "Trop de demandes à l'IA, réessaie dans une minute.");

  const cle = await cleDe(userId, cible.fournisseur);
  if (!cle) return erreur(400, "Aucune clé pour ce fournisseur dans Nido › Réglages › Clés API.");

  let corps: string | undefined;
  if (req.method === "POST") {
    corps = await req.text();
    if (corps.length > TAILLE_MAX) return erreur(413, "Demande trop longue.");
  }
  // Liste des modèles Anthropic : jusqu'à 100 d'un coup, comme l'appli le demandait.
  const suffixe = cible.fournisseur === "anthropic" && cible.chemin === "models" ? "?limit=100" : "";
  let reponse: Response;
  try {
    reponse = await fetch(`${FOURNISSEURS[cible.fournisseur]}/${cible.chemin}${suffixe}`, {
      method: req.method,
      headers: enTetesFournisseur(cible.fournisseur, cle, req.headers),
      body: corps,
    });
  } catch {
    return erreur(502, "Le fournisseur d'IA ne répond pas.");
  }
  const h = new Headers(CORS);
  h.set("content-type", reponse.headers.get("content-type") ?? "application/json");
  return new Response(reponse.body, { status: reponse.status, headers: h });
});
