// Edge Function « recettes-tiktok » : lit un TikTok public pour l'appli Recettes.
// Elle renvoie la description de la vidéo et, quand TikTok en fournit, le texte des sous-titres
// (ce qui est dit dans la vidéo). L'IA de l'utilisateur en tire ensuite la recette, dans l'appli.
//
// Appels :
//  POST <SUPABASE_URL>/functions/v1/recettes-tiktok        { "url": "https://vm.tiktok.com/…" }
//    → { lien, id, description, auteur, pseudo, miniature, duree, musique, photos, video, transcription, langue, alertes }
//  POST <SUPABASE_URL>/functions/v1/recettes-tiktok/video  { "url": … }
//    → le fichier MP4 (H.264, version la plus légère), passé tel quel : l'appli en tire des images pour l'IA.
//      TikTok refuse que le navigateur le lise directement (pas de CORS).
//
// Sécurité : session Nido obligatoire, seules les adresses TikTok sont ouvertes (redirections vérifiées une
// à une, pas de SSRF), tailles limitées, limite de débit par utilisateur, rien n'est enregistré ni journalisé.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import {
  autorise, choisirSousTitres, CORS, erreur, extraireInfos, lienCanonique, lienSousTitres, lienTikTok,
  lienVideo, REDIRECTIONS_MAX, sousTitresEnTexte, TAILLE_PAGE_MAX, TAILLE_VIDEO_MAX, TAILLE_SOUS_TITRES_MAX, TEXTE_MAX, trouverLien,
} from "./logique.ts";

const NAVIGATEUR = {
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  "accept-language": "fr-FR,fr;q=0.9,en;q=0.8",
  accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
};

async function utilisateur(auth: string): Promise<string | null> {
  if (!auth.toLowerCase().startsWith("bearer ")) return null;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "" },
  });
  if (!res.ok) return null;
  return ((await res.json()) as { id?: string }).id ?? null;
}

/** Ouvre une adresse en suivant les redirections à la main (chaque étape vérifiée), sans lire le corps. */
async function ouvrir(depart: URL, verifier: (u: string) => URL | null, entetes: Record<string, string> = {}): Promise<Response> {
  let u = depart;
  for (let i = 0; i <= REDIRECTIONS_MAX; i++) {
    const res = await fetch(u, { headers: { ...NAVIGATEUR, ...entetes }, redirect: "manual", signal: AbortSignal.timeout(20_000) });
    if (res.status < 300 || res.status >= 400) return res;
    await res.body?.cancel();
    const suivante = verifier(new URL(res.headers.get("location") ?? "", u).toString());
    if (!suivante) throw new Error("redirection hors de TikTok");
    u = suivante;
  }
  throw new Error("trop de redirections");
}

/** Passe le fichier vidéo au navigateur, en coupant au-delà de la taille maximale. */
async function envoyerVideo(adresse: string, cookies: string): Promise<Response> {
  const depart = lienVideo(adresse);
  if (!depart) return erreur(422, "Pas de vidéo lisible pour ce TikTok.");
  let res: Response;
  try {
    res = await ouvrir(depart, lienVideo, { referer: "https://www.tiktok.com/", range: "bytes=0-", ...(cookies ? { cookie: cookies } : {}) });
  } catch {
    return erreur(502, "TikTok ne donne pas la vidéo.");
  }
  if ((res.status !== 200 && res.status !== 206) || !res.body) {
    await res.body?.cancel();
    return erreur(502, `TikTok ne donne pas la vidéo (erreur ${res.status}).`);
  }
  if (Number(res.headers.get("content-length") ?? 0) > TAILLE_VIDEO_MAX) {
    await res.body.cancel();
    return erreur(413, "Vidéo trop lourde.");
  }
  let total = 0;
  const limite = new TransformStream<Uint8Array, Uint8Array>({
    transform(morceau, c) {
      total += morceau.length;
      if (total > TAILLE_VIDEO_MAX) c.error(new Error("vidéo trop lourde"));
      else c.enqueue(morceau);
    },
  });
  const h = new Headers(CORS);
  h.set("content-type", "video/mp4");
  h.set("cache-control", "private, no-store");
  return new Response(res.body.pipeThrough(limite), { headers: h });
}

