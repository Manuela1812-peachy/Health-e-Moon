// Health fora do Muse: guarda o aplicativo para abrir sem
// internet. Os dados moram no IndexedDB e a ligação do sono
// No GitHub Pages, o sono chega pela caixinha do mesmo aparelho.
const VERSION = "health-daisy-github-20261224";
const FILES = [
  "./",
  "./assets/index-3wemnvhk.js",
  "./assets/index-0xxs1hw4.css",
  "./assets/daisy-dkdp2d49.png",
  "./assets/avatar-manuela-jpa52zgp.webp",
  "./index.html",
  "./vendor/pdfjs/pdf.worker.min.mjs",
  "./vendor/pdfjs/pdf.min.mjs",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./manifest.webmanifest"
];
self.addEventListener("install", (e) => e.waitUntil(
  caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()),
));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()),
));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (u.origin === location.origin) {
    e.respondWith(
      caches.match(e.request, { ignoreSearch: true })
        .then((r) => r || fetch(e.request)),
    );
  }
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then((lista)=>{
    for (const c of lista) { if ("focus" in c) return c.focus(); }
    return clients.openWindow("./");
  }));
});
