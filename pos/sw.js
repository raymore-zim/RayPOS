/* sw.js — cache-first app shell so the POS works offline. Bump CACHE on changes. */
const CACHE = 'pos-v15', ASSETS = [
  './', './?v=15', 'index.html', 'index.html?v=15',
  'styles.css', 'styles.css?v=15', 'db.js', 'db.js?v=15', 'app.js', 'app.js?v=15',
  'manifest.json', 'manifest.json?v=15', 'icon.svg', 'icon.svg?v=15',
  'icon-192.png', 'icon-192.png?v=15', 'icon-512.png', 'icon-512.png?v=15',
  'vendor/chart.umd.min.js', 'vendor/chart.umd.min.js?v=15'
];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(x => x != CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method != 'GET') return;
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match('index.html'))));
});
