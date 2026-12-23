// Every screen in light and dark at phone width: accessibility rules, sideways scroll, small text, small targets.
const { serve, players, game, E, B, open, chromium } = require("./kit.cjs"), path = require("path"), fs = require("fs");
const axe = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const out = process.env.SHOTS; // a folder to keep the pictures in, if you want them
// a scorebook of made-up games
const seed = {}, NAMES = ["Ann", "Ben", "Cal", "Dee", "Eli", "Bartholomew Longname IV"]; let r7 = 7; const rnd = n => (r7 = (r7 * 48271) % 2147483647) % n;
const ids = NAMES.map((name, i) => { seed["players/p" + i] = { name, created: i }; return "p" + i; });
const made = (id, created, who, x = {}) => { const t = Object.fromEntries(who.map(i => [i, 0])), rounds = []; while (Math.max(...Object.values(t)) < 200) { const r = {}; for (const i of who) { const k = rnd(10); r[i] = k < 3 ? B() : k === 3 ? E(28 + rnd(20), { f: true }) : E(8 + rnd(38)); t[i] += r[i].b ? 0 : r[i].s + (r[i].f ? 15 : 0); } rounds.push(r); } const top = Math.max(...Object.values(t)); seed["games/" + id] = { id, created, ended: created + 1, target: 200, ids: who, rounds, draft: {}, status: "done", winners: who.filter(i => t[i] === top), ...x }; };
for (let i = 0; i < 14; i++) made("old" + i, Date.now() - (i + 2) * 864e5, ids.slice(0, 3 + (i % 4)), i % 5 === 4 ? { v: true } : i % 7 === 6 ? { v: true, br: true } : {});
made("t1", Date.now() - 3e5, ids); made("t2", Date.now() - 2e5, ids.slice(0, 4));
const done = Object.fromEntries(Object.entries(seed).filter(([k, v]) => v.status !== "active"));
const live = { "games/live": { id: "live", created: Date.now(), target: 200, ids: ids.slice(0, 5), rounds: [0, 1, 2].map(k => Object.fromEntries(ids.slice(0, 5).map((id, i) => [id, i === k ? B() : E(20 + 9 * i + k, i === 4 && k === 0 ? { f: true } : {})]))), draft: { [ids[0]]: E(42), [ids[1]]: B() }, status: "active", winners: [] } };
const typed = m => ({ "settings/app": { ...(seed["settings/app"] || {}), mode: m, target: 200, track: { fz: true, f3: true, sc: true } } });
const WATCH = "#v.abcdefghijabcdefghij." + "a1".repeat(10) + ".~test";
const S = {
  new: [{ ...done }, "", async p => { for (const i of [0, 1, 2]) await p.click(`.chip >> nth=${i}`); }],
  game: [{ ...done, ...live, ...typed("type") }, ""],
  typed: [{ ...done, ...live, ...typed("type") }, "", async p => { await p.click(".prow >> nth=2"); await p.click('[data-act=key][data-k="4"]'); await p.click("[data-act=sf7]"); }],
  cards: [{ ...done, ...live, ...typed("cards") }, "", async p => { await p.click(".prow >> nth=2"); for (const n of [3, 9, 12]) await p.click(`.card[data-n="${n}"]`); await p.click("[data-act=x2]"); }],
  blank: [{ ...done, ...live, ...typed("type") }, "", async p => { await p.click(".prow >> nth=2"); await p.click("[data-act=done]"); }],
  stats: [{ ...done }, "#stats", async p => { await p.click("[data-act=sver][data-v=base]"); }],
  all: [{ ...done }, "#stats", async p => { await p.click("[data-act=sver][data-v=all]"); }],
  report: [{ ...done }, "#stats", async p => { await p.click("[data-act=report]"); }],
  history: [{ ...done }, "#history", async p => { await p.click("summary >> nth=0"); }],
  setup: [{ ...done }, "#setup"],
  player: [{ ...done }, "#stats", async p => { await p.click("[data-act=sver][data-v=base]"); await p.click("#rankl a >> nth=0"); await p.waitForSelector(".pname2"); }],
  playerall: [{ ...done }, "#stats", async p => { await p.click("[data-act=sver][data-v=all]"); await p.click("#rankl a >> nth=1"); await p.waitForSelector(".pname2"); }],
  qr: [{ ...done }, "", async p => { await p.click("#qrb"); await p.waitForSelector(".qrs"); }],
  watch: [{ ...done, ...live }, WATCH], watchend: [{ ...done }, WATCH], watchempty: [{}, WATCH], watchold: [null, WATCH],
  watchstats: [{ ...done, ...live }, WATCH + "/stats", async p => { await p.click("[data-act=sver][data-v=base]"); }],
  watchplayer: [{ ...done, ...live }, WATCH + "/player-p0"], watchopen: [{ ...done, ...live }, WATCH, async p => { for (const x of await p.locator("summary").all()) await x.click(); }],
  tv: [{ ...done, ...live }, WATCH + "/tv"], tvover: [{ ...done }, WATCH + "/tv"], tvall: [{ ...done, ...live }, WATCH + "/tv-all"], tvbase: [{ ...done }, WATCH + "/tv-all", async p => { await p.click("[data-act=sver][data-v=base]"); }], tvempty: [{}, WATCH + "/tv"], tvold: [null, WATCH + "/tv"],
  qrself: [{ ...done, "settings/app": { self: true, seeAll: false } }, "", async p => { await p.click("#qrb"); await p.waitForSelector(".qrs"); }], setupself: [{ ...done, "settings/app": { self: true } }, "#setup"],
  mytv: [{ ...done, ...live, ...typed("cards") }, "#tv", async p => { await p.waitForSelector(".tvqr"); }, [914, 410]], mytvall: [{ ...done, ...live }, "#tv-all", null, [914, 410]], mytvover: [{ ...done }, "#tv", null, [914, 410]],
  mytvscore: [{ ...done, ...live, ...typed("cards") }, "#tv", async p => { await p.click(".lrow .tvn >> nth=0"); await p.waitForSelector(".sheet"); }, [914, 410]], mytvtype: [{ ...done, ...live, ...typed("type") }, "#tv", async p => { await p.click(".lrow .tvn >> nth=0"); await p.waitForSelector(".sheet"); }, [844, 390]],
  pick: [{ ...done, ...live, "settings/app": { self: true } }, WATCH], pickno: [{ ...done, ...live, "settings/app": { self: true } }, WATCH, async p => { await p.click("[data-act=watching]"); }],
  mine: [{ ...done, ...live, "settings/app": { self: true } }, WATCH, async p => { await p.click(".whoami .chip >> nth=2"); await p.waitForSelector(".mebar"); }], minescored: [{ ...done, ...live, "settings/app": { self: true } }, WATCH, async p => { await p.click(".whoami .chip >> nth=0"); await p.waitForSelector(".mebar"); }],
  minesheet: [{ ...done, ...live, "settings/app": { self: true } }, WATCH, async p => { await p.click(".whoami .chip >> nth=2"); await p.click("[data-act=mine]"); await p.click('.card[data-n="7"]'); }], minesent: [{ ...done, ...live, "settings/app": { self: true } }, WATCH, async p => { await p.click(".whoami .chip >> nth=2"); await p.click("[data-act=mine]"); await p.click('.card[data-n="7"]'); await p.click("[data-act=done]"); await p.waitForTimeout(100); }],
  del: [{ ...done }, "#history", async p => { await p.click("summary >> nth=0"); await p.click("[data-act=del] >> nth=0"); await p.type("#delw", "del"); }], delok: [{ ...done }, "#history", async p => { await p.click("summary >> nth=0"); await p.click("[data-act=del] >> nth=0"); await p.type("#delw", "delete"); }],
  tvrow: [{ ...done, ...live, "settings/app": { tvUntil: Date.now() + 36e5, screen: { v: "tv-all", n: 1 } } }, ""], tvrownew: [{ ...done, "settings/app": { tvUntil: Date.now() + 36e5 } }, ""], qrtvrow: [{ ...done, "settings/app": { tvUntil: Date.now() + 36e5 } }, "", async p => { await p.click("#qrb"); await p.waitForSelector("#qr .tvrow"); await p.locator("#qr .tvrow").scrollIntoViewIfNeeded(); }],
  qrtv: [{ ...done }, "", async p => { await p.evaluate(() => { Object.defineProperty(navigator, "share", { value: undefined }); navigator.clipboard.writeText = () => Promise.reject(new Error("no")); }); await p.click("#qrb"); await p.click("[data-act=qrsend][data-v='/tv']"); await p.waitForSelector("#qr textarea"); }],
  close: [{ ...done, ...typed("type"), "games/live": { ...live["games/live"], target: 90, draft: { [ids[0]]: E(12) } } }, ""],
};
// What a watcher is sent is worked out by the scorekeeper's own page, then served to the watcher's.
async function watcher(b, s, sd, hash, colorScheme) {
  let v = null;
  if (sd) { const k = await open(b, s, { seed: sd }); await k.waitForSelector("#main h2"); v = { ...await k.evaluate(() => shown()), self: !!sd["settings/app"]?.self, tv: hash.includes("/tv") }; await k.context().close(); }
  const c = await b.newContext({ viewport: hash.includes("/tv") ? { width: 1280, height: 720 } : { width: 360, height: 700 }, colorScheme, reducedMotion: "reduce" }), p = await c.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await c.route("https://*.supabase.co/**", r => r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, contentType: "application/json", body: JSON.stringify(sd ? { ok: true, rev: 1, n: 1, shown: v } : { ok: false }) }));
  await p.goto(s.url + hash); await p.waitForSelector(".board, .quiet, #rankl, .pname2, .tvs"); return p;
}
(async () => { const s = await serve(process.env.APP || path.join(__dirname, "../site")), b = await chromium.launch(); const seen = {}; let n = 0;
  const jobs = Object.entries(S).flatMap(([k, v]) => ["light", "dark"].map(t => [k, v, t]));
  await Promise.all([0, 1, 2, 3].map(async w => { for (let i = w; i < jobs.length; i += 4) { const [k, [sd, hash, act, wh = [360, 700]], theme] = jobs[i];
    const guest = hash.startsWith("#v."), p = await (guest ? watcher(b, s, sd, hash, theme) : open(b, s, { seed: sd, hash }, { viewport: { width: wh[0], height: wh[1] }, colorScheme: theme })); if (act) await act(p); await p.waitForTimeout(150);
    await p.evaluate(axe); const r = await p.evaluate(() => axe.run(document, { resultTypes: ["violations"] }));
    for (const v of r.violations) for (const x of v.nodes) { const key = v.id + " | " + x.target.join(" ").replace(/\d+/g, "N").slice(0, 80); (seen[key] ||= { s: new Set(), m: x.any[0]?.message || v.help }).s.add(k + "/" + theme); n++; }
    const small = await p.evaluate(() => { const o = []; for (const e of document.querySelectorAll("button,a,select,input,summary")) { if (!e.offsetParent || e.closest("[inert]") || e.matches(".rank .plink, .lrow .plink, .pod .plink, .tvs button, .tvs a")) continue; const q = e.getBoundingClientRect(); if (q.height < 43.5 || q.width < 40) o.push((e.dataset.act || e.tagName) + ` ${Math.round(q.width)}x${Math.round(q.height)}`); } return { o: [...new Set(o)], w: document.documentElement.scrollWidth, v: innerWidth }; });
    if (small.o.length || small.w > small.v) (seen["size | " + small.o.slice(0, 5).join(", ") + (small.w > small.v ? " WIDE " + small.w : "")] ||= { s: new Set(), m: "" }).s.add(k);
    if (p.errs.length) console.log("ERR", k, p.errs[0]);
    if (out) await p.screenshot({ path: out + `/${k}-${theme}.png`, fullPage: !["typed", "cards", "blank", "minesheet"].includes(k) }); await p.context().close(); } }));
  for (const [k, v] of Object.entries(seen)) console.log(k, "—", v.m.replace(/\s+/g, " ").slice(0, 150), "—", [...v.s].join(","));
  console.log(n, "accessibility findings"); await b.close(); s.close(); process.exit(n || Object.keys(seen).length ? 1 : 0); })();
