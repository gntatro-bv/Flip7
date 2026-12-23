// Shared helpers: a small static server and a stand-in for the online scorebook that survives a reload,
// can be slow, offline or failing, and can be written to "from another device".
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".sql": "application/sql" };
const serve = dir => new Promise(res => {
  const s = http.createServer((q, r) => {
    const f = path.join(dir, decodeURIComponent(q.url.split("?")[0]).replace(/^\/$/, "/index.html"));
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "text/plain" }); r.end(b); });
  }).listen(0, "127.0.0.1", () => res({ url: `http://127.0.0.1:${s.address().port}/index.html`, close: () => s.close() }));
});
const fakeDb = (o = {}) => `(() => {
  const KEY = "__fakedb", ls = [];
  const cfg = window.__cfg = Object.assign({ lat: 5, fail: null, dead: false }, ${JSON.stringify(o)}, JSON.parse(sessionStorage.getItem("__cfg") || "{}"));
  const store = JSON.parse(localStorage.getItem(KEY) || ${JSON.stringify(JSON.stringify(o.seed || {}))});
  const keep = () => localStorage.setItem(KEY, JSON.stringify(store));
  const snap = (id, d) => ({ id, exists: !!d, data: () => d && Object.freeze(JSON.parse(JSON.stringify(d))), metadata: { fromCache: false, hasPendingWrites: false } });
  const fire = () => { if (!cfg.dead) ls.forEach(l => l()); };
  const act = fn => new Promise((ok, no) => setTimeout(() => { if (cfg.fail) return no({ code: cfg.fail, message: cfg.fail }); fn(); keep(); window.__writes++; fire(); ok(); }, cfg.lat));
  window.__writes = 0; window.__store = store;
  window.__set = p => { Object.assign(cfg, p); sessionStorage.setItem("__cfg", JSON.stringify(p)); };
  window.__remote = (p, d) => { if (d) store[p] = d; else delete store[p]; keep(); fire(); };
  const db = {
    collection: col => ({ onSnapshot(cb) { const f = () => cb({ docs: Object.keys(store).filter(k => k.startsWith(col + "/")).map(k => snap(k.split("/")[1], store[k])), metadata: { fromCache: false } }); ls.push(f); setTimeout(() => !cfg.dead && f(), 20); return () => {}; } }),
    doc: p => ({
      onSnapshot(cb) { const f = () => cb(snap(p.split("/")[1], store[p])); ls.push(f); setTimeout(() => !cfg.dead && f(), 20); return () => {}; },
      set(d) { const c = JSON.parse(JSON.stringify(d)); return act(() => { store[p] = c; }); },
      delete() { return act(() => { delete store[p]; }); }
    })
  };
  window.__db = cfg.none ? null : db;
})();`;
// Players and games ready to seed. P = names; ids are p0, p1, ...
const players = names => Object.fromEntries(names.map((n, i) => ["players/p" + i, { name: n, hidden: false, created: 1000 + i }]));
const E = (s, o = {}) => ({ s, b: false, f: false, ...o }), B = (o = {}) => ({ s: 0, b: true, f: false, ...o });
const game = (id, rounds, o = {}) => ({ ["games/" + id]: { id, created: Date.now() - 3600e3, ended: null, target: 200, ids: rounds[0]?.map((_, i) => "p" + i) || ["p0", "p1"], rounds: rounds.map(r => Object.fromEntries(r.map((e, i) => ["p" + i, e]))), draft: {}, status: "active", winners: [], ...o } });
async function wire(p, o) {
  await p.addInitScript(fakeDb(o));
  // The connection is swapped for the stand-in; everything else is the real page.
  await p.route("**/cloud.js", r => r.fulfill({ contentType: "text/javascript", body: require("fs").readFileSync(path.join(__dirname, "../site/cloud.js"), "utf8") + `\nif (window.__db) { F7Cloud.load = () => ({ ref: "abcdefghijabcdefghij", key: "k", owner: "o" }); F7Cloud.db = () => ({ ...window.__db, share() { }, code: async () => ({ code: "0".repeat(20), until: Date.now() + 1e6 }), stop: async () => { } }); }` }));
}
async function open(browser, srv, o = {}, ctx = {}) {
  // Most cases tap each player themselves, so Done goes back to the list unless a case says otherwise.
  if (o?.seed) o = { ...o, seed: { ...o.seed, "settings/app": { auto: false, ...o.seed["settings/app"] } } };
  const c = await browser.newContext({ viewport: { width: 390, height: 780 }, ...ctx });
  const p = await c.newPage();
  p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/fonts\.(googleapis|gstatic)/, r => r.abort());
  if (o !== null) await wire(p, o);
  await p.goto(srv.url + (o?.hash || ""));
  await p.waitForFunction(() => !document.querySelector(".wait"), null, { timeout: 15000 });
  return p;
}
module.exports = { serve, fakeDb, players, game, E, B, open, wire, chromium };
