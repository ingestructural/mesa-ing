/* Service worker — Presupuestos ING, versión 20261223-46
   Página: primero la red (así llegan las versiones nuevas) y, sin conexión, la copia guardada.
   Íconos, manifiesto y fuentes: copia guardada. Datos (Supabase, UF): siempre por la red, nunca en caché. */
const CACHE = 'presupuestos-20261223-46';
const CORE = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png', './logo-ing.png', './xlsx.full.min.js', './lector-dxf.js', './perfiles-catalogo.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE))); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('presupuestos-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const same = u.origin === location.origin, fonts = /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (!same && !fonts) return;                       // API y servicios externos: directo a la red
  const BASE = new URL('./', self.registration.scope).pathname, EXCL = [];
  if (same && (!u.pathname.startsWith(BASE) || EXCL.some(x => u.pathname.startsWith(x)))) return;   // otra app del mismo sitio
  if (same && (u.pathname === BASE || u.pathname === BASE + 'index.html')) {
    e.respondWith(fetch(r, {cache: 'no-store'}).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', cp)); return res; })
      .catch(() => caches.match('./index.html')));
    return;
  }
  // código de la app (.js): también primero la red, para que el lector DXF nuevo llegue apenas se publica
  if (same && /\.js$/.test(u.pathname)) {
    e.respondWith(fetch(r, {cache: 'no-store'}).then(res => { if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); } return res; })
      .catch(() => caches.match(r, {ignoreSearch: true})));
    return;
  }
  e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => {
    if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); }
    return res; }).catch(() => hit)));
});
