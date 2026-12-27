/* Waypoint service worker — app-shell precache only (no runtime data caching). */
const CACHE = "waypoint-v0.1.0";
const ASSETS = ["./", "./index.html", "./app.js", "./author.js", "./live.js", "./domain.js", "./store.js", "./starter.js", "./theme.css", "./manifest.webmanifest"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    for (const a of ASSETS) { try { await c.add(new Request(a, { cache: "reload" })); } catch (err) {} }
    self.skipWaiting();
  }));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.endsWith("proj") || url.search.includes("proj=")) return; // never cache projector pairings
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(async () => {
      const cached = await caches.match(e.request, { ignoreSearch: true });
      if (cached) return cached;
      if (e.request.mode === "navigate") return caches.match("./index.html");
      return new Response("Offline — asset not cached. Reload online once to complete precache.", { status: 504, headers: { "Content-Type": "text/plain" } });
    })
  );
});
