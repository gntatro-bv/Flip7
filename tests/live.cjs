// The whole thing against a real Postgres and PostgREST (see server.sh): setting up, scoring, scanning, watching,
// losing the connection and changing phones. Needs REST (its address), PG (psql connection flags) and jsqr + pngjs.
const { serve, players, game, E, B, chromium } = require("./kit.cjs"), assert = require("assert"), path = require("path"), { execFileSync } = require("child_process");
const REST = process.env.REST, PG = process.env.PG.split(" "), REF = "abcdefghijabcdefghij", KEY = "sb_publishable_testtesttesttesttest_12345678";
const sql = (q, file) => execFileSync("psql", [...PG, "-v", "ON_ERROR_STOP=1", "-qAt", "-c", q].slice(0, file ? -2 : undefined), { input: file ? q : undefined, encoding: "utf8" }).trim();
const rpc = async (fn, a) => (await fetch(`${REST}/rpc/${fn}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a) })).json();
const net = { down: new Set(), seen: [] };
async function phone(b, name, o = {}) {
  const c = await b.newContext({ viewport: { width: 390, height: 800 }, permissions: ["clipboard-read", "clipboard-write"], ...o }), p = await c.newPage();
  p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.on("console", m => { if (/Content Security|CSP/i.test(m.text())) p.errs.push(m.text()); });
  // Watchers look every 4 or 12 seconds. The test needn't sit through that; nothing else is changed.
  await c.route("**/cloud.js", r => r.fulfill({ contentType: "text/javascript", body: require("fs").readFileSync(path.join(__dirname, "../site/cloud.js"), "utf8").replace("live ? 4000 : 12000", "live ? 700 : 1200") }));
  // Supabase's front door: checks the key, then hands the call to PostgREST.
  await c.route("https://*.supabase.co/**", async r => {
    if (net.down.has(name)) return r.abort();
    const q = r.request(), cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (q.headers().apikey !== KEY) return r.fulfill({ status: 401, headers: cors, body: '{"message":"Invalid API key"}' });
    const x = await fetch(REST + new URL(q.url()).pathname.replace("/rest/v1", ""), { method: "POST", headers: { "content-type": "application/json" }, body: q.postData() }), t = await x.text();
    net.seen.push({ name, fn: q.url().split("/").pop(), len: t.length, body: t }); await r.fulfill({ status: x.status, headers: { ...cors, "content-type": "application/json" }, body: t });
  });
  return p;
}
const step = async (n, f) => { const t = Date.now(); await f(); console.log("ok  ", n, `(${((Date.now() - t) / 1000).toFixed(1)}s)`); };
const type = async (p, i, v) => { await p.click(`.prow >> nth=${i}`); if (v === "B") await p.click("[data-act=sbust]"); else { for (const k of String(v).replace("F", "")) await p.click(`[data-act=key][data-k="${k}"]`); if (String(v).endsWith("F")) await p.click("[data-act=sf7]"); } await p.click("[data-act=done]"); if (await p.locator(".sheet").count()) await p.click(".sheet .x"); };
const round = async (p, ...vs) => { for (let i = 0; i < vs.length; i++) await type(p, i, vs[i]); await p.click("[data-act=save]"); };
const scan = async p => { const { PNG } = require("pngjs"), img = PNG.sync.read(await p.locator(".qcard").screenshot()); return require("jsqr")(new Uint8ClampedArray(img.data), img.width, img.height)?.data; };
const saved = like => +sql(`select count(*) from flip7.docs where path like '${like}' and body is not null`);
const until = async (f, ms = 9000) => { const t = Date.now(); for (;;) { try { if (await f()) return; } catch { } if (Date.now() - t > ms) throw new Error("never happened: " + f); await new Promise(r => setTimeout(r, 100)); } };
(async () => {
  const s = await serve(path.join(__dirname, "../site")), b = await chromium.launch(); let bad = 0;
  try {
    sql("drop schema if exists flip7 cascade; drop function if exists public.f7_sync, public.f7_put, public.f7_share, public.f7_newcode, public.f7_stopcodes, public.f7_view; notify pgrst, 'reload schema'");
    const own = await phone(b, "owner"); let script, link1, link2, w1, w2;
    await step("keeps score with nothing connected, and says so", async () => {
      await own.goto(s.url); for (const n of ["Ann", "Ben", "Cal"]) { await own.fill("#newname", n); await own.press("#newname", "Enter"); }
      await own.click("[data-act=ver][data-v=base]"); assert.match(await own.innerText("#main"), /only on this phone/); await own.click("[data-act=start]");
      await own.click("nav >> text=Setup"); await own.click("[data-act=mode][data-v=type]"); await own.click("[data-act=auto]"); await own.click("nav >> text=Game");
      await round(own, 150, 20, "B"); await round(own, 60, "30F", 10); await own.waitForSelector(".result .win"); assert.match(await own.textContent(".result .win"), /Ann won with 210/);
      await own.click("#qrb"); assert.match(await own.textContent("#toast"), /Connect a project first/);
    });
    const fill = async (u, k) => { await own.fill("#cu", u); await own.fill("#ck", k); await own.click("[data-act=connect]"); await own.waitForSelector(".steps3 .odd"); return own.textContent(".steps3 .odd"); };
    await step("connecting: each mistake is named", async () => {
      await own.click("nav >> text=Setup"); assert.match(await fill("hello", KEY), /address of your Supabase project/); assert.match(await fill(`https://supabase.com/dashboard/project/${REF}/editor`, ""), /publishable key/);
      assert.match(await fill(`https://${REF}.supabase.co`, "sb_secret_abcdefgh"), /should never leave Supabase/); assert.equal(await own.inputValue("#ck"), "");
      await own.fill("#ck", KEY + "x"); await own.click("[data-act=connect]"); await until(async () => /didn't accept that key/.test(await own.textContent(".steps3 .odd")));
      await own.fill("#ck", KEY); await own.click("[data-act=connect]"); await until(async () => /script hasn't been run/.test(await own.textContent(".steps3 .odd")));
      net.down.add("owner"); await own.click("[data-act=connect]"); await until(async () => /Couldn't reach/.test(await own.textContent(".steps3 .odd"))); net.down.delete("owner");
    });
    await step("the copied script runs, and the games on the phone move online", async () => {
      await own.click("[data-act=sqlcopy]"); await until(async () => /Script copied/.test(await own.textContent("#toast"))); script = await own.evaluate(() => navigator.clipboard.readText()); assert.doesNotMatch(script, /\{\{/); assert.ok(!script.includes(await own.evaluate(() => JSON.parse(localStorage["flip7-cloud"]).owner)), "the script holds the key itself"); sql(script, true); await new Promise(r => setTimeout(r, 500));
      await own.click("[data-act=connect]"); await own.waitForSelector(".qrgo", { timeout: 8000 }); await until(() => saved("players/%") === 3 && saved("games/%") === 1 && saved("settings/%") === 1); await own.click("nav >> text=Game"); assert.match(await own.textContent(".result .win"), /Ann won with 210/); assert.doesNotMatch(await own.innerText("#main"), /only on this phone/); assert.equal((await own.innerText("#net")).trim(), "");
    });
    await step("every opening is a new random code that really scans", async () => {
      await own.click("#qrb"); await own.waitForSelector(".qrs"); link1 = await scan(own); assert.ok(link1?.startsWith(s.url.replace("index.html", "") ), "scanned: " + link1); await own.click("[data-act=qrclose]"); await own.click("#qrb"); await own.waitForSelector(".qrs"); link2 = await scan(own); await own.click("[data-act=qrclose]");
      assert.ok(link2 && link1 !== link2); console.log("      link is", link1.length, "characters"); assert.equal(+sql("select count(*) from flip7.codes"), 2); assert.equal(+sql(`select count(*) from flip7.codes where code_hash = '${link1.split(".").at(-2)}'`), 0, "codes are kept hashed");
    });
    let tv; const share = async (p, k) => { await p.evaluate(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true })); await p.click("#qrb"); await p.click(`[data-act=qrsend][data-v="${k}"]`); await until(async () => /Copied/.test(await p.textContent(`[data-act=qrsend][data-v="${k}"]`))); const t = await p.evaluate(() => navigator.clipboard.readText()); await p.click("[data-act=qrclose]"); return t; };
    await step("the TV link opens the TV screen, whose own code opens the ordinary page", async () => {
      const url = await share(own, "/tv"), plain = await share(own, ""); assert.match(url, /\/tv$/); assert.doesNotMatch(plain, /tv/); tv = await phone(b, "tv", { viewport: { width: 1280, height: 720 } }); await tv.goto(url); await tv.waitForSelector(".tvst .board.won"); assert.match(await tv.innerText(".board"), /Ann won!/i);
      const { PNG } = require("pngjs"), img = PNG.sync.read(await tv.locator(".tvqr").screenshot()); assert.equal(require("jsqr")(new Uint8ClampedArray(img.data), img.width, img.height)?.data, url.replace(/\/tv$/, ""));
    });
    await step("both codes open the live page, with nothing to change a score", async () => {
      w1 = await phone(b, "w1"); w2 = await phone(b, "w2", { viewport: { width: 1280, height: 800 } }); await w1.goto(link1); await w2.goto(link2);
      for (const w of [w1, w2]) { await w.waitForSelector(".board.won"); assert.match(await w.innerText(".board"), /Ann won!/i); assert.equal(await w.locator("[data-act=enter],[data-act=fix],[data-act=undo],[data-act=start],[data-act=rematch],[data-act=del],input").count(), 0); assert.equal(await w.locator("#qrb").isVisible(), false); }
      assert.equal(await w1.evaluate(() => Object.keys(localStorage).filter(k => !k.startsWith("flip7-guest-")).length), 0, "leaves nothing of a scorebook on their phone");
    });
    await step("a new game shows up by itself, score by score", async () => {
      await own.click("[data-act=rematch]"); await w1.waitForSelector(".onair", { timeout: 14000 }); assert.match(await w1.innerText(".board"), /0 of 3 scored/i); assert.match(await w1.innerText(".lrow >> nth=1"), /Ben[\s\S]*Deals/);
      await type(own, 1, "45F"); await until(async () => /Flip 7!/.test(await w1.innerText("#shout"))); assert.match(await w1.innerText("#shout"), /Ben/); await until(async () => (await w1.innerText(".lrow >> nth=0 >> .ltot")) === "60"); assert.match(await w1.innerText(".lrow >> nth=0"), /Ben/);
      await type(own, 0, "B"); await type(own, 2, 12); await own.click("[data-act=save]"); await until(async () => /Round 2/i.test(await w2.innerText(".bhead"))); await until(async () => /Round 2/i.test(await tv.innerText(".bhead")) && /60/.test(await tv.innerText(".lrow >> nth=0"))); assert.match(await w2.innerText(".cols"), /Biggest round/);
    });
    await step("tapping a name shows this game, tonight and all time; Back returns", async () => {
      await w1.click(".lrow >> nth=0"); await w1.waitForSelector(".pname2"); const t = await w1.innerText("#main"); assert.match(t, /Ben/); assert.match(t, /This game[\s\S]*60[\s\S]*Tonight[\s\S]*Finished games only[\s\S]*All time/); assert.match(t, /Against each player/); assert.doesNotMatch(t, /NaN|undefined|null/);
      await w1.click(".vsl a >> nth=0"); await until(async () => /Ann/.test(await w1.textContent(".pname2"))); await w1.click("a.btn >> text=Back"); await w1.waitForSelector(".board"); await w1.click("nav >> text=All time"); await w1.waitForSelector("#rankl"); assert.equal(await w1.locator("#range,.mintog,[data-act=report]").count(), 0); await w1.click("#rankl a >> nth=0"); await w1.waitForSelector(".pname2"); await w1.click("a.btn >> text=Back"); await w1.waitForSelector("#rankl"); await w1.reload(); await w1.waitForSelector("#rankl"); await w1.click("nav >> text=Live"); await w1.waitForSelector(".board");
    });
    await step("the last round: needs, a win, then the podium", async () => {
      await round(own, 80, 100, 5); await until(async () => /Needs \d+ to win/.test(await w1.innerText(".board"))); await round(own, 0, 45, 3); await until(async () => /Ben wins!/i.test(await w1.innerText("#shout")), 14000); await w1.waitForSelector(".pod"); assert.match(await w1.innerText(".pod .p1"), /Ben[\s\S]*205/); assert.match(await w1.innerText("#main"), /Tonight's standings[\s\S]*Tonight's highlights/);
    });
    await step("a watcher's copy never holds an older game", async () => {
      const g = { id: "oldgame", created: Date.now() - 9 * 864e5, target: 200, ids: ["x1", "x2"], rounds: [{ x1: { s: 177 }, x2: { s: 20 } }, { x1: { s: 61 }, x2: { s: 3 } }], draft: {}, status: "done", winners: ["x1"] };
      await own.click("nav >> text=Setup"); await own.fill("#paste", "FLIP7 " + JSON.stringify({ players: { x1: { name: "Zed", created: 5 }, x2: { name: "ann", created: 6 } }, games: { oldgame: g } })); await own.click("[data-act=bring]"); assert.match(await own.textContent("#toast"), /Added 1 game and 1 player/); await until(() => /Zed/.test(sql("select shown from flip7.book")));
      const v = JSON.parse(sql("select shown from flip7.book")); assert.ok(!v.games.some(x => x.id === "oldgame")); assert.equal(v.stats.base.n, 3); assert.equal(Object.values(v.stats.base.st).find(x => x.bestRound === 177).wins, 1); await w1.click("nav >> text=All time"); await until(async () => /Zed/.test(await w1.innerText("#main")), 14000);
    });
    await step("a code can't be used to read or change the scorebook", async () => {
      const code = link1.split(".").at(-2); for (const k of [code, KEY, "", null]) { assert.equal((await rpc("f7_sync", { p_key: k, p_since: 0 })).ok, false); assert.equal((await rpc("f7_put", { p_key: k, p_path: "players/x1", p_body: { name: "hacked" }, p_u: 9e15 })).ok, false); assert.equal((await rpc("f7_share", { p_key: k, p_shown: {} })).ok, false); assert.equal((await rpc("f7_newcode", { p_key: k })).ok, false); assert.equal((await rpc("f7_stopcodes", { p_key: k })).ok, false); }
      assert.equal((await rpc("f7_view", { p_code: code.replace(/.$/, c => (c === "0" ? "1" : "0")) })).ok, false); assert.ok((await fetch(REST + "/docs")).status >= 400); assert.equal(+sql("select count(*) from flip7.codes"), 4);
    });
    await step("no signal: scoring goes on, even after closing the page, and catches up", async () => {
      net.down.add("owner"); await own.click("nav >> text=Game"); await own.click("[data-act=rematch]"); await round(own, 11, 22, 33); await own.waitForTimeout(300); await own.reload(); await own.waitForSelector(".prow", { timeout: 6000 }); assert.match(await own.innerText(".rank"), /33/); await round(own, 1, 2, 3); await own.click("#qrb"); await until(async () => /needs a connection/.test(await own.textContent("#qr"))); await own.click("[data-act=qrclose]");
      const before = saved("games/%"); net.down.delete("owner"); await own.evaluate(() => dispatchEvent(new Event("online"))); await until(() => saved("games/%") === before + 1); const g = JSON.parse(sql("select body from flip7.docs where path like 'games/%' and body->>'status' = 'active'")); assert.equal(g.rounds.length, 2); await until(async () => (await own.innerText("#net")).trim() === "");
      await w1.click("nav >> text=Live"); await until(async () => /Round 3/i.test(await w1.innerText(".bhead")), 15000);
    });
    await step("a watcher who loses signal is told, then catches up", async () => {
      net.down.add("w1"); await until(async () => /Lost the connection/.test(await w1.innerText("#net")), 9000); net.down.delete("w1"); await until(async () => (await w1.innerText("#net")).trim() === "", 9000); assert.ok(await w1.locator(".board").count());
    });
    await step("4 AM: a code past its time stops, and one still good doesn't", async () => {
      const id = link1.split(".").at(-2); sql(`update flip7.codes set until = now() - interval '1 second' where code_hash = flip7.hash('${id}')`); await until(async () => /stopped working/.test(await w1.innerText("#main")), 9000); assert.doesNotMatch(await w1.innerText("body"), /Ann|Ben/); assert.ok(await w2.locator(".board").count());
      const at = +(await rpc("f7_newcode", { p_key: await own.evaluate(() => JSON.parse(localStorage["flip7-cloud"]).owner) })).until, d = new Date(at), tz = await own.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone); assert.equal(d.toLocaleTimeString("en-US", { timeZone: tz, hour12: false, hour: "2-digit", minute: "2-digit" }), "04:00"); assert.ok(at > Date.now() && at - Date.now() <= 25 * 36e5);
    });
    await step("Stop all codes cuts everyone off", async () => { await own.click("nav >> text=Setup"); await own.click("[data-act=qrstop]"); assert.ok(await w2.locator(".board").count()); await own.click("[data-act=qrstop]"); await until(async () => /stopped working/.test(await w2.innerText("#main")), 9000); await until(async () => /new TV link/.test(await tv.innerText("#main")), 9000); });
    await step("a project put back to an earlier day gets its missing games back", async () => {
      const n = saved("games/%"); sql("delete from flip7.docs where path in (select path from flip7.docs where path like 'games/%' limit 2); update flip7.book set rev = 1"); assert.equal(saved("games/%"), n - 2); await own.reload(); await own.waitForSelector(".prow, .online"); await until(() => saved("games/%") === n);
    });
    await step("a new phone takes over with everything, and the old one stops", async () => {
      const two = await phone(b, "two"); await two.goto(s.url + "#setup"); await two.waitForSelector("#cu"); await two.fill("#cu", `https://${REF}.supabase.co`); await two.fill("#ck", KEY); await two.click("[data-act=connect]"); await until(async () => /script from another phone/.test(await two.textContent(".steps3 .odd")));
      await two.click("[data-act=sqlcopy]"); await until(async () => /Script copied/.test(await two.textContent("#toast"))); sql(await two.evaluate(() => navigator.clipboard.readText()), true); await new Promise(r => setTimeout(r, 400)); await two.click("[data-act=connect]"); await two.waitForSelector(".qrgo"); await two.click("nav >> text=History"); await until(async () => (await two.locator(".gc").count()) === saved("games/%") - 1); assert.match(await two.innerText("#main"), /Zed 238/);
      const old = saved("%"); await own.reload(); await until(async () => /isn't the scorekeeper any more/.test(await own.innerText("#net"))); await own.click("nav >> text=Game"); await type(own, 0, 5).catch(() => { }); await own.waitForTimeout(400); assert.equal(saved("%"), old); assert.doesNotMatch(sql("select body->'draft' from flip7.docs where body->>'status' = 'active'"), /"s": 5\b/); assert.equal(two.errs.length, 0, two.errs[0]);
      // Everything, copied out of one phone and pasted into an empty one.
      await two.click("nav >> text=Setup"); await two.click("[data-act=allcopy]"); await until(async () => /Copied everything/.test(await two.textContent("#toast"))); const all = await two.evaluate(() => navigator.clipboard.readText()), three = await phone(b, "three"); await three.goto(s.url + "#setup"); await three.waitForSelector("#paste"); await three.fill("#paste", all); await three.click("[data-act=bring]"); await three.click("nav >> text=History"); await until(async () => (await three.locator(".gc").count()) === saved("games/%") - 1);
      const strip = p => p.evaluate(() => [...document.querySelectorAll(".gc .meta,.gc .who")].map(e => e.textContent.replace(/\s+/g, " ").trim())); await two.click("nav >> text=History"); await two.waitForSelector(".gc"); assert.deepEqual(await strip(three), await strip(two)); await three.click("nav >> text=Setup"); await three.fill("#paste", "nonsense {"); await three.click("[data-act=bring]"); assert.match(await three.textContent("#toast"), /isn't a copy/);
    });
    for (const [n, p] of Object.entries({ own, w1, w2, tv })) assert.equal(p.errs.length, 0, n + ": " + p.errs[0]);
    const polls = net.seen.filter(x => x.fn === "f7_view"), same = polls.filter(x => x.len < 60); console.log(`      ${polls.length} looks by watchers, ${same.length} answered in under 60 bytes; the biggest was ${Math.max(...polls.map(x => x.len))} bytes`);
    console.log("all pass");
  } catch (e) { bad = 1; console.log("BUG ", String(e.stack).split("\n").slice(0, 14).join("\n      ")); }
  await b.close(); s.close(); process.exit(bad);
})();
