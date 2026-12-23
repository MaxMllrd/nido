// Logique pure de « recettes-tiktok », testée par index_test.ts (sans réseau).
//
// TikTok n'a pas d'accès officiel aux vidéos : on lit la page publique de la vidéo, qui contient un JSON
// (__UNIVERSAL_DATA_FOR_REHYDRATION__) avec la description et, souvent, les sous-titres générés par TikTok
// (reconnaissance vocale). C'est ce texte que l'IA transforme ensuite en recette, dans le navigateur.
// Si TikTok change sa page, ces fonctions renvoient moins d'informations, jamais une erreur.

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const TAILLE_PAGE_MAX = 4_000_000;
export const TAILLE_SOUS_TITRES_MAX = 400_000;
export const TEXTE_MAX = 20_000;
export const REDIRECTIONS_MAX = 5;
export const TAILLE_VIDEO_MAX = 30_000_000;
const PAR_MINUTE = 10;

// Seules adresses que la fonction accepte d'ouvrir (pas de SSRF) : les pages TikTok…
const HOTES_TIKTOK = new Set(["tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"]);
// … et les serveurs de fichiers de TikTok pour les sous-titres.
const SUFFIXES_SOUS_TITRES = [
  ".tiktokcdn.com", ".tiktokcdn-us.com", ".tiktokcdn-eu.com", ".tiktokv.com", ".tiktokv.us", ".tiktokv.eu",
  ".byteoversea.com", ".ibyteimg.com",
];

export function erreur(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: { message } }), {
    status,
    headers: { ...CORS, "content-type": "application/json" },
  });
}

function url(texte: string): URL | null {
  try {
    return new URL(texte.trim());
  } catch {
    return null;
  }
}

/** Une adresse de page TikTok en https (lien court vm./vt. compris), sans identifiants ni port. */
export function lienTikTok(texte: string): URL | null {
  const u = url(texte);
  if (!u || u.protocol !== "https:" || u.username || u.password || u.port) return null;
  return HOTES_TIKTOK.has(u.hostname.toLowerCase()) ? u : null;
}

/** Retrouve un lien TikTok au milieu d'un texte collé (« Regarde cette vidéo ! https://vm.tiktok.com/… »). */
export function trouverLien(texte: string): string | null {
  for (const m of texte.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const brut = m[0].replace(/[),.;!?]+$/, "");
    const u = lienTikTok(brut.replace(/^http:/, "https:"));
    if (u) return u.toString();
  }
  return null;
}

export function lienSousTitres(texte: string): URL | null {
  const u = url(texte);
  if (!u || u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const h = u.hostname.toLowerCase();
  return SUFFIXES_SOUS_TITRES.some((s) => h.endsWith(s)) ? u : null;
}

/**
 * Fichier vidéo : la page de lecture de TikTok (www.tiktok.com/aweme/v1/play/…) redirige vers ses serveurs
 * de fichiers (tiktokcdn…, ou v19-webapp-prime.us.tiktok.com).
 */
export function lienVideo(texte: string): URL | null {
  const u = url(texte);
  if (!u || u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const h = u.hostname.toLowerCase();
  if (HOTES_TIKTOK.has(h)) return u.pathname.startsWith("/aweme/v1/play/") ? u : null;
  if (/^[a-z0-9-]+-webapp-prime(\.[a-z]{2})?\.tiktok\.com$/.test(h)) return u;
  return SUFFIXES_SOUS_TITRES.some((s) => h.endsWith(s)) ? u : null;
}

/** Adresse propre d'une vidéo : https://www.tiktok.com/@pseudo/video/123 (sans les paramètres de pistage). */
export function lienCanonique(u: URL): string | null {
  const m = u.pathname.match(/^\/(@[\w.-]+)\/(video|photo)\/(\d{6,25})/);
  return m ? `https://www.tiktok.com/${m[1]}/${m[2]}/${m[3]}` : null;
}

export type SousTitres = { langue: string; url: string; format: string; source: string };

export type Infos = {
  id: string | null;
  description: string;
  auteur: string;
  pseudo: string;
  miniature: string | null;
  duree: number | null;
  musique: string;
  photos: boolean;
  sousTitres: SousTitres[];
  /** Fichier vidéo le plus léger en H.264 (lisible par tous les navigateurs), ou null. */
  video: string | null;
  /** Photos d'un carrousel (au plus 10). */
  images: string[];
};

type Objet = Record<string, unknown>;
const obj = (v: unknown): Objet | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Objet) : null);
const txt = (v: unknown): string => (typeof v === "string" ? v : "");

