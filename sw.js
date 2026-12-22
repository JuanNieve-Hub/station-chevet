/* Service worker : garde l'appli en cache pour que l'horloge et le réveil marchent sans réseau */
const CACHE = 'station-chevet-v1.6.0';
const FICHIERS = ['./', 'index.html', 'style.css?v=1.6.0', 'app.js?v=1.6.0', 'recettes.js?v=1.6.0', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/youtube.png', 'icons/brave.png', 'icons/spotify.png', 'icons/windscribe.png', 'fonts/ui-400.woff2', 'fonts/ui-500.woff2', 'fonts/ui-600.woff2', 'fonts/outfit.woff2', 'fonts/playfair-display.woff2', 'fonts/abril-fatface.woff2', 'fonts/rozha-one.woff2', 'fonts/dm-serif-display.woff2', 'fonts/bodoni-moda.woff2', 'fonts/orbitron.woff2', 'fonts/chakra-petch.woff2', 'fonts/oswald.woff2', 'fonts/inter.woff2', 'fonts/nunito.woff2', 'fonts/figtree.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((cles) => Promise.all(cles.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== 'GET') return; // météo et agenda : réseau direct
  // Réseau d'abord (pour recevoir les mises à jour), cache si hors ligne
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((r) => {
      const copie = r.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copie));
      return r;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
