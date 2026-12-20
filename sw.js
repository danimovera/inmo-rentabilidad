// Service worker: guarda la app para usarla sin conexión. Cambia VERSION al publicar cambios.
const VERSION = 'v0.5.0';
const CACHE = `inmo-${VERSION}`;
const ARCHIVOS = [
  './', 'index.html', 'styles.css', 'app.mjs', 'manifest.webmanifest',
  'src/engine.mjs', 'src/fiscal.mjs', 'src/finanzas.mjs', 'src/form.mjs', 'src/informe.mjs', 'src/geo.mjs', 'src/geo-ui.mjs',
  'src/explicacion.mjs', 'src/explicacion-ui.mjs', 'src/ia.mjs', 'src/historial.mjs', 'src/historial-ui.mjs',
  'data/fiscal-es.json', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-512-maskable.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Red primero (para recibir tablas fiscales nuevas) y caché si no hay conexión.
// Los datos de zona (data/zona-aragon.json, data/secciones-aragon.json) no se precargan: se guardan al usarlos.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => { const copia = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
