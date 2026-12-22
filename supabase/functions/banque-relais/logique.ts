// Logique pure du relais bancaire, testée par index_test.ts (sans réseau).

export const APPLI = "https://nido-banque.vercel.app";
/** Adresse de retour après la banque. À déclarer à l'identique chez Enable Banking. */
export const RETOUR = `${APPLI}/`;
export const API = "https://api.enablebanking.com";
const JOUR = 86_400;
export const DUREE_MAX = 180 * JOUR;

export const CORS = {
  "Access-Control-Allow-Origin": APPLI,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

/** Erreur montrée à la personne. `code` permet à l'appli de réagir. */
export class Refus extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/* ---------- Secrets : une inscription Enable Banking par personne ---------- */

export function nomsSecrets(utilisateur: string): { appli: string; cle: string } {
  const u = utilisateur.replaceAll("-", "").toUpperCase();
  return { appli: `BANQUE_APPLI_${u}`, cle: `BANQUE_CLE_${u}` };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const estUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);

/** Clé au format PEM (PKCS#8), même si les retours à la ligne ont été perdus au collage. */
export function octetsPem(pem: string): Uint8Array<ArrayBuffer> {
  const m = /-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----/.exec(pem.replaceAll("\\n", "\n"));
  if (!m) throw new Refus(500, "cle_invalide", "La clé Enable Banking rangée dans Supabase n'a pas le bon format.");
  return Uint8Array.from(atob(m[1].replace(/\s/g, "")), (c) => c.charCodeAt(0));
}

const b64url = (o: Uint8Array) => btoa(String.fromCharCode(...o)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

/** Jeton signé, valable 5 minutes. */
export async function signer(appli: string, pem: string, maintenant = Date.now()): Promise<string> {
  let cle: CryptoKey;
  try {
    cle = await crypto.subtle.importKey("pkcs8", octetsPem(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  } catch (e) {
    if (e instanceof Refus) throw e;
    throw new Refus(500, "cle_invalide", "La clé Enable Banking rangée dans Supabase est abîmée. Recopie-la en entier.");
  }
  const t = new TextEncoder();
  const iat = Math.floor(maintenant / 1000);
  const partie = (o: unknown) => b64url(t.encode(JSON.stringify(o)));
  const debut = `${partie({ typ: "JWT", alg: "RS256", kid: appli })}.${
    partie({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat, exp: iat + 300 })
  }`;
  return `${debut}.${b64url(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", cle, t.encode(debut))))}`;
}

/** Niveau de connexion lu dans un jeton DÉJÀ vérifié par Supabase. */
export function niveau(autorisation: string): string | null {
  try {
    const p = autorisation.split(" ")[1].split(".")[1].replaceAll("-", "+").replaceAll("_", "/");
    return JSON.parse(atob(p)).aal ?? null;
  } catch {
    return null;
  }
}

/* ---------- Demandes de l'appli ---------- */

export type Demande = { methode: "GET" | "POST" | "DELETE"; chemin: string; corps?: unknown; enLigne?: boolean };

const mauvaise = () => new Refus(400, "demande", "Demande non reconnue.");
const texte = (v: unknown, max: number): string => {
  if (typeof v !== "string" || !v || v.length > max) throw mauvaise();
  return v;
};

/** Traduit une demande de l'appli en appel Enable Banking. Liste fermée : rien d'autre ne passe, aucun paiement. */
export function preparer(d: Record<string, unknown>, maintenant = Date.now()): Demande {
  switch (d?.action) {
    case "banques":
      return { methode: "GET", chemin: "/aspsps?country=FR&psu_type=personal&service=AIS" };
    case "autoriser": {
      const duree = Math.min(typeof d.duree === "number" && d.duree > 0 ? d.duree : DUREE_MAX, DUREE_MAX);
      if (!estUuid(d.etat)) throw mauvaise();
      return {
        methode: "POST",
        chemin: "/auth",
        corps: {
          // Une minute de marge : la banque refuse une date au-delà de sa durée maximale.
          access: { valid_until: new Date(maintenant + (duree - 60) * 1000).toISOString(), transactions: true, balances: false },
          aspsp: { name: texte(d.banque, 200), country: "FR" },
          state: d.etat,
          redirect_url: RETOUR,
          psu_type: "personal",
          language: "fr",
        },
      };
    }
    case "ouvrir":
      return { methode: "POST", chemin: "/sessions", corps: { code: texte(d.code, 2000) } };
    case "operations": {
      if (!estUuid(d.compte)) throw mauvaise();
      const p = new URLSearchParams();
      if (d.depuis !== undefined) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(texte(d.depuis, 10))) throw mauvaise();
        p.set("date_from", d.depuis as string);
      } else p.set("strategy", "longest");
      if (d.suite !== undefined) p.set("continuation_key", texte(d.suite, 5000));
      return { methode: "GET", chemin: `/accounts/${d.compte}/transactions?${p}`, enLigne: true };
    }
    case "fermer":
      if (!estUuid(d.session)) throw mauvaise();
      return { methode: "DELETE", chemin: `/sessions/${d.session}`, enLigne: true };
    default:
      throw mauvaise();
  }
}

/** En-têtes qui disent à la banque que la personne est là : sans eux, 4 lectures par jour au plus. */
export function enTetesPresence(h: Headers): Record<string, string> {
  const r: Record<string, string> = { "Psu-Referer": RETOUR, "Psu-Accept-Charset": "utf-8" };
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim();
  if (ip) r["Psu-Ip-Address"] = ip;
  for (const [de, vers] of [["user-agent", "Psu-User-Agent"], ["accept", "Psu-Accept"], ["accept-encoding", "Psu-Accept-Encoding"], ["accept-language", "Psu-Accept-language"]]) {
    const v = h.get(de);
    if (v) r[vers] = v;
  }
  return r;
}

/* ---------- Réponses : on ne laisse passer que l'utile ---------- */

// deno-lint-ignore no-explicit-any
type Brut = any;

/** « -12.3 » → -1230 centimes. Le signe vient ensuite de credit_debit_indicator. */
export function centimes(s: unknown): number | null {
  const m = /^-?(\d+)(?:\.(\d+))?$/.exec(String(s ?? "").trim());
  if (!m || /[1-9]/.test(m[2]?.slice(2) ?? "")) return null;
  const n = Number(m[1] + (m[2] ?? "").slice(0, 2).padEnd(2, "0"));
  return Number.isSafeInteger(n) ? n : null;
}

const propre = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");

type Operation = { date: string; montant: number; libelle: string; detail?: string; virement?: true };

function operation(t: Brut): Operation | null {
  const date = String(t?.booking_date ?? t?.value_date ?? t?.transaction_date ?? "").slice(0, 10);
  const n = centimes(t?.transaction_amount?.amount);
  const sens = t?.credit_debit_indicator;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || n === null || (sens !== "CRDT" && sens !== "DBIT")) return null;
  if (t.transaction_amount.currency !== "EUR") return null;
  const infos = (Array.isArray(t.remittance_information) ? t.remittance_information : []).map(propre).filter(Boolean);
  const tiers = propre((sens === "DBIT" ? t.creditor : t.debtor)?.name);
  const morceaux = [...new Set([...infos, tiers, propre(t.bank_transaction_code?.description)].filter(Boolean))];
  const [libelle = "", ...reste] = morceaux;
  // Le compte de l'autre partie n'est connu que pour un virement ou un prélèvement : on le signale, sans le transmettre.
  const autre = sens === "DBIT" ? t.creditor_account : t.debtor_account;
  const virement = !!(autre?.iban || autre?.other) && !/PRLV|PR[EÉ]L[EÈ]V/i.test(morceaux.join(" "));
  return { date, montant: sens === "DBIT" ? -n || 0 : n, libelle, ...(reste.length ? { detail: reste.join(" · ") } : {}), ...(virement ? { virement } : {}) };
}

/** Ce qui repart vers l'appli : ni nom du titulaire, ni adresse, ni IBAN entier. */
export function reduire(action: string, r: Brut): unknown {
  switch (action) {
    case "banques":
      return {
        banques: (r?.aspsps ?? []).map((b: Brut) => ({ nom: b.name, duree: b.maximum_consent_validity, essai: !!b.beta })),
      };
    case "autoriser": {
      const u = new URL(String(r?.url));
      if (u.protocol !== "https:" || !/(^|\.)enablebanking\.com$/.test(u.hostname)) {
        throw new Refus(502, "reponse", "Réponse inattendue d'Enable Banking.");
      }
      return { url: u.href };
    }
    case "ouvrir":
      return {
        session: r.session_id,
        jusqua: r.access?.valid_until,
        comptes: (r.accounts ?? []).map((c: Brut) => ({
          uid: c.uid ?? null,
          cle: c.identification_hash,
          nom: propre(c.details) || propre(c.product) || "Compte",
          fin: String(c.account_id?.iban ?? c.account_id?.other?.identification ?? "").replace(/\s/g, "").slice(-4),
          devise: c.currency,
        })),
      };
    case "operations": {
      let ignorees = 0;
      const operations = [];
      for (const t of r?.transactions ?? []) {
        // Seulement les opérations comptabilisées : les autres peuvent encore changer ou être annulées.
        if (t?.status !== "BOOK") continue;
        const o = operation(t);
        if (o) operations.push(o);
        else ignorees++;
      }
      return { operations, ignorees, suite: r?.continuation_key || null };
    }
    default:
      return { ok: true };
  }
}

/** Traduit une erreur Enable Banking, sans recopier son détail (il peut contenir des données). */
export function traduire(status: number, erreur: unknown): Refus {
  switch (erreur) {
    case "EXPIRED_SESSION":
    case "CLOSED_SESSION":
    case "REVOKED_SESSION":
    case "SESSION_DOES_NOT_EXIST":
    case "WRONG_SESSION_STATUS":
      return new Refus(409, "expire", "L'autorisation donnée à ta banque est terminée. Connecte-la de nouveau.");
    case "EXPIRED_AUTHORIZATION_CODE":
    case "WRONG_AUTHORIZATION_CODE":
    case "ALREADY_AUTHORIZED":
      return new Refus(409, "code", "Le retour de la banque a expiré. Recommence la connexion.");
    case "ASPSP_RATE_LIMIT_EXCEEDED":
      return new Refus(429, "limite", "Ta banque limite le nombre de lectures. Réessaie dans quelques heures.");
    case "ASPSP_PSU_ACTION_REQUIRED":
      return new Refus(409, "action", "Ta banque attend une action de ta part dans son appli ou sur son site.");
    case "ASPSP_ERROR":
    case "ASPSP_TIMEOUT":
      return new Refus(502, "banque", "Ta banque ne répond pas pour l'instant. Réessaie plus tard.");
    case "REDIRECT_URI_NOT_ALLOWED":
      return new Refus(400, "retour", `Chez Enable Banking, ajoute cette adresse de retour à ton application : ${RETOUR}`);
    case "NO_ACCOUNTS_ADDED":
      return new Refus(400, "comptes", "Relie d'abord ton compte à ton application, sur le site d'Enable Banking.");
    case "PSU_HEADER_NOT_PROVIDED":
    case "PSU_HEADER_INVALID":
      return new Refus(502, "presence", "Ta banque demande une information que Nido n'envoie pas.");
    case "WRONG_TRANSACTIONS_PERIOD":
      return new Refus(409, "periode", "Ta banque refuse cette période.");
  }
  if (status === 401 || status === 403) {
    return new Refus(502, "acces", "Enable Banking refuse l'accès. Vérifie que ton application est active et que la clé est la bonne.");
  }
  return new Refus(502, "autre", `Enable Banking a répondu par une erreur (${status}).`);
}

// Limite de débit simple, par instance : suffisant contre une boucle qui s'emballe.
const appels = new Map<string, number[]>();
export function autorise(utilisateur: string, maintenant = Date.now()): boolean {
  const recents = (appels.get(utilisateur) ?? []).filter((t) => maintenant - t < 60_000);
  const ok = recents.length < 120;
  if (ok) recents.push(maintenant);
  appels.set(utilisateur, recents);
  return ok;
}
