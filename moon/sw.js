// Service worker do modo independente: guarda o app para funcionar sem internet.
// (Dentro do Claude não é usado.) Ao publicar uma nova versão, aumente VERSION.
const VERSION = 'mlm-site-github-20261224';
const FILES = [
  './', 'index.html', 'nuvem.js', 'manifest.webmanifest', 'css/app.css', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/sky.js', 'js/voicelab.js', 'js/views/myvoices.js', 'js/background.js', 'js/content.js', 'js/views/voices.js', 'js/views/chapters.js', 'js/volumes.js', 'js/ui.js', 'js/platform.js', 'js/store.js', 'js/audio.js', 'js/narrator.js', 'js/ai.js', 'js/importers.js', 'js/art.js',
  'js/health-bridge.js', 'js/health-bridge-core.js',
  'js/views/home.js', 'js/views/flows.js', 'js/views/companion.js', 'js/views/constellation.js', 'js/views/library.js',
  'js/views/sounds.js', 'js/views/diary.js', 'js/views/settings.js', 'js/views/parts.js', 'js/views/covers.js', 'js/views/sleep.js', 'js/views/tour.js',
  'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs',
];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
  } else if (u.hostname.endsWith('fonts.googleapis.com') || u.hostname.endsWith('fonts.gstatic.com')) {
    e.respondWith(caches.open(VERSION).then(c => c.match(e.request).then(r => r || fetch(e.request).then(res => { c.put(e.request, res.clone()); return res; }).catch(() => new Response('', { status: 504 })))));
  }
});