function jsonDuScript(html: string, id: string): unknown {
  const re = new RegExp(`<script[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)</script>`);
  const m = html.match(re);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

/** Lit la fiche de la vidéo dans la page TikTok (deux formats connus de page). */
export function extraireInfos(html: string): Infos | null {
  let item: Objet | null = null;
  const universel = obj(jsonDuScript(html, "__UNIVERSAL_DATA_FOR_REHYDRATION__"));
  const detail = obj(obj(universel?.["__DEFAULT_SCOPE__"])?.["webapp.video-detail"]);
  item = obj(obj(detail?.itemInfo)?.itemStruct);
  if (!item) {
    // Ancien format : SIGI_STATE.ItemModule[<id>]
    const sigi = obj(jsonDuScript(html, "SIGI_STATE"));
    const module = obj(sigi?.ItemModule);
    const premier = module ? Object.values(module)[0] : null;
    item = obj(premier);
  }
  if (!item) return null;

  const auteurObj = obj(item.author);
  const video = obj(item.video);
  const musique = obj(item.music);
  const sousTitres: SousTitres[] = [];
  const brut = Array.isArray(video?.subtitleInfos) ? (video!.subtitleInfos as unknown[]) : [];
  for (const s of brut) {
    const o = obj(s);
    const adresse = txt(o?.Url);
    if (!o || !lienSousTitres(adresse)) continue;
    sousTitres.push({
      langue: txt(o.LanguageCodeName) || txt(o.LanguageID),
      url: adresse,
      format: txt(o.Format).toLowerCase(),
      source: txt(o.Source).toUpperCase(),
    });
  }
  // Description : le texte de la vidéo, ou les textes des diapositives d'un carrousel photo.
  let description = txt(item.desc);
  const contenus = Array.isArray(item.contents) ? (item.contents as unknown[]) : [];
  // TikTok répète souvent la description, morceau par morceau, dans « contents » : on ne garde que les textes nouveaux
  // (comparés sans les espaces).
  let deja = description.replace(/\s+/g, "");
  const autres = contenus.map((c) => txt(obj(c)?.desc)).filter((d) => {
    const cle = d.replace(/\s+/g, "");
    if (!cle || deja.includes(cle)) return false;
    deja += cle;
    return true;
  });
  if (autres.length) description = [description, ...autres].filter(Boolean).join("\n");

  const auteur = txt(auteurObj?.nickname) || txt(item.author);
  const pseudo = txt(auteurObj?.uniqueId);
  // Vidéo : la version H.264 la plus légère (les versions H.265 ne se lisent pas partout).
  let fichier: string | null = null;
  let taille = Infinity;
  for (const b of Array.isArray(video?.bitrateInfo) ? (video!.bitrateInfo as unknown[]) : []) {
    const o = obj(b);
    const adresse = obj(o?.PlayAddr);
    if (!/^h264$/i.test(txt(o?.CodecType))) continue;
    const liste = Array.isArray(adresse?.UrlList) ? (adresse!.UrlList as unknown[]).map(txt) : [];
    const bonne = liste.find((u) => lienVideo(u));
    const poids = Number(adresse?.DataSize) || Number.MAX_SAFE_INTEGER; // nombre ou texte selon les pages
    if (bonne && poids < taille) [fichier, taille] = [bonne, poids];
  }
  if (!fichier && lienVideo(txt(video?.playAddr))) fichier = txt(video?.playAddr);

  const duree = typeof video?.duration === "number" ? (video.duration as number) : null;
  const miniature = txt(video?.cover) || txt(video?.originCover);
  return {
    id: txt(item.id) || null,
    description: description.slice(0, TEXTE_MAX),
    auteur: auteur.slice(0, 100),
    pseudo: pseudo.slice(0, 100),
    miniature: lienSousTitres(miniature) ? miniature : null,
    duree,
    musique: [txt(musique?.title), txt(musique?.authorName)].filter(Boolean).join(" · ").slice(0, 200),
    photos: !!obj(item.imagePost),
    sousTitres,
    video: fichier,
    images: photosTikTok(item),
  };
}

/**
 * Choisit la meilleure piste de sous-titres : la reconnaissance vocale de la langue parlée (ASR) d'abord,
 * puis le français, puis l'anglais, puis la première venue.
 */
export function choisirSousTitres(pistes: SousTitres[]): SousTitres | null {
  if (!pistes.length) return null;
  const note = (p: SousTitres) =>
    (p.source === "ASR" ? 100 : 0) +
    (/^fr/i.test(p.langue) ? 20 : /^en/i.test(p.langue) ? 10 : 0) +
    (p.format === "webvtt" || p.format === "" ? 1 : 0);
  return [...pistes].sort((a, b) => note(b) - note(a))[0];
}

/** Transforme un fichier de sous-titres WebVTT (ou SRT) en texte suivi, sans horodatage ni doublons. */
export function sousTitresEnTexte(vtt: string): string {
  const lignes: string[] = [];
  for (const brute of vtt.replace(/\r/g, "").split("\n")) {
    const l = brute.trim();
    if (!l || l === "WEBVTT" || /^WEBVTT\b/.test(l) || /^(NOTE|STYLE|REGION)\b/.test(l)) continue;
    if (/^\d+$/.test(l)) continue; // numéro de réplique
    if (/-->/.test(l)) continue; // horodatage
    const propre = l.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
    if (propre && propre !== lignes[lignes.length - 1]) lignes.push(propre);
  }
  return lignes.join(" ").replace(/\s+/g, " ").trim().slice(0, TEXTE_MAX);
}

// Limite de débit simple, par instance : suffisant contre une boucle qui s'emballe.
const appels = new Map<string, number[]>();
export function autorise(userId: string, maintenant = Date.now()): boolean {
  const recents = (appels.get(userId) ?? []).filter((t) => maintenant - t < 60_000);
  if (recents.length >= PAR_MINUTE) {
    appels.set(userId, recents);
    return false;
  }
  recents.push(maintenant);
  appels.set(userId, recents);
  return true;
}

/** Adresses des photos d'un carrousel TikTok (version JPEG de préférence), au plus 10. */
export function photosTikTok(item: unknown): string[] {
  const post = obj(obj(item)?.imagePost);
  const sortie: string[] = [];
  for (const i of (Array.isArray(post?.images) ? (post!.images as unknown[]) : []).slice(0, 10)) {
    const urls = obj(obj(i)?.imageURL)?.urlList;
    const adresses = (Array.isArray(urls) ? urls : []).map(txt).filter((u) => lienSousTitres(u));
    const choix = adresses.find((u) => /jpe?g/i.test(u)) ?? adresses[0];
    if (choix) sortie.push(choix);
  }
  return sortie;
}
