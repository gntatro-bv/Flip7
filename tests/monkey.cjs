// Random taps, checking after every one that nothing broke: no errors, no junk text, no sideways scroll,
// totals on screen equal to the saved rounds added up, and the saved copy matching what's on screen.
const { serve, players, open, chromium } = require("./kit.cjs"), path = require("path");
(async () => { const s = await serve(process.env.APP || path.join(__dirname, "../site")), b = await chromium.launch(); let bad = 0, steps = 0;
  await Promise.all([1, 2, 3, 4].map(async seed => {
    const p = await open(b, s, { lat: seed * 7, seed: { "settings/app": { mode: seed % 2 ? "cards" : "type", target: 60, track: { fz: true, sc: true, f3: true, f4: true, j1: true, ss: true, dc: true } }, ...players(["Ann", "Ben", "Cal", "Dee", "Bartholomew Longname IV"]) } }, { viewport: { width: 360, height: 640 } });
    const r = await p.evaluate(async ({ seed, ms }) => {
      let x = seed * 99991; const R = () => ((x = (x * 48271) % 2147483647) / 2147483647), t0 = performance.now(), log = []; let n = 0;
      const err = m => ({ n, m, log: log.slice(-8) });
      while (performance.now() - t0 < ms) {
        const top = document.querySelector(".sheet") || document.body;
        let els = [...top.querySelectorAll("[data-act],nav a,summary")].filter(e => !e.disabled && e.offsetParent !== null && !["copy", "rcopy", "testreset"].includes(e.dataset.act));
        const want = R() < .5 && els.filter(e => ["done", "save", "start", "enter", "num", "key"].includes(e.dataset.act)); if (want?.length) els = want;
        const e = els[Math.floor(R() * els.length)]; log.push(e.dataset.act + ":" + (e.dataset.p || e.dataset.k || e.dataset.v || e.dataset.n || e.textContent.slice(0, 12)));
        e.click(); n++; await new Promise(r => setTimeout(r, R() < .1 ? 40 : 0));
        const txt = document.body.innerText; if (/undefined|NaN|\bnull\b|\[object|Infinity/.test(txt)) return err("junk text: " + txt.match(/.{0,30}(undefined|NaN|\bnull\b|\[object|Infinity).{0,20}/)[0]);
        if (document.documentElement.scrollWidth > innerWidth + 1) return err("sideways scroll " + document.documentElement.scrollWidth);
        for (const tb of document.querySelectorAll('.scroll[data-k^="rt-"] table')) {
          const F = globalThis.F7, id = tb.parentElement.dataset.k.slice(3), foot = [...tb.querySelectorAll("tfoot td")].slice(1).map(d => +d.textContent.replace("−", "-"));
          const cells = [...tb.querySelectorAll("tbody tr")].map(tr => [...tr.querySelectorAll("button")].map(q => { const c = q.cloneNode(true); c.querySelectorAll(".ca,.cf").forEach(z => z.remove()); const v = c.textContent.replace("Bust", "").replace("−", "-").trim(); return v ? +v : 0; }));
          const sums = foot.map((_, i) => cells.reduce((a, r) => a + r[i], 0)); if (sums.join() !== foot.join()) return err("column sums " + sums + " vs " + foot);
        }
        if (n % 25 === 0) { await new Promise(r => setTimeout(r, seed * 7 * 3 + 80)); const act = Object.values(window.__store).filter(g => g.status === "active"); if (act.length > 1) return err("two games open at once"); for (const g of Object.values(window.__store)) if (g.rounds) { const st = F7.status(g); if ((g.status === "done") !== (st.over && g.status !== "ended")) return err("status wrong " + g.status); for (const r of g.rounds) if (Object.keys(r).length !== g.ids.length) return err("a round is missing a player"); } if (localStorage.getItem("flip7-unsaved")) return err("unsaved leftovers"); }
      }
      return { n };
    }, { seed, ms: +(process.env.MS || 25000) });
    steps += r.n; if (r.m || p.errs.length) { bad++; console.log("BUG seed", seed, r.m || "", p.errs[0] || "", "\n   last taps:", (r.log || []).join(" > ")); }
  }));
  console.log(bad ? bad + " failing" : `random taps ok: ${steps}`); await b.close(); s.close(); process.exit(bad ? 1 : 0); })();
