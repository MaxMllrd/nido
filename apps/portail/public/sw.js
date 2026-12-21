// Service worker minimal : met en cache l'appli pour un usage hors connexion.
const CACHE = 'diay-v3';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icon.svg'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

// Réseau d'abord, cache en secours : on a toujours la dernière version quand il y a du réseau.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // L'atelier mécanique (Auto dIAg) a son propre fonctionnement hors connexion.
  if (url.pathname.startsWith('/mecanique')) return;
  // L'atelier anglais (Parley) a son propre service worker sous /anglais/.
  if (url.pathname.startsWith('/anglais')) return;
  // Homy et Loisirs sont des applis à part, servies par leur propre projet Vercel.
  if (url.pathname.startsWith('/homy') || url.pathname.startsWith('/loisirs')) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('./index.html'))),
  );
});
