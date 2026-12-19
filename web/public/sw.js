/* Occa’Z Market Admin — service worker.
 * - Coquille de l'application (JS/CSS/icônes) : servie depuis le cache → ouverture instantanée.
 * - Pages : réseau d'abord ; hors connexion → page « offline » aux couleurs d'Occa’Z Market.
 * - JAMAIS de cache pour l'API ni pour les données : tout ce qui n'est pas de la même origine passe tel quel. */
const VERSION = 'ardo-admin-v5'; // v5 : nouveau logo (les anciennes icônes en cache sont supprimées à l'activation)
const STATIC_CACHE = `${VERSION}-static`;
const PRECACHE = ['/offline.html', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API et ressources externes : jamais interceptées

  // fichiers versionnés par Next (hash dans le nom) et icônes : cache d'abord
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC_CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // navigation : réseau d'abord, page hors connexion en secours
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
  }
});
