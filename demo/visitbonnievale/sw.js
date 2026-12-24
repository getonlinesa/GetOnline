// Service worker for the "Add to home screen" app. It lives at the site root so it covers every page.
// Pages: network first, so visitors always get the latest listings and events; the last copy is kept for
// when there is no signal (a page never opened before shows a short offline note).
// Styles, scripts, fonts and pictures: served from the cache once fetched, refreshed in the background.
// Other sites (WhatsApp, Google Maps, map tiles) are never touched.
const CACHE = 'visit-town-v2';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.pathname.includes('/api/') || url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(async () => (await caches.match(req)) || new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><body style="font-family:system-ui,sans-serif;padding:2rem;line-height:1.5"><h1>No signal right now</h1><p>This page has not been saved on your phone yet. Pages you opened before still work. Try again when you are back in signal.</p></body>', { headers: { 'content-type': 'text/html; charset=utf-8' } })));
    return;
  }
  if (/\.(css|js|woff2|svg|webp|png|jpg|jpeg)$/.test(url.pathname)) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req);
      const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    }));
  }
});
