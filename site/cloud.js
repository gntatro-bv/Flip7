// The scorebook's home online: a Supabase project of the scorekeeper's own.
// Everything goes through the f7_ functions in setup.sql. The scorekeeper's phone holds a random key that
// lets it read and save; a QR code holds a random code that lets a page look until 4 AM, and send in its own
// player's score if the scorekeeper has switched that on.
(function (root) {
"use strict";
const CFG = "flip7-cloud", CACHE = "flip7-cache";
const get = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const copy = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
const PUB = "sb_publishable_";

// What the phone knows: { owner } from the moment the script is first copied, plus { ref, key } once connected.
function config() {
  let c = get(CFG);
  if (!c?.owner) {
    const b = crypto.getRandomValues(new Uint8Array(32));
    c = { ...c, owner: btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") };
    set(CFG, c);
  }
  return c;
}
const load = () => { const c = get(CFG); return c?.ref && c.key && c.owner ? c : null; };

async function script() {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(config().owner));
  const hash = [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join("");
  const r = await fetch("setup.sql", { cache: "no-cache" });
  if (!r.ok) throw new Error("setup.sql " + r.status);
  return (await r.text()).replace("{{KEY_HASH}}", hash);
}

const claims = jwt => { try { return JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch { return {}; } };
// Finds the project and its public key in whatever was pasted: the address, the dashboard's address, a block of settings.
function parse(text) {
  const t = String(text || "");
  const jwts = t.match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g) || [];
  if (/sb_secret_/.test(t) || jwts.some(j => claims(j).role === "service_role")) return { secret: true };
  const old = jwts.find(j => claims(j).role === "anon");
  const key = t.match(/sb_publishable_[\w-]+/)?.[0] || old || null;
  const ref = (t.match(/([a-z0-9]{20})\.supabase\.co/) || t.match(/dashboard\/project\/([a-z0-9]{20})/) || t.match(/(?:^|\s)([a-z]{20})(?=\s|$)/))?.[1] || (old && claims(old).ref) || null;
  return { ref, key };
}

// Failures come back as { code }: "unavailable" is worth trying again, the rest aren't.
async function call(cfg, fn, args) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12000);
  let r, body;
  try {
    r = await fetch(`https://${cfg.ref}.supabase.co/rest/v1/rpc/${fn}`, { method: "POST", signal: stop.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, "content-type": "application/json" }, body: JSON.stringify(args) });
    body = await r.json();
  } catch { throw { code: "unavailable" }; } finally { clearTimeout(t); }
  if (r.status === 401 || r.status === 403) throw { code: "badkey" };
  if (r.status === 404 && /PGRST202/.test(body?.code)) throw { code: "nosetup" };
  if (!r.ok) throw { code: "unavailable" };
  return body;
}
const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { return null; } };

// Tries a project before it's kept. Resolves with what's in it.
const probe = cfg => call(cfg, "f7_sync", { p_key: cfg.owner, p_since: 0, p_tz: zone() });
const keep = cfg => { set(CFG, cfg); try { navigator.storage?.persist?.(); } catch { } };

