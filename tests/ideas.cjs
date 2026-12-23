// Rematch dealer, needs-to-win, regulars first, and player pages.
const { serve, players, game, E, B, open, chromium } = require("./kit.cjs"), assert = require("assert"), path = require("path");
const N = ["Ann", "Ben", "Cal", "Dee"], IDS = ["p0", "p1", "p2", "p3"], idle = p => p.waitForTimeout(60);
const done = (id, rows, o = {}) => game(id, rows, { status: "done", winners: ["p0"], ended: 1, ...o });
const act = p => p.evaluate(() => Object.values(window.__store).find(x => x.status === "active"));
const many = { ...players(N), ...done("a", [[E(210), E(120), B(), E(30)]], { created: 1e12 }), ...done("b", [[E(100), E(60), E(90)], [E(20), E(150), E(90)]], { winners: ["p1"], created: 1.1e12 }), ...done("c", [[E(205), E(1)]], { created: 1.2e12 }), ...game("d", [[E(5), E(9)]], { status: "ended", ended: 2, winners: ["p1"], created: 1.3e12 }) };
const cases = {
  async "each rematch moves the first deal one seat on, all the way round"(b, s) {
    const p = await open(b, s, { seed: { ...players(N), ...done("a", [[E(210), E(20), E(9)]], { created: 1 }) } }); const first = [];
    for (let i = 0; i < 4; i++) { await p.click("[data-act=rematch]"); await idle(p); const g = await act(p); first.push(N[g.d0 || 0]); assert.match(await p.textContent(".row.note"), new RegExp(`${first[i]} deals this round`)); await p.evaluate(id => { const g = window.__store["games/" + id]; window.__remote("games/" + id, { ...g, status: "ended", ended: 1, u: Date.now() }); }, g.id); await idle(p); }
    assert.deepEqual(first, ["Ben", "Cal", "Ann", "Ben"]);
  },
  async "a new game picked by hand still starts with the first one tapped"(b, s) {
    const p = await open(b, s, { seed: { ...players(N), ...done("a", [[E(210), E(20)]]) } }); await p.click(".chip >> text=Cal"); await p.click(".chip >> text=Ann"); await p.click("[data-act=start]"); await idle(p); assert.match(await p.textContent(".row.note"), /Cal deals/);
  },
  async "needs X to win: only near the end, and it follows the scores going in"(b, s) {
    const p = await open(b, s, { seed: { "settings/app": { mode: "type" }, ...players(N), ...game("g", [[E(140), E(100), E(20), E(3)]], { ids: IDS }) } }); assert.doesNotMatch(await p.textContent("#main"), /Needs/);
    await p.evaluate(() => { const g = window.__store["games/g"]; window.__remote("games/g", { ...g, u: Date.now(), rounds: [...g.rounds, { p0: { s: 40 }, p1: { s: 70 }, p2: { s: 5 }, p3: { s: 0 } }] }); }); await idle(p);
    const row = async i => (await p.textContent(`.prow >> nth=${i} >> .pnow`)).trim(); assert.match(await row(0), /Needs 20 to win/); assert.match(await row(1), /Needs 30 to win/); assert.match(await row(2), /Can't win this round/); assert.match(await row(3), /Can't win this round/);
    await p.click(".prow >> nth=0"); for (const k of "45") await p.click(`[data-act=key][data-k="${k}"]`); await p.click("[data-act=done]"); assert.match(await row(0), /makes 225/); assert.match(await row(1), /Needs 56 to win/);
  },
  async "needs X in a tie past the target"(b, s) {
    const p = await open(b, s, { seed: { ...players(N), ...game("g", [[E(205), E(205), E(190)]]) } }); const t = await p.locator(".pnow").allTextContents(); assert.match(t[0], /Needs 1 to win/); assert.match(t[1], /Needs 1 to win/); assert.match(t[2], /Needs 16 to win/);
  },
  async "the player list starts with whoever plays most"(b, s) {
    const p = await open(b, s, { seed: { ...players(["Zoe", "Yan", "Abe", "Bea"]), ...done("a", [[E(210), E(1)]], { created: 1 }), ...done("b", [[E(210), E(1)]], { ids: ["p0", "p1"], created: 2 }), ...done("c", [[E(210)]], { created: 3, ids: ["p0"] }) } }); assert.deepEqual((await p.locator(".chip").allTextContents()).map(t => t.trim()), ["Zoe", "Yan", "Abe", "Bea"]);
  },
  async "player page: numbers, matchups, records and games"(b, s) {
    const p = await open(b, s, { hash: "#stats", seed: many }); await p.click("#rankl a >> text=Ann"); await p.waitForSelector(".pname2 >> text=Ann"); assert.equal((await p.textContent("h2")).trim(), "Ann"); const t = (await p.textContent("#main")).replace(/\s+/g, " ");
    assert.match(t, /3 finished games, all time/); assert.match(t, /wins of 3 · 67%/); assert.deepEqual((await p.locator(".vsl li").allTextContents()).map(x => x.trim()), ["Ben2–1", "Cal1–1", "Dee1–0"]); assert.match(t, /Best matchupBen, 2–1/); assert.doesNotMatch(t, /Toughest matchup/); assert.match(t, /Highest game210|Biggest round210/); assert.doesNotMatch(t, /NaN|undefined/);
    const g = (await p.locator(".rgames li").allTextContents()).map(x => x.replace(/\s+/g, " ")); assert.equal(g.length, 3, "an early-ended game is listed"); assert.match(g[0], /^Won with 205/); assert.match(g[1], /^3rd of 3 with 120Ben won with 210/); assert.match(g[2], /^Won with 210/);
    await p.click(".vsl a >> text=Ben"); await p.waitForSelector(".pname2 >> text=Ben"); assert.equal((await p.textContent("h2")).trim(), "Ben"); assert.match(await p.textContent("#main"), /Toughest matchupAnn, 1–2/); assert.equal(await p.getAttribute("nav a[data-tab=stats]", "aria-current"), "page");
    await p.goBack(); await idle(p); assert.equal((await p.textContent("h2")).trim(), "Ann"); await p.reload(); await p.waitForSelector(".pname2"); assert.equal((await p.textContent("h2")).trim(), "Ann", "reload keeps the page"); assert.equal(p.errs.length, 0, p.errs[0]);
  },
  async "a long games list starts with ten, and the whole row opens a player"(b, s) {
    const sd = { ...players(N) }; for (let i = 0; i < 13; i++) Object.assign(sd, done("g" + i, [[E(200 + i), E(5)]], { created: 1e12 + i * 864e5 })); const p = await open(b, s, { hash: "#stats", seed: sd });
    const box = await p.locator("#rankl .rank li >> nth=0").boundingBox(); assert.ok(box.height >= 44); await p.mouse.click(box.x + box.width - 8, box.y + box.height - 6); await p.waitForSelector(".pname2 >> text=Ann"); assert.equal(await p.locator(".rgames li:visible").count(), 10); assert.match(await p.textContent(".rgames li >> nth=0"), /Won with 212/); await p.click("summary >> text=3 older games"); await idle(p); assert.equal(await p.locator(".rgames li:visible").count(), 13); assert.match(await p.textContent(".rgames li >> nth=12"), /Won with 200/);
  },
  async "back to Stats lands where you left it"(b, s) {
    const p = await open(b, s, { hash: "#stats", seed: many }); await p.locator("#lb a >> text=Dee").scrollIntoViewIfNeeded(); const y = await p.evaluate(() => scrollY); assert.ok(y > 100); await p.click("#lb a >> text=Dee"); await idle(p); assert.equal(await p.evaluate(() => scrollY), 0); await p.click("a.btn >> text=Back to Stats"); await idle(p); assert.ok(Math.abs(await p.evaluate(() => scrollY) - y) < 3);
  },
  async "player page with no games, a wrong link, odd ids and markup in a name"(b, s) {
    const p = await open(b, s, { hash: "#player-p3", seed: { ...players(["<b>x</b>", "Ben", "Cal", "Dee"]), ...done("a", [[E(210), E(20)], [E(1), E(1)]]) } }); assert.match(await p.textContent("#main"), /No finished games yet/); await p.goto(s.url + "#player-nobody"); await idle(p); assert.match(await p.textContent("h2"), /leads/); await p.goto(s.url + "#player-%E0%A4%A"); await idle(p); assert.match(await p.textContent("h2"), /leads/); await p.click("#rankl a >> nth=0"); await p.waitForSelector(".pname2"); assert.equal((await p.textContent("h2")).trim(), "<b>x</b>"); assert.equal(await p.locator("#main b >> text=/^x$/").count(), 0); assert.equal(p.errs.length, 0);
  },
  async "player page with mixed game types, and a type they haven't played"(b, s) {
    const p = await open(b, s, { hash: "#player-p0", seed: { ...many, ...done("v", [[E(40), E(210)], [E(1), E(1)]], { v: true, winners: ["p1"], created: 1.4e12 }) } }); let t = await p.textContent("#main"); assert.doesNotMatch(t, /Bust rate/); assert.match(t, /4 finished games/); await p.click("[data-act=sver][data-v=v]"); t = await p.textContent("#main"); assert.match(t, /Bust rate/); assert.match(t, /2nd of 2 with 41/); await p.click("[data-act=sver][data-v=br]"); assert.match(await p.textContent("#main"), /No Brutal games for Ann yet/);
  },
};
(async () => { const s = await serve(process.env.APP || path.join(__dirname, "../site")), b = await chromium.launch(); let bad = 0; const list = Object.entries(cases).filter(([n]) => !process.argv[2] || n.includes(process.argv[2]));
  await Promise.all([0, 1, 2, 3].map(async w => { for (let i = w; i < list.length; i += 4) { const [n, f] = list[i]; try { await f(b, s); console.log("ok  ", n); } catch (e) { bad++; console.log("BUG ", n, "\n     ", String(e.stack).split("\n").slice(0, 9).join("\n      ")); } } }));
  console.log(bad ? bad + " failing" : "all pass"); await b.close(); s.close(); process.exit(bad ? 1 : 0); })();
