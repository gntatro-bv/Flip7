// One probe per bug found in review. Each must pass.
const { serve, players, game, E, B, open, chromium } = require("./kit.cjs");
const assert = require("assert"), path = require("path");
const probes = {
  async "undo keeps scores already entered for the next round"(b, s) {
    const p = await open(b, s, { seed: { ...players(["Ann", "Ben"]), ...game("g", [[E(10), E(20)]], { draft: { p0: E(33) } }) } });
    await p.click("[data-act=undo]"); await p.waitForTimeout(100);
    const g = await p.evaluate(() => window.__store["games/g"]);
    assert.ok(g.rounds.length === 1 && g.draft.p0?.s === 33, "Ann's 33 for round 2 was thrown away without asking");
  },
  async "a double tap on Undo takes back one round, not two"(b, s) {
    const p = await open(b, s, { seed: { ...players(["Ann", "Ben"]), ...game("g", [[E(10), E(20)], [E(11), E(21)], [E(12), E(22)]]) } });
    await p.dblclick("[data-act=undo]"); await p.waitForTimeout(100);
    assert.equal(await p.evaluate(() => window.__store["games/g"].rounds.length), 2);
  },
  async "fixing a score in a game ended early updates who led"(b, s) {
    const p = await open(b, s, { seed: { ...players(["Ann", "Ben"]), ...game("g", [[E(50), E(20)]], { status: "ended", winners: ["p0"], ended: 5 }) } });
    await p.click("details summary"); await p.click("[data-act=fix][data-p=p1]");
    if (await p.isVisible("[data-act=stype]")) await p.click("[data-act=stype]");
    await p.click("[data-act=kclr]"); for (const k of "90") await p.click(`[data-act=key][data-k="${k}"]`);
    await p.click("[data-act=done]");
    assert.match(await p.textContent(".result .win"), /Ben/, "still says Ann led");
  },
  async "the rounds list stays open after fixing a score in it"(b, s) {
    const p = await open(b, s, { seed: { ...players(["Ann", "Ben"]), ...game("g", [[E(50), E(210)]], { status: "done", winners: ["p1"], ended: 5 }) } });
    await p.click("details summary"); await p.click("[data-act=fix][data-p=p0]");
    if (await p.isVisible("[data-act=stype]")) await p.click("[data-act=stype]");
    await p.click("[data-act=done]"); await p.waitForTimeout(100);
    assert.ok(await p.evaluate(() => document.querySelector("details").open));
  },
  async "an open game in History stays open when data refreshes"(b, s) {
    const p = await open(b, s, { hash: "#history", seed: { ...players(["Ann", "Ben"]), ...game("g", [[E(50), E(210)]], { status: "done", winners: ["p1"], ended: 5 }) } });
    await p.click("details summary"); await p.evaluate(() => window.__remote("players/p9", { name: "Zed", created: 9 })); await p.waitForTimeout(100);
    assert.ok(await p.evaluate(() => document.querySelector("details").open));
  },
  async "a save that fails is tried again by itself"(b, s) {
    const p = await open(b, s, { seed: { ...players(["Ann", "Ben"]), ...game("g", [], { ids: ["p0", "p1"], draft: { p0: E(10), p1: E(20) } }) } });
    await p.evaluate(() => window.__set({ fail: "unavailable" })); await p.click("[data-act=save]"); await p.waitForTimeout(300);
    await p.evaluate(() => { window.__set({ fail: null }); window.dispatchEvent(new Event("online")); }); await p.waitForTimeout(6000);
    assert.equal(await p.evaluate(() => window.__store["games/g"].rounds.length), 1, "the round never reached the saved copy");
  },
  async "a round saved with no connection survives closing the page"(b, s) {
    const p = await open(b, s, { seed: { ...players(["Ann", "Ben"]), ...game("g", [], { ids: ["p0", "p1"], draft: { p0: E(10), p1: E(20) } }) } });
    await p.evaluate(() => window.__set({ fail: "unavailable" })); await p.click("[data-act=save]"); await p.waitForTimeout(300);
    await p.evaluate(() => window.__set({ fail: null })); await p.reload(); await p.waitForTimeout(2500);
    assert.match(await p.textContent("#main h2"), /Round 2/, "the round is gone after reopening");
    assert.equal(await p.evaluate(() => window.__store["games/g"].rounds.length), 1);
  },
  async "says so on the game screen when saved games can't be opened"(b, s) {
    const p = await open(b, s, { none: true });
    assert.match(await p.innerText("body"), /only (on|in) this|can't reach|this phone|this browser/i, "looks like an empty scorebook with no warning");
  },
  async "tapping + on a small screen doesn't jump the sheet to the top"(b, s) {
    const p = await open(b, s, { seed: { "settings/app": { mode: "cards", target: 200, track: { fz: true, sc: true, f3: true } }, ...players(["Ann", "Ben"]), ...game("g", [], { ids: ["p0", "p1"] }) } }, { viewport: { width: 390, height: 560 } });
    await p.click(".prow >> nth=0"); await p.evaluate(() => { const e = document.querySelector(".sheet"); e.scrollTop = 9999; });
    const a = await p.evaluate(() => document.querySelector(".sheet").scrollTop); assert.ok(a > 0, "sheet should scroll here");
    await p.evaluate(() => document.querySelector("[data-act=xadd][data-k=f3]").click());
    assert.equal(await p.evaluate(() => document.querySelector(".sheet").scrollTop), a);
  },
  async "a hidden player isn't quietly added to the next game"(b, s) {
    const p = await open(b, s, { seed: players(["Ann", "Ben", "Cal"]) });
    for (const i of [0, 1, 2]) await p.click(`.chip >> nth=${i}`);
    await p.click("nav a[data-tab=setup]"); await p.click("[data-act=hide][data-p=p2]"); await p.click("nav a[data-tab=game]");
    await p.click("[data-act=ver][data-v=base]");
    assert.match(await p.textContent("[data-act=start]"), /2 players/);
  },
  async "renaming someone to a name already in use is refused"(b, s) {
    const p = await open(b, s, { hash: "#setup", seed: players(["Ann", "Ben"]) });
    await p.fill("#pn-p1", "ann"); await p.press("#pn-p1", "Tab"); await p.waitForTimeout(100);
    assert.equal(await p.evaluate(() => window.__store["players/p1"].name), "Ben");
  },
  async "a one-off target goes back to the usual one for the next game"(b, s) {
    const p = await open(b, s, { seed: players(["Ann", "Ben"]) });
    await p.fill("#target", "50"); for (const i of [0, 1]) await p.click(`.chip >> nth=${i}`);
    await p.click("[data-act=ver][data-v=base]"); await p.click("[data-act=start]");
    await p.click("[data-act=end]"); await p.click("[data-act=endn]");
    assert.equal(await p.inputValue("#target"), "200");
  },
  async "nobody holds Busts most often until someone busts"(b, s) {
    const g = i => game("g" + i, [[E(50), E(210)]], { status: "done", winners: ["p1"], ended: 5, created: 1e12 + i });
    const p = await open(b, s, { hash: "#stats", seed: { ...players(["Ann", "Ben"]), ...g(1), ...g(2), ...g(3) } });
    await p.click("[data-act=sver][data-v=base]");
    assert.doesNotMatch(await p.locator(".rec", { hasText: "Busts most often" }).textContent(), /0%/);
  },
  async "Done with nothing entered asks before saving a 0"(b, s) {
    const p = await open(b, s, { seed: { "settings/app": { mode: "type", target: 200 }, ...players(["Ann", "Ben"]), ...game("g", [], { ids: ["p0", "p1"] }) } });
    await p.click(".prow >> nth=0"); await p.click("[data-act=done]"); await p.waitForTimeout(80);
    assert.ok(!(await p.evaluate(() => window.__store["games/g"].draft.p0)), "a blank score went in as a 0, not a bust");
  },
  async "Done can't skip the second-card question"(b, s) {
    const p = await open(b, s, { seed: { ...players(["Ann", "Ben"]), ...game("g", [], { ids: ["p0", "p1"] }) } });
    await p.click(".prow >> nth=0"); await p.click('.card[data-n="5"]'); await p.click('.card[data-n="5"]');
    await p.click("[data-act=done]", { force: true, timeout: 1500 }).catch(() => {}); await p.waitForTimeout(80);
    assert.ok(!(await p.evaluate(() => window.__store["games/g"].draft.p0)), "saved as 5 points while the bust question was open");
  },
  async "going back closes the score sheet"(b, s) {
    const p = await open(b, s, { hash: "#stats", seed: { ...players(["Ann", "Ben"]), ...game("g", [], { ids: ["p0", "p1"] }) } });
    await p.click("nav a[data-tab=game]"); await p.click(".prow >> nth=0"); await p.goBack(); await p.waitForTimeout(100);
    assert.equal(await p.locator(".sheet").count(), 0, "the sheet is left covering another tab");
  },
  async "a click right after renaming a player isn't lost"(b, s) {
    const p = await open(b, s, { hash: "#setup", seed: players(["Ann", "Ben"]) });
    await p.fill("#pn-p0", "Annie");
    await p.locator("[data-act=hide][data-p=p1]").scrollIntoViewIfNeeded(); const box = await p.locator("[data-act=hide][data-p=p1]").boundingBox();
    await p.mouse.move(box.x + 20, box.y + 20); await p.mouse.down(); await p.waitForTimeout(90); await p.mouse.up(); await p.waitForTimeout(100);
    assert.equal(await p.evaluate(() => window.__store["players/p1"].hidden), true);
  },
  async "a message at the bottom doesn't block the buttons under it"(b, s) {
    const p = await open(b, s, { seed: { ...players(["Ann", "Ben"]), ...game("g", [], { ids: ["p0", "p1"] }) } });
    assert.equal(await p.evaluate(() => { document.querySelector("#toast").innerHTML = `<div class="toast">x</div>`; return getComputedStyle(document.querySelector(".toast")).pointerEvents; }), "none");
  },
  async "you can go back to tapping cards after Type instead"(b, s) {
    const p = await open(b, s, { seed: { ...players(["Ann", "Ben"]), ...game("g", [], { ids: ["p0", "p1"] }) } });
    await p.click(".prow >> nth=0"); await p.click('.card[data-n="5"]'); await p.click("[data-act=stype]");
    assert.ok(await p.isVisible("[data-act=scards]"));
  },
  async "typing digits on a real keyboard works in the score sheet"(b, s) {
    const p = await open(b, s, { seed: { "settings/app": { mode: "type", target: 200 }, ...players(["Ann", "Ben"]), ...game("g", [], { ids: ["p0", "p1"] }) } });
    await p.click(".prow >> nth=0"); await p.keyboard.type("47");
    assert.equal(await p.textContent(".score strong"), "47");
  },
  async "keyboard focus isn't thrown away after pressing a button"(b, s) {
    const p = await open(b, s, { seed: players(["Ann", "Ben"]) });
    await p.focus('.chip[data-p=p0]'); await p.keyboard.press("Enter");
    assert.equal(await p.evaluate(() => document.activeElement?.dataset?.p), "p0");
  },
};
(async () => {
  const s = await serve(process.env.APP || path.join(__dirname, "../site")), b = await chromium.launch();
  let bad = 0; const only = process.argv[2];
  for (const [n, f] of Object.entries(probes)) {
    if (only && !n.includes(only)) continue;
    try { await f(b, s); console.log("ok  ", n); } catch (e) { bad++; console.log("BUG ", n, "\n       ", String(e.message).split("\n")[0]); }
    for (const c of b.contexts()) await c.close();
  }
  console.log(bad ? `${bad} failing` : "all pass"); await b.close(); s.close(); process.exit(bad ? 1 : 0);
})();
