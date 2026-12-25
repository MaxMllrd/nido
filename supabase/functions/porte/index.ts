// Edge Function « porte » : la clé de chaque appareil (Face ID, Touch ID, Windows Hello).
//
// POST <SUPABASE_URL>/functions/v1/porte  { action, ... }  avec le jeton de session.
//   options-inscription / inscrire : enregistrer la clé de cet appareil (il reste « en attente »
//                                    jusqu'à son approbation, voir la migration porte_blindee) ;
//   options-ouverture / ouvrir     : vérifier la clé d'un appareil approuvé et ouvrir la porte de
//                                    CETTE session pour quelques minutes (prolongées par l'activité).
//
// Sécurité : verify_jwt = true (jeton vérifié par la passerelle) ; défi à usage unique de 5 minutes ;
// présence ET vérification de la personne exigées (Face ID, pas un simple toucher) ; origine et
// domaine vérifiés ; compteur de la clé suivi ; rien de secret dans les journaux.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { type Appareil, contexteDuJeton, type Magasin, traiter } from "./logique.ts";

const ORIGINES = (Deno.env.get("PORTE_ORIGINES") ?? "https://diay-ten.vercel.app").split(",").map((o) => o.trim()).filter(Boolean);
const RP_ID = Deno.env.get("PORTE_RP_ID") ?? "diay-ten.vercel.app";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const magasin: Magasin = {
  async poserDefi(userId, defi, but) {
    const { error } = await db.from("nido_porte_defis").upsert({ user_id: userId, defi, but, cree_le: new Date().toISOString() });
    if (error) throw error;
  },
  async prendreDefi(userId, but) {
    const { data } = await db.from("nido_porte_defis").delete().eq("user_id", userId).eq("but", but)
      .gt("cree_le", new Date(Date.now() - 5 * 60_000).toISOString()).select("defi").maybeSingle();
    return data?.defi ?? null;
  },
  async appareils(userId) {
    const { data, error } = await db.from("nido_appareils")
      .select("id, user_id, nom, credential_id, cle_publique, compteur, transports, etat").eq("user_id", userId);
    if (error) throw error;
    return (data ?? []) as Appareil[];
  },
  async ajouterAppareil(a) {
    const { data, error } = await db.from("nido_appareils").insert(a).select("id").single();
    if (error) throw error;
    return data.id as string;
  },
  async majCompteur(id, compteur) {
    await db.from("nido_appareils").update({ compteur, vu_le: new Date().toISOString() }).eq("id", id);
  },
  async delai(userId) {
    const { data } = await db.from("nido_porte_reglages").select("delai_minutes").eq("user_id", userId).maybeSingle();
    return data?.delai_minutes ?? 5;
  },
  async ouvrirPorte(sessionId, userId, appareilId, minutes) {
    const { data: deja } = await db.from("nido_porte").select("user_id").eq("session_id", sessionId).maybeSingle();
    if (deja && deja.user_id !== userId) return null;
    const jusqua = new Date(Date.now() + minutes * 60_000).toISOString();
    const { error } = await db.from("nido_porte").upsert({
      session_id: sessionId, user_id: userId, appareil_id: appareilId, methode: "cle",
      ouverte_le: new Date().toISOString(), ouverte_jusqua: jusqua,
    });
    return error ? null : jusqua; // session inconnue (déconnectée) : clé étrangère refusée
  },
};

function enTetes(req: Request): Record<string, string> {
  const origine = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGINES.includes(origine) ? origine : ORIGINES[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
    "content-type": "application/json",
  };
}

Deno.serve(async (req) => {
  const h = enTetes(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return new Response(JSON.stringify({ erreur: "Méthode non autorisée." }), { status: 405, headers: h });
  const ctx = contexteDuJeton(req.headers.get("authorization"));
  if (!ctx) return new Response(JSON.stringify({ erreur: "Session expirée, reconnecte-toi." }), { status: 401, headers: h });
  let corps: Record<string, unknown>;
  try {
    const texte = await req.text();
    if (texte.length > 20_000) throw new Error("trop long");
    corps = JSON.parse(texte);
  } catch {
    return new Response(JSON.stringify({ erreur: "Demande illisible." }), { status: 400, headers: h });
  }
  try {
    const r = await traiter(String(corps.action ?? ""), corps, ctx, magasin, { rpID: RP_ID, origines: ORIGINES, rpName: "Nido" });
    return new Response(JSON.stringify(r.corps), { status: r.status, headers: h });
  } catch {
    return new Response(JSON.stringify({ erreur: "Erreur du serveur, réessaie." }), { status: 500, headers: h });
  }
});
