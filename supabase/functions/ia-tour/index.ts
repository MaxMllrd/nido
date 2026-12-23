// Edge Function « ia-tour » : comme ia-relais, mais pour la tour. Elle n'a pas la session de la personne : elle présente un
// passe de deux heures (en-tête x-nido-passe), donné par la base avec chaque travail. La clé d'IA ne va jamais sur la tour.
//
// Appel : POST <SUPABASE_URL>/functions/v1/ia-tour/<fournisseur>/<chat/completions | messages>
// À déployer sans vérification de JWT (verify_jwt = false) : c'est le passe qui fait foi, vérifié par la base (ia_tour_cle).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { analyserChemin, CHEMINS, enTetesFournisseur, erreur, FOURNISSEURS, TAILLE_MAX } from "../ia-relais/logique.ts";

Deno.serve(async (req) => {
  const cible = analyserChemin(new URL(req.url).pathname.replace("/ia-tour/", "/ia-relais/"));
  if (!cible || req.method !== "POST" || CHEMINS[cible.fournisseur][cible.chemin] !== "POST") return erreur(404, "Chemin non pris en charge.");
  const passe = req.headers.get("x-nido-passe") ?? "";
  if (!/^[0-9a-f]{64}$/.test(passe)) return erreur(401, "Passe refusé.");
  const corps = await req.text();
  if (corps.length > TAILLE_MAX) return erreur(413, "Demande trop longue.");

  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/ia_tour_cle`, {
    method: "POST",
    headers: { apikey: service, authorization: `Bearer ${service}`, "content-type": "application/json" },
    body: JSON.stringify({ p_passe: passe, p_fournisseur: cible.fournisseur }),
  });
  const cle = await r.json().catch(() => null);
  if (!r.ok) return cle?.hint === "limite" ? erreur(429, "Limite du jour atteinte.") : erreur(401, "Passe refusé.");
  if (typeof cle !== "string" || !cle.trim()) return erreur(401, "Aucune clé pour ce fournisseur.");

  let reponse: Response;
  try {
    reponse = await fetch(`${FOURNISSEURS[cible.fournisseur]}/${cible.chemin}`, {
      method: "POST",
      headers: enTetesFournisseur(cible.fournisseur, cle.trim(), req.headers),
      body: corps,
    });
  } catch {
    return erreur(502, "Le fournisseur d'IA ne répond pas.");
  }
  const h = new Headers({ "content-type": reponse.headers.get("content-type") ?? "application/json" });
  const attendre = reponse.headers.get("retry-after");
  if (attendre) h.set("retry-after", attendre);
  return new Response(reponse.body, { status: reponse.status, headers: h });
});
