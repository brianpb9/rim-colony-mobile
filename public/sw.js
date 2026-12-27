const CACHE_NAME = 'rimfront-cache-v3';
const PRECACHE_URLS = ['/', '/index.html', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never cache or intercept non-GET requests
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache cross-origin requests
  if (url.origin !== self.location.origin) return;

  // Always let the browser check for service worker updates directly
  if (url.pathname === '/sw.js') return;

  const acceptHeader = request.headers.get('accept') || '';
  const isNavigation =
    request.mode === 'navigate' ||
    request.destination === 'document' ||
    acceptHeader.includes('text/html');

  if (isNavigation) {
    // Network-first for navigation / HTML so app updates land cleanly
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)),
            );
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          return (
            (await caches.match('/index.html')) ||
            (await caches.match('/')) ||
            Response.error()
          );
        }),
    );
    return;
  }

  // Stale-while-revalidate for same-origin static assets, audio & images
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);
      const networkPromise = fetch(request)
        .then((response) => {
          const ct = (response.headers.get('content-type') || '').toLowerCase();
          // Guard against SPA HTML fallback poisoning cached JS/CSS/audio entries!
          if (response && response.ok && response.type === 'basic' && !ct.includes('text/html')) {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(() => cached || Response.error());

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }
      return networkPromise;
    }),
  );
});
