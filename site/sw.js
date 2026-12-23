// Lets the scorekeeper open with no signal. Online, it always asks for the newest files first.
const SHELL = "flip7-shell";
const FILES = ["./", "app.js", "logic.js", "cloud.js", "qrcode.js", "setup.sql", "manifest.webmanifest", "icon-192.png", "icon-512.png", "fonts/fonts.css", "fonts/barlow-latin-400-normal.woff2", "fonts/barlow-latin-600-normal.woff2", "fonts/barlow-latin-700-normal.woff2", "fonts/barlow-condensed-latin-700-normal.woff2", "fonts/barlow-condensed-latin-800-normal.woff2", "fonts/lilita-one-latin-400-normal.woff2"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "no-cache" }))))); });
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return; // scores go straight to Supabase
  e.respondWith((async () => {
    const c = await caches.open(SHELL), saved = () => c.match(e.request.mode === "navigate" ? "./" : e.request, { ignoreSearch: true });
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 4000);
    try {
      const r = await fetch(e.request.mode === "navigate" ? new Request("./", { cache: "no-cache", signal: stop.signal }) : new Request(e.request, { cache: "no-cache", signal: stop.signal }));
      if (r.ok) { c.put(e.request.mode === "navigate" ? "./" : u.pathname, r.clone()); return r; }
      return (await saved()) || r;
    } catch { return (await saved()) || Response.error(); } finally { clearTimeout(t); }
  })());
});
