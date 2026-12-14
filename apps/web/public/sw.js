/* X-VTU service worker.
 *
 * SAFETY RULES (this is a money app):
 *  - It caches ONLY static build assets, app icons and one offline page.
 *  - It NEVER caches HTML pages, API responses, or anything user-specific, so a
 *    stale balance or another user's page can never be served from cache.
 *  - Page loads always go to the network; the offline page is shown only if the
 *    network is unreachable.
 */
const VERSION = 'xvtu-v1';
const STATIC_CACHE = VERSION + '-static';
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, '/icons/icon-192.png']))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // third parties (e.g. Paystack) are never touched
  if (url.pathname.startsWith('/api/')) return; // API traffic is never intercepted or cached

  // Page loads: network only. If the device is offline, show the offline page.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(OFFLINE_URL)) || Response.error()),
    );
    return;
  }

  // Versioned build assets (JS, CSS, fonts) and app icons: safe to cache.
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok && response.type === 'basic') cache.put(request, response.clone());
        return response;
      }),
    );
  }
  // Anything else (page data, RSC payloads) passes straight through, uncached.
});