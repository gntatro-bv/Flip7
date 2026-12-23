import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
const shut = async p => { await p.click("[data-act=done]"); if (await p.locator(".sheet").count()) await p.click(".sheet .x"); }; // Done may go on to the next player

const dir = new URL("../site/", import.meta.url).pathname;
const srv = spawn("python3", ["-m", "http.server", "8765", "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" });
await new Promise(r => setTimeout(r, 800));
const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("http://127.0.0.1:8765/index.html");
  await page.getByText("No players yet.").waitFor();

  for (const n of ["Ann", "Ben", "<b>x</b>"]) {
    await page.fill("#newname", n);
    await page.press("#newname", "Enter");
  }
  assert.equal(await page.locator(".chip").count(), 3);
  assert.ok((await page.locator(".chips").textContent()).includes("<b>x</b>"), "name shown as text");
  assert.ok(await page.isDisabled("[data-act=start]"), "start waits for a version");
  assert.equal(await page.locator("[data-act=setup-veng], [data-act=veng]").count(), 0);
  await page.click("[data-act=ver][data-v=base]");
  await page.click("[data-act=start]");
  await page.getByRole("heading", { name: "Round 1" }).waitFor();

  assert.ok((await page.textContent(".prow >> nth=0")).includes("Deals"), "first seat deals first");
  // Ann: seven numbers, x2, +4 = 37*2+4+15 = 93
  await page.click(".prow >> nth=0");
  for (const n of [1, 3, 4, 8, 9, 12, 0]) await page.click(`.card[data-n="${n}"]`);
  await page.click("[data-act=x2]");
  await page.click(`[data-act=mod][data-m="4"]`);
  assert.equal(await page.textContent(".score strong"), "93");
  assert.ok(await page.isVisible(".badge"));
  await shut(page);

  // Ben: duplicate asks, take it back, then 5 + 6 = 11
  await page.click(".prow >> nth=1");
  await page.click(`.card[data-n="5"]`);
  await page.click(`.card[data-n="5"]`);
  assert.ok(await page.isVisible(".dup"), "duplicate asks bust");
  await page.click("[data-act=dupback]");
  await page.click(`.card[data-n="5"]`);
  await page.click(`.card[data-n="6"]`);
  assert.equal(await page.textContent(".score strong"), "11");
  await shut(page);

  // x: duplicate -> bust
  assert.ok(await page.isDisabled("[data-act=save]"));
  await page.click(".prow >> nth=2");
  await page.click(`.card[data-n="7"]`);
  await page.click(`.card[data-n="7"]`);
  await page.click("[data-act=dupbust]");
  assert.equal(await page.textContent(".score strong"), "Bust");
  await shut(page);
  await page.click("[data-act=save]");
  await page.getByRole("heading", { name: "Round 2" }).waitFor();
  assert.ok((await page.textContent(".prow >> nth=1")).includes("Deals"), "deal moves on");
  await page.click("[data-act=dealer]");
  assert.ok((await page.textContent(".prow >> nth=2")).includes("Deals"), "move dealer");
  const ranks = (await page.locator(".rank li").allTextContents()).map(t => t.replace(/\s+/g, ""));
  assert.deepEqual(ranks, ["1Ann93", "2Ben1182behind", "3<b>x</b>093behind"], "standings in order");

  // switch to typed entry
  await page.click("nav a[data-tab=setup]");
  await page.click("[data-act=mode][data-v=type]");
  // action cards start off; switch on Freeze and Flip Three
  for (const k of ["fz", "sc", "f3"]) assert.equal(await page.getAttribute(`[data-act=track][data-k=${k}]`, "aria-pressed"), "false");
  await page.click("[data-act=track][data-k=fz]");
  await page.click("[data-act=track][data-k=f3]");
  await page.click("nav a[data-tab=game]");
  for (const [i, v] of [[0, "120"], [1, "10"], [2, "0"]]) {
    await page.click(`.prow >> nth=${i}`);
    if (i === 0) {
      assert.equal(await page.locator(".step").count(), 1, "Flip Three is the only counter; Freeze is a button");
      const pressed = sel => page.getAttribute(sel, "aria-pressed");
      await page.click("[data-act=sfz]");
      assert.equal(await pressed("[data-act=sfz]"), "true", "freeze on");
      await page.click("[data-act=sbust]");
      assert.equal(await pressed("[data-act=sfz]"), "false", "bust turns freeze off");
      await page.click("[data-act=sfz]");
      assert.equal(await pressed("[data-act=sbust]"), "false", "freeze turns bust off");
      assert.ok(await page.isVisible(".score .frz"), "frozen shows by the score");
      assert.ok(await page.isDisabled("[data-act=xsub][data-k=f3]"), "minus disabled at zero");
      await page.click("[data-act=xadd][data-k=f3]");
      await page.click("[data-act=xadd][data-k=f3]");
      await page.click("[data-act=xadd][data-k=f3]");
      await page.click("[data-act=xsub][data-k=f3]");
      assert.equal(await page.textContent(".step[data-k=f3] .sn"), "2");
    }
    await (async () => { for (const d of String(v)) await page.click(`[data-act=key][data-k="${d}"]`); })();
    await shut(page);
  }
  const annRow = await page.textContent(".prow >> nth=0");
  assert.ok(annRow.includes("+120") && annRow.includes("Frozen") && annRow.includes("Flip Three ×2"), "row: " + annRow);
  await page.click("[data-act=save]");
  await page.getByText("Ann won with 213").waitFor();
  await page.click(".result details summary");
  const cell = (await page.locator(".result tbody tr >> nth=1 >> td >> nth=1").textContent()).replace(/\s+/g, "");
  assert.ok(cell.includes("FZ") && cell.includes("F3×2"), "round table tags: " + cell);

  // stats
  await page.click("nav a[data-tab=stats]");
  await page.getByRole("heading", { name: "Ann leads with 1 win" }).waitFor();
  assert.ok((await page.textContent("#lb")).includes("Busts"), "All shows every stat while every game is Regular");
  await page.click("[data-act=sver][data-v=base]");
  assert.equal(await page.locator(".pc.few").count(), 3, "one game each: every card's rates are greyed");
  assert.ok((await page.textContent(".pc .fewn")).includes("3 finished games"));
  const annFigs = (await page.locator(".pc >> nth=0").textContent()).replace(/\s+/g, "");
  const xFigs = (await page.locator(".pc", { hasText: "<b>x</b>" }).textContent()).replace(/\s+/g, "");
  assert.ok(xFigs.includes("1Busts"), "bust count: " + xFigs);
  assert.ok(annFigs.includes("1Frozen") && annFigs.includes("2Flipthrees") && !annFigs.includes("Secondchances"), "stats counts: " + annFigs);
  const h2h = await page.locator("table.h2h tbody tr", { has: page.locator("th", { hasText: /^Ann$/ }) }).textContent();
  assert.deepEqual(await page.locator("table.h2h tbody th").allTextContents(), ["<b>x</b>", "Ann", "Ben"], "head to head A to Z");
  assert.ok(h2h.includes("1–0"), "Ann 1-0 h2h");
  assert.equal(await page.$eval("table.h2h td:not(.self)", el => getComputedStyle(el).whiteSpace), "nowrap", "h2h scores stay on one line");
  await page.click("[data-act=sver][data-v=all]");

  // undo reopens the game with the round back in the draft
  await page.click("nav a[data-tab=game]");
  await page.click(".result [data-act=undo]");
  await page.getByRole("heading", { name: "Round 2" }).waitFor();
  assert.ok((await page.textContent(".prow >> nth=0")).includes("+120"));

  // fix round 1 for Ben: shows his cards again
  await page.click(`[data-act=fix][data-r="0"] >> nth=1`);
  assert.equal(await page.locator(".hand .mini").count(), 2);
  await page.click(".x");

  // survives reload
  await page.reload();
  await page.getByRole("heading", { name: "Round 2" }).waitFor();

  // end early, not counted -> stats empty
  await page.click("[data-act=end]");
  assert.equal(await page.locator("[data-act=endc]").count(), 0, "no 'end and count it'");
  await page.click("[data-act=endn]");
  await page.click("nav a[data-tab=stats]");
  await page.getByText("No finished games yet.").waitFor();
  await page.click("nav a[data-tab=history]");
  await page.getByText("Ended early · not counted").waitFor();
  assert.equal(await page.locator("[data-act=count]").count(), 0, "no count toggle: ended games never count");

  // two quick counted games for trends, records and range
  await page.click("nav a[data-tab=game]");
  await page.locator(".result").waitFor();
  for (const [a, b] of [["250", "40"], ["30", "205"], ["220", "10"]]) {
    if (await page.isVisible("[data-act=rematch]")) {
      const byName = t => page.locator(".chip").filter({ hasText: t }); const chips = { nth: i => byName(["<b>x</b>", "Ann", "Ben"][i]) };
      if (!(await page.isVisible(".prow"))) { await chips.nth(1).click(); await chips.nth(2).click(); await page.click("[data-act=ver][data-v=base]"); await page.click("[data-act=start]"); }
    }
    await page.click(".prow >> nth=0"); await (async () => { for (const d of String(a)) await page.click(`[data-act=key][data-k="${d}"]`); })(); await shut(page);
    await page.click(".prow >> nth=1"); await (async () => { for (const d of String(b)) await page.click(`[data-act=key][data-k="${d}"]`); })(); await shut(page);
    await page.click("[data-act=save]");
    await page.locator(".result").waitFor();
  }
  await page.click("nav a[data-tab=stats]");
  await page.getByRole("heading", { name: "Ann leads with 2 wins" }).waitFor();
  // rank everyone by one stat, either way round
  const rankRows = async () => (await page.locator("#rankl li").allTextContents()).map(t => t.replace(/\s+/g, ""));
  assert.deepEqual(await rankRows(), ["1Ann2", "2Ben1"], "ranked by wins to start");
  assert.ok((await page.locator("#sortk option").evaluateAll(os => os.map(o => o.value))).includes("bustPct"), "All ranks by every stat while every game is Regular");
  assert.ok(await page.locator(".pc svg.spark").count() > 0, "All draws the points trend while every game is Regular");
  await page.click("[data-act=sver][data-v=base]");
  assert.equal(await page.locator("svg.spark >> nth=0").locator("circle").count(), 3, "trend has 3 points");
  assert.equal((await page.locator(".rec b").allTextContents())[0], "250");
  assert.equal(await page.locator(".pc.few").count(), 0, "three games each: nothing greyed");
  await page.selectOption("#sortk", "avgFinal");
  assert.deepEqual(await rankRows(), ["1Ann167", "2Ben85"], "average final, high to low");
  await page.click("[data-act=sortdir]");
  assert.deepEqual(await rankRows(), ["1Ben85", "2Ann167"], "low to high");
  await page.selectOption("#sortk", "beatPct");
  assert.deepEqual(await rankRows(), ["1Ben33%", "2Ann67%"], "% beaten, low to high");
  assert.equal(await page.locator("#sortk option[value=avgPlace]").count(), 0, "average place is gone");
  await page.reload();
  assert.equal(await page.inputValue("#sortk"), "beatPct", "stat choice remembered");
  assert.ok((await page.textContent("[data-act=sortdir]")).includes("Low"), "direction remembered");
  await page.selectOption("#sortk", "wins");
  await page.click("[data-act=sortdir]");
  // a rate needs 3 finished games: with the last 2 games nobody is ranked on win %
  await page.selectOption("#range", "2");
  await page.getByRole("heading", { name: "Ann and Ben lead with 1 win" }).waitFor();
  await page.selectOption("#sortk", "winPct");
  assert.deepEqual(await rankRows(), ["–Ann50%Only2of3games", "–Ben50%Only2of3games"], "too few games: unranked");
  // the minimum can be switched off, and it stays off
  assert.equal(await page.getAttribute("[data-act=mintog]", "aria-pressed"), "true", "minimum on to start");
  await page.click("[data-act=mintog]");
  assert.deepEqual(await rankRows(), ["1Ann50%", "1Ben50%"], "minimum off: everyone ranked");
  assert.equal(await page.locator(".pc.few").count(), 0, "minimum off: nothing greyed");
  assert.ok((await page.textContent("[data-act=mintog]")).includes("off"));
  await page.reload();
  assert.equal(await page.getAttribute("[data-act=mintog]", "aria-pressed"), "false", "off is remembered");
  await page.click("[data-act=mintog]");
  assert.equal(await page.locator(".pc.few").count(), 2, "back on: two games each is greyed");
  await page.selectOption("#sortk", "wins");
  await page.selectOption("#range", "1");
  await page.getByText("From the last 1 finished game.").waitFor();
  const annAll = (await page.locator(".pc", { hasText: "Ann" }).textContent()).replace(/\s+/g, "");
  assert.ok(annAll.includes("500Points,alltime"), "all-time points ignore the range: " + annAll);
  await page.getByRole("heading", { name: "Ann leads with 1 win" }).waitFor();
  await page.reload();
  assert.equal(await page.inputValue("#range"), "1", "range remembered");
  await page.selectOption("#range", "0");
  await page.click("[data-act=sver][data-v=all]");

  // With a Vengeance: picked per game; its action cards have their own switches
  await page.click("nav a[data-tab=setup]");
  assert.equal(await page.locator("[data-act=veng]").count(), 0, "no Vengeance switch in Setup");
  await page.click("[data-act=mode][data-v=cards]");
  for (const k of ["f4", "j1", "ss", "dc"]) assert.equal(await page.getAttribute(`[data-act=track][data-k=${k}]`, "aria-pressed"), "false");
  await page.click("[data-act=track][data-k=f4]");
  await page.click("[data-act=track][data-k=j1]");
  await page.click("nav a[data-tab=game]");
  { const byName = t => page.locator(".chip").filter({ hasText: t }); const chips = { nth: i => byName(["<b>x</b>", "Ann", "Ben"][i]) }; await chips.nth(1).click(); await chips.nth(2).click(); }
  assert.equal(await page.getAttribute("[data-act=ver][data-v=base]", "aria-pressed"), "true", "starts on the type played last");
  await page.click("[data-act=ver][data-v=v]");
  await page.fill("#target", "50");
  await page.click("[data-act=start]");
  await page.locator(".ghead", { hasText: "With a Vengeance" }).waitFor();
  // Ann: 13 + 11 + 8 = 32, halved = 16, minus 6 = 10. Hit by Flip Four and Just One More.
  await page.click(".prow >> nth=0");
  assert.equal(await page.locator(".card").count(), 15, "0-13 and Lucky 13");
  assert.equal(await page.locator("[data-act=sj1]").count(), 1, "Just One More button");
  assert.equal(await page.locator(".step[data-k=f3]").count(), 0, "no Flip Three in Vengeance");
  assert.equal(await page.locator("[data-act=sfz]").count(), 0, "no Freeze in Vengeance");
  // the 0 is just a 0
  await page.click(`.card[data-n="0"]`);
  await page.click(`.card[data-n="9"]`);
  assert.equal(await page.textContent(".score strong"), "9");
  await page.click("[data-act=sclear]");
  for (const n of [13, 11, 8]) await page.click(`.card[data-n="${n}"]`);
  await page.click("[data-act=d2]");
  await page.click(`[data-act=mod][data-m="-6"]`);
  assert.equal(await page.textContent(".score strong"), "10");
  await page.click("[data-act=sj1]");
  await page.click("[data-act=xadd][data-k=f4]");
  await shut(page);
  // Ben: Lucky 13 with a 13 and 1-5 is seven cards: 28 + 13 + 15 = 56
  await page.click(".prow >> nth=1");
  await page.click("[data-act=l13]");
  for (const n of [13, 1, 2, 3, 4, 5]) await page.click(`.card[data-n="${n}"]`);
  assert.equal(await page.textContent(".score strong"), "56");
  assert.ok(await page.isVisible(".badge"), "Flip 7 with Lucky 13");
  assert.ok(await page.isDisabled(`.card[data-n="6"]`), "no eighth card");
  await shut(page);
  await page.click("[data-act=save]");
  await page.locator(".result").waitFor();
  await page.click("nav a[data-tab=history]");
  assert.ok((await page.textContent(".gc >> nth=0")).includes("Finished · With a Vengeance"), "history labels the version");
  await page.click("nav a[data-tab=stats]");
  await page.locator(".sver").waitFor();
  for (const v of ["all", "base", "v"]) assert.equal(await page.locator(`[data-act=sver][data-v=${v}]`).count(), 1);
  assert.equal(await page.getAttribute("[data-act=sver][data-v=all]", "aria-pressed"), "true", "Both to start");
  await page.click("[data-act=sver][data-v=v]");
  await page.getByRole("heading", { name: "Ben leads with 1 win" }).waitFor();
  const annV = (await page.locator(".pc", { hasText: "Ann" }).textContent()).replace(/\s+/g, "");
  assert.ok(annV.includes("1Flipfours") && annV.includes("1Justonemore") && !annV.includes("Flipthrees"), "Vengeance stats: " + annV);
  assert.ok(annV.includes("10Points,alltime"), "all-time points follow the version: " + annV);
  await page.click("[data-act=sver][data-v=base]");
  await page.getByRole("heading", { name: "Ann leads with 2 wins" }).waitFor();
  await page.reload();
  assert.equal(await page.getAttribute("[data-act=sver][data-v=base]", "aria-pressed"), "true", "version choice remembered");
  await page.click("[data-act=sver][data-v=all]");
  assert.deepEqual(await page.locator("#sortk option").evaluateAll(os => os.map(o => o.value)), ["wins", "winPct", "games", "beatPct"], "All offers only the stats that compare across game types");
  assert.equal(await page.locator(".pc svg.spark, .pc .trend").count(), 0, "no points trend under All once types are mixed");

  // Brutal: a Vengeance choice, Regular to start
  await page.click("nav a[data-tab=game]");
  await page.locator(".vpick").first().waitFor();
  assert.equal(await page.getAttribute("[data-act=ver][data-v=v]", "aria-pressed"), "true", "starts on Vengeance, played last");
  await page.click("[data-act=ver][data-v=base]");
  assert.equal(await page.locator("[data-act=brutal]").count(), 0, "no Brutal choice on a regular game");
  { const byName = t => page.locator(".chip").filter({ hasText: t }); const chips = { nth: i => byName(["<b>x</b>", "Ann", "Ben"][i]) }; await chips.nth(0).click(); await chips.nth(1).click(); await chips.nth(2).click(); }
  await page.click("[data-act=ver][data-v=v]");
  assert.equal(await page.getAttribute("[data-act=brutal][data-v='0']", "aria-pressed"), "true", "Regular to start");
  await page.click("[data-act=brutal][data-v='1']");
  await page.fill("#target", "50");
  await page.click("[data-act=start]");
  await page.locator(".ghead", { hasText: "Brutal" }).waitFor();
  const seat = async name => { const names = await page.locator(".prow .pname").allTextContents(); return names.findIndex(t => t.replace(/Deals|Leading/g, "").trim() === name); };
  // Ann flips 7 (1-7 = 28) and gives the 15 away to Ben
  await page.click(`.prow >> nth=${await seat("Ann")}`);
  for (const n of [1, 2, 3, 4, 5, 6, 7]) await page.click(`.card[data-n="${n}"]`);
  assert.equal(await page.textContent(".score strong"), "43");
  assert.equal(await page.getAttribute(".give [data-p=me]", "aria-pressed"), "true", "+15 to me to start");
  await page.click(".give button:has-text('Ben')");
  assert.equal(await page.textContent(".score strong"), "28");
  await shut(page);
  // Ben busts holding a -6
  await page.click(`.prow >> nth=${await seat("Ben")}`);
  await page.click(`.card[data-n="5"]`);
  await page.click("[data-act=sbust]");
  assert.ok(await page.isEnabled(`[data-act=mod][data-m="-6"]`), "minus cards still playable after a bust");
  await page.click(`[data-act=mod][data-m="-6"]`);
  assert.ok((await page.textContent(".score")).includes("−6"), "bust scores its minus cards");
  await shut(page);
  assert.ok((await page.textContent(`.prow >> nth=${await seat("Ben")}`)).includes("−15 from Ann"), "Ben's row shows the -15");
  // x: 2 with a -10 goes below zero
  await page.click(`.prow >> nth=${await seat("<b>x</b>")}`);
  await page.click(`.card[data-n="2"]`);
  await page.click(`[data-act=mod][data-m="-10"]`);
  assert.equal(await page.textContent(".score strong"), "−8");
  await shut(page);
  await page.click("[data-act=save]");
  await page.getByRole("heading", { name: "Round 2" }).waitFor();
  const tot = async name => (await page.textContent(`.prow >> nth=${await seat(name)} >> .ptotal`)).trim();
  assert.deepEqual([await tot("Ann"), await tot("Ben"), await tot("<b>x</b>")], ["28", "−21", "−8"]);
  // typed entry in Brutal takes a minus sign
  await page.click(`.prow >> nth=${await seat("<b>x</b>")}`);
  await page.click("[data-act=stype]");
  await page.click("[data-act=kclr]");
  await page.click(`[data-act=key][data-k="4"]`);
  await page.click("[data-act=ksign]");
  assert.equal(await page.textContent(".score strong"), "−4");
  await shut(page);
  // Ann reaches 58 of 50 and the game is over
  for (const [name, v] of [["Ann", "30"], ["Ben", "0"]]) {
    await page.click(`.prow >> nth=${await seat(name)}`);
    await page.click("[data-act=stype]");
    await page.click("[data-act=kclr]");
    for (const d of v) await page.click(`[data-act=key][data-k="${d}"]`);
    await shut(page);
  }
  await page.click("[data-act=save]");
  await page.locator(".result").waitFor();
  await page.click("nav a[data-tab=history]");
  assert.ok((await page.textContent(".gc >> nth=0")).includes("Brutal"), "history says Brutal");
  // Brutal has its own Stats filter, and Vengeance leaves it out
  await page.click("nav a[data-tab=stats]");
  await page.locator(".sver").waitFor();
  assert.deepEqual((await page.locator("[data-act=sver]").allTextContents()).map(t => t.trim()), ["All", "Regular", "Vengeance", "Brutal"]);
  await page.click("[data-act=sver][data-v=br]");
  await page.getByRole("heading", { name: "Ann leads with 1 win" }).waitFor();
  const benBr = (await page.locator(".pc", { hasText: "Ben" }).textContent()).replace(/\s+/g, "");
  assert.ok(benBr.includes("−21Points,alltime"), "Brutal points: " + benBr);
  // a game that averaged below zero: every point stays inside the chart
  const inside = await page.evaluate(() => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.style.width = "300px"; svg.dataset.v = JSON.stringify([[12, 1], [-10.5, 2], [4, 3]]);
    document.body.append(svg); drawSpark(svg);
    const ys = [...svg.querySelectorAll("circle")].map(el => +el.getAttribute("cy")); svg.remove();
    return ys;
  });
  assert.ok(inside.length === 3 && inside.every(v => v >= 0 && v <= 64), "trend points stay on the chart: " + inside);
  await page.click("[data-act=sver][data-v=v]");
  await page.getByRole("heading", { name: "Ben leads with 1 win" }).waitFor();
  await page.click("[data-act=sver][data-v=all]");

  // records: under All only the win streak; the rest per game type
  await page.click("[data-act=sver][data-v=all]");
  assert.deepEqual((await page.locator(".rec .rl").allTextContents()), ["Longest win streak"]);
  await page.click("[data-act=sver][data-v=base]");
  const recs = (await page.locator(".rec").allTextContents()).map(t => t.replace(/\s+/g, " ").trim());
  assert.ok(recs.some(t => t.startsWith("1 round") && t.includes("Fewest rounds to 200")), "fewest rounds: " + recs.join(" | "));
  assert.ok(recs.some(t => t.includes("Biggest comeback")), "comeback tile");

  // tonight's report
  await page.click("[data-act=report]");
  await page.getByRole("heading", { name: /Game night/ }).waitFor();
  const rk = (await page.locator(".report .rank li").allTextContents()).map(t => t.replace(/\s+/g, " ").trim());
  assert.ok(rk[0].replace(/\s+/g, "").startsWith("1Ann"), "Ann tops tonight: " + rk.join(" | "));
  assert.ok((await page.locator(".report .rgames li").count()) >= 5, "every game tonight is listed");
  assert.ok((await page.textContent(".report .rgames")).includes("ended early, not counted"), "uncounted games are marked");
  assert.ok(rk.every(t => !t.includes("points")), "mixed night: no points added across types: " + rk.join(" | "));
  const brHl = (await page.locator(".report .hls").last().textContent()).replace(/\s+/g, " ");
  assert.ok(brHl.includes("Busts most often") && brHl.includes("Ben, 50% of 2 rounds"), "bust rate in the report: " + brHl);
  const hh = await page.locator(".report h3").allTextContents();
  assert.ok(hh.includes("Highlights · Regular") && hh.includes("Highlights · Vengeance") && hh.includes("Highlights · Brutal"), "highlights per type: " + hh);
  assert.ok((await page.textContent(".report .rgames")).includes("Brutal"), "versions shown");
  await page.click("[data-act=rcopy]");
  await page.waitForFunction(() => document.querySelector("#rtext") || document.querySelector(".toast"));
  if (await page.isVisible("#rtext")) assert.ok((await page.inputValue("#rtext")).startsWith("Flip 7 game night"));
  await page.click("[data-act=report0]");
  await page.locator(".sver").waitFor();

  // backup copy: copied, or the select-it-yourself box
  await page.click("nav a[data-tab=setup]");
  await page.click("[data-act=copy]");
  await page.waitForFunction(() => document.querySelector("#backup") || document.querySelector(".toast"));
  if (await page.isVisible("#backup")) assert.ok((await page.inputValue("#backup")).startsWith("Date\tGame\tPlayer"));

  // dark theme look
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await page.click("nav a[data-tab=game]");

  assert.deepEqual(errors, []);
  console.log("e2e passed");
} finally {
  await browser.close();
  srv.kill();
}
