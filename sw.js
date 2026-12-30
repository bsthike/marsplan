/* Marsplan Creator – service worker
   Houdt de tool zelf en de offline gezette kaarttegels beschikbaar zonder bereik.
   Kaarttegels worden alleen bewaard als je in de tool op "Offline zetten" drukt. */
const APP = 'mc-app-v1';
const TILES = 'mc-tiles';
const SHELL = [
  './',
  './index.html',
  './icon.png',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'
];
const STATIC_HOSTS = /^(cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|unpkg\.com|cdn\.jsdelivr\.net)$/;

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(APP)
      .then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== APP && k !== TILES).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // De tool zelf: eerst het netwerk (zodat je altijd de nieuwste versie krijgt), zonder bereik de bewaarde kopie.
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      const c = await caches.open(APP);
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 6000);
        const r = await fetch(req, { signal: ctl.signal });
        clearTimeout(t);
        if (r.ok) c.put(req.mode === 'navigate' ? './index.html' : req, r.clone());
        return r;
      } catch (err) {
        return (await c.match(req, { ignoreSearch: true }))
          || (req.mode === 'navigate' ? await c.match('./index.html') : undefined)
          || Response.error();
      }
    })());
    return;
  }

  // Bibliotheken en lettertypes: uit de bewaarde kopie, anders ophalen en bewaren.
  if (STATIC_HOSTS.test(url.hostname)) {
    e.respondWith((async () => {
      const c = await caches.open(APP);
      const hit = await c.match(req);
      if (hit) return hit;
      try {
        const r = await fetch(req);
        if (r.ok || r.type === 'opaque') c.put(req, r.clone());
        return r;
      } catch (err) {
        return Response.error();
      }
    })());
    return;
  }

  // Kaarttegels en hoogtemodel: offline gezette tegel als die er is, anders gewoon het netwerk.
  e.respondWith((async () => {
    const hit = await caches.match(req.url, { cacheName: TILES });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch (err) {
      return Response.error();
    }
  })());
});
