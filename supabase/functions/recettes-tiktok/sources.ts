// Les autres sources de recettes : Shorts YouTube, Reels Instagram et sites de recettes (logique pure, testée
// sans réseau par sources_test.ts). Comme pour TikTok, on lit la page publique ; si le site change, ces fonctions
// renvoient moins d'informations, jamais une erreur.
import { TEXTE_MAX } from "./logique.ts";

export type Plateforme = "tiktok" | "youtube" | "instagram" | "site";

/** Ce qu'on a lu, quelle que soit la source (même forme que pour TikTok). */
export type Lecture = {
  plateforme: Plateforme;
  id: string | null;
  titre: string;
  description: string;
  auteur: string;
  pseudo: string;
  miniature: string | null;
  duree: number | null;
  /** Images à montrer à l'IA (photos d'un carrousel, photo de la recette d'un site…), au plus 10. */
  images: string[];
  /** Pistes de sous-titres (YouTube). */
  sousTitres: { langue: string; url: string; auto: boolean }[];
  /** Le site a donné une recette structurée (schema.org/Recipe) : l'IA n'a qu'à la remettre en forme. */
  structuree: boolean;
};

function url(texte: string): URL | null {
  try {
    return new URL(texte.trim());
  } catch {
    return null;
  }
}
const propre = (u: URL | null) => (u && u.protocol === "https:" && !u.username && !u.password && !u.port ? u : null);

// --- Adresses acceptées ---------------------------------------------------------------------------------------

const HOTES_YOUTUBE = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]);
const HOTES_INSTAGRAM = new Set(["instagram.com", "www.instagram.com", "m.instagram.com"]);

export function lienYouTube(texte: string): URL | null {
  const u = propre(url(texte));
  return u && HOTES_YOUTUBE.has(u.hostname.toLowerCase()) ? u : null;
}
export function lienInstagram(texte: string): URL | null {
  const u = propre(url(texte));
  return u && HOTES_INSTAGRAM.has(u.hostname.toLowerCase()) ? u : null;
}

/** Identifiant d'une vidéo YouTube (Short, vidéo, lien court). */
export function idYouTube(u: URL): string | null {
  const h = u.hostname.toLowerCase();
  const m = h === "youtu.be"
    ? u.pathname.match(/^\/([\w-]{11})/)
    : u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/) ?? (u.pathname === "/watch" ? [null, u.searchParams.get("v")] : null);
  const id = m?.[1] ?? null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/** Code d'une publication Instagram (Reel ou post). */
export function codeInstagram(u: URL): string | null {
  return u.pathname.match(/^\/(?:[\w.]+\/)?(?:reels?|p|tv)\/([\w-]{5,40})/)?.[1] ?? null;
}

const SUFFIXES_PRIVES = [".local", ".localhost", ".internal", ".lan", ".home", ".arpa", ".intranet", ".corp", ".test", ".invalid"];

/**
 * Adresse d'un site public quelconque (pages de recettes, leurs photos) : https, sans port ni identifiants,
 * pas une adresse IP, pas un nom de réseau local. Le serveur vérifie en plus l'adresse IP réelle (hotePublic).
 */
export function lienPublic(texte: string): URL | null {
  const u = propre(url(texte));
  if (!u) return null;
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!h.includes(".") || h.startsWith("[") || /^[\d.]+$/.test(h) || /^0x/i.test(h)) return null;
  if (h === "localhost" || SUFFIXES_PRIVES.some((s) => h.endsWith(s))) return null;
  if (!/^[a-z0-9.-]+$/.test(h)) return null;
  return u;
}

/** Une adresse IP (v4 ou v6) privée, locale ou réservée : jamais ouverte par le serveur. */
export function ipPrivee(ip: string): boolean {
  const v4 = ip.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  const x = ip.toLowerCase();
  if (x.startsWith("::ffff:")) return ipPrivee(x.slice(7));
  return x === "::" || x === "::1" || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || x.startsWith("64:ff9b") || x.startsWith("2001:db8");
}

/** Quelle source pour ce lien ? (null : lien refusé) */
export function plateformeDe(u: URL): Plateforme | null {
  const h = u.hostname.toLowerCase();
  if (/(^|\.)tiktok\.com$/.test(h)) return "tiktok";
  if (HOTES_YOUTUBE.has(h)) return idYouTube(u) ? "youtube" : null;
  if (HOTES_INSTAGRAM.has(h)) return codeInstagram(u) ? "instagram" : null;
  return lienPublic(u.toString()) ? "site" : null;
}

