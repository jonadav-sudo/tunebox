// TuneBox service worker - offline app shell with network-first updates.
// Bump CACHE when you change app files.
const CACHE = 'tunebox-v18';

const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/db.js',
  './js/eq.js',
  './js/id3.js',
  './js/player.js',
  './js/radio.js',
  './js/youtube.js',
  './js/freemusic.js',
  './js/community.js',
  './lib/lamejs.min.js',
  './apple-touch-icon.png',
  './manifest.webmanifest',
  './manifest-vinyl.webmanifest',
  './manifest-bars.webmanifest',
  './manifest-cream.webmanifest',
  './icons/amber-180.png', './icons/amber-192.png', './icons/amber-512.png', './icons/amber-maskable.png', './icons/amber.svg',
  './icons/vinyl-180.png', './icons/vinyl-192.png', './icons/vinyl-512.png', './icons/vinyl-maskable.png', './icons/vinyl.svg',
  './icons/bars-180.png', './icons/bars-192.png', './icons/bars-512.png', './icons/bars-maskable.png', './icons/bars.svg',
  './icons/cream-180.png', './icons/cream-192.png', './icons/cream-512.png', './icons/cream-maskable.png', './icons/cream.svg',
];

async function cacheFresh() {
  const cache = await caches.open(CACHE);
  await Promise.all(ASSETS.map(async (u) => {
    try {
      // cache:'reload' bypasses the browser HTTP cache so a new version never bakes in stale files
      const res = await fetch(new Request(u, { cache: 'reload' }));
      if (res.ok) await cache.put(u, res);
    } catch { /* offline during install: existing cache stays */ }
  }));
}

self.addEventListener('install', (e) => {
  e.waitUntil(cacheFresh().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first: the app is small and local, so always prefer the fresh copy;
// fall back to the cache when offline.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // streams, YouTube and APIs go straight to the network

  e.respondWith((async () => {
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    } catch {
      const hit = await caches.match(req);
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const shell = await caches.match('./index.html');
        if (shell) return shell;
      }
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    }
  })());
});
