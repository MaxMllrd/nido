// deno test supabase/functions/porte/
// Le parcours complet avec une vraie clé (authentificateur virtuel de Chromium) a été vérifié à part :
// inscription, refus tant que l'appareil n'est pas approuvé, ouverture, rejeu refusé, signature trafiquée refusée.
import { type Appareil, contexteDuJeton, type Magasin, nomPropre, traiter } from "./logique.ts";

function egal(a: unknown, b: unknown) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
}
const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const jeton = (p: unknown) => `Bearer ${b64({ alg: "ES256" })}.${b64(p)}.c2lnbmF0dXJl`;
const U = "11111111-1111-1111-1111-111111111111";
const S = "22222222-2222-2222-2222-222222222222";

function memoire(appareils: Appareil[] = []) {
  const defis = new Map<string, { d: string; b: string }>();
  const portes: string[] = [];
  const m: Magasin = {
    async poserDefi(u, d, b) { defis.set(u, { d, b }); },
    async prendreDefi(u, b) { const x = defis.get(u); defis.delete(u); return x && x.b === b ? x.d : null; },
    async appareils(u) { return appareils.filter((a) => a.user_id === u); },
    async ajouterAppareil() { return "nouveau"; },
    async majCompteur() {},
    async delai() { return 5; },
    async ouvrirPorte(s) { portes.push(s); return new Date().toISOString(); },
  };
  return { m, portes };
}
const cfg = { rpID: "diay-ten.vercel.app", origines: ["https://diay-ten.vercel.app"], rpName: "Nido" };
const ctx = { userId: U, sessionId: S };
const appareil = (etat: Appareil["etat"]): Appareil => ({ id: "a1", user_id: U, nom: "iPhone", credential_id: "cred", cle_publique: "AA", compteur: 0, transports: [], etat });

Deno.test("jeton : sub et session obligatoires, rôle authenticated", () => {
  egal(contexteDuJeton(jeton({ sub: U, session_id: S, role: "authenticated" })), ctx);
  egal(contexteDuJeton(jeton({ sub: U, role: "authenticated" })), null);
  egal(contexteDuJeton(jeton({ sub: U, session_id: S, role: "anon" })), null);
  egal(contexteDuJeton(jeton({ sub: U, session_id: S, role: "service_role" })), null);
  egal(contexteDuJeton("Bearer pas-un-jeton"), null);
  egal(contexteDuJeton(null), null);
});

Deno.test("nom d'appareil nettoyé", () => {
  egal(nomPropre("  iPhone\u0000 de Max  "), "iPhone de Max");
  egal(nomPropre("x".repeat(100))?.length, 60);
  egal(nomPropre(42), null);
  egal(nomPropre("   "), null);
});

Deno.test("ouvrir : rien sans appareil approuvé", async () => {
  const { m, portes } = memoire([appareil("en_attente")]);
  egal((await traiter("options-ouverture", {}, ctx, m, cfg)).status, 409);
  await m.poserDefi(U, "defi", "ouvrir");
  const r = await traiter("ouvrir", { reponse: { id: "cred" } }, ctx, m, cfg);
  egal(r.status, 403);
  egal(portes.length, 0);
});

Deno.test("ouvrir : défi absent ou d'un autre but refusé", async () => {
  const { m, portes } = memoire([appareil("approuve")]);
  egal((await traiter("ouvrir", { reponse: { id: "cred" } }, ctx, m, cfg)).status, 400);
  await m.poserDefi(U, "defi", "inscrire");
  egal((await traiter("ouvrir", { reponse: { id: "cred" } }, ctx, m, cfg)).status, 400);
  egal(portes.length, 0);
});

Deno.test("ouvrir : signature invalide refusée", async () => {
  const { m, portes } = memoire([appareil("approuve")]);
  const o = await traiter("options-ouverture", {}, ctx, m, cfg);
  egal(o.status, 200);
  const r = await traiter("ouvrir", { reponse: { id: "cred", rawId: "cred", type: "public-key", response: { clientDataJSON: "e30", authenticatorData: "AA", signature: "AA" }, clientExtensionResults: {} } }, ctx, m, cfg);
  egal(r.status, 403);
  egal(portes.length, 0);
});

Deno.test("action inconnue", async () => {
  egal((await traiter("supprimer", {}, ctx, memoire().m, cfg)).status, 404);
});
