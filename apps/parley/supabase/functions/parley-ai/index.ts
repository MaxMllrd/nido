// Edge Function "parley-ai" : unique point d'entrée vers le LLM (Gemini free tier).
// La clé GEMINI_API_KEY reste côté serveur. Repli automatique sur d'autres modèles si quota atteint.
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

// Clé : secret Edge Function GEMINI_API_KEY, sinon coffre-fort Supabase (vault, nom "parley_gemini_api_key")
let cachedKey: string | null = null;
async function getKey(): Promise<string> {
  if (cachedKey) return cachedKey;
  const env = Deno.env.get("GEMINI_API_KEY");
  if (env) return (cachedKey = env);
  const url = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${url}/rest/v1/rpc/parley_get_gemini_key`, {
    method: "POST",
    headers: { apikey: service!, authorization: `Bearer ${service}`, "content-type": "application/json" },
    body: "{}",
  });
  const key = res.ok ? await res.json() : null;
  if (!key) throw new Error("Clé Gemini introuvable (secret GEMINI_API_KEY ou vault)");
  return (cachedKey = key);
}

async function callLLM(system: string, messages: Msg[], temperature = 0.8): Promise<any> {
  const key = await getKey();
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
        else cooldown.set(model, Date.now() + 15_000);
        if (res.status === 401 || res.status === 403) throw new Error("Clé Gemini refusée : vérifie GEMINI_API_KEY");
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
      if (String(e).includes("Clé Gemini")) throw e;
      lastErr = `${model}: ${e}`;
      console.warn(lastErr);
    }
  }
  throw new Error(`L'IA est indisponible pour le moment (${lastErr})`);
}

const transcript = (history: { role: string; text: string; who?: string }[]) =>
  history.map((h) => `${h.role === "user" ? "PLAYER" : (h.who ?? "CHARACTER")}: ${h.text}`).join("\n");

async function handle(action: string, p: any) {
  switch (action) {
    case "interrogation_turn": {
      const suspect = p.scenario.suspects.find((s: any) => s.id === p.suspectId);
      const msgs: Msg[] = [
        ...p.history.map((h: any) => ({ role: h.role === "user" ? "user" : "model", text: h.role === "user" ? h.text : JSON.stringify({ reply: h.text }) })),
        { role: "user", text: p.message },
      ];
      if (msgs[0].role !== "user") msgs.unshift({ role: "user", text: "(The player enters the interrogation room.)" });
      return callLLM(P.interrogationTurn(p.level, p.scenario, suspect), msgs, 0.85);
    }
    case "survival_turn": {
      const msgs: Msg[] = [
        { role: "user", text: "(The scene starts.)" },
        ...p.history.map((h: any) => ({ role: h.role === "user" ? "user" : "model", text: h.role === "user" ? h.text : JSON.stringify({ reply: h.text }) })),
      ];
      const last = msgs[msgs.length - 1];
      last.text = `${last.text}\n[seconds_left: ${p.secondsLeft}]`;
      return callLLM(P.survivalTurn(p.level, p.scenario), msgs, 0.8);
    }
    case "saboteur_rounds":
      return callLLM(P.saboteurRounds(p.level, p.domains ?? [], p.count ?? 5),
        [{ role: "user", text: `Generate the rounds now. Random seed: ${crypto.randomUUID()}` }], 1.0);
    case "review": {
      const extra = p.gameType === "interrogation"
        ? `\nTRUTH: ${p.scenario.truth}\nCULPRIT: ${p.scenario.suspects.find((s: any) => s.is_culprit)?.name}\nPLAYER ACCUSED: ${p.accusation?.name ?? "nobody"} (correct: ${p.accusation?.correct})\nJUSTIFICATION (by the player, in English): ${p.accusation?.justification ?? ""}`
        : p.gameType === "survival"
        ? `\nGOAL: ${p.scenario.goal_en}\nOUTCOME: ${p.outcome}`
        : "";
      const detected = JSON.stringify(p.errors ?? []).slice(0, 6000);
      return callLLM(P.reviewPrompt(p.gameType, p.level),
        [{ role: "user", text: `TRANSCRIPT:\n${transcript(p.history).slice(0, 12000)}\n\nMISTAKES DETECTED DURING THE GAME:\n${detected}${extra}` }], 0.4);
    }
    case "generate_scenario":
      return callLLM(P.scenarioPrompt(p.gameType, p.level, p.domain, p.idea),
        [{ role: "user", text: `Create it now. Random seed: ${crypto.randomUUID()}` }], 1.0);
    case "placement_writing":
      return callLLM(P.placementWritingPrompt(),
        [{ role: "user", text: `Task given: ${p.prompt}\nMultiple-choice estimate: ${p.mcqLevel}\nText written by the learner:\n"""${String(p.text).slice(0, 3000)}"""` }], 0.2);
    default:
      throw new Error(`Action inconnue : ${action}`);
  }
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
    const { action, payload } = await req.json();
    const result = await handle(action, payload ?? {});
    return new Response(JSON.stringify(result), { headers: { ...CORS, "content-type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e as Error).message ?? e) }), {
      status: 500, headers: { ...CORS, "content-type": "application/json" },
    });
  }
});
