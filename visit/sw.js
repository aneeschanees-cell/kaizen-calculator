// Kaizen Site Visit service worker: precache the app so it opens with no signal on site.
const VERSION = 'kv-v1.0.1';
const ASSETS = [
  './', 'index.html', 'manifest.webmanifest', '../survey/css/survey.css', 'css/visit.css',
  'js/app.js', 'js/db.js', 'js/model.js', 'js/image.js', 'js/pad.js', 'js/pdf.js',
  '../vendor/jspdf.umd.min.js', '../vendor/jspdf.plugin.autotable.min.js',
  '../fonts/Montserrat-Bold.woff2', '../fonts/Montserrat-SemiBold.woff2', '../fonts/Nunito-Regular.woff2', '../fonts/Nunito-SemiBold.woff2', '../fonts/Nunito-Bold.woff2',
  '../fonts/Montserrat-Bold.ttf', '../fonts/Nunito-Regular.ttf', '../fonts/Nunito-Bold.ttf',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'img/kaizen-lockup.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('kv-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => hit || (req.mode === 'navigate' ? caches.match('index.html') : undefined));
      return hit || net;
    })
  );
});
