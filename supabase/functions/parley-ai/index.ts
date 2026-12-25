// Edge Function "parley-ai" : unique point d'entrée vers le LLM (Gemini free tier).
// Chaque joueur utilise SA clé Gemini (Mes ateliers › Réglages). Repli automatique sur d'autres modèles si quota atteint.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import * as P from "./prompts.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Modèles "lite" d'abord : rapides (~1 s) et quotas gratuits plus larges. Vérifié 2026-12.
const DEFAULT_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-2.5-flash-lite",
  "gemma-4-31b-it",
  "gemini-2.5-flash",
];
const MODELS = (Deno.env.get("LLM_MODELS") ?? DEFAULT_MODELS.join(","))
  .split(",").map((s) => s.trim()).filter(Boolean);

// Modèles en pause (quota/indispo) dans cette instance : model -> timestamp de reprise
const cooldown = new Map<string, number>();

type Msg = { role: "user" | "model"; text: string };

function extractJson(text: string): any {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t); } catch { /* continue */ }
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start >= 0 && end > start) return JSON.parse(t.slice(start, end + 1));
  throw new Error("Réponse IA illisible");
}

// Clé Gemini : uniquement celle de l'utilisateur, enregistrée dans
// « Mes ateliers › Réglages › Clés API » (coffre-fort Supabase, fonction
// portail_get_api_key_for). Pas de clé commune : chacun utilise son propre quota.
const userKeys = new Map<string, { key: string | null; at: number }>();
export const NO_KEY = "Ajoute ta clé Gemini (gratuite) dans Mes ateliers › Réglages › Clés API pour jouer avec l'IA.";

async function getUserKey(userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const hit = userKeys.get(userId);
  if (hit && hit.key && Date.now() - hit.at < 5 * 60_000) return hit.key;
  const url = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  let key: string | null = null;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/portail_get_api_key_for`, {
      method: "POST",
      headers: { apikey: service!, authorization: `Bearer ${service}`, "content-type": "application/json" },
      body: JSON.stringify({ p_user: userId, p_fournisseur: "gemini" }),
    });
    key = res.ok ? ((await res.json()) || null) : null;
  } catch { key = null; }
  // Une clé absente n'est pas gardée en cache : elle marche dès qu'elle est ajoutée.
  if (key) userKeys.set(userId, { key, at: Date.now() });
  return key;
}

class KeyRefused extends Error {}

// userId : l'utilisateur de CETTE requête (passé en paramètre, car une même instance
// de la fonction traite plusieurs requêtes en même temps).
async function callLLM(userId: string | null, system: string, messages: Msg[], temperature = 0.8): Promise<any> {
  const key = await getUserKey(userId);
  if (!key) throw new Error(NO_KEY);
  try {
    return await callWithKey(key, system, messages, temperature);
  } catch (e) {
    if (e instanceof KeyRefused) {
      if (userId) userKeys.delete(userId);
      throw new Error("Ta clé Gemini est refusée (expirée ou mal copiée) : vérifie-la dans Mes ateliers › Réglages › Clés API.");
    }
    throw e;
  }
}

async function callWithKey(key: string, system: string, messages: Msg[], temperature: number): Promise<any> {
  let lastErr = "aucun modèle disponible";
  for (const model of MODELS) {
    if ((cooldown.get(model) ?? 0) > Date.now()) continue;
    const isGemma = model.startsWith("gemma");
    const contents = messages.map((m) => ({ role: m.role, parts: [{ text: m.text }] }));
    if (isGemma) {
      // Gemma n'accepte pas systemInstruction : on le préfixe au premier message
      contents[0].parts[0].text = `${system}\n\n---\n\n${contents[0].parts[0].text}`;
    }
    const body: any = { contents, generationConfig: { temperature } };
    if (!isGemma) {
      body.systemInstruction = { parts: [{ text: system }] };
      body.generationConfig.responseMimeType = "application/json";
    }
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body) },
      );
      if (!res.ok) {
        const errText = await res.text();
        lastErr = `${model}: ${res.status} ${errText.slice(0, 200)}`;
        console.warn(lastErr);
        if (res.status === 429) cooldown.set(model, Date.now() + 60_000);
        else if (res.status === 404) cooldown.set(model, Date.now() + 3_600_000);
        else if (res.status !== 400 && res.status !== 401 && res.status !== 403) cooldown.set(model, Date.now() + 15_000);
        if (res.status === 401 || res.status === 403 || (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(errText))) throw new KeyRefused(model);
        continue;
      }
      const data = await res.json();
      const text = (data.candidates?.[0]?.content?.parts ?? [])
        .filter((p: any) => !p.thought).map((p: any) => p.text ?? "").join("");
      if (!text) { lastErr = `${model}: réponse vide`; continue; }
      const json = extractJson(text);
      json._model = model;
      return json;
    } catch (e) {
      if (e instanceof KeyRefused) throw e;
      lastErr = `${model}: ${e}`;
      console.warn(lastErr);
    }
  }
  throw new Error(`L'IA est indisponible pour le moment (${lastErr})`);
}

const transcript = (history: { role: string; text: string; who?: string }[]) =>
  history.map((h) => `${h.role === "user" ? "PLAYER" : (h.who ?? "CHARACTER")}: ${h.text}`).join("\n");

