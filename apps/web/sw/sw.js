/*
 * Service worker of Partailor Online: keeps the whole app (code, 3D engine, BOSL2, fonts, icons) on the device, so
 * it starts at once and without a network. The build fills in VERSION and FILES (paths relative to this file).
 * Pages: network first, so a new version shows up when online; the cached page when offline.
 * Everything else: from the cache, else from the network. A new version installs in the background and takes
 * over on the next start, or when the page asks for it after the user chose "Reload" (src/system/swUpdate.ts).
 */
const VERSION = "__VERSION__";
const FILES = __FILES__;
const PREFIX = "partailor-online-";
const CACHE = PREFIX + VERSION;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(["./", ...FILES])));
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() => caches.open(CACHE).then((c) => c.match("./").then((r) => r || Response.error()))),
    );
    return;
  }
  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)),
    ),
  );
});
