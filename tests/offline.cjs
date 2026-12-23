// With no signal at all the scorekeeper still opens, and a new version is picked up the next time there is one.
const { serve, chromium } = require("./kit.cjs"), assert = require("assert"), path = require("path"), fs = require("fs"), os = require("os");
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "f7site-")); fs.cpSync(path.join(__dirname, "../site"), dir, { recursive: true });
  const s = await serve(dir), b = await chromium.launch(), c = await b.newContext({ viewport: { width: 390, height: 800 } }), p = await c.newPage(), errs = []; let bad = 0;
  p.on("pageerror", e => errs.push(e.message));
  try {
    await p.goto(s.url); await p.evaluate(async () => { await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready; }); await p.waitForFunction(() => navigator.serviceWorker.controller);
    for (const n of ["Ann", "Ben"]) { await p.fill("#newname", n); await p.press("#newname", "Enter"); }
    await p.click("[data-act=ver][data-v=base]"); await p.click("[data-act=start]");
    fs.writeFileSync(dir + "/logic.js", fs.readFileSync(dir + "/logic.js", "utf8") + "\nglobalThis.F7NEW = 1;"); await p.reload(); assert.equal(await p.evaluate(() => globalThis.F7NEW), 1, "an update waits for a second visit");
    await c.setOffline(true); await p.reload(); await p.waitForSelector(".prow"); assert.equal(await p.locator(".prow").count(), 2); assert.equal(await p.evaluate(() => globalThis.F7NEW), 1, "went back to the old version offline");
    assert.ok(await p.evaluate(async () => { await document.fonts.load("20px 'Lilita One'"); return document.fonts.check("20px 'Lilita One'") && [...document.fonts].some(f => /Lilita/.test(f.family) && f.status === "loaded"); }), "lettering missing offline");
    assert.match(await p.evaluate(() => F7Cloud.script()), /create schema/i); assert.equal(errs.length, 0, errs[0]); console.log("all pass");
  } catch (e) { bad = 1; console.log("BUG ", String(e.stack).split("\n").slice(0, 5).join("\n      ")); }
  await b.close(); s.close(); process.exit(bad);
})();
