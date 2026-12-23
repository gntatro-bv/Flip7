// Moving between players, the race chart, the remembered game type, and All with one type of game.
const { serve, players, game, E, B, open, chromium } = require("./kit.cjs"), assert = require("assert"), path = require("path");
const N = ["Ann", "Ben", "Cal", "Dee"], IDS = ["p0", "p1", "p2", "p3"];
const seed = (st = {}, g = {}) => ({ "settings/app": { mode: "type", auto: true, ...st }, ...players(N), ...game("g", [], { ids: IDS, ...g }) });
const who = p => p.textContent("#sh-t"), G = (p, id = "g") => p.evaluate(i => window.__store["games/" + i], id), key = async (p, v) => { for (const d of String(v)) await p.click(`[data-act=key][data-k="${d}"]`); };
const step = (p, d) => p.click(`[data-act=step][data-d="${d}"]`), idle = p => p.waitForTimeout(60);
const done = (id, rows, o = {}) => game(id, rows, { status: "done", winners: ["p0"], ended: 1, ...o });
const cases = {
  async "Done goes on to the next player without a score, then back to the list"(b, s) {
    const p = await open(b, s, { seed: seed({}, { draft: { p2: E(9) } }) });
    await p.click(".prow >> nth=1"); assert.match(await p.textContent("[data-act=done]"), /then Dee/); await key(p, 20); await p.click("[data-act=done]");
    assert.equal(await who(p), "Dee", "skips Cal, who has a score"); assert.equal(await p.textContent(".score strong"), "0"); assert.match(await p.textContent("[data-act=done]"), /then Ann/); await key(p, 31); await p.click("[data-act=done]");
    assert.equal(await who(p), "Ann"); assert.equal((await p.textContent("[data-act=done]")).trim(), "Done"); await key(p, 7); await p.click("[data-act=done]");
    assert.equal(await p.locator(".sheet").count(), 0); assert.ok(await p.isEnabled("[data-act=save]")); await idle(p); const d = (await G(p)).draft; assert.deepEqual(IDS.map(i => d[i].s), [7, 20, 9, 31]);
  },
  async "switched off, Done goes back to the list; the switch is saved"(b, s) {
    const p = await open(b, s, { hash: "#setup", seed: seed() }); await p.click("[data-act=auto]"); await idle(p); assert.equal(await p.evaluate(() => window.__store["settings/app"].auto), false); assert.equal(await p.getAttribute("[data-act=auto]", "aria-pressed"), "false");
    await p.click("nav a[data-tab=game]"); await p.click(".prow >> nth=0"); assert.equal((await p.textContent("[data-act=done]")).trim(), "Done"); await key(p, 5); await p.click("[data-act=done]"); assert.equal(await p.locator(".sheet").count(), 0);
  },
  async "arrows keep what was entered, and only look when nothing was"(b, s) {
    const p = await open(b, s, { seed: seed({ auto: false }) }); await p.click(".prow >> nth=0"); await step(p, -1); assert.equal(await who(p), "Dee", "goes round the table"); await step(p, 1); await step(p, 1); assert.equal(await who(p), "Ben"); await idle(p); assert.deepEqual((await G(p)).draft, {}, "looking saved something");
    await key(p, 44); await step(p, 1); assert.equal(await who(p), "Cal"); await step(p, -1); assert.equal(await p.textContent(".score strong"), "44"); await p.click("[data-act=sf7]"); await step(p, 1); await idle(p); const d = (await G(p)).draft; assert.equal(d.p1.s, 59); assert.equal(Object.keys(d).length, 1);
    await p.click("[data-act=scards]"); await p.click("[data-act=stype]"); await step(p, 1); assert.equal(await who(p), "Dee"); await idle(p); assert.equal(Object.keys((await G(p)).draft).length, 1, "switching pads counted as a score");
  },
  async "an arrow with only a card count asks first, then carries on the same way"(b, s) {
    const p = await open(b, s, { seed: seed({ auto: false, track: { f3: true } }) }); await p.click(".prow >> nth=2"); await p.click("[data-act=xadd]"); await step(p, -1); assert.equal(await who(p), "Cal"); await p.click("[data-act=blankbust]"); assert.equal(await who(p), "Ben"); await idle(p); const d = (await G(p)).draft; assert.ok(d.p2.b); assert.equal(d.p2.f3, 1);
  },
  async "clearing a score then pressing an arrow doesn't quietly lose or keep it"(b, s) {
    const p = await open(b, s, { seed: seed({ auto: false }, { draft: { p0: E(42) } }) }); await p.click(".prow >> nth=0"); await p.click("[data-act=kclr]"); await step(p, 1); assert.equal(await who(p), "Ann"); assert.ok(await p.isVisible("[data-act=blank0]"));
  },
  async "arrows while fixing an old round stay in that round"(b, s) {
    const p = await open(b, s, { hash: "#history", seed: { ...players(N), ...done("o", [[E(100), E(90), E(20), B()], [E(110), E(30), E(20), E(5)]]) } }); await p.click("summary"); await p.click('[data-act=fix][data-r="0"][data-p=p1]'); assert.match(await p.textContent(".shead"), /Fixing round 1/);
    await p.click("[data-act=kclr]"); await key(p, 80); await step(p, 1); assert.equal(await who(p), "Cal"); assert.match(await p.textContent(".shead"), /Fixing round 1/); await p.click("[data-act=done]"); assert.equal(await p.locator(".sheet").count(), 0); await idle(p); const g = await G(p, "o"); assert.equal(g.rounds[0].p1.s, 80); assert.equal(g.rounds[1].p1.s, 30); assert.equal(g.status, "done");
  },
  async "a quick second tap on Done is ignored"(b, s) {
    const p = await open(b, s, { seed: seed() }); await p.click(".prow >> nth=0"); await key(p, 12); await p.evaluate(() => { document.querySelector("[data-act=done]").click(); document.querySelector("[data-act=done]").click(); }); assert.equal(await who(p), "Ben"); assert.equal(await p.locator("[data-act=blank0]").count(), 0); await p.waitForTimeout(520); await p.click("[data-act=done]"); assert.ok(await p.isVisible("[data-act=blank0]"));
  },
  async "a second-card question blocks Done and the arrows"(b, s) {
    const p = await open(b, s, { seed: seed({ mode: "cards" }) }); await p.click(".prow >> nth=0"); await p.click('.card[data-n="5"]'); await p.click('.card[data-n="5"]'); assert.equal(await p.locator("[data-act=step]:disabled").count(), 2); await p.keyboard.press("ArrowRight"); assert.equal(await who(p), "Ann");
  },
  async "keyboard: type, Enter, type, and arrow keys"(b, s) {
    const p = await open(b, s, { seed: seed() }); await p.click(".prow >> nth=0"); await p.keyboard.type("33"); await p.keyboard.press("Enter"); assert.equal(await who(p), "Ben"); await p.keyboard.type("21"); await p.keyboard.press("ArrowLeft"); assert.equal(await who(p), "Ann"); await p.keyboard.press("Escape"); await idle(p); const d = (await G(p)).draft; assert.deepEqual([d.p0.s, d.p1.s], [33, 21]); assert.equal(await p.evaluate(() => document.activeElement.dataset.p), "p0", "focus goes back to the last player shown");
  },
  async "the next sheet opens at the top"(b, s) {
    const p = await open(b, s, { seed: seed({ track: { fz: true, sc: true, f3: true } }) }, { viewport: { width: 360, height: 480 } }); await p.click(".prow >> nth=0"); await key(p, 5); await p.evaluate(() => { document.querySelector(".sheet").scrollTop = 999; }); await p.click("[data-act=done]"); assert.equal(await p.evaluate(() => document.querySelector(".sheet").scrollTop), 0);
    const r = await p.evaluate(() => { const q = document.querySelector("[data-act=done]").getBoundingClientRect(); return q.bottom <= innerHeight && q.top >= 0; }); assert.ok(r, "Done isn't in view");
  },
  async "All shows everything for one type of game, and stops once types are mixed"(b, s) {
    const one = { ...players(N), ...done("a", [[E(210), E(20), B(), E(3)]]), ...done("b", [[E(220), E(20), B(), E(3)]], { created: 5 }) };
    const p = await open(b, s, { hash: "#stats", seed: one }); await p.click("[data-act=sver][data-v=all]"); let t = await p.textContent("#main"); assert.match(t, /Bust rate/); assert.match(t, /Biggest round/); assert.match(t, /All Regular so far/); assert.equal(await p.locator("#sortk option").count() > 8, true); assert.equal(await p.getAttribute("[data-act=sver][data-v=all]", "aria-pressed"), "true"); await p.selectOption("#sortk", "bustPct");
    await p.evaluate(() => window.__remote("games/c", { ...window.__store["games/a"], id: "c", v: true })); await idle(p); t = await p.textContent("#main"); assert.doesNotMatch(t, /Bust rate/); assert.equal(await p.locator("#sortk option").count(), 4); assert.equal(await p.inputValue("#sortk"), "wins");
    await p.evaluate(() => { window.__remote("games/a", null); window.__remote("games/b", null); }); await idle(p); t = await p.textContent("#main"); assert.match(t, /All Vengeance so far/); assert.match(t, /Bust rate/);
    await p.evaluate(() => window.__remote("games/c", { ...window.__store["games/c"], br: true })); await idle(p); assert.match(await p.textContent("#main"), /All Brutal so far/);
  },
  async "a new game starts on the type played last"(b, s) {
    for (const [o, want, brutal] of [[{}, "base"], [{ v: true }, "v", "0"], [{ v: true, br: true }, "v", "1"]]) {
      const p = await open(b, s, { seed: { ...players(N), ...done("a", [[E(210), E(20)]], o) } }); assert.equal(await p.getAttribute(`[data-act=ver][data-v=${want}]`, "aria-pressed"), "true"); if (brutal) assert.equal(await p.getAttribute(`[data-act=brutal][data-v="${brutal}"]`, "aria-pressed"), "true");
      await p.click(".chip >> nth=0"); await p.click(".chip >> nth=1"); await p.click("[data-act=start]"); await idle(p); const g = await p.evaluate(() => Object.values(window.__store).find(x => x.status === "active")); assert.equal(!!g.v, !!o.v); assert.equal(!!g.br, !!o.br); await p.context().close();
    }
    const p = await open(b, s, { seed: { ...players(N), ...done("a", [[E(210), E(20)]], { v: true, br: true }) } }); await p.click('[data-act=brutal][data-v="0"]'); await p.click(".chip >> nth=0"); await p.click(".chip >> nth=1"); await p.click("[data-act=start]"); await idle(p); const g = await p.evaluate(() => Object.values(window.__store).find(x => x.status === "active")); assert.ok(g.v && !g.br, "picking Regular mode after a Brutal game");
    const q = await open(b, s, { seed: players(N) }); await q.click(".chip >> nth=0"); await q.click(".chip >> nth=1"); assert.ok(await q.isDisabled("[data-act=start]"), "no game played yet: still has to be picked");
  },
  async "race chart: right numbers, named lines, slides, and works from the keyboard"(b, s) {
    const rows = [[E(20), E(60), B(), E(10)], [E(90), E(10), E(50), E(12)], [E(5), E(80), E(99), B()], [E(100), E(1), E(20), E(40)]];
    const p = await open(b, s, { seed: { ...players(N), ...done("o", rows) } }), svg = p.locator("#race-o"); assert.match(await p.textContent(".race"), /The lead changed 3 times/); assert.equal(await p.locator("#race-o .rl.won").getAttribute("stroke-dasharray"), "", "winner's line is solid");
    assert.deepEqual((await p.locator("#race-o .nl").allTextContents()).sort(), ["Ann 215", "Ben 151", "Cal 169", "Dee 62"]);
    const q = await svg.boundingBox(); await p.mouse.move(q.x + 40, q.y + 60); assert.match(await p.textContent(".rout"), /^Round 1: Ben 60, Ann 20, Dee 10, Cal 0$/); assert.equal(await svg.getAttribute("aria-valuetext"), await p.textContent(".rout"));
    await svg.focus(); await p.keyboard.press("ArrowRight"); assert.match(await p.textContent(".rout"), /^Round 2: Ann 110, Ben 70, Cal 50, Dee 22$/); await p.keyboard.press("End"); assert.match(await p.textContent(".rout"), /^Round 4/); await p.keyboard.press("ArrowRight"); assert.match(await p.textContent(".rout"), /^Round 4/);
    await p.evaluate(() => window.__remote("players/p9", { name: "Zed", created: 9e9 })); await idle(p); assert.match(await p.textContent(".rout"), /^Round 4/, "a redraw loses the round");
  },
  async "race chart: big tables, long names, Brutal below zero, phone and wide screens"(b, s) {
    const names = ["Bartholomew Longname IV", "Ann", "Ben", "Cal", "Dee", "Eli", "Fay", "Gus", "Hal", "Ivy", "Jo", "Kit"], rows = Array.from({ length: 19 }, (_, k) => names.map((_, i) => (k + i) % 4 === 0 ? E(-20, { b: true }) : E(12 + ((i * 7 + k * 3) % 9))));
    for (const w of [320, 390, 900]) { const p = await open(b, s, { hash: "#history", seed: { ...players(names), ...done("o", rows, { v: true, br: true, status: "ended", ids: names.map((_, i) => "p" + i) }) } }, { viewport: { width: w, height: 800 } }); await p.click("summary"); await idle(p);
      const r = await p.evaluate(() => { const v = document.querySelector("#race-o"), b = v.getBoundingClientRect(), t = [...v.querySelectorAll(".nl")].map(e => e.getBoundingClientRect()).sort((a, b) => a.top - b.top); return { n: t.length, h: b.height, out: [...v.querySelectorAll("text")].filter(e => { const q = e.getBoundingClientRect(); return q.right > b.right + 1 || q.left < b.left - 1 || q.top < b.top - 1 || q.bottom > b.bottom + 1; }).map(e => e.textContent), gap: Math.min(...t.slice(1).map((q, i) => q.top - t[i].top)), wide: document.documentElement.scrollWidth <= innerWidth, dash: new Set([...v.querySelectorAll(".rl")].map(e => e.getAttribute("stroke-dasharray"))).size }; });
      assert.equal(r.n, 12); assert.equal(r.out.join("|"), "", "text outside the chart at " + w); assert.ok(r.gap > 14, "labels overlap: " + r.gap); assert.ok(r.wide); assert.ok(r.dash > 1); assert.equal(p.errs.length, 0, p.errs[0]); }
  },
  async "race chart: none for a one-round game; names can't inject markup"(b, s) {
    const p = await open(b, s, { seed: { ...players(["<img src=x onerror=alert(1)>", "Ben"]), ...done("o", [[E(210), E(4)]]) } }); assert.equal(await p.locator(".race").count(), 0); await p.evaluate(() => { const g = window.__store["games/o"]; window.__remote("games/o", { ...g, rounds: [g.rounds[0], g.rounds[0]] }); }); await idle(p); await p.hover("#race-o"); assert.equal(await p.locator("#main img").count(), 0); assert.equal(await p.locator(".race").count(), 1);
  },
  async "twelve players, twelve different colors"(b, s) {
    const p = await open(b, s, { seed: { ...players([..."ABCDEFGHIJKL"]), ...game("g", [], { ids: Array.from({ length: 12 }, (_, i) => "p" + i) }) } }); assert.equal(new Set(await p.locator(".prow").evaluateAll(es => es.map(e => e.style.getPropertyValue("--c")))).size, 12);
  },
};
(async () => { const s = await serve(process.env.APP || path.join(__dirname, "../site")), b = await chromium.launch(); let bad = 0; const list = Object.entries(cases).filter(([n]) => !process.argv[2] || n.includes(process.argv[2]));
  await Promise.all([0, 1, 2, 3, 4].map(async w => { for (let i = w; i < list.length; i += 5) { const [n, f] = list[i]; try { await f(b, s); console.log("ok  ", n); } catch (e) { bad++; console.log("BUG ", n, "\n     ", String(e.stack).split("\n").slice(0, 6).join("\n      ")); } } }));
  console.log(bad ? bad + " failing" : "all pass"); await b.close(); s.close(); process.exit(bad ? 1 : 0); })();
