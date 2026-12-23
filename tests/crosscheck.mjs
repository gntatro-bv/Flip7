// The stats worked out a second time, a different way, and compared on thousands of random games.
import fs from "node:fs"; import vm from "node:vm"; import assert from "node:assert/strict";
const ctx = {}; ctx.globalThis = ctx; vm.runInNewContext(fs.readFileSync(new URL("../site/logic.js", import.meta.url), "utf8"), ctx);
const F7 = ctx.F7;
let seed = 12345; const R = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const I = n => Math.floor(R() * n), names = ["a", "b", "c", "d", "e", "f", "g"];
function mk(i) {
  const v = R() < .35, br = v && R() < .5, ids = [...names].sort(() => R() - .5).slice(0, 2 + I(6));
  const rounds = Array.from({ length: 1 + I(10) }, () => Object.fromEntries(ids.map(id => {
    const b = R() < .3, f = !b && R() < .1, e = { b, f, s: b ? (br && R() < .4 ? -2 * (1 + I(5)) : 0) : I(70) - (br ? 20 : 0) + (f ? 15 : 0) };
    if (br && f && R() < .5) { e.s -= 15; e.g15 = ids.filter(x => x !== id)[I(ids.length - 1)]; }
    if (R() < .2) e.fz = 1; if (R() < .2) e.f3 = 1 + I(3);
    return [id, e];
  })));
  const g = { id: "g" + i, created: 1e12 + i * 1e6, target: R() < .8 ? 200 : 100, ids, rounds, draft: {}, status: "active", winners: [] };
  if (v) g.v = true; if (br) g.br = true;
  g.status = F7.status(g).over ? "done" : R() < .3 ? "ended" : "active";
  return g;
}
// second version: flat list of score rows
const flat = g => g.rounds.flatMap((r, k) => g.ids.map(id => { let p = r[id].b ? Math.min(0, r[id].s) : r[id].s; for (const o of g.ids) if (r[o].g15 === id && r[o].f && !r[o].b) p -= 15; return { g, k, id, e: r[id], p }; }));
let games = 0;
for (let round = 0; round < 400; round++) {
  const gs = Array.from({ length: I(25) }, (_, i) => mk(i)); games += gs.length;
  const done = gs.filter(g => g.status === "done"), rows = done.flatMap(flat), players = names.map(id => ({ id }));
  const tot = (g, id) => flat(g).filter(x => x.id === id).reduce((n, x) => n + x.p, 0);
  for (const g of gs) for (const id of g.ids) assert.equal(F7.totals(g)[id], tot(g, id));
  for (const g of done) { const top = Math.max(...g.ids.map(id => tot(g, id))); assert.ok(top >= g.target); assert.equal(g.ids.filter(id => tot(g, id) === top).length, 1); }
  const st = F7.stats(gs, players);
  for (const id of names) {
    const mine = rows.filter(r => r.id === id), pg = done.filter(g => g.ids.includes(id)), s = st[id], p200 = pg.filter(g => g.target === 200);
    const wins = pg.filter(g => g.ids.every(o => o === id || tot(g, o) < tot(g, id))).length;
    const pct = (a, b) => (b ? Math.round(a / b * 100) : null), sum = a => a.reduce((x, y) => x + y, 0);
    const beat = pg.map(g => { const o = g.ids.filter(x => x !== id); return sum(o.map(x => (Math.sign(tot(g, id) - tot(g, x)) + 1) / 2)) / o.length; });
    assert.deepEqual([s.games, s.wins, s.rounds, s.pts, s.busts, s.flip7, s.fz, s.f3], [pg.length, wins, mine.length, sum(mine.map(r => r.p)), mine.filter(r => r.e.b).length, mine.filter(r => r.e.f).length, sum(mine.map(r => r.e.fz || 0)), sum(mine.map(r => r.e.f3 || 0))]);
    assert.deepEqual([s.winPct, s.bustPct, s.f7Pct], [pct(wins, pg.length), pct(s.busts, mine.length), pct(s.flip7, mine.length)]);
    assert.equal(s.bestRound, mine.length ? Math.max(...mine.map(r => r.p)) : null);
    assert.equal(s.bestFinal, p200.length ? Math.max(...p200.map(g => tot(g, id))) : null);
    assert.equal(s.avgFinal, p200.length ? Math.round(sum(p200.map(g => tot(g, id))) / p200.length) : null);
    assert.ok(s.beatPct === null ? !pg.length : Math.abs(s.beatPct - sum(beat) / pg.length * 100) <= .5001);
    assert.equal(s.avg, mine.length ? Math.round(sum(mine.map(r => r.p)) / mine.length * 10) / 10 : null);
  }
  const h = F7.h2h(gs);
  for (const a of names) for (const b of names) if (a !== b) { const both = done.filter(g => g.ids.includes(a) && g.ids.includes(b)); const c = h[a]?.[b] || { w: 0, l: 0 }; assert.deepEqual([c.w, c.l], [both.filter(g => tot(g, a) > tot(g, b)).length, both.filter(g => tot(g, a) < tot(g, b)).length]); }
  for (const g of gs) { const r = F7.race(g); let who = null, ch = 0; for (let k = 0; k <= g.rounds.length; k++) { const part = { ...g, rounds: g.rounds.slice(0, k) }; for (const id of g.ids) assert.equal(r.lines[id][k], tot(part, id)); const sorted = [...g.ids].sort((x, y) => tot(part, y) - tot(part, x)); if (k && tot(part, sorted[0]) > tot(part, sorted[1])) { if (who && who !== sorted[0]) ch++; who = sorted[0]; } } assert.equal(r.changes, ch); }
  const rec = F7.records(gs, 0), d200 = done.filter(g => g.target === 200), mx = a => (a.length ? Math.max(...a) : undefined);
  assert.equal(rec.bigRound?.v, mx(rows.map(r => r.p)));
  assert.equal(rec.bigGame?.v, mx(d200.flatMap(g => g.ids.map(id => tot(g, id)))));
  assert.equal(rec.fewest?.v, d200.length ? Math.min(...d200.map(g => g.rounds.length)) : undefined);
  assert.equal(rec.mostF7?.v, mx(done.flatMap(g => g.ids.map(id => g.rounds.filter(r => r[id].f).length)).filter(Boolean)));
  let str = 0; for (const id of names) { let c = 0; for (const g of done.filter(g => g.ids.includes(id))) { c = g.ids.every(o => o === id || tot(g, o) < tot(g, id)) ? c + 1 : 0; str = Math.max(str, c); } } assert.equal(rec.streak?.v || 0, str);
  let cb = 0; for (const g of done) { const w = F7.winnersOf(g)[0]; for (let k = 1; k <= g.rounds.length; k++) { const part = { ...g, rounds: g.rounds.slice(0, k) }; cb = Math.max(cb, Math.max(...g.ids.map(x => tot(part, x))) - tot(part, w)); } } assert.equal(rec.comeback?.v || 0, cb);
  const text = F7.backup(gs, players.map(p => ({ ...p, name: p.id }))).split("\n"); assert.ok(text.every(l => l.split("\t").length === text[0].split("\t").length)); assert.equal(text.length - 1, gs.filter(g => g.status !== "active").reduce((n, g) => n + g.ids.length, 0));
}
// Needs X to win: scoring exactly that wins, one less doesn't (everyone still to score gets 0).
let tried = 0;
for (let i = 0; i < 20000; i++) {
  const g = mk(i); if (g.br || g.status !== "active") continue;
  for (const id of g.ids) if (R() < .4) g.draft[id] = { s: I(60), b: false, f: false };
  const need = F7.needs(g), far = Math.max(...g.ids.map(id => F7.totals(g)[id] + (g.draft[id]?.s || 0))) < g.target * .75; assert.equal(need === null, far); if (!need) continue;
  for (const id of g.ids) { const wins = s => { const st = F7.status({ ...g, rounds: [...g.rounds, Object.fromEntries(g.ids.map(o => [o, o === id ? { s } : g.draft[o] || { s: 0 }]))] }); return st.over && st.winners[0] === id; }; assert.ok(wins(need[id])); if (need[id] > 0) assert.ok(!wins(need[id] - 1)); tried++; }
}
assert.ok(tried > 1000); console.log("needs-to-win ok:", tried, "cases");
assert.equal(F7.cardScore({ n: [6, 7, 8, 9, 10, 11, 12], m: [2, 4, 6, 8, 10], x2: true }).s, F7.MOST.base); assert.equal(F7.cardScore({ n: [8, 9, 10, 11, 12, 13], m: [], l13: true }).s, F7.MOST.v);
console.log("cross-check ok:", games, "random games");
