/* Lernzimmer — работа без интернета и автообновление */
const BUILD = "__BUILD__";
const CACHE = "lz-" + BUILD;
const FILES = ["./", "index.html", "manifest.webmanifest", "icon-192.png?v=book3", "icon-512.png?v=book3", "icon-maskable-512.png?v=book3"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(u => new Request(u, {cache: "reload"}))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith("lz-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (['/api/', '/.well-known/'].some(prefix => new URL(req.url).pathname.startsWith(prefix))) return;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c =>
    c.match(req, {ignoreSearch: true})
      .then(r => r || (req.mode === "navigate" ? c.match("index.html") : undefined))
      .then(r => r || fetch(req))));
});
