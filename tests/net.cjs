// Phones that talk to a real Postgres and PostgREST (see server.sh). Needs REST (its address) and PG (psql connection flags).
const { serve, chromium } = require("./kit.cjs"), path = require("path"), { execFileSync } = require("child_process");
const REST = process.env.REST, PG = process.env.PG.split(" "), REF = "abcdefghijabcdefghij", KEY = "sb_publishable_testtesttesttesttest_12345678";
const sql = (q, file) => execFileSync("psql", [...PG, "-v", "ON_ERROR_STOP=1", "-qAt", "-c", q].slice(0, file ? -2 : undefined), { input: file ? q : undefined, encoding: "utf8" }).trim();
const rpc = async (fn, a) => (await fetch(`${REST}/rpc/${fn}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a) })).json();
const net = { down: new Set(), seen: [] };
async function phone(b, name, o = {}) {
  const c = await b.newContext({ viewport: { width: 390, height: 800 }, permissions: ["clipboard-read", "clipboard-write"], ...o }), p = await c.newPage();
  p.setDefaultTimeout(9000); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.on("console", m => { if (/Content Security|CSP/i.test(m.text())) p.errs.push(m.text()); });
  // Watchers look every 4 or 12 seconds. The test needn't sit through that; nothing else is changed.
  await c.route("**/cloud.js", r => r.fulfill({ contentType: "text/javascript", body: require("fs").readFileSync(path.join(__dirname, "../site/cloud.js"), "utf8").replace("live ? 4000 : 12000", "live ? 700 : 1200").replace("got.length ? 400 : 3000", "got.length ? 100 : 500") }));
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
const wipe = () => sql("drop schema if exists flip7 cascade; drop function if exists public.f7_sync, public.f7_put, public.f7_share, public.f7_newcode, public.f7_stopcodes, public.f7_view, public.f7_inbox, public.f7_sit, public.f7_enter; notify pgrst, 'reload schema'");
module.exports = { REST, REF, KEY, sql, rpc, net, phone, step, type, round, scan, saved, until, wipe };
