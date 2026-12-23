// Everything that can go wrong while saving.
const { serve, players, game, E, B, open, chromium } = require("./kit.cjs"), assert = require("assert"), path = require("path");
const base = () => ({ ...players(["Ann", "Ben"]), ...game("g", [], { ids: ["p0", "p1"], draft: { p0: E(10), p1: E(20) } }) });
const g = p => p.evaluate(() => window.__store["games/g"]);
const cases = {
  async "several edits while offline: only the newest goes, and all of it"(b, s) {
    const p = await open(b, s, { seed: base() }); await p.evaluate(() => window.__set({ fail: "unavailable" }));
    await p.click("[data-act=save]"); await p.click("[data-act=dealer]"); await p.click("[data-act=dealer]"); await p.click("[data-act=dealer]"); await p.waitForTimeout(200);
    assert.ok(await p.isVisible("#net [data-act=retry]"), "no 'not saved' strip");
    await p.evaluate(() => window.__set({ fail: null })); await p.click("[data-act=retry]"); await p.waitForTimeout(200);
    const x = await g(p); assert.equal(x.rounds.length, 1); assert.equal(x.d0, 1); assert.equal(await p.innerHTML("#net"), ""); assert.equal(await p.evaluate(() => localStorage.getItem("flip7-unsaved")), null);
  },
  async "an old unsent edit never replaces something saved later"(b, s) {
    const p = await open(b, s, { seed: base() }); await p.evaluate(() => window.__set({ fail: "unavailable" })); await p.click("[data-act=save]"); await p.waitForTimeout(100);
    await p.evaluate(() => { window.__set({ fail: null, dead: true }); const d = JSON.parse(JSON.stringify(window.__store["games/g"])); window.__remote("games/g", { ...d, target: 77, u: Date.now() + 5000 }); window.__set({ fail: "unavailable" }); });
    await p.evaluate(() => sessionStorage.setItem("__cfg", "{}")); await p.reload(); await p.waitForTimeout(600);
    assert.equal((await g(p)).target, 77); assert.match(await p.textContent("#main"), /Playing to 77/); assert.equal(await p.evaluate(() => localStorage.getItem("flip7-unsaved")), null);
  },
  async "a delete made offline goes through later"(b, s) {
    const p = await open(b, s, { hash: "#history", seed: { ...players(["Ann", "Ben"]), ...game("g", [[E(210), E(20)]], { status: "done", winners: ["p0"], ended: 1 }) } });
    await p.evaluate(() => window.__set({ fail: "unavailable" })); await p.click("summary"); await p.click("[data-act=del]"); await p.fill("#delw", "delete"); await p.click("#delf [type=submit]"); await p.waitForTimeout(100);
    assert.match(await p.textContent("#main"), /No games yet/); await p.evaluate(() => sessionStorage.setItem("__cfg", "{}")); await p.reload(); await p.waitForTimeout(700);
    assert.equal(await g(p), undefined); assert.match(await p.textContent("#main"), /No games yet/);
  },
  async "a deleted game can be put back"(b, s) {
    const p = await open(b, s, { hash: "#history", seed: { ...players(["Ann", "Ben"]), ...game("g", [[E(210), E(20)]], { status: "done", winners: ["p0"], ended: 1 }) } });
    await p.click("summary"); await p.click("[data-act=del]"); await p.fill("#delw", "delete"); await p.click("#delf [type=submit]"); await p.click("[data-act=undel]"); await p.waitForTimeout(150);
    assert.equal((await g(p)).rounds.length, 1); assert.match(await p.textContent("#main"), /Ann 210/);
  },
  async "slow saves: a stale copy arriving doesn't undo what's on screen"(b, s) {
    const p = await open(b, s, { lat: 600, seed: base() }); await p.click("[data-act=save]");
    await p.evaluate(() => window.__remote("players/p5", { name: "Eve", created: 5 })); await p.waitForTimeout(100);
    assert.match(await p.textContent("#main h2"), /Round 2/); await p.waitForTimeout(900); assert.equal((await g(p)).rounds.length, 1); assert.equal(await p.innerHTML("#net"), "", "strip shown for a save that was only slow");
  },
  async "a write that hangs shows the strip, not silence"(b, s) {
    const p = await open(b, s, { lat: 60000, seed: base() }); await p.click("[data-act=save]"); await p.waitForTimeout(5600); assert.match(await p.textContent("#net"), /Not saved yet/);
  },
  async "games scored while the scorebook was shut can be added, matched by name"(b, s) {
    const p = await open(b, s, { none: true });
    for (const n of ["ben", "Cal"]) { await p.fill("#newname", n); await p.press("#newname", "Enter"); }
    await p.click("[data-act=ver][data-v=base]"); await p.click("[data-act=start]");
    await p.click(".prow >> nth=0"); for (const i of [0, 1]) { await p.click(`.card[data-n="${5 + i}"]`); await p.click("[data-act=done]"); } await p.click("[data-act=save]"); await p.click("[data-act=end]"); await p.click("[data-act=endn]");
    await p.evaluate(() => { localStorage.setItem("__fakedb", JSON.stringify({ "players/p0": { name: "Ann", created: 1 }, "players/p1": { name: "Ben", created: 2 } })); sessionStorage.setItem("__cfg", JSON.stringify({ none: false })); });
    await p.reload(); await p.waitForTimeout(400); assert.match(await p.textContent("#net"), /1 game was scored/); await p.click("[data-act=strayadd]"); await p.waitForTimeout(200);
    const st = await p.evaluate(() => window.__store), gm = Object.entries(st).find(([k]) => k.startsWith("games/"))[1];
    assert.equal(gm.ids[0], "p1"); assert.equal(gm.rounds[0].p1.s, 5); assert.equal(Object.keys(st).filter(k => k.startsWith("players/")).length, 3); assert.equal(await p.evaluate(() => localStorage.getItem("flip7-scorebook-v1")), null);
  },
  async "nothing at all from the store: waits, instead of showing an empty scorebook"(b, s) {
    const c = await b.newContext(), p = await c.newPage(); await p.clock.install(); await require("./kit.cjs").wire(p, { dead: true, seed: base() }); await p.goto(s.url); await p.clock.runFor(11000);
    assert.match(await p.textContent("#main"), /Still trying/); assert.equal(await p.locator("[data-act=start]").count(), 0);
  },
  async "ending a game early and picking it back up keeps the half-scored round"(b, s) {
    const p = await open(b, s, { seed: { ...players(["Ann", "Ben"]), ...game("g", [[E(10), E(20)]], { draft: { p0: E(33) } }) } });
    await p.click("[data-act=end]"); await p.click("[data-act=endn]"); assert.match(await p.textContent(".result .win"), /Ben led/); await p.click("[data-act=resume]"); await p.waitForTimeout(100);
    const x = await g(p); assert.equal(x.status, "active"); assert.equal(x.draft.p0.s, 33); assert.equal(x.rounds.length, 1);
  },
  async "fixing an old game in History; one that would reopen is refused mid-game"(b, s) {
    const p = await open(b, s, { hash: "#history", seed: { ...players(["Ann", "Ben"]), ...game("old", [[E(210), E(20)]], { status: "done", winners: ["p0"], ended: 1, created: 1e12 }), ...game("g", [], { ids: ["p0", "p1"] }) } });
    const fix = async (who, v) => { await p.click(`[data-act=fix][data-p=${who}]`); if (await p.isVisible("[data-act=stype]")) await p.click("[data-act=stype]"); await p.click("[data-act=kclr]"); for (const d of String(v)) await p.click(`[data-act=key][data-k="${d}"]`); await p.click("[data-act=done]"); };
    await p.click("summary"); await fix("p1", 230); await p.waitForTimeout(80); assert.match(await p.innerHTML(".who"), /<strong>Ben 230/); assert.ok(await p.evaluate(() => document.querySelector("details").open));
    await fix("p1", 20); await p.waitForTimeout(80); await fix("p0", 50); await p.waitForTimeout(80);
    const o = await p.evaluate(() => window.__store["games/old"]); assert.equal(o.status, "done"); assert.equal(o.rounds[0].p0.s, 210);
  },
  async "closing the page mid-round brings the open sheet back"(b, s) {
    const c = await b.newContext({ viewport: { width: 390, height: 780 } }), p = await c.newPage(); await require("./kit.cjs").wire(p, { seed: { "settings/app": { mode: "type" }, ...players(["Ann", "Ben"]), ...game("g", [], { ids: ["p0", "p1"] }) } });
    await p.goto(s.url); await p.click(".prow >> nth=0"); await p.click('[data-act=key][data-k="4"]'); await p.reload(); await p.waitForSelector(".sheet"); assert.equal(await p.textContent(".score strong"), "4");
  },
};
(async () => { const s = await serve(process.env.APP || path.join(__dirname, "../site")), b = await chromium.launch(); let bad = 0;
  await Promise.all(Object.entries(cases).map(async ([n, f]) => { try { await f(b, s); console.log("ok  ", n); } catch (e) { bad++; console.log("BUG ", n, "\n     ", String(e.stack).split("\n").slice(0, 4).join("\n      ")); } }));
  console.log(bad ? bad + " failing" : "all pass"); await b.close(); s.close(); process.exit(bad ? 1 : 0); })();
