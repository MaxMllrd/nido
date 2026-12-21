// Tests de la logique de recettes-tiktok (sans réseau) : deno test supabase/functions/recettes-tiktok
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  autorise, choisirSousTitres, extraireInfos, lienCanonique, lienSousTitres, lienVideo, lienTikTok, sousTitresEnTexte, trouverLien,
} from "./logique.ts";

Deno.test("seuls les liens TikTok en https sont acceptés", () => {
  assert(lienTikTok("https://www.tiktok.com/@chef/video/7312345678901234567"));
  assert(lienTikTok("https://vm.tiktok.com/ZMabc123/"));
  assert(lienTikTok("https://vt.tiktok.com/ZSabc/"));
  assertEquals(lienTikTok("http://www.tiktok.com/@chef/video/1"), null);
  assertEquals(lienTikTok("https://tiktok.com.pirate.fr/@a/video/1"), null);
  assertEquals(lienTikTok("https://user:mdp@www.tiktok.com/"), null);
  assertEquals(lienTikTok("https://www.tiktok.com:8443/"), null);
  assertEquals(lienTikTok("https://169.254.169.254/latest"), null);
  assertEquals(lienTikTok("javascript:alert(1)"), null);
});

Deno.test("retrouve le lien dans un texte partagé", () => {
  assertEquals(
    trouverLien("Regarde ça 😋 https://vm.tiktok.com/ZMabc123/ !"),
    "https://vm.tiktok.com/ZMabc123/",
  );
  assertEquals(trouverLien("http://www.tiktok.com/@a/video/123456789"), "https://www.tiktok.com/@a/video/123456789");
  assertEquals(trouverLien("https://exemple.fr/x puis rien"), null);
});

Deno.test("sous-titres : seulement depuis les serveurs de TikTok", () => {
  assert(lienSousTitres("https://v16-webapp.tiktokcdn.com/abc/sub.vtt"));
  assertEquals(lienSousTitres("https://tiktokcdn.com.pirate.fr/sub.vtt"), null);
  assertEquals(lienSousTitres("http://v16.tiktokcdn.com/sub.vtt"), null);
});

Deno.test("adresse canonique sans pistage", () => {
  assertEquals(
    lienCanonique(new URL("https://www.tiktok.com/@chef.maison/video/7312345678901234567?is_from_webapp=1&sender_device=pc")),
    "https://www.tiktok.com/@chef.maison/video/7312345678901234567",
  );
  assertEquals(lienCanonique(new URL("https://www.tiktok.com/foryou")), null);
});

const item = {
  id: "7312345678901234567",
  desc: "Pâtes crémeuses au citron en 10 min #recette",
  author: { uniqueId: "chef.maison", nickname: "Chef Maison" },
  music: { title: "son original", authorName: "Chef Maison" },
  video: {
    duration: 42,
    playAddr: "https://v16-webapp-prime.us.tiktok.com/video/x",
    bitrateInfo: [
      { CodecType: "h265_hvc1", PlayAddr: { DataSize: 1000, UrlList: ["https://www.tiktok.com/aweme/v1/play/?id=hevc"] } },
      { CodecType: "h264", PlayAddr: { DataSize: "9000", UrlList: ["https://www.tiktok.com/aweme/v1/play/?id=lourd"] } },
      { CodecType: "h264", PlayAddr: { DataSize: 5000, UrlList: ["https://pirate.fr/v.mp4", "https://www.tiktok.com/aweme/v1/play/?id=leger"] } },
    ],
    cover: "https://p16-sign.tiktokcdn.com/cover.jpg",
    subtitleInfos: [
      { LanguageCodeName: "eng-US", Url: "https://v16.tiktokcdn.com/en.vtt", Format: "webvtt", Source: "MT" },
      { LanguageCodeName: "fra-FR", Url: "https://v16.tiktokcdn.com/fr.vtt", Format: "webvtt", Source: "ASR" },
      { LanguageCodeName: "deu-DE", Url: "https://pirate.fr/de.vtt", Format: "webvtt", Source: "MT" },
    ],
  },
};

Deno.test("lit la page actuelle de TikTok", () => {
  const json = { __DEFAULT_SCOPE__: { "webapp.video-detail": { itemInfo: { itemStruct: item } } } };
  const html = `<html><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify(json)}</script></html>`;
  const infos = extraireInfos(html)!;
  assertEquals(infos.description, item.desc);
  assertEquals(infos.auteur, "Chef Maison");
  assertEquals(infos.pseudo, "chef.maison");
  assertEquals(infos.duree, 42);
  assertEquals(infos.sousTitres.length, 2, "la piste hors TikTok est écartée");
  assertEquals(choisirSousTitres(infos.sousTitres)?.langue, "fra-FR");
  assertEquals(infos.video, "https://www.tiktok.com/aweme/v1/play/?id=leger", "la plus légère en H.264");
});

Deno.test("vidéo : seulement les serveurs de TikTok", () => {
  assert(lienVideo("https://www.tiktok.com/aweme/v1/play/?video_id=1"));
  assert(lienVideo("https://v16m-default.tiktokcdn-us.com/abc/video/"));
  assert(lienVideo("https://v19-webapp-prime.us.tiktok.com/video/tos/x"));
  assertEquals(lienVideo("https://www.tiktok.com/@a/video/1"), null, "une page n'est pas un fichier");
  assertEquals(lienVideo("https://v19-webapp-prime.us.tiktok.com.pirate.fr/x"), null);
  assertEquals(lienVideo("http://v16m-default.tiktokcdn-us.com/x"), null);
});

Deno.test("lit l'ancien format de page et les carrousels photo", () => {
  const sigi = { ItemModule: { "1": { ...item, imagePost: { images: [] }, contents: [{ desc: item.desc }, { desc: "200 g de pâtes" }] } } };
  const html = `<script id="SIGI_STATE" type="application/json">${JSON.stringify(sigi)}</script>`;
  const infos = extraireInfos(html)!;
  assert(infos.photos);
  assertEquals(infos.description, `${item.desc}\n200 g de pâtes`);
  assertEquals(extraireInfos("<html>rien</html>"), null);
  // Cas réel (21/12) : la description est répétée par morceaux dans contents.
  const repete = { ItemModule: { "1": { ...item, contents: [{ desc: "Pâtes crémeuses au citron\nen 10 min" }, { desc: "" }, { desc: "#recette " }] } } };
  assertEquals(extraireInfos(`<script id="SIGI_STATE">${JSON.stringify(repete)}</script>`)!.description, item.desc);
  assertEquals(extraireInfos('<script id="SIGI_STATE">{cassé</script>'), null);
});

Deno.test("sous-titres en texte suivi", () => {
  const vtt = `WEBVTT

1
00:00:00.000 --> 00:00:02.000
Alors aujourd'hui on fait

2
00:00:02.000 --> 00:00:04.000
<c>des pâtes au citron</c>

3
00:00:04.000 --> 00:00:05.000
des pâtes au citron
`;
  assertEquals(sousTitresEnTexte(vtt), "Alors aujourd'hui on fait des pâtes au citron");
});

Deno.test("limite de débit", () => {
  const t = 1_000_000;
  for (let i = 0; i < 10; i++) assert(autorise("u", t + i));
  assertEquals(autorise("u", t + 11), false);
  assert(autorise("u", t + 61_000));
});