async function handle(action: string, p: any, userId: string | null) {
  const llm = (system: string, messages: Msg[], temperature?: number) => callLLM(userId, system, messages, temperature);
  switch (action) {
    case "interrogation_turn": {
      const suspect = p.scenario.suspects.find((s: any) => s.id === p.suspectId);
      const msgs: Msg[] = [
        ...p.history.map((h: any) => ({ role: h.role === "user" ? "user" : "model", text: h.role === "user" ? h.text : JSON.stringify({ reply: h.text }) })),
        { role: "user", text: p.message },
      ];
      if (msgs[0].role !== "user") msgs.unshift({ role: "user", text: "(The player enters the interrogation room.)" });
      return llm(P.interrogationTurn(p.level, p.scenario, suspect), msgs, 0.85);
    }
    case "survival_turn": {
      const msgs: Msg[] = [
        { role: "user", text: "(The scene starts.)" },
        ...p.history.map((h: any) => ({ role: h.role === "user" ? "user" : "model", text: h.role === "user" ? h.text : JSON.stringify({ reply: h.text }) })),
      ];
      const last = msgs[msgs.length - 1];
      last.text = `${last.text}\n[seconds_left: ${p.secondsLeft}]`;
      return llm(P.survivalTurn(p.level, p.scenario), msgs, 0.8);
    }
    case "saboteur_rounds":
      return llm(P.saboteurRounds(p.level, p.domains ?? [], p.count ?? 5),
        [{ role: "user", text: `Generate the rounds now. Random seed: ${crypto.randomUUID()}` }], 1.0);
    case "review": {
      const extra = p.gameType === "interrogation"
        ? `\nTRUTH: ${p.scenario.truth}\nCULPRIT: ${p.scenario.suspects.find((s: any) => s.is_culprit)?.name}\nPLAYER ACCUSED: ${p.accusation?.name ?? "nobody"} (correct: ${p.accusation?.correct})\nJUSTIFICATION (by the player, in English): ${p.accusation?.justification ?? ""}`
        : p.gameType === "survival"
        ? `\nGOAL: ${p.scenario.goal_en}\nOUTCOME: ${p.outcome}`
        : "";
      const detected = JSON.stringify(p.errors ?? []).slice(0, 6000);
      return llm(P.reviewPrompt(p.gameType, p.level),
        [{ role: "user", text: `TRANSCRIPT:\n${transcript(p.history).slice(0, 12000)}\n\nMISTAKES DETECTED DURING THE GAME:\n${detected}${extra}` }], 0.4);
    }
    case "deputy_summary": {
      const suspects = (p.suspects ?? []).slice(0, 5).map((s: any) => ({ id: String(s.id), name: String(s.name), role: String(s.role ?? "") }));
      const names = new Map(suspects.map((s: any) => [s.id, s.name]));
      const blocks = suspects.map((s: any) => {
        const lines = (p.history ?? []).filter((h: any) => h.suspectId === s.id)
          .map((h: any) => `${h.role === "user" ? "DETECTIVE" : names.get(s.id)}: ${String(h.text).slice(0, 600)}`);
        return `=== Interrogation of ${s.name} (${s.id}) ===\n${lines.length ? lines.join("\n") : "(not questioned)"}`;
      }).join("\n\n");
      return llm(P.deputyPrompt(p.level, String(p.case_en ?? "").slice(0, 1500), suspects),
        [{ role: "user", text: blocks.slice(0, 14000) }], 0.3);
    }
    case "generate_scenario":
      return llm(P.scenarioPrompt(p.gameType, p.level, p.domain, p.idea),
        [{ role: "user", text: `Create it now. Random seed: ${crypto.randomUUID()}` }], 1.0);
    case "placement_writing":
      return llm(P.placementWritingPrompt(),
        [{ role: "user", text: `Task given: ${p.prompt}\nMultiple-choice estimate: ${p.mcqLevel}\nText written by the learner:\n"""${String(p.text).slice(0, 3000)}"""` }], 0.2);
    default:
      throw new Error(`Action inconnue : ${action}`);
  }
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    // Seuls les utilisateurs connectés à l'appli peuvent utiliser l'IA (vérifie le jeton de session)
    const auth = req.headers.get("authorization") ?? "";
    const who = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
      headers: { authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "" },
    });
    if (!who.ok) {
      return new Response(JSON.stringify({ error: "Session expirée, reconnecte-toi." }), {
        status: 401, headers: { ...CORS, "content-type": "application/json" },
      });
    }
    const userId = ((await who.json()) as { id?: string }).id ?? null;
    if (!(await portePassee(auth))) {
      return new Response(JSON.stringify({ error: "Nido est verrouillé : déverrouille-le puis réessaie." }), {
        status: 403, headers: { ...CORS, "content-type": "application/json" },
      });
    }
    const { action, payload } = await req.json();
    const result = await handle(action, payload ?? {}, userId);
    return new Response(JSON.stringify(result), { headers: { ...CORS, "content-type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e as Error).message ?? e) }), {
      status: 500, headers: { ...CORS, "content-type": "application/json" },
    });
  }
});