/* ---------- the scorekeeper's side: the same shape as the db the app was first written for ---------- */
function db(cfg) {
  const old = get(CACHE);
  // Every saved thing is also kept here, so the scorebook opens with no signal, or while the project is asleep.
  const c = old?.ref === cfg.ref ? old : { ref: cfg.ref, rev: 0, docs: {}, synced: false };
  let fresh = false, lost = false, running = null, want = null, sent = null, sharing = false;
  let box = null, boxT, boxing = false, got = [];
  const subs = [];
  const fire = paths => { for (const s of subs) if (!paths || paths.some(p => p === s.path || p.startsWith(s.path + "/"))) s.run(); };
  const open = () => { if (!fresh) { fresh = true; fire(); } };
  const gone = () => { lost = true; subs.forEach(s => s.err?.({ code: "revoked" })); };
  const sync = () => (running ||= pull().finally(() => { running = null; }));
  async function pull() {
    if (lost) return;
    let r;
    // Couldn't get through: this phone does all the scoring, so its own copy is good to carry on with.
    try { r = await call(cfg, "f7_sync", { p_key: cfg.owner, p_since: c.rev, p_tz: zone() }); } catch { if (c.synced) open(); return; }
    if (!r.ok) return gone();
    if (r.rev < c.rev) {
      // The project went back in time, as after restoring an old backup. Put back whatever it's missing.
      const mine = c.docs; c.docs = {}; c.rev = 0;
      try { r = await call(cfg, "f7_sync", { p_key: cfg.owner, p_since: 0, p_tz: null }); } catch { c.docs = mine; return; }
      const has = Object.fromEntries((r.docs || []).map(d => [d.p, d.b]));
      for (const [p, b] of Object.entries(mine)) if (!(p in has) || (has[p] && (has[p].u || 0) < (b.u || 0))) { c.docs[p] = b; call(cfg, "f7_put", { p_key: cfg.owner, p_path: p, p_body: b, p_u: b.u || 0 }).catch(() => { }); }
      r.docs = (r.docs || []).filter(d => !(d.p in c.docs));
    }
    const hit = [];
    for (const { p, b } of r.docs || []) {
      if (JSON.stringify(c.docs[p]) === JSON.stringify(b ?? undefined)) continue;
      if (b) c.docs[p] = b; else delete c.docs[p];
      hit.push(p);
    }
    // Which setup script the project has run. The first one had no way to switch these things on and off.
    const ver = r.ver || 1, newer = c.ver !== ver;
    c.rev = r.rev; c.synced = true; c.ver = ver;
    set(CACHE, c);
    if (!fresh) open(); else if (newer) fire(); else if (hit.length) fire(hit);
    push(); checkBox();
  }
  async function write(path, body) {
    // Always later than the copy it replaces, so a phone clock that was set back can't make a save look old.
    const u = Math.max(+body?.u || Date.now(), (c.docs[path]?.u || 0) + 1), b = body && { ...copy(body), u };
    const r = await call(cfg, "f7_put", { p_key: cfg.owner, p_path: path, p_body: b, p_u: u });
    if (!r.ok) { if (r.why === "key") gone(); throw { code: r.why === "key" ? "revoked" : "invalid_argument" }; }
    if (r.newer) { setTimeout(sync); return; }
    if (b) c.docs[path] = b; else delete c.docs[path];
    if (r.rev === c.rev + 1) c.rev = r.rev;
    set(CACHE, c); fire([path]);
  }
  async function push() {
    const mark = want + c.ver;
    if (sharing || want == null || !c.ver || mark === sent || lost) return;
    sharing = true;
    const { shown, more, all, self } = JSON.parse(want);
    let ok = false;
    try { ok = (await call(cfg, "f7_share", c.ver > 1 ? { p_key: cfg.owner, p_shown: shown, p_more: more, p_all: all, p_self: self } : { p_key: cfg.owner, p_shown: all ? { ...shown, ...more } : shown })).ok; if (ok) sent = mark; } catch { }
    sharing = false;
    if (want + c.ver !== sent) setTimeout(push, ok ? 0 : 15000);
  }
  // Scores people send in themselves, while someone is waiting for them. The ones taken are cleared next time round,
  // by when they're saved on this phone.
  async function checkBox() {
    clearTimeout(boxT);
    if (!box || boxing || lost || document.hidden || !(c.ver > 1)) return;
    boxing = true;
    try { const r = await call(cfg, "f7_inbox", { p_key: cfg.owner, p_done: got }); if (r.ok) got = box ? box(r.rows) : []; } catch { }
    boxing = false;
    if (box) boxT = setTimeout(checkBox, got.length ? 400 : 3000);
  }
  const listen = (path, make) => ({
    onSnapshot(next, err) {
      const s = { path, err, run: () => next(make({ fromCache: !fresh })) };
      subs.push(s);
      if (lost) setTimeout(() => err?.({ code: "revoked" })); else if (c.synced) setTimeout(s.run);
      return () => { const i = subs.indexOf(s); if (i >= 0) subs.splice(i, 1); };
    }
  });
  const one = (p, metadata) => ({ id: p.slice(p.indexOf("/") + 1), exists: !!c.docs[p], data: () => copy(c.docs[p]), metadata });
  const wake = () => { if (!document.hidden) { sync(); checkBox(); } };
  setInterval(wake, 30000);
  addEventListener("online", wake); document.addEventListener("visibilitychange", wake);
  setTimeout(() => { if (c.synced) open(); }, 2500);
  sync();
  return {
    collection: col => listen(col, metadata => ({ metadata, docs: Object.keys(c.docs).filter(p => p.startsWith(col + "/")).map(p => one(p, metadata)) })),
    doc: path => ({ ...listen(path, metadata => one(path, metadata)), set: body => write(path, body), delete: () => write(path, null) }),
    share(view) { want = JSON.stringify(view); push(); },
    ver: () => c.ver,
    inbox(take) { const start = take && !box; box = take; if (start) checkBox(); else if (!take) clearTimeout(boxT); },
    async code(tv) { const r = await call(cfg, "f7_newcode", { p_key: cfg.owner, ...(tv && c.ver > 1 ? { p_tv: true } : {}) }); if (!r.ok) { gone(); throw { code: "revoked" }; } return r; },
    async stop() { const r = await call(cfg, "f7_stopcodes", { p_key: cfg.owner }); if (!r.ok) throw { code: "revoked" }; },
    docs: () => copy(c.docs)
  };
}

