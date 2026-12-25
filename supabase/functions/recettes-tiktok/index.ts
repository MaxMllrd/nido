// Edge Function « recettes-tiktok » : lit une vidéo ou une page de recette publique pour l'appli Recettes.
// Sources : TikTok (vidéos et carrousels photo), Shorts YouTube, Reels Instagram, et n'importe quel site de
// recettes. Elle renvoie le texte (description, sous-titres, recette du site) ; l'IA de l'utilisateur en tire
// ensuite la recette, dans l'appli. (Le nom date de la première version, qui ne lisait que TikTok.)
//
// Appels :
//  POST <SUPABASE_URL>/functions/v1/recettes-tiktok         { "url": "https://vm.tiktok.com/…" }
//    → { lien, plateforme, id, titre, description, auteur, pseudo, miniature, duree, musique, photos, video,
//        images (nombre), structuree, transcription, langue, alertes }
//  POST <SUPABASE_URL>/functions/v1/recettes-tiktok/video   { "url": … }   (TikTok seulement)
//    → le fichier MP4 (H.264, version la plus légère), passé tel quel : l'appli en tire des images pour l'IA.
//  POST <SUPABASE_URL>/functions/v1/recettes-tiktok/images  { "url": … }
//    → { images: ["data:image/jpeg;base64,…"] } : photos d'un carrousel TikTok, photo de la recette d'un site,
//      image d'un Reel, miniature d'un Short. Ces serveurs refusent que le navigateur les lise (pas de CORS).
//
// Sécurité : session Nido obligatoire ; seules les adresses TikTok, YouTube, Instagram et des sites publics sont
// ouvertes (chaque redirection vérifiée, adresses IP privées refusées : pas de SSRF) ; tailles limitées ; limite
// de débit par utilisateur ; rien n'est enregistré ni journalisé.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import {
  autorise, choisirSousTitres, CORS, erreur, extraireInfos, lienCanonique, lienSousTitres, lienTikTok,
  lienVideo, REDIRECTIONS_MAX, sousTitresEnTexte, TAILLE_PAGE_MAX, TAILLE_VIDEO_MAX, TAILLE_SOUS_TITRES_MAX, TEXTE_MAX,
} from "./logique.ts";
import {
  baseYouTube, choisirPisteYouTube, codeInstagram, extraireInstagram, extraireSite, extraireYouTube, idYouTube, ipPrivee,
  lienImageInstagram, lienInstagram, lienPublic, lienYouTube, pisteEnVtt, type Plateforme, plateformeDe, trouverLienRecette,
} from "./sources.ts";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

