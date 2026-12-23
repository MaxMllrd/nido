// Tests des autres sources (sans réseau) : deno test supabase/functions/recettes-tiktok
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  choisirPisteYouTube, codeInstagram, decoder, duree, extraireInstagram, extraireSite, extraireYouTube, idYouTube, ipPrivee,
  lienImageInstagram, lienPublic, objetApres, pisteEnVtt, plateformeDe, trouverLienRecette,
} from "./sources.ts";
import { extraireInfos } from "./logique.ts";

Deno.test("reconnaît la source d'un lien", () => {
  assertEquals(plateformeDe(new URL("https://vm.tiktok.com/ZMabc/")), "tiktok");
  assertEquals(plateformeDe(new URL("https://youtube.com/shorts/dQw4w9WgXcQ?si=abc")), "youtube");
  assertEquals(plateformeDe(new URL("https://youtu.be/dQw4w9WgXcQ")), "youtube");
  assertEquals(plateformeDe(new URL("https://www.youtube.com/watch?v=dQw4w9WgXcQ")), "youtube");
  assertEquals(plateformeDe(new URL("https://www.youtube.com/@chaine")), null);
  assertEquals(plateformeDe(new URL("https://www.instagram.com/reel/C1a2B3c4D5e/?igsh=xyz")), "instagram");
  assertEquals(plateformeDe(new URL("https://www.instagram.com/chef/")), null);
  assertEquals(plateformeDe(new URL("https://www.marmiton.org/recettes/recette_pates-carbonara_12345.aspx")), "site");
});

Deno.test("identifiants YouTube et Instagram", () => {
  assertEquals(idYouTube(new URL("https://www.youtube.com/shorts/dQw4w9WgXcQ")), "dQw4w9WgXcQ");
  assertEquals(idYouTube(new URL("https://www.youtube.com/watch?v=bad")), null);
  assertEquals(codeInstagram(new URL("https://www.instagram.com/p/C1a2B3c4D5e/")), "C1a2B3c4D5e");
  assertEquals(codeInstagram(new URL("https://www.instagram.com/chef.maison/reel/C1a2B3c4D5e/")), "C1a2B3c4D5e");
});

Deno.test("sites : refuse le réseau interne et les adresses bizarres", () => {
  assert(lienPublic("https://www.750g.com/recette.htm"));
  for (const mauvais of [
    "http://www.750g.com/", "https://127.0.0.1/", "https://10.0.0.1/", "https://[::1]/", "https://localhost/",
    "https://intranet/", "https://nas.local/", "https://metadata.google.internal/", "https://x.com:8080/",
    "https://user:mdp@site.fr/", "https://0x7f000001/", "https://2130706433/", "file:///etc/passwd",
  ]) assertEquals(lienPublic(mauvais), null, mauvais);
  for (const ip of ["127.0.0.1", "10.2.3.4", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) {
    assert(ipPrivee(ip), ip);
  }
  for (const ip of ["93.184.216.34", "8.8.8.8", "2a00:1450:4007::200e"]) assert(!ipPrivee(ip), ip);
});

Deno.test("retrouve le lien dans un texte partagé, quelle que soit la source", () => {
  assertEquals(trouverLienRecette("Regarde 😋 https://youtube.com/shorts/dQw4w9WgXcQ?si=x !")?.hostname, "youtube.com");
  assertEquals(trouverLienRecette("http://www.marmiton.org/recettes/x.aspx")?.toString(), "https://www.marmiton.org/recettes/x.aspx");
  assertEquals(trouverLienRecette("https://127.0.0.1/ puis https://vm.tiktok.com/ZMa/")?.hostname, "vm.tiktok.com");
  assertEquals(trouverLienRecette("rien du tout"), null);
});

Deno.test("YouTube : titre, description, sous-titres", () => {
  const joueur = {
    videoDetails: { title: "Pâtes {crémeuses}", shortDescription: "Ingrédients : 200 g de pâtes \"rigate\"", author: "Chef", lengthSeconds: "45" },
    captions: { playerCaptionsTracklistRenderer: { captionTracks: [
      { baseUrl: "https://www.youtube.com/api/timedtext?v=dQw4w9WgXcQ&lang=en", languageCode: "en", kind: "asr" },
      { baseUrl: "https://www.youtube.com/api/timedtext?v=dQw4w9WgXcQ&lang=fr", languageCode: "fr", kind: "asr" },
      { baseUrl: "https://pirate.fr/api/timedtext?x", languageCode: "fr" },
    ] } },
  };
  const html = `<script>var ytInitialPlayerResponse = ${JSON.stringify(joueur)};var autre = {"a":1};</script>`;
  const l = extraireYouTube(html, "dQw4w9WgXcQ")!;
  assertEquals(l.titre, "Pâtes {crémeuses}");
  assertEquals(l.description, 'Ingrédients : 200 g de pâtes "rigate"');
  assertEquals(l.duree, 45);
  assertEquals(l.sousTitres.length, 2);
  assertEquals(choisirPisteYouTube(l.sousTitres)?.langue, "fr");
  assert(pisteEnVtt(l.sousTitres[0].url).includes("fmt=vtt"));
  assertEquals(l.images, ["https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"]);
  assertEquals(objetApres('x = {"a":"}"}', "x = "), { a: "}" });
});

Deno.test("Instagram : légende de la page embed, ou og:description", () => {
  const embed = `<div class="Caption"><a class="CaptionUsername" href="#">chef.maison</a><br/>Pâtes &amp; citron 🍋<br/>200 g de spaghetti</div><div class="CaptionComments">…</div>
    <img class="EmbeddedMediaImage" alt="" src="https://scontent-cdg4-1.cdninstagram.com/v/t51/123.jpg?stp=x&amp;_nc=1">`;
  const l = extraireInstagram(embed, "C1a2B3c4D5e")!;
  assertEquals(l.pseudo, "chef.maison");
  assertEquals(l.description, "Pâtes & citron 🍋\n200 g de spaghetti");
  assertEquals(l.images, ["https://scontent-cdg4-1.cdninstagram.com/v/t51/123.jpg?stp=x&_nc=1"]);
  const og = `<meta property="og:description" content="1,234 likes, 5 comments - chef.maison on December 1, 2025: &quot;Tiramisu express : 250 g de mascarpone&quot;. ">`;
  assertEquals(extraireInstagram(og, "x")!.description, "Tiramisu express : 250 g de mascarpone");
  assertEquals(extraireInstagram(og, "x")!.pseudo, "chef.maison");
  assertEquals(lienImageInstagram("https://pirate.fr/a.jpg"), null);
});

Deno.test("sites : recette schema.org (dans un @graph, étapes en sections)", () => {
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", name: "x" },
      {
        "@type": ["Recipe"], name: "Quiche lorraine", author: { "@type": "Person", name: "Marie" }, recipeYield: ["6", "6 personnes"],
        prepTime: "PT20M", cookTime: "PT1H5M", image: [{ "@type": "ImageObject", url: "/img/quiche.jpg" }],
        recipeIngredient: ["200 g de lardons", "3 &oelig;ufs", "20 cl de cr&egrave;me"],
        recipeInstructions: [
          { "@type": "HowToSection", name: "Pâte", itemListElement: [{ "@type": "HowToStep", text: "Étaler la pâte." }] },
          { "@type": "HowToStep", text: "<p>Battre les œufs.</p>" }, "Enfourner 35 min.",
        ],
      },
    ],
  };
  const html = `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body>pub</body></html>`;
  const l = extraireSite(html, new URL("https://www.exemple-recettes.fr/quiche"))!;
  assert(l.structuree);
  assertEquals(l.titre, "Quiche lorraine");
  assertEquals(l.auteur, "Marie");
  assert(l.description.includes("Cuisson : 1 h 5 min"), l.description);
  assert(l.description.includes("- 200 g de lardons\n- 3 œufs\n- 20 cl de crème"), l.description);
  assert(l.description.includes("1. — Pâte —\n2. Étaler la pâte.\n3. Battre les œufs.\n4. Enfourner 35 min."), l.description);
  assertEquals(l.images, ["https://www.exemple-recettes.fr/img/quiche.jpg"]);
});

