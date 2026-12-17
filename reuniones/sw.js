/* Service worker — Reuniones ING. Primero la red y, sin conexión, la copia guardada.
   Agrega las cabeceras que permiten transcribir con varios núcleos del procesador. Los audios no pasan por aquí. */
const CACHE = 'reuniones-20261217d';
const CORE = ['./', './index.html', './estilo.css', './app.js', './descarga.js', './transcriptor.js', './redactor.js', './captura.js', './archivo.woff2', './documento.js', './pdf-lib.min.js', './fontkit.min.js', './texto.ttf', './texto-negrita.ttf', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png', './logo-ing.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('reuniones-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const aislar = r => { const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'credentialless'); return new Response(r.body, {status: r.status, statusText: r.statusText, headers: h}); };
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try { const res = await fetch(r, {cache: 'no-store'}); if (res.ok) { c.put(r, res.clone()); return aislar(res); } return res; }
    catch (_) { const h = await c.match(r, {ignoreSearch: true}); return h ? aislar(h) : Response.error(); }
  })());
});
/* aviso */
self.addEventListener('notificationclick', e => { e.notification.close(); const id = (e.notification.data || {}).id || ''; e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(v => { const c = v.find(x => x.url.startsWith(self.registration.scope)); if (c) { c.postMessage({abrir: id}); return c.focus(); } return self.clients.openWindow('./#' + id); })); });