/** Lit un texte limité en taille, en suivant les redirections à la main pour vérifier chaque adresse. */
async function lire(depart: URL, verifier: (u: string) => URL | null, max: number): Promise<{ url: URL; texte: string; cookies: string }> {
  let u = depart;
  // Cookies anonymes posés par TikTok (tt_chain_token…) : ses serveurs vidéo les demandent.
  const cookies = new Map<string, string>();
  for (let i = 0; i <= REDIRECTIONS_MAX; i++) {
    const res = await fetch(u, { headers: NAVIGATEUR, redirect: "manual", signal: AbortSignal.timeout(10_000) });
    for (const c of res.headers.getSetCookie()) {
      const [nom, ...val] = c.split(";")[0].split("=");
      if (nom && val.length) cookies.set(nom.trim(), val.join("=").trim());
    }
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel();
      const suivante = verifier(new URL(res.headers.get("location") ?? "", u).toString());
      if (!suivante) throw new Error("redirection hors de TikTok");
      u = suivante;
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`HTTP ${res.status}`);
    }
    const lecteur = res.body?.getReader();
    const enCookie = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    if (!lecteur) return { url: u, texte: "", cookies: enCookie };
    const morceaux: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await lecteur.read();
      if (done) break;
      total += value.length;
      if (total > max) {
        await lecteur.cancel();
        break;
      }
      morceaux.push(value);
    }
    const tout = new Uint8Array(Math.min(total, max));
    let pos = 0;
    for (const m of morceaux) {
      tout.set(m, pos);
      pos += m.length;
    }
    return { url: u, texte: new TextDecoder().decode(tout), cookies: enCookie };
  }
  throw new Error("trop de redirections");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return erreur(405, "Méthode non autorisée.");

  const userId = await utilisateur(req.headers.get("authorization") ?? "");
  if (!userId) return erreur(401, "Session expirée, reconnecte-toi à Nido.");
  if (!autorise(userId)) return erreur(429, "Trop de vidéos d'un coup, réessaie dans une minute.");

  let demande: { url?: unknown };
  try {
    demande = JSON.parse((await req.text()).slice(0, 5000));
  } catch {
    return erreur(400, "Demande illisible.");
  }
  const lien = trouverLien(typeof demande.url === "string" ? demande.url : "");
  const depart = lien ? lienTikTok(lien) : null;
  if (!depart) return erreur(400, "Ce n'est pas un lien TikTok (il doit commencer par https://www.tiktok.com ou https://vm.tiktok.com).");

  const alertes: string[] = [];
  const veutVideo = new URL(req.url).pathname.replace(/\/+$/, "").endsWith("/video");
  let page: { url: URL; texte: string; cookies: string };
  try {
    page = await lire(depart, lienTikTok, TAILLE_PAGE_MAX);
  } catch {
    return erreur(502, "TikTok ne répond pas pour cette vidéo. Vérifie le lien, ou colle le texte de la recette à la main.");
  }
  const canonique = lienCanonique(page.url) ?? page.url.toString();
  let infos = extraireInfos(page.texte);
  if (veutVideo) return envoyerVideo(infos?.video ?? "", page.cookies);

  // Secours : l'oEmbed public de TikTok donne au moins la description et l'auteur.
  if (!infos || !infos.description) {
    try {
      const o = new URL("https://www.tiktok.com/oembed");
      o.searchParams.set("url", canonique);
      const { texte } = await lire(o, lienTikTok, 200_000);
      const j = JSON.parse(texte) as { title?: string; author_name?: string; author_unique_id?: string; thumbnail_url?: string };
      infos = {
        id: infos?.id ?? null,
        description: (j.title ?? infos?.description ?? "").slice(0, TEXTE_MAX),
        auteur: (j.author_name ?? infos?.auteur ?? "").slice(0, 100),
        pseudo: (j.author_unique_id ?? infos?.pseudo ?? "").slice(0, 100),
        miniature: j.thumbnail_url && lienSousTitres(j.thumbnail_url) ? j.thumbnail_url : infos?.miniature ?? null,
        duree: infos?.duree ?? null,
        musique: infos?.musique ?? "",
        photos: infos?.photos ?? false,
        sousTitres: infos?.sousTitres ?? [],
        video: infos?.video ?? null,
      };
    } catch {
      // On garde ce qu'on a.
    }
  }
  if (!infos) return erreur(422, "Impossible de lire cette vidéo (privée, supprimée, ou TikTok a changé sa page). Colle le texte à la main.");

  let transcription = "";
  let langue = "";
  const piste = choisirSousTitres(infos.sousTitres);
  if (piste) {
    try {
      const { texte } = await lire(new URL(piste.url), lienSousTitres, TAILLE_SOUS_TITRES_MAX);
      transcription = sousTitresEnTexte(texte);
      langue = piste.langue;
    } catch {
      alertes.push("Les sous-titres de la vidéo n'ont pas pu être lus.");
    }
  } else if (!infos.photos) {
    alertes.push("TikTok ne fournit pas de sous-titres pour cette vidéo : seule la description est utilisée.");
  }

  const { sousTitres: _pistes, video, ...reste } = infos;
  return new Response(JSON.stringify({ lien: canonique, ...reste, video: !!video, transcription, langue, alertes }), {
    headers: { ...CORS, "content-type": "application/json" },
  });
});