/* ---------- the link in a QR code, and the side of whoever scans it ---------- */
// #v.project.code.key: after the #, so it's never sent to whoever hosts the page.
const link = (cfg, code) => `${location.origin}${location.pathname}#v.${cfg.ref}.${code}.${cfg.key.startsWith(PUB) ? "~" + cfg.key.slice(PUB.length) : cfg.key}`;
function readLink(hash) {
  const m = /^#v\.([a-z0-9]{20})\.([0-9a-f]{20})\.(~?[\w.-]+)(?:\/(.*))?$/.exec(hash);
  return m && { ref: m[1], code: m[2], key: m[3][0] === "~" ? PUB + m[3].slice(1) : m[3], base: `#v.${m[1]}.${m[2]}.${m[3]}`, sub: m[4] || "" };
}
// next(shown) with each new copy; state("ok" | "off" | "old") as the connection comes and goes.
// Rests while nobody can see it, unless stay() says it's a TV: a tab being cast may be behind other windows.
// A TV also looks more often, so it turns soon after the scorekeeper switches it.
function watch(l, next, state, stay = () => false) {
  let have = -1, live = false, t, busy = false, over = false;
  async function look() {
    clearTimeout(t);
    if (busy || over) return;
    if (document.hidden && !stay()) return;
    busy = true;
    try {
      const r = await call(l, "f7_view", { p_code: l.code, p_have: have });
      if (!r.ok) { over = true; state("old"); }
      else { if (r.rev !== have) { have = r.rev; live = !!r.shown?.live; next(r.shown); } state("ok"); }
    } catch (e) { state(e.code === "badkey" || e.code === "nosetup" ? "old" : "off"); }
    busy = false;
    if (!over) t = setTimeout(look, stay() ? 2500 : live ? 4000 : 12000);
  }
  addEventListener("online", look); document.addEventListener("visibilitychange", look);
  look();
}
// The ordinary code a TV shows for people to scan, worked out from its own the same way setup.sql does it.
async function scanCode(code) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code + "scan"));
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 20);
}
// Someone who scanned: which player they are, and their score for the round being played.
const sit = (l, me, pid) => call(l, "f7_sit", { p_code: l.code, p_me: me, p_pid: pid });
const enter = (l, me, x) => call(l, "f7_enter", { p_code: l.code, p_me: me, p_pid: x.p, p_game: x.g, p_round: x.r, p_entry: x.e });
root.F7Cloud = { scanCode, sit, enter, config, load, script, parse, probe, keep, db, link, readLink, watch, dropCache: () => set(CACHE, null), cached: ref => { const c = get(CACHE); return c?.docs && (!ref || c.ref === ref) ? c.docs : null; } };
})(globalThis);
