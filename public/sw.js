/* ─────────────────────────────────────────────────────────────────────────────
   ILAKIZA HEALTH LAB — Service Worker v3
   SPA-aware offline strategy for Vite + React Router

   KEY INSIGHT: This is a Single-Page Application. Every URL (/patients,
   /results, /settings, …) is handled by React Router inside index.html.
   The server/CDN serves index.html for ALL these paths. The SW must do
   the same: for any navigation request → serve the cached index.html.

   Strategies:
   ┌─────────────────────┬──────────────────────────────────────────────────┐
   │ Request type        │ Strategy                                         │
   ├─────────────────────┼──────────────────────────────────────────────────┤
   │ Navigation (HTML)   │ Network-first (5 s timeout) → cached index.html  │
   │                     │ → offline.html (ultimate fallback)               │
   ├─────────────────────┼──────────────────────────────────────────────────┤
   │ /assets/* JS/CSS    │ Cache-first (hashed filenames are immutable)     │
   ├─────────────────────┼──────────────────────────────────────────────────┤
   │ Images / fonts      │ Stale-While-Revalidate                           │
   ├─────────────────────┼──────────────────────────────────────────────────┤
   │ External APIs       │ Always bypass (Supabase, S3, CDN)                │
   └─────────────────────┴──────────────────────────────────────────────────┘
────────────────────────────────────────────────────────────────────────────── */

const CACHE_VERSION = 'v3';
const SHELL_CACHE   = `ilakiza-shell-${CACHE_VERSION}`;   // index.html + icons
const ASSET_CACHE   = `ilakiza-assets-${CACHE_VERSION}`;  // JS / CSS (immutable)
const MEDIA_CACHE   = `ilakiza-media-${CACHE_VERSION}`;   // images / fonts
const ALL_CACHES    = [SHELL_CACHE, ASSET_CACHE, MEDIA_CACHE];

/* Files pre-cached on install — must ALL succeed or install fails */
const PRECACHE_SHELL = [
  '/index.html',
  '/offline.html',
  '/favicon.png',
  '/manifest.json',
];

/* External API hosts — never intercept these */
const BYPASS_HOSTS = [
  'supabase.co',
  'supabase.in',
  's3cdn.medo.dev',
  'amazonaws.com',
  'googleapis.com',
  'gstatic.com',
  'cdnjs.cloudflare.com',
];

const isBypass = (url) => BYPASS_HOSTS.some((h) => url.hostname.includes(h));

/* Utility: network fetch with a timeout */
function fetchWithTimeout(request, ms = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(request).then(
      (r) => { clearTimeout(timer); resolve(r); },
      (e) => { clearTimeout(timer); reject(e); }
    );
  });
}

/* ── INSTALL: pre-cache the app shell ─────────────────────────────── */
self.addEventListener('install', (event) => {
  console.log('[SW v3] Installing…');
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => {
        console.log('[SW v3] Pre-caching shell:', PRECACHE_SHELL);
        return cache.addAll(PRECACHE_SHELL);
      })
      .then(() => {
        console.log('[SW v3] Shell cached — skipping waiting');
        return self.skipWaiting();
      })
      .catch((err) => console.error('[SW v3] Install failed:', err))
  );
});

/* ── ACTIVATE: purge old caches, claim clients ─────────────────────── */
self.addEventListener('activate', (event) => {
  console.log('[SW v3] Activating…');
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => !ALL_CACHES.includes(k))
            .map((k) => {
              console.log('[SW v3] Deleting old cache:', k);
              return caches.delete(k);
            })
        )
      )
      .then(() => {
        console.log('[SW v3] Claiming clients');
        return self.clients.claim();
      })
  );
});

/* ── MESSAGE: allow pages to trigger skipWaiting ─────────────────── */
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    console.log('[SW v3] Received SKIP_WAITING');
    self.skipWaiting();
  }
  if (event.data?.type === 'CLIENTS_CLAIM') {
    self.clients.claim();
  }
});

/* ── FETCH: route-based caching strategies ────────────────────────── */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  /* Only handle GET */
  if (request.method !== 'GET') return;

  /* Never intercept external API / storage requests */
  if (isBypass(url)) return;

  /* ── 1. NAVIGATION REQUESTS (SPA shell) ──────────────────────────
     ALL navigations serve index.html — this is the SPA contract.
     Strategy: network-first (5 s timeout) → cached index.html → offline.html
  ─────────────────────────────────────────────────────────────────── */
  if (request.mode === 'navigate') {
    event.respondWith(
      fetchWithTimeout(request, 5000)
        .then((response) => {
          if (response.ok) {
            /* Refresh the cached index.html whenever we successfully fetch it */
            caches.open(SHELL_CACHE).then((c) => c.put('/index.html', response.clone()));
          }
          return response;
        })
        .catch(() => {
          console.log('[SW v3] Offline navigation — serving cached index.html');
          return caches.match('/index.html')
            .then((r) => r || caches.match('/offline.html'))
            .then((r) => r || new Response('<h1>Offline</h1>', { headers: { 'Content-Type': 'text/html' } }));
        })
    );
    return;
  }

  /* ── 2. VITE-BUILT ASSETS (/assets/* with content-hashed names) ──
     These are immutable — serve from cache immediately, fetch if missing.
  ─────────────────────────────────────────────────────────────────── */
  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            caches.open(ASSET_CACHE).then((c) => c.put(request, response.clone()));
          }
          return response;
        });
      })
    );
    return;
  }

  /* ── 3. STATIC FILES: images, fonts, icons ───────────────────────
     Stale-While-Revalidate — serve from cache, update in background.
  ─────────────────────────────────────────────────────────────────── */
  const isMedia =
    url.origin === self.location.origin &&
    (url.pathname.endsWith('.png')  ||
     url.pathname.endsWith('.jpg')  ||
     url.pathname.endsWith('.jpeg') ||
     url.pathname.endsWith('.webp') ||
     url.pathname.endsWith('.svg')  ||
     url.pathname.endsWith('.ico')  ||
     url.pathname.endsWith('.woff2')||
     url.pathname.endsWith('.woff'));

  if (isMedia) {
    event.respondWith(
      caches.open(MEDIA_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const fetchPromise = fetch(request).then((response) => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          }).catch(() => cached);
          return cached || fetchPromise;
        })
      )
    );
    return;
  }

  /* ── 4. Other same-origin requests (manifest, public files) ──────
     Stale-While-Revalidate via shell cache.
  ─────────────────────────────────────────────────────────────────── */
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fetchPromise = fetch(request).then((response) => {
          if (response.ok) {
            caches.open(SHELL_CACHE).then((c) => c.put(request, response.clone()));
          }
          return response;
        }).catch(() => cached);
        return cached || fetchPromise;
      })
    );
  }
});