// Leaving the score sheet with the ×, a tap outside or Escape: what was put in is kept, and it's back to the main screen.
const { serve, players, game, E, B, open, chromium } = require("./kit.cjs"), assert = require("assert"), path = require("path");
const set = (mode, x = {}) => ({ "settings/app": { mode, target: 200, auto: true, track: { fz: true, sc: true, ...x } } });
const at = (p, k = "g") => p.evaluate(k => (JSON.parse(localStorage.getItem("__fakedb")) || { nothingSaved: true, ["games/" + k]: { nothingSaved: true } })["games/" + k], k), gone = p => p.waitForFunction(() => !document.querySelector(".sheet")), said = p => p.innerText("#toast"), key = (p, n) => p.click(`[data-act=key][data-k="${n}"]`);
const start = (b, s, mode, g = game("g", [[E(10), E(20)]]), hash = "") => open(b, s, { hash, seed: { ...set(mode), ...players(["Ann", "Ben"]), ...g } });
const cases = {
  async "a typed score is kept by the ×, a tap outside and Escape"(b, s) {
    for (const how of ["x", "scrim", "esc"]) { const p = await start(b, s, "type"); await p.click(".prow >> nth=0"); await key(p, 2); await key(p, 4); if (how === "x") await p.click(".sheet .x"); else if (how === "scrim") await p.mouse.click(180, 10); else await p.keyboard.press("Escape"); await gone(p); await p.waitForTimeout(80); assert.equal((await at(p)).draft.p0.s, 24, how); assert.match(await said(p), /Kept Ann's 24\./); assert.match(await p.innerText(".prow >> nth=0"), /24/); assert.equal((await at(p)).rounds.length, 1); await p.context().close(); }
  },
  async "tapped cards, a bust and a Flip 7 are kept too"(b, s) {
    const p = await start(b, s, "cards"); await p.click(".prow >> nth=0"); for (const n of [3, 9, 12]) await p.click(`.card[data-n="${n}"]`); await p.click(".sheet .x"); await gone(p); await p.waitForTimeout(80); assert.equal((await at(p)).draft.p0.s, 24); assert.deepEqual((await at(p)).draft.p0.c.n, [3, 9, 12]);
    await p.click(".prow >> nth=1"); await p.click("[data-act=sbust]"); await p.click(".sheet .x"); await gone(p); await p.waitForTimeout(80); assert.equal((await at(p)).draft.p1.b, true); assert.match(await said(p), /Kept Ben's bust/);
    await p.click(".prow >> nth=1"); await p.click("[data-act=sclear]"); for (const n of [0, 1, 2, 3, 4, 5, 6]) await p.click(`.card[data-n="${n}"]`); await p.click(".sheet .x"); await gone(p); await p.waitForTimeout(80); const e = (await at(p)).draft.p1; assert.deepEqual([e.s, e.f], [36, true]);
  },
  async "nothing put in: closes with no score, not a 0"(b, s) {
    const p = await start(b, s, "type"); await p.click(".prow >> nth=0"); await p.click(".sheet .x"); await gone(p); assert.equal((await said(p)).trim(), ""); await p.click(".prow >> nth=0"); await p.click("[data-act=xadd][data-k=sc]"); await p.click(".sheet .x"); await gone(p); await p.waitForTimeout(80); assert.ok((await at(p)).nothingSaved); assert.match(await said(p), /nothing was saved for Ann/);
  },
  async "after Done moves on to the next player, × just goes back"(b, s) {
    const p = await start(b, s, "type"); await p.click(".prow >> nth=0"); await key(p, 9); await p.click("[data-act=done]"); assert.match(await p.textContent("#sh-t"), /Ben/); await p.click(".sheet .x"); await gone(p); await p.waitForTimeout(80); const d = (await at(p)).draft; assert.equal(d.p0.s, 9); assert.equal(d.p1, undefined);
  },
  async "Undo takes it back, or puts back what was there"(b, s) {
    const p = await start(b, s, "type", game("g", [[E(10), E(20)]], { draft: { p1: E(33) } })); await p.click(".prow >> nth=0"); await key(p, 7); await p.click(".sheet .x"); await gone(p); await p.click("[data-act=unkeep]"); await p.waitForTimeout(80); assert.equal((await at(p)).draft.p0, undefined);
    await p.click(".prow >> nth=1"); await p.click("[data-act=kdel]"); await key(p, 5); await p.click(".sheet .x"); await gone(p); await p.waitForTimeout(80); assert.equal((await at(p)).draft.p1.s, 35); await p.click("[data-act=unkeep]"); await p.waitForTimeout(80); assert.equal((await at(p)).draft.p1.s, 33); assert.equal(await p.locator("#toast .toast").count(), 0);
    // Once the round is saved, Undo doesn't reach into the next one.
    await p.click(".prow >> nth=0"); await key(p, 8); await p.click(".sheet .x"); await gone(p); await p.click("[data-act=save]"); await p.click("[data-act=unkeep]"); await p.waitForTimeout(80); const x = await at(p); assert.equal(x.rounds.length, 2); assert.equal(x.rounds[1].p0.s, 8); assert.match(await said(p), /round has been saved/);
  },
  async "clearing a score and leaving keeps the old one"(b, s) {
    const p = await start(b, s, "type", game("g", [], { ids: ["p0", "p1"], draft: { p0: E(33) } })); await p.click(".prow >> nth=0"); await p.click("[data-act=kdel]"); await p.click("[data-act=kdel]"); await p.click(".sheet .x"); await gone(p); await p.waitForTimeout(80); assert.ok((await at(p)).nothingSaved); assert.match(await p.innerText(".prow >> nth=0"), /33/); assert.match(await said(p), /Ann's stays as it was/);
  },
  async "a second of the same card, left unanswered, isn't counted"(b, s) {
    const p = await start(b, s, "cards"); await p.click(".prow >> nth=0"); await p.click('.card[data-n="8"]'); await p.click('.card[data-n="8"]'); await p.waitForSelector(".dup"); await p.click(".sheet .x"); await gone(p); await p.waitForTimeout(80); assert.equal((await at(p)).draft.p0.s, 8); assert.match(await said(p), /Kept Ann's 8, without the second 8/);
  },
  async "fixing an old round: kept, undone, and refused when it would reopen a game mid-game"(b, s) {
    const done = game("old", [[E(150), E(20)], [E(60), E(30)]], { status: "done", winners: ["p0"], created: 5 });
    const p = await start(b, s, "type", { ...done }, "#history"); await p.click("summary >> nth=0"); const fix = () => p.click("[data-act=fix][data-p=p0][data-r='1']"); await fix(); await p.click("[data-act=kdel]"); await p.click(".sheet .x"); await gone(p); await p.waitForTimeout(80); assert.equal((await at(p, "old")).status, "active"); assert.match(await said(p), /Kept Ann's 6\..*open again/s); await p.click("[data-act=unkeep]"); await p.waitForTimeout(80); let x = await at(p, "old"); assert.equal(x.status, "done"); assert.equal(x.rounds[1].p0.s, 60); assert.deepEqual(x.winners, ["p0"]);
    const q = await start(b, s, "type", { ...done, ...game("g", [[E(1), E(2)]]) }, "#history"); await q.click("summary >> nth=0"); await q.click("[data-act=fix][data-p=p0][data-r='1']"); await q.click("[data-act=kdel]"); await q.click(".sheet .x"); await gone(q); await q.waitForTimeout(80); assert.ok((await at(q, "old")).nothingSaved); assert.match(await said(q), /nobody wins this game/); assert.equal(q.errs.length, 0, q.errs[0]);
  },
};
(async () => { const s = await serve(process.env.APP || path.join(__dirname, "../site")), b = await chromium.launch(); let bad = 0;
  await Promise.all(Object.entries(cases).map(async ([n, f]) => { try { await f(b, s); console.log("ok  ", n); } catch (e) { bad++; console.log("BUG ", n, "\n     ", String(e.stack).split("\n").slice(0, 6).join("\n      ")); } }));
  console.log(bad ? bad + " failing" : "all pass"); await b.close(); s.close(); process.exit(bad ? 1 : 0); })();