type Verif = (u: string) => URL | null | Promise<URL | null>;
const TAILLE_IMAGE_MAX = 4_000_000;
const TAILLE_IMAGES_TOTAL = 12_000_000;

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
async function ouvrir(depart: URL, verifier: Verif, entetes: Record<string, string> = {}): Promise<Response> {
  let u = depart;
  for (let i = 0; i <= REDIRECTIONS_MAX; i++) {
    const res = await fetch(u, { headers: { ...NAVIGATEUR, ...entetes }, redirect: "manual", signal: AbortSignal.timeout(20_000) });
    if (res.status < 300 || res.status >= 400) return res;
    await res.body?.cancel();
    const suivante = await verifier(new URL(res.headers.get("location") ?? "", u).toString());
    if (!suivante) throw new Error("redirection refusée");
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
/** Échec de lecture : garde la dernière adresse atteinte (après redirections) et le code HTTP, pour le secours. */
class EchecLecture extends Error {
  constructor(public url: URL, public status: number, message: string) {
    super(message);
  }
}

/** Trace dans les journaux de la fonction (sans adresse ni utilisateur) : quelle étape a échoué, et pourquoi. */
function tracer(etape: string, e: unknown) {
  const status = e instanceof EchecLecture ? e.status : 0;
  console.warn(`[recettes] ${etape} : échec${status ? ` HTTP ${status}` : ""} (${e instanceof Error ? e.message.slice(0, 120) : "?"})`);
}

async function lire(depart: URL, verifier: Verif, max: number, entetes: Record<string, string> = {}): Promise<{ url: URL; texte: string; cookies: string }> {
  let u = depart;
  // Cookies anonymes posés par TikTok (tt_chain_token…) : ses serveurs vidéo les demandent.
  const cookies = new Map<string, string>();
  for (let i = 0; i <= REDIRECTIONS_MAX; i++) {
    const res = await fetch(u, { headers: { ...NAVIGATEUR, ...entetes }, redirect: "manual", signal: AbortSignal.timeout(10_000) });
    for (const c of res.headers.getSetCookie()) {
      const [nom, ...val] = c.split(";")[0].split("=");
      if (nom && val.length) cookies.set(nom.trim(), val.join("=").trim());
    }
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel();
      const suivante = await verifier(new URL(res.headers.get("location") ?? "", u).toString());
      if (!suivante) throw new Error("redirection refusée");
      u = suivante;
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new EchecLecture(u, res.status, `HTTP ${res.status}`);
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

/**
 * Le nom de domaine pointe-t-il vers une adresse publique ? (refuse le réseau interne : pas de SSRF)
 * Sans réponse DNS vérifiable, on refuse : jamais d'adresse ouverte sans contrôle.
 */
async function hotePublic(hote: string): Promise<boolean> {
  const ips: string[] = [];
  for (const type of ["A", "AAAA"] as const) {
    try {
      ips.push(...(await Deno.resolveDns(hote, type)));
    } catch {
      // Pas d'enregistrement de ce type, ou résolution impossible : rien d'ajouté.
    }
  }
  return ips.length > 0 && !ips.some(ipPrivee);
}
const siteSur: Verif = async (s) => {
  const u = lienPublic(s);
  return u && (await hotePublic(u.hostname)) ? u : null;
};
// Le passage par la page de consentement de YouTube (Europe) est évité par ce cookie standard.
const YOUTUBE = { cookie: "SOCS=CAI; CONSENT=YES+1" };

type Lu = {
  lien: string;
  plateforme: Plateforme;
  id: string | null;
  titre: string;
  description: string;
  auteur: string;
  pseudo: string;
  miniature: string | null;
  duree: number | null;
  musique: string;
  photos: boolean;
  video: string | null;
  images: string[];
  verifImage: Verif;
  structuree: boolean;
  transcription: string;
  langue: string;
  cookies: string;
  alertes: string[];
};

class Refus extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function lireTikTok(depart: URL, avecSousTitres: boolean): Promise<Lu> {
  let page: { url: URL; texte: string; cookies: string };
  try {
    page = await lire(depart, lienTikTok, TAILLE_PAGE_MAX);
  } catch (e) {
    // TikTok refuse souvent sa page aux serveurs (centres de données) : on garde l'adresse atteinte après les
    // redirections (lien court résolu) et on passe par l'oEmbed public ci-dessous, qui donne la description.
    tracer("page TikTok", e);
    page = { url: e instanceof EchecLecture ? e.url : depart, texte: "", cookies: "" };
  }
  const canonique = lienCanonique(page.url) ?? page.url.toString();
  let infos = extraireInfos(page.texte);
  // Secours : l'oEmbed public de TikTok donne au moins la description et l'auteur.
  if (!infos || (!infos.description && !infos.images.length)) {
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
        images: infos?.images ?? [],
      };
    } catch (e) {
      tracer("oEmbed TikTok", e);
    }
  }
  if (!infos && !page.texte) {
    throw new Refus(502, "TikTok refuse de donner cette vidéo à Nido pour l'instant. Réessaie plus tard, ou ouvre « Ajouter du texte » et colle la description de la vidéo.");
  }
  if (!infos) throw new Refus(422, "Impossible de lire cette vidéo (privée, supprimée, ou TikTok a changé sa page). Colle le texte à la main.");

  const alertes: string[] = [];
  let transcription = "";
  let langue = "";
  const piste = avecSousTitres ? choisirSousTitres(infos.sousTitres) : null;
  if (piste) {
    try {
      const { texte } = await lire(new URL(piste.url), lienSousTitres, TAILLE_SOUS_TITRES_MAX);
      transcription = sousTitresEnTexte(texte);
      langue = piste.langue;
    } catch {
      alertes.push("Les sous-titres de la vidéo n'ont pas pu être lus.");
    }
  } else if (avecSousTitres && !infos.photos) {
    alertes.push("TikTok ne fournit pas de sous-titres pour cette vidéo : seule la description est utilisée.");
  }
  return {
    lien: canonique, plateforme: "tiktok", id: infos.id, titre: "", description: infos.description, auteur: infos.auteur,
    pseudo: infos.pseudo, miniature: infos.miniature, duree: infos.duree, musique: infos.musique, photos: infos.photos,
    video: infos.video, images: infos.images, verifImage: lienSousTitres, structuree: false, transcription, langue,
    cookies: page.cookies, alertes,
  };
}

async function lireYouTube(depart: URL, avecSousTitres: boolean): Promise<Lu> {
  const id = idYouTube(depart)!;
  const lien = `https://www.youtube.com/shorts/${id}`;
  let l = null;
  try {
    const page = await lire(new URL(`https://www.youtube.com/watch?v=${id}&hl=fr`), lienYouTube, TAILLE_PAGE_MAX, YOUTUBE);
    l = extraireYouTube(page.texte, id);
  } catch (e) {
    tracer("page YouTube", e); // secours ci-dessous
  }
  const alertes: string[] = [];
  if (!l) {
    // Secours : l'oEmbed public de YouTube (titre et chaîne seulement).
    try {
      const o = new URL("https://www.youtube.com/oembed");
      o.searchParams.set("url", lien);
      o.searchParams.set("format", "json");
      const j = JSON.parse((await lire(o, lienYouTube, 100_000)).texte) as { title?: string; author_name?: string };
      if (j.title) l = { ...baseYouTube(id), titre: j.title, auteur: j.author_name ?? "" };
    } catch (e) {
      tracer("oEmbed YouTube", e);
    }
  }
  if (!l) throw new Refus(502, "YouTube ne donne pas cette vidéo. Vérifie le lien, ou colle le texte de la recette à la main.");
  let transcription = "";
  let langue = "";
  const piste = avecSousTitres ? choisirPisteYouTube(l.sousTitres) : null;
  if (piste) {
    try {
      transcription = sousTitresEnTexte((await lire(new URL(pisteEnVtt(piste.url)), lienYouTube, TAILLE_SOUS_TITRES_MAX, YOUTUBE)).texte);
      langue = piste.langue;
    } catch {
      // YouTube refuse parfois les sous-titres aux serveurs.
    }
    if (!transcription) alertes.push("Les sous-titres de la vidéo n'ont pas pu être lus : seule la description est utilisée.");
  } else if (avecSousTitres) {
    alertes.push("Cette vidéo n'a pas de sous-titres : seule la description est utilisée.");
  }
  alertes.push("YouTube ne donne pas la vidéo elle-même : l'IA lit le texte et la miniature.");
  return {
    lien, plateforme: "youtube", id, titre: l.titre, description: [l.titre, l.description].filter(Boolean).join("\n\n"),
    auteur: l.auteur, pseudo: l.pseudo, miniature: l.miniature, duree: l.duree, musique: "", photos: false, video: null,
    images: l.images, verifImage: (s) => (new URL(s).hostname === "i.ytimg.com" ? lienPublic(s) : null), structuree: false,
    transcription, langue, cookies: "", alertes,
  };
}

async function lireInstagram(depart: URL): Promise<Lu> {
  const code = codeInstagram(depart)!;
  const lien = `https://www.instagram.com/reel/${code}/`;
  let l = null;
  for (const adresse of [`https://www.instagram.com/p/${code}/embed/captioned/`, lien]) {
    try {
      l = extraireInstagram((await lire(new URL(adresse), lienInstagram, TAILLE_PAGE_MAX)).texte, code);
      if (l?.description) break;
    } catch (e) {
      tracer("page Instagram", e); // adresse suivante
    }
  }
  if (!l) throw new Refus(502, "Instagram ne donne pas cette publication (privée, ou Instagram demande de se connecter). Colle la légende à la main.");
  return {
    lien, plateforme: "instagram", id: code, titre: l.titre, description: l.description, auteur: l.auteur, pseudo: l.pseudo,
    miniature: l.miniature, duree: null, musique: "", photos: false, video: null, images: l.images, verifImage: lienImageInstagram,
    structuree: false, transcription: "", langue: "", cookies: "",
    alertes: ["Instagram ne donne pas la vidéo ni ses sous-titres : l'IA lit la légende et l'image du Reel."],
  };
}

async function lireSite(depart: URL): Promise<Lu> {
  if (!(await siteSur(depart.toString()))) throw new Refus(400, "Ce site est introuvable, ou ce n'est pas un site public.");
  let page;
  try {
    page = await lire(depart, siteSur, TAILLE_PAGE_MAX);
  } catch (e) {
    tracer("site", e);
    throw new Refus(502, "Ce site ne répond pas. Vérifie le lien, ou colle le texte de la recette à la main.");
  }
  const l = extraireSite(page.texte, page.url);
  if (!l) throw new Refus(422, "Pas de recette lisible sur cette page. Colle le texte de la recette à la main.");
  return {
    lien: page.url.toString(), plateforme: "site", id: null, titre: l.titre, description: l.description, auteur: l.auteur,
    pseudo: l.pseudo, miniature: l.miniature, duree: null, musique: "", photos: false, video: null, images: l.images,
    verifImage: siteSur, structuree: l.structuree, transcription: "", langue: "", cookies: "",
    alertes: l.structuree ? [] : ["Ce site ne décrit pas sa recette de façon standard : l'IA lit le texte de la page."],
  };
}

/** Télécharge les images et les renvoie en data URL (le navigateur les réduit ensuite pour l'IA). */
async function envoyerImages(lu: Lu): Promise<Response> {
  const images: string[] = [];
  let total = 0;
  for (const adresse of lu.images.slice(0, 10)) {
    try {
      const depart = await lu.verifImage(adresse);
      if (!depart) continue;
      const res = await ouvrir(depart, lu.verifImage, { accept: "image/jpeg,image/png,image/webp,image/*;q=0.8", referer: lu.lien });
      const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      if (!res.ok || !res.body || !/^image\/(jpeg|png|webp|gif|avif)$/.test(type)) {
        await res.body?.cancel();
        continue;
      }
      const lecteur = res.body.getReader();
      const morceaux: Uint8Array[] = [];
      let taille = 0;
      let tropGros = false;
      while (true) {
        const { done, value } = await lecteur.read();
        if (done) break;
        taille += value.length;
        if (taille > TAILLE_IMAGE_MAX || total + taille > TAILLE_IMAGES_TOTAL) {
          tropGros = true;
          await lecteur.cancel();
          break;
        }
        morceaux.push(value);
      }
      if (tropGros) continue;
      const tout = new Uint8Array(taille);
      let pos = 0;
      for (const m of morceaux) tout.set(m, (pos += m.length) - m.length);
      total += taille;
      images.push(`data:${type};base64,${encodeBase64(tout)}`);
    } catch {
      // Image suivante.
    }
  }
  return new Response(JSON.stringify({ images }), { headers: { ...CORS, "content-type": "application/json", "cache-control": "private, no-store" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return erreur(405, "Méthode non autorisée.");

  const userId = await utilisateur(req.headers.get("authorization") ?? "");
  if (!userId) return erreur(401, "Session expirée, reconnecte-toi à Nido.");
  if (!autorise(userId)) return erreur(429, "Trop de demandes d'un coup, réessaie dans une minute.");

  let demande: { url?: unknown };
  try {
    demande = JSON.parse((await req.text()).slice(0, 5000));
  } catch {
    return erreur(400, "Demande illisible.");
  }
  const depart = trouverLienRecette(typeof demande.url === "string" ? demande.url : "");
  const plateforme = depart ? plateformeDe(depart) : null;
  if (!depart || !plateforme || (plateforme === "tiktok" && !lienTikTok(depart.toString()))) {
    return erreur(400, "Ce n'est pas un lien utilisable : colle un lien TikTok, YouTube Shorts, Instagram ou d'un site de recettes.");
  }

  const chemin = new URL(req.url).pathname.replace(/\/+$/, "");
  const veutVideo = chemin.endsWith("/video");
  const veutImages = chemin.endsWith("/images");
  let lu: Lu;
  try {
    lu = plateforme === "tiktok" ? await lireTikTok(depart, !veutVideo && !veutImages)
      : plateforme === "youtube" ? await lireYouTube(depart, !veutImages)
      : plateforme === "instagram" ? await lireInstagram(depart)
      : await lireSite(depart);
  } catch (e) {
    return e instanceof Refus ? erreur(e.status, e.message) : erreur(502, "Lecture impossible pour ce lien.");
  }
  if (veutVideo) return lu.plateforme === "tiktok" ? envoyerVideo(lu.video ?? "", lu.cookies) : erreur(422, "Pas de vidéo pour ce lien.");
  if (veutImages) return envoyerImages(lu);

  const { verifImage: _v, cookies: _c, video, images, ...reste } = lu;
  return new Response(JSON.stringify({ ...reste, video: !!video, images: images.length }), {
    headers: { ...CORS, "content-type": "application/json" },
  });
});
