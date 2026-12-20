// Service worker: permite abrir la app sin conexión.
// Cuando cambies cualquier archivo, sube el número de VERSION para que el iPhone descargue la nueva versión.
const VERSION = 'mis-partidos-v4';
// Escudos de TheSportsDB: caché aparte que no se borra al actualizar la app, para verlos sin conexión.
const CRESTS = 'grada-escudos';
const CREST_HOST = 'r2.thesportsdb.com';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './teams.js',
  './manifest.json',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/favicon-32.png',
  './icons/splash-1290x2796.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== CRESTS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Primero la caché (rápido y sin conexión); en segundo plano se actualiza desde la red.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === CREST_HOST) {
    // Escudo: se enseña el guardado al momento (también sin conexión) y en segundo plano se refresca,
    // así una imagen que falló o que cambió en TheSportsDB se corrige sola la próxima vez.
    e.respondWith(
      caches.open(CRESTS).then(async (cache) => {
        const cached = await cache.match(req);
        const network = fetch(req)
          .then((res) => {
            if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached || Response.error());
        if (cached) { e.waitUntil(network); return cached; }
        return network;
      })
    );
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