Deno.test("sites sans schema.org : texte de l'article", () => {
  const html = `<html><head><title>Ma soupe</title><meta name="description" content="Une soupe d&#39;hiver"></head>
    <body><nav>Menu Accueil</nav><article><h1>Soupe de potiron</h1><p>1 kg de potiron, 1 oignon.</p><script>x()</script><p>Cuire 30 min puis mixer.</p></article><footer>©</footer></body></html>`;
  const l = extraireSite(html, new URL("https://blog.exemple.fr/soupe"))!;
  assert(!l.structuree);
  assert(l.description.startsWith("Titre : Ma soupe\n\nUne soupe d'hiver\n\nSoupe de potiron"), l.description);
  assert(!l.description.includes("Menu") && !l.description.includes("x()"), l.description);
  assertEquals(extraireSite("<html><body>court</body></html>", new URL("https://a.fr/")), null);
});

Deno.test("petits outils", () => {
  assertEquals(duree("PT45M"), "45 min");
  assertEquals(duree("PT2H"), "2 h");
  assertEquals(duree("P0DT1H30M"), "1 h 30 min");
  assertEquals(decoder("l&#8217;&eacute;t&eacute; &#x1F34B;"), "l’été 🍋");
});

Deno.test("TikTok : les photos d'un carrousel", () => {
  const item = {
    id: "7451234567890123456", desc: "Recette en photos", author: { nickname: "Chef", uniqueId: "chef" },
    imagePost: { images: [
      { imageURL: { urlList: ["https://p16-sign-va.tiktokcdn.com/a~tplv-photomode-image.webp", "https://p16-sign-va.tiktokcdn.com/a~tplv-photomode-image.jpeg"] } },
      { imageURL: { urlList: ["https://pirate.fr/b.jpeg"] } },
      { imageURL: { urlList: ["https://p19-sign.tiktokcdn-us.com/c.webp"] } },
    ] },
  };
  const html = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">${JSON.stringify({ __DEFAULT_SCOPE__: { "webapp.video-detail": { itemInfo: { itemStruct: item } } } })}</script>`;
  const infos = extraireInfos(html)!;
  assert(infos.photos);
  assertEquals(infos.images, ["https://p16-sign-va.tiktokcdn.com/a~tplv-photomode-image.jpeg", "https://p19-sign.tiktokcdn-us.com/c.webp"]);
});
