// Offline support. Network first, so a new version shows up on the next load; the cached copy is
// used when offline or when the network takes too long.
const CACHE = 'maze';
const FILES = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
const TIMEOUT_MS = 3000;

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'no-cache' })))));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const url = request.url.replace(/[?#].*/, '');

  // no-cache: ask the server even if the browser has a recent copy.
  const fromNetwork = fetch(url, { cache: 'no-cache' }).then(async (response) => {
    if (response.ok) await (await caches.open(CACHE)).put(url, response.clone());
    return response;
  });
  e.waitUntil(fromNetwork.catch(() => {}));
  e.respondWith((async () => {
    const timeout = new Promise((resolve) => { setTimeout(resolve, TIMEOUT_MS); });
    const response = await Promise.race([fromNetwork.catch(() => null), timeout]);
    return response || (await caches.match(url)) || fromNetwork;
  })());
});
