// deno test supabase/functions/ia-relais/
import { analyserChemin, autorise, enTetesFournisseur } from "./logique.ts";

function egal(a: unknown, b: unknown) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
}

Deno.test("chemins autorisés", () => {
  egal(analyserChemin("/functions/v1/ia-relais/gemini/chat/completions"), { fournisseur: "gemini", chemin: "chat/completions" });
  egal(analyserChemin("/ia-relais/anthropic/messages"), { fournisseur: "anthropic", chemin: "messages" });
  egal(analyserChemin("/ia-relais/openai/models"), { fournisseur: "openai", chemin: "models" });
});

Deno.test("refuse tout le reste (pas de SSRF)", () => {
  for (const p of [
    "/ia-relais/inconnu/models",
    "/ia-relais/openai/files",
    "/ia-relais/openai/../../etc",
    "/ia-relais/anthropic/chat/completions",
    "/ia-relais/openai/models/../files",
    "/ia-relais/http:/evil.com/models",
    "/ia-relais/",
    "/autre",
  ]) egal(analyserChemin(p), null);
});

Deno.test("en-têtes : la clé du serveur, jamais celle du client", () => {
  const recus = new Headers({ authorization: "Bearer jeton-session", "anthropic-version": "2026-10-21", cookie: "x", "x-api-key": "pirate" });
  const a = enTetesFournisseur("anthropic", "sk-ant", recus);
  egal(a.get("x-api-key"), "sk-ant");
  egal(a.get("authorization"), null);
  egal(a.get("anthropic-version"), "2026-10-21");
  egal(a.get("cookie"), null);
  const o = enTetesFournisseur("gemini", "AIza", recus);
  egal(o.get("authorization"), "Bearer AIza");
  egal(o.get("x-api-key"), null);
});

Deno.test("limite de débit par utilisateur", () => {
  const t = 1_000_000;
  for (let i = 0; i < 30; i++) egal(autorise("u1", t + i), true);
  egal(autorise("u1", t + 31), false);
  egal(autorise("u2", t + 31), true);
  egal(autorise("u1", t + 61_000), true);
});
