// Vite includes the exact versioned JS and CSS for this HTML document.
// Direct development serving has no compiled asset list.
const CORE = /* rimfront-assets */ [];
let CORE_HASH = 2166136261;
for (let i = 0; i < CORE.length; i += 1) {
  const s = CORE[i];
  for (let j = 0; j < s.length; j += 1) {
    CORE_HASH = Math.imul(CORE_HASH ^ s.charCodeAt(j), 16777619) >>> 0;
  }
}
const CACHE_NAME = 'rimfront-cache-v8-' + CORE_HASH.toString(36);
const PRECACHE_URLS = ['/', '/index.html', '/manifest.json', '/frontier-bg.jpg',
  '/apple-touch-icon.png', '/icons/campfire-48.png', '/icons/campfire-192.png', '/icons/campfire-512.png',
  '/icons/campfire-mask-512.png', ...CORE];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.allSettled(PRECACHE_URLS.map((u) => cache.add(u).catch(() => undefined))))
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
            .filter((key) => key.startsWith('rimfront-cache-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Cache Storage can return a complete 200 for a Range request and rejects
// putting a partial 206. Serve byte ranges from the full cached clip offline.
async function audioRange(request) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  if (!match || (!match[1] && !match[2])) return fetch(request);
  try {
    const cached = await caches.match(request.url);
    if (cached?.status === 200 && cached.headers.get('content-type')?.startsWith('audio/')) {
      const blob = await cached.blob();
      const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]));
      const end = match[1] && match[2] ? Math.min(blob.size - 1, Number(match[2])) : blob.size - 1;
      if (start > end) return new Response(null, {
        status: 416, headers: { 'Content-Range': `bytes */${blob.size}` },
      });
      return new Response(blob.slice(start, end + 1), {
        status: 206,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Type': blob.type,
          'Content-Length': String(end - start + 1),
          'Content-Range': `bytes ${start}-${end}/${blob.size}`,
        },
      });
    }
  } catch { /* Storage may be unavailable. Keep network playback working. */ }
  return fetch(request);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never cache or intercept non-GET requests
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache cross-origin requests
  if (url.origin !== self.location.origin) return;

  // Always let the browser check for service worker updates directly
  if (url.pathname === '/sw.js') return;

  // Immutable exact-path shell only. A Vary: Origin entry cached by install
  // may otherwise be missed by a module request with a different fetch mode.
  if (!url.search && CORE.includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const asset = await cache.match(request, {ignoreVary:true});
      if (asset) return asset;
      const fresh = await fetch(request);
      if (fresh.ok && fresh.type==='basic' && !fresh.headers.get('content-type')?.includes('text/html')) {
        await cache.put(request,fresh.clone()).catch(()=>undefined);
      }
      return fresh;
    })());
    return;
  }

  if (url.pathname.startsWith('/audio/') && request.headers.has('range')) {
    event.respondWith(audioRange(request));
    return;
  }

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
            cache.put(request, response.clone()).catch(() => undefined);
          }
          return response;
        })
        .catch(() => cached || Response.error());

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }
      return networkPromise;
    }).catch(() => fetch(request)),
  );
});
