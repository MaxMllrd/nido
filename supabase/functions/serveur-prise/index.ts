// Edge Function « serveur-prise » : allume la tour. Le navigateur n'envoie que son jeton de session.
// Les droits sont vérifiés par la base (serveur_demander, appelée AVEC le jeton de la personne) ; la clé Shelly
// reste dans le Vault et n'est lue qu'ici, avec la clé service_role. Aucune clé dans les journaux ni les réponses.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { allumer, type Envoyer, type Prise, Refus } from "./logique.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const repondre = (status: number, corps: unknown) =>
  new Response(JSON.stringify(corps), { status, headers: { ...CORS, "content-type": "application/json" } });

async function rpc(nom: string, cle: string, autorisation: string, corps: unknown): Promise<{ ok: boolean; json: unknown }> {
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${nom}`, {
    method: "POST",
    headers: { apikey: cle, authorization: autorisation, "content-type": "application/json" },
    body: JSON.stringify(corps),
  });
  return { ok: res.ok, json: await res.json().catch(() => null) };
}

const envoyer: Envoyer = async (url, corps) => {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corps),
    signal: AbortSignal.timeout(10_000),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return repondre(405, { message: "Méthode non autorisée." });
  const jeton = req.headers.get("authorization") ?? "";
  if (!jeton.toLowerCase().startsWith("bearer ")) return repondre(401, { message: "Reconnecte-toi à Nido." });

  const demande = await rpc("serveur_demander", Deno.env.get("SUPABASE_ANON_KEY")!, jeton, { p_action: "allumer" });
  if (!demande.ok || typeof demande.json !== "number") {
    return repondre(403, { message: (demande.json as { message?: string } | null)?.message ?? "Demande refusée." });
  }
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const cote = (nom: string, corps: unknown) => rpc(nom, service, `Bearer ${service}`, corps);
  try {
    const prise = (await cote("serveur_prise_config", {})).json as Prise | null;
    if (!prise?.cle) throw new Refus("La prise n'est pas réglée dans Nido.");
    return repondre(200, { message: await allumer(prise, envoyer, (ms) => new Promise((r) => setTimeout(r, ms))) });
  } catch (e) {
    // Jamais le détail d'une erreur réseau : l'adresse appelée contient la clé.
    const message = e instanceof Refus ? e.message : "Shelly ne répond pas, réessaie dans une minute.";
    await cote("serveur_prise_echec", { p_ordre: demande.json, p_texte: message });
    return repondre(502, { message });
  }
});
