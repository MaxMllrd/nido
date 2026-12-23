// Edge Function « banque-relais » : parle à Enable Banking pour Nido Banque, en lecture seule.
//
// - La clé privée de chaque personne est un secret Supabase (BANQUE_APPLI_<id>, BANQUE_CLE_<id>) : elle ne sort pas d'ici.
// - L'autorisation de la banque (la « session ») n'est PAS gardée ici : elle est chiffrée dans le coffre de la personne,
//   et l'appli la renvoie à chaque demande. La clé seule ne permet donc pas de lire un compte.
// - Rien n'est rangé ni écrit dans les journaux. Les opérations passent en mémoire, le temps de la réponse.
// - Double authentification exigée, liste fermée de demandes, aucun paiement possible.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { API, autorise, CORS, type Demande, enTetesPresence, niveau, nomsSecrets, preparer, reduire, Refus, signer, traduire } from "./logique.ts";

const json = (status: number, corps: unknown) =>
  new Response(JSON.stringify(corps), {
    status,
    headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" },
  });

async function utilisateur(auth: string): Promise<string> {
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "" },
  });
  const id = res.ok ? ((await res.json()) as { id?: string }).id : null;
  if (!id) throw new Refus(401, "session", "Session expirée, reconnecte-toi.");
  if (niveau(auth) !== "aal2") throw new Refus(403, "aal", "La double authentification est nécessaire.");
  return id;
}

async function appeler(d: Demande, jeton: string, presence: Record<string, string>): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(API + d.chemin, {
      method: d.methode,
      headers: { authorization: `Bearer ${jeton}`, accept: "application/json", "content-type": "application/json", ...presence },
      body: d.corps === undefined ? undefined : JSON.stringify(d.corps),
      signal: AbortSignal.timeout(100_000),
    });
  } catch {
    throw new Refus(502, "reseau", "Enable Banking ne répond pas. Réessaie plus tard.");
  }
  const corps = await res.json().catch(() => null) as { error?: unknown } | null;
  if (!res.ok) throw traduire(res.status, corps?.error);
  return corps;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (req.method !== "POST") throw new Refus(405, "demande", "Méthode non autorisée.");
    const id = await utilisateur(req.headers.get("authorization") ?? "");
    if (!autorise(id)) throw new Refus(429, "debit", "Trop de demandes, réessaie dans une minute.");
    const texte = await req.text();
    if (texte.length > 20_000) throw new Refus(413, "demande", "Demande trop longue.");
    let recu: Record<string, unknown>;
    try {
      recu = JSON.parse(texte);
    } catch {
      throw new Refus(400, "demande", "Demande non reconnue.");
    }
    const demande = preparer(recu);

    const noms = nomsSecrets(id);
    const appli = Deno.env.get(noms.appli)?.trim();
    const cle = Deno.env.get(noms.cle);
    if (!appli || !cle) {
      return json(409, { code: "non_configure", message: "Ta clé Enable Banking n'est pas encore rangée dans Supabase.", secrets: noms });
    }
    const jeton = await signer(appli, cle);
    let reponse: unknown;
    try {
      reponse = await appeler(demande, jeton, demande.enLigne ? enTetesPresence(req.headers) : {});
    } catch (e) {
      // Il manque un en-tête que la banque exige : on lit sans aucun, ce qu'elle limite à quelques fois par jour.
      if (!(e instanceof Refus) || e.code !== "presence") throw e;
      reponse = await appeler(demande, jeton, {});
    }
    return json(200, reduire(recu.action as string, reponse));
  } catch (e) {
    if (e instanceof Refus) return json(e.status, { code: e.code, message: e.message });
    return json(500, { code: "interne", message: "Erreur inattendue du relais." });
  }
});