/** Retrouve le premier lien utilisable dans un texte collé (TikTok, YouTube, Instagram ou site de recettes). */
export function trouverLienRecette(texte: string): URL | null {
  for (const m of texte.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const u = url(m[0].replace(/[),.;!?]+$/, "").replace(/^http:/, "https:"));
    if (u && propre(u) && plateformeDe(u)) return u;
  }
  return null;
}

// --- Petits outils HTML -------------------------------------------------------------------------------------

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", ecirc: "ê", ocirc: "ô", rsquo: "’", lsquo: "‘", hellip: "…", deg: "°", frac12: "½", frac14: "¼", frac34: "¾", oelig: "œ", OElig: "Œ", laquo: "«", raquo: "»", ugrave: "ù", icirc: "î", acirc: "â" };
export function decoder(t: string): string {
  return t.replace(/&(#x[\da-f]+|#\d+|[a-z]+\d*);/gi, (tout, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : tout;
    }
    return ENTITES[e] ?? ENTITES[e.toLowerCase()] ?? tout;
  });
}
export function texteDuHtml(html: string): string {
  return decoder(
    html.replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h\d|tr|section|article)>/gi, "\n").replace(/<[^>]+>/g, " "),
  ).replace(/[ \t\u00a0]+/g, " ").replace(/\s*\n\s*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
export function meta(html: string, nom: string): string {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const balise = m[0];
    const cle = balise.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (cle?.toLowerCase() !== nom.toLowerCase()) continue;
    const v = balise.match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? balise.match(/\bcontent\s*=\s*'([^']*)'/i)?.[1];
    if (v) return decoder(v).trim();
  }
  return "";
}
const titreHtml = (html: string) => decoder(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim();

/** Lit l'objet JSON qui suit `marque` dans la page (accolades équilibrées, chaînes comprises). */
export function objetApres(html: string, marque: string | RegExp): unknown {
  const m = typeof marque === "string" ? { index: html.indexOf(marque), length: marque.length } : (() => {
    const r = html.match(marque);
    return r ? { index: r.index!, length: r[0].length } : { index: -1, length: 0 };
  })();
  if (m.index < 0) return null;
  const debut = html.indexOf("{", m.index + m.length);
  if (debut < 0 || debut - (m.index + m.length) > 20) return null;
  let profondeur = 0;
  let chaine = false;
  for (let i = debut; i < html.length && i - debut < 3_000_000; i++) {
    const c = html[i];
    if (chaine) {
      if (c === "\\") i++;
      else if (c === '"') chaine = false;
    } else if (c === '"') chaine = true;
    else if (c === "{") profondeur++;
    else if (c === "}" && --profondeur === 0) {
      try {
        return JSON.parse(html.slice(debut, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

type Objet = Record<string, unknown>;
const obj = (v: unknown): Objet | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Objet) : null);
const txt = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);

const vide = (plateforme: Plateforme): Lecture => ({
  plateforme, id: null, titre: "", description: "", auteur: "", pseudo: "", miniature: null, duree: null, images: [], sousTitres: [], structuree: false,
});

// --- YouTube (Shorts) ------------------------------------------------------------------------------------------

/** Lit titre, description, auteur et pistes de sous-titres dans la page d'une vidéo YouTube. */
export function baseYouTube(id: string): Lecture {
  const l = vide("youtube");
  l.id = id;
  // Miniature de la vidéo (la seule image qu'on peut avoir : YouTube ne donne pas le fichier vidéo).
  l.miniature = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  l.images = [l.miniature];
  return l;
}

export function extraireYouTube(html: string, id: string): Lecture | null {
  const joueur = obj(objetApres(html, /ytInitialPlayerResponse\s*=\s*/));
  const details = obj(joueur?.videoDetails);
  const l = baseYouTube(id);
  if (details) {
    l.titre = txt(details.title);
    l.description = txt(details.shortDescription);
    l.auteur = txt(details.author);
    l.duree = Number(details.lengthSeconds) || null;
  } else {
    l.titre = meta(html, "og:title") || titreHtml(html).replace(/ - YouTube$/, "");
    l.description = meta(html, "og:description") || meta(html, "description");
  }
  if (!l.titre && !l.description) return null;
  const pistes = liste(obj(obj(joueur?.captions)?.playerCaptionsTracklistRenderer)?.captionTracks);
  for (const p of pistes) {
    const o = obj(p);
    const adresse = txt(o?.baseUrl);
    const u = url(adresse.startsWith("/") ? "https://www.youtube.com" + adresse : adresse);
    if (!o || !u || !lienYouTube(u.toString()) || u.pathname !== "/api/timedtext") continue;
    l.sousTitres.push({ langue: txt(o.languageCode), url: u.toString(), auto: txt(o.kind) === "asr" });
  }
  l.description = l.description.slice(0, TEXTE_MAX);
  return l;
}

/** Meilleure piste : français, puis anglais ; écrite à la main plutôt qu'automatique à langue égale. */
export function choisirPisteYouTube(pistes: Lecture["sousTitres"]): Lecture["sousTitres"][number] | null {
  const note = (p: Lecture["sousTitres"][number]) => (/^fr/i.test(p.langue) ? 20 : /^en/i.test(p.langue) ? 10 : 0) + (p.auto ? 0 : 1);
  return [...pistes].sort((a, b) => note(b) - note(a))[0] ?? null;
}

/** Les sous-titres YouTube au format WebVTT (lu ensuite par sousTitresEnTexte). */
export function pisteEnVtt(adresse: string): string {
  const u = new URL(adresse);
  u.searchParams.set("fmt", "vtt");
  return u.toString();
}

// --- Instagram (Reels) -----------------------------------------------------------------------------------------

/** Lit la légende, l'auteur et l'image d'un Reel, depuis la page « embed » publique ou les balises og:. */
export function extraireInstagram(html: string, code: string): Lecture | null {
  const l = vide("instagram");
  l.id = code;
  const legende = html.match(/<div class="Caption"[^>]*>([\s\S]*?)<div class="CaptionComments/i)?.[1];
  if (legende) {
    l.pseudo = texteDuHtml(legende.match(/<a[^>]*class="CaptionUsername"[^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? "");
    l.description = texteDuHtml(legende.replace(/<a[^>]*class="CaptionUsername"[^>]*>[\s\S]*?<\/a>/i, ""));
  }
  if (!l.description) {
    // og:description : « 1 234 likes, 56 comments - chef le 1 décembre 2024 : "La légende…" »
    const og = meta(html, "og:description") || meta(html, "description");
    const m = og.match(/^[\s\S]*?:\s*["“]([\s\S]*)["”]\.?\s*$/);
    l.description = (m?.[1] ?? og).trim();
    l.pseudo ||= og.match(/-\s*([\w.]+)\s+(?:on|le)\s/i)?.[1] ?? "";
  }
  l.titre = meta(html, "og:title");
  l.auteur = l.pseudo;
  const image = html.match(/<img[^>]*class="EmbeddedMediaImage"[^>]*src="([^"]+)"/i)?.[1] ?? meta(html, "og:image");
  const u = image ? lienImageInstagram(decoder(image)) : null;
  if (u) l.images = [u.toString()], l.miniature = u.toString();
  l.description = l.description.slice(0, TEXTE_MAX);
  return l.description || l.titre ? l : null;
}

export function lienImageInstagram(texte: string): URL | null {
  const u = propre(url(texte));
  const h = u?.hostname.toLowerCase() ?? "";
  return u && (h.endsWith(".cdninstagram.com") || h.endsWith(".fbcdn.net")) ? u : null;
}

// --- Sites de recettes (schema.org/Recipe) ---------------------------------------------------------------------

/** « PT1H15M » → « 1 h 15 min ». */
export function duree(iso: string): string {
  const m = iso.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return iso.length < 30 ? iso : "";
  const minutes = Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  if (!minutes) return "";
  const h = Math.floor(minutes / 60);
  return h ? `${h} h${minutes % 60 ? ` ${minutes % 60} min` : ""}` : `${minutes} min`;
}

function recettesJsonLd(html: string): Objet[] {
  const trouvees: Objet[] = [];
  const visiter = (v: unknown, profondeur = 0) => {
    if (profondeur > 6) return;
    if (Array.isArray(v)) return v.forEach((x) => visiter(x, profondeur + 1));
    const o = obj(v);
    if (!o) return;
    if (liste(o["@type"]).some((t) => txt(t).toLowerCase() === "recipe")) trouvees.push(o);
    if (o["@graph"]) visiter(o["@graph"], profondeur + 1);
    if (o.mainEntity) visiter(o.mainEntity, profondeur + 1);
  };
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visiter(JSON.parse(m[1].trim()));
    } catch {
      // JSON abîmé : on passe au suivant.
    }
  }
  return trouvees;
}

function etapesJsonLd(v: unknown, sortie: string[] = [], profondeur = 0): string[] {
  if (profondeur > 5) return sortie;
  for (const e of liste(v)) {
    if (typeof e === "string") {
      sortie.push(...texteDuHtml(e).split(/\n+/).map((s) => s.trim()).filter(Boolean));
      continue;
    }
    const o = obj(e);
    if (!o) continue;
    if (o.itemListElement) {
      if (txt(o.name)) sortie.push(`— ${txt(o.name)} —`);
      etapesJsonLd(o.itemListElement, sortie, profondeur + 1);
    } else if (txt(o.text) || txt(o.name)) sortie.push(texteDuHtml(txt(o.text) || txt(o.name)));
  }
  return sortie;
}

function imagesJsonLd(v: unknown): string[] {
  return liste(v).map((i) => (typeof i === "string" ? i : txt(obj(i)?.url) || txt(obj(i)?.contentUrl))).filter(Boolean);
}

/**
 * Lit une page de recette. Si elle contient une recette schema.org (la plupart des grands sites : Marmiton,
 * 750g, CuisineAZ, Journal des Femmes…), on en fait un texte propre ; sinon on garde le texte principal de la page.
 */
export function extraireSite(html: string, adresse: URL): Lecture | null {
  const l = vide("site");
  l.pseudo = adresse.hostname.replace(/^www\./, "");
  const r = recettesJsonLd(html)[0];
  const images: string[] = [];
  if (r) {
    l.structuree = true;
    l.titre = texteDuHtml(txt(r.name));
    l.auteur = texteDuHtml(liste(r.author).map((a) => txt(obj(a)?.name) || txt(a)).filter(Boolean).join(", "));
    const portions = liste(r.recipeYield).map(txt).filter(Boolean)[0] ?? "";
    const ingredients = liste(r.recipeIngredient ?? r.ingredients).map((i) => texteDuHtml(txt(i))).filter(Boolean);
    const etapes = etapesJsonLd(r.recipeInstructions);
    l.description = [
      l.titre && `Titre : ${l.titre}`,
      txt(r.description) && `Présentation : ${texteDuHtml(txt(r.description))}`,
      portions && `Portions : ${portions}`,
      txt(r.prepTime) && `Préparation : ${duree(txt(r.prepTime))}`,
      txt(r.cookTime) && `Cuisson : ${duree(txt(r.cookTime))}`,
      ingredients.length && `Ingrédients :\n${ingredients.map((i) => `- ${i}`).join("\n")}`,
      etapes.length && `Étapes :\n${etapes.map((e, k) => `${k + 1}. ${e}`).join("\n")}`,
    ].filter(Boolean).join("\n\n");
    images.push(...imagesJsonLd(r.image));
  } else {
    l.titre = meta(html, "og:title") || titreHtml(html);
    const intro = meta(html, "og:description") || meta(html, "description");
    // Texte principal : <article>, sinon <main>, sinon la page entière.
    const zone = html.match(/<article\b[\s\S]*<\/article>/i)?.[0] ?? html.match(/<main\b[\s\S]*<\/main>/i)?.[0] ??
      html.match(/<body\b[\s\S]*<\/body>/i)?.[0] ?? html;
    const corps = texteDuHtml(zone.replace(/<(nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, " "));
    l.description = [l.titre && `Titre : ${l.titre}`, intro, corps].filter(Boolean).join("\n\n");
  }
  images.push(meta(html, "og:image"));
  const vues = new Set<string>();
  for (const i of images) {
    const u = i ? lienPublic(new URL(decoder(i), adresse).toString()) : null;
    if (u && !vues.has(u.toString()) && vues.size < 3) vues.add(u.toString());
  }
  l.images = [...vues];
  l.miniature = l.images[0] ?? null;
  l.description = l.description.slice(0, TEXTE_MAX);
  return l.description.length > 40 ? l : null;
}

