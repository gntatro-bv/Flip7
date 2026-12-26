import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const ctx = { globalThis: {} };
ctx.globalThis = ctx;
vm.runInNewContext(fs.readFileSync(new URL("../site/logic.js", import.meta.url), "utf8"), ctx);
const F7 = ctx.F7;

let n = 0;
const deq = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, m);
const t = (name, fn) => { fn(); n++; console.log("ok", name); };

t("cardScore doubles numbers only, then adds mods and Flip 7 bonus", () => {
  const r = F7.cardScore({ n: [1, 3, 4, 8, 9, 12, 0], m: [4], x2: true });
  assert.equal(r.s, 37 * 2 + 4 + 15);
  assert.equal(r.f, true);
});
t("cardScore plain", () => {
  const r = F7.cardScore({ n: [5, 6], m: [], x2: false });
  assert.equal(r.s, 11);
  assert.equal(r.f, false);
});
t("cardScore mods without x2", () => {
  assert.equal(F7.cardScore({ n: [12], m: [2, 10], x2: false }).s, 24);
});

const g = (rounds, target = 200, extra = {}) => ({ ids: ["a", "b", "c"], target, rounds, status: "active", ...extra });
const r = (a, b, c, o = {}) => ({ a: { s: a, ...(o.a || {}) }, b: { s: b, ...(o.b || {}) }, c: { s: c, ...(o.c || {}) } });

t("totals", () => {
  deq({ ...F7.totals(g([r(10, 20, 0), r(5, 5, 5)])) }, { a: 15, b: 25, c: 5 });
});
t("status: not over below target", () => {
  const s = F7.status(g([r(100, 50, 0)]));
  assert.equal(s.over, false);
});
t("status: unique top at target ends the game", () => {
  const s = F7.status(g([r(150, 50, 0), r(60, 200, 0)]));
  assert.equal(s.over, true);
  deq([...s.winners], ["b"]);
});
t("status: highest wins even if another also passed", () => {
  const s = F7.status(g([r(210, 230, 0)]));
  deq([...s.winners], ["b"]);
});
t("status: tie at the top past target keeps going", () => {
  const s = F7.status(g([r(205, 205, 300 - 299)]));
  assert.equal(s.over, false);
  assert.equal(s.tie, true);
});
t("status: editing a round back under target reopens", () => {
  const s = F7.status(g([r(150, 0, 0), r(10, 0, 0)]));
  assert.equal(s.over, false);
});

t("counts", () => {
  assert.equal(F7.counts({ status: "done" }), true);
  assert.equal(F7.counts({ status: "active" }), false);
  assert.equal(F7.counts({ status: "ended", counted: true }), false, "a game ended early never counts, even one marked counted before");
  assert.equal(F7.counts({ status: "ended", counted: false }), false);
});

t("stats: empty gives zeros and nulls", () => {
  const s = F7.stats([], [{ id: "a" }]);
  assert.equal(s.a.games, 0);
  assert.equal(s.a.avg, null);
  assert.equal(s.a.winPct, null);
  assert.equal(s.a.bustPct, null);
});
t("stats: counts rounds, busts, flip7s, wins", () => {
  const done = g([r(0, 50, 20, { a: { b: true } }), r(100, 160, 5, { b: { f: true } })], 200, { status: "done" });
  // b total 210 -> winner
  const active = g([r(99, 99, 99)]);
  const ignored = g([r(99, 99, 99)], 200, { status: "ended", counted: false });
  const s = F7.stats([done, active, ignored], [{ id: "a" }, { id: "b" }, { id: "c" }]);
  assert.equal(s.b.games, 1);
  assert.equal(s.b.wins, 1);
  assert.equal(s.a.wins, 0);
  assert.equal(s.b.winPct, 100);
  assert.equal(s.a.busts, 1);
  assert.equal(s.a.bustPct, 50);
  assert.equal(s.b.flip7, 1);
  assert.equal(s.b.bestRound, 160);
  assert.equal(s.b.bestFinal, 210);
  assert.equal(s.c.avg, 12.5);
});
t("stats: a game ended early adds nothing, even marked counted", () => {
  const e = g([r(50, 50, 10)], 200, { status: "ended", counted: true });
  const s = F7.stats([e], [{ id: "a" }, { id: "b" }, { id: "c" }]);
  deq([s.a.games, s.a.wins, s.a.rounds, s.a.pts], [0, 0, 0, 0]);
  assert.equal(F7.h2h([e]).a, undefined);
  assert.equal(F7.records([e]).bigRound, null);
});
t("stats: Flip 7 rate, average final score, % of opponents beaten", () => {
  const g1 = g([r(100, 120, 0, { b: { f: true } }), r(110, 90, 10)], 200, { status: "done" }); // a 210, b 210, c 10
  const g2 = g([r(50, 220, 30, { b: { f: true } })], 200, { status: "done" });               // b 220, c 30, a 50
  const s = F7.stats([g1, g2], [{ id: "a" }, { id: "b" }, { id: "c" }]);
  assert.equal(s.b.f7Pct, 67);          // 2 of 3 rounds
  assert.equal(s.a.f7Pct, 0);
  assert.equal(s.a.avgFinal, 130);      // (210 + 50) / 2
  // g1: a and b tie on top, each beats c and half of the other: 1.5 of 2 = 75%. g2: b 100%, a 50%.
  assert.equal(s.a.beatPct, 63);        // (75 + 50) / 2 = 62.5
  assert.equal(s.b.beatPct, 88);        // (75 + 100) / 2 = 87.5
  assert.equal(s.c.beatPct, 0);
  // table size no longer matters: 2nd of 2 beats nobody, 2nd of 6 beats four of five
  const six = { ids: ["a", "b", "c", "d", "e", "f"], target: 200, status: "done", rounds: [{ a: { s: 250 }, b: { s: 200 }, c: { s: 50 }, d: { s: 40 }, e: { s: 30 }, f: { s: 20 } }] };
  const two = { ids: ["b", "a"], target: 200, status: "done", rounds: [{ a: { s: 250 }, b: { s: 200 } }] };
  const ps = ["a", "b", "c", "d", "e", "f"].map(id => ({ id }));
  assert.equal(F7.stats([six], ps).b.beatPct, 80);
  assert.equal(F7.stats([two], ps).b.beatPct, 0);
  const e = F7.stats([], [{ id: "a" }]);
  deq([e.a.f7Pct, e.a.avgFinal, e.a.beatPct], [null, null, null]);
});
t("rankBy sorts either way, shares tied ranks, puts blanks last", () => {
  const st = { a: { v: 5 }, b: { v: 9 }, c: { v: null }, d: { v: 5 } };
  deq(F7.rankBy(st, ["a", "b", "c", "d"], "v", "desc"), [
    { id: "b", v: 9, rank: 1 }, { id: "a", v: 5, rank: 2 }, { id: "d", v: 5, rank: 2 }, { id: "c", v: null, rank: null }]);
  deq(F7.rankBy(st, ["a", "b", "c", "d"], "v", "asc").map(x => [x.id, x.rank]), [["a", 1], ["d", 1], ["b", 3], ["c", null]]);
});
t("rankBy with a minimum: too few games go after the ranked, unranked but with their value", () => {
  const st = { a: { v: 90, games: 2 }, b: { v: 50, games: 3 }, c: { v: 70, games: 5 }, d: { v: null, games: 0 } };
  deq(F7.rankBy(st, ["a", "b", "c", "d"], "v", "desc", 3), [
    { id: "c", v: 70, rank: 1 }, { id: "b", v: 50, rank: 2 }, { id: "a", v: 90, rank: null, few: true }, { id: "d", v: null, rank: null }]);
  assert.equal(F7.MIN_GAMES, 3);
});
t("h2h: higher final wins, ties skipped, only shared games", () => {
  const g1 = g([r(210, 100, 100)], 200, { status: "done" });
  const g2 = { ids: ["a", "b"], target: 200, status: "done", rounds: [{ a: { s: 50 }, b: { s: 220 } }] };
  const h = F7.h2h([g1, g2]);
  deq({ ...h.a.b }, { w: 1, l: 1 });
  deq({ ...h.b.c }, { w: 0, l: 0 });
  deq({ ...h.a.c }, { w: 1, l: 0 });
});


t("dealer moves one seat per round, with an offset", () => {
  assert.equal(F7.dealer({ ids: ["a", "b", "c"], rounds: [] }), "a");
  assert.equal(F7.dealer({ ids: ["a", "b", "c"], rounds: [{}, {}] }), "c");
  assert.equal(F7.dealer({ ids: ["a", "b", "c"], rounds: [{}, {}], d0: 1 }), "a");
});
const G = (id, created, rounds, ids = ["a", "b"], status = "done") => ({ id, created, ids, target: 200, rounds, status });
const R = (a, b, o = {}) => ({ a: { s: a, ...(o.a || {}) }, b: { s: b, ...(o.b || {}) } });
t("recent keeps the N newest counted games, oldest first", () => {
  const gs = [G("g1", 1, []), G("g2", 2, []), G("g3", 3, [], ["a", "b"], "active"), G("g4", 4, [])];
  deq(F7.recent(gs, 2).map(g => g.id), ["g2", "g4"]);
  deq(F7.recent(gs, 0).map(g => g.id), ["g1", "g2", "g4"]);
});
t("records", () => {
  const gs = [
    G("g1", 1, [R(210, 30, { b: { f: true } })]),
    G("g2", 2, [R(100, 120, { a: { f: true } }), R(115, 90, { a: { f: true } })]),
    G("g3", 3, [R(0, 205, { a: { b: true } })]),
    G("g4", 4, [R(250, 0, { b: { b: true } })])
  ];
  const r = F7.records(gs);
  deq([r.bigRound.id, r.bigRound.v], ["a", 250]);
  assert.equal(r.bigGame.v, 250);
  deq([r.mostF7.id, r.mostF7.v], ["a", 2]);
  deq([r.streak.id, r.streak.v], ["a", 2]);
  deq([r.bustiest.id, r.bustiest.v], ["a", 20]);
});
t("records: bust rate needs 3 finished games; empty input gives nulls", () => {
  const rs = Array.from({ length: 5 }, (_, i) => R(10, 0, { b: { b: i < 3 } }));
  assert.equal(F7.records([G("g", 1, rs), G("h", 2, rs)]).bustiest, null, "two games is not enough");
  const r = F7.records([G("g", 1, rs), G("h", 2, rs), G("i", 3, [R(5, 0)])]);
  deq([r.bustiest.id, r.bustiest.v], ["b", 55]); // 6 busts in 11 rounds
  const off = F7.records([G("g", 1, rs), G("h", 2, rs)], 0);
  deq([off.bustiest.id, off.bustiest.v], ["b", 60], "minimum switched off: two games is enough");
  const e = F7.records([]);
  assert.equal(e.bigRound, null);
  assert.equal(e.streak, null);
});
t("final-score stats only use games played to 200", () => {
  const to200 = G("g1", 1, [R(210, 30)]);
  const to100 = { ...G("g2", 2, [R(120, 300)]), target: 100 };
  const st = F7.stats([to200, to100], [{ id: "a" }, { id: "b" }]);
  deq([st.a.bestFinal, st.a.avgFinal, st.b.bestFinal, st.b.avgFinal], [210, 210, 30, 30]);
  assert.equal(st.b.games, 2, "the game to 100 still counts for games and wins");
  assert.equal(st.b.wins, 1);
  const only100 = F7.stats([to100], [{ id: "a" }]);
  deq([only100.a.bestFinal, only100.a.avgFinal], [null, null]);
  deq([F7.records([to200, to100]).bigGame.v, F7.records([to100]).bigGame], [210, null]);
});
t("records: fewest rounds to 200 and biggest comeback", () => {
  const gs = [
    // g1: b trails 0-120 after round 1, wins in 3 rounds: comeback of 120
    G("g1", 1, [R(120, 0), R(10, 100), R(30, 110)]),
    // g2: a wins in 2 rounds, never behind
    G("g2", 2, [R(100, 50), R(110, 60)]),
    // g3: also 2 rounds, later: the earlier one keeps the record
    G("g3", 3, [R(150, 10), R(60, 10)]),
    // g4: played to 100, doesn't count for "to 200"
    { ...G("g4", 4, [R(120, 0)]), target: 100 },
    // g5: ended early and counted, b behind by 90 then leads: not a finished race, no fewest-rounds
    { ...G("g5", 5, [R(90, 0), R(0, 100)]), status: "ended", counted: true }
  ];
  const r = F7.records(gs);
  deq([r.fewest.id, r.fewest.v, r.fewest.gid], ["a", 2, "g2"]);
  deq([r.comeback.id, r.comeback.v, r.comeback.gid], ["b", 120, "g1"]);
  const e = F7.records([G("g", 1, [R(210, 0)])]);
  assert.equal(e.comeback, null, "never behind is no comeback");
  // Only some of the players: their own best, in the same games.
  const b = F7.records(gs, 0, ["b"]);
  for (const x of Object.values(b)) assert.ok(!x || x.id === "b");
  deq([b.comeback.v, b.comeback.gid], [120, "g1"]);
  assert.deepEqual(F7.records(gs, 0, ["a", "b"]), F7.records(gs, 0));
  assert.ok(Object.values(F7.records(gs, 0, ["nobody"])).every(x => x === null));
});
t("nightOf: a game night runs until 4 AM", () => {
  const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
  assert.equal(F7.nightOf(at(20, 21)), F7.nightOf(at(21, 1, 30)), "1:30 AM belongs to the night before");
  assert.notEqual(F7.nightOf(at(20, 21)), F7.nightOf(at(21, 4, 0)), "4 AM starts a new day");
  assert.equal(F7.nightOf(at(21, 4)), "2026-12-21");
  const gs = [G("a", at(20, 22), []), G("b", at(21, 2), []), G("c", at(21, 19), []), G("d", at(21, 20), [], ["a", "b"], "active")];
  deq(F7.tonight(gs, at(21, 2, 30)).map(g => g.id), ["a", "b"]);
  deq(F7.tonight(gs, at(21, 23)).map(g => g.id), ["c"], "active games are left out");
});
t("trend gives each game's average round for one player, oldest first", () => {
  const gs = [G("g2", 2, [R(10, 0), R(20, 0)]), G("g1", 1, [R(100, 0)]), G("g3", 3, [{ b: { s: 5 }, c: { s: 1 } }], ["b", "c"])];
  deq(F7.trend(gs, "a").map(x => [x.gid, x.avg, x.final]), [["g1", 100, 100], ["g2", 15, 30]]);
});
t("backup is tab-separated with a header, and defuses formula-looking names", () => {
  const gs = [G("g1", Date.UTC(2026, 11, 19, 18), [R(210, 30, { b: { b: true } })])];
  const txt = F7.backup(gs, [{ id: "a", name: "Ann" }, { id: "b", name: "=SUM(1)" }]);
  const lines = txt.split("\n");
  assert.equal(lines[0], "Date\tGame\tPlayer\tFinal\tWon\tRounds\tBusts\tFlip 7s\tRound scores\tFrozen\tSecond chances\tFlip threes\tFlip fours\tJust one more\tSwaps and steals\tDiscards\tVersion");
  assert.equal(lines.length, 3);
  assert.ok(lines[1].includes("\tAnn\t210\tYes\t1\t0\t0\t210\t0\t0\t0\t0\t0\t0\t0\tRegular"));
  assert.ok(lines[2].includes("\t'=SUM(1)\t0\tNo\t1\t1\t0\tBust"));
});

t("stats add up action cards, counted per round", () => {
  const done = g([r(100, 50, 20, { a: { fz: 1, f3: 2 } }), r(110, 0, 5, { a: { sc: 1 }, b: { b: true, f3: 1 } })], 200, { status: "done" });
  const s = F7.stats([done], [{ id: "a" }, { id: "b" }, { id: "c" }]);
  deq([s.a.fz, s.a.sc, s.a.f3], [1, 1, 2]);
  deq([s.b.fz, s.b.sc, s.b.f3], [0, 0, 1]);
  deq([s.c.fz, s.c.sc, s.c.f3], [0, 0, 0]);
  deq([s.a.f4, s.a.j1, s.a.ss, s.a.dc], [0, 0, 0, 0]);
});
t("backup carries action card counts", () => {
  const gs = [{ ...G("g1", 1, [R(210, 30, { a: { fz: 1, f3: 2, f4: 1, j1: 1, ss: 3, dc: 2 } })]), v: true }];
  const line = F7.backup(gs, [{ id: "a", name: "Ann" }, { id: "b", name: "Ben" }]).split("\n")[1];
  assert.ok(line.endsWith("\t210\t1\t0\t2\t1\t1\t3\t2\tWith a Vengeance"), line);
});

t("stats total points across counted games only", () => {
  const d1 = g([r(150, 20, 0), r(60, 10, 0)], 200, { status: "done" });
  const d2 = g([r(5, 205, 1)], 200, { status: "done" });
  const off = g([r(99, 99, 99)], 200, { status: "ended", counted: false });
  const s = F7.stats([d1, d2, off], [{ id: "a" }, { id: "b" }, { id: "c" }]);
  deq([s.a.pts, s.b.pts, s.c.pts], [215, 235, 1]);
});

t("vengeance: ÷2 halves numbers rounding down, then minus cards", () => {
  deq({ ...F7.cardScore({ n: [13, 11, 8], m: [-6], d2: true }) }, { s: 10, f: false });
  assert.equal(F7.cardScore({ n: [13], m: [], d2: true }).s, 6);
});
t("vengeance: a round below zero scores 0", () => {
  assert.equal(F7.cardScore({ n: [2], m: [-10] }).s, 0);
});
t("vengeance: the 0 is an ordinary number card (rulebook lists only Unlucky 7 and Lucky 13 as special)", () => {
  assert.equal(F7.cardScore({ n: [0, 12, 11], m: [] }).s, 23);
  const f = F7.cardScore({ n: [0, 1, 2, 3, 4, 5, 6], m: [-2] });
  assert.equal(f.f, true);
  assert.equal(f.s, 21 - 2 + 15, "the 0 counts toward the seven");
});
t("vengeance: the rulebook's example, 48 halved, minus 4, plus 15 = 35", () => {
  assert.equal(F7.cardScore({ n: [3, 11, 5, 7, 10, 8, 4], m: [-4], d2: true }).s, 35);
});
t("vengeance: Lucky 13 is a second 13 and counts toward Flip 7", () => {
  const r = F7.cardScore({ n: [13, 1, 2, 3, 4, 5], m: [], l13: true });
  assert.equal(r.f, true);
  assert.equal(r.s, 28 + 13 + 15);
  assert.equal(F7.cardScore({ n: [13], m: [], l13: true }).s, 26);
});
t("vengeance: the floor at 0 comes before the Flip 7 bonus, so the 15 always counts", () => {
  // 21 halved = 10, minus 24 floors at 0, then +15
  assert.equal(F7.cardScore({ n: [0, 1, 2, 3, 4, 5, 6], m: [-10, -8, -6], d2: true }).s, 15);
});
t("brutal: no floor at 0, and the bonus still adds on", () => {
  assert.equal(F7.cardScore({ n: [2], m: [-10] }, true).s, -8);
  assert.equal(F7.cardScore({ n: [0, 1, 2, 3, 4, 5, 6], m: [-10, -8, -6], d2: true }, true).s, 10 - 24 + 15);
  assert.equal(F7.cardScore({ n: [2], m: [-10] }).s, 0, "not brutal: still floored");
});
t("brutal: a bust keeps its minus cards; a Flip 7 can give -15 to someone else", () => {
  const rd = { a: { s: 50, f: true, g15: "b" }, b: { s: -6, b: true }, c: { s: 20 } };
  assert.equal(F7.pts(rd.b), -6, "bust holding a -6");
  assert.equal(F7.pts({ s: 0, b: true }), 0);
  assert.equal(F7.pts({ s: 40, b: true }), 0, "an old bust with a stray score still counts 0");
  deq([F7.ptsIn(rd, "a"), F7.ptsIn(rd, "b"), F7.ptsIn(rd, "c")], [50, -21, 20]);
  const gm = g([rd, r(10, 10, 10)], 200, { status: "done" });
  deq({ ...F7.totals(gm) }, { a: 60, b: -11, c: 30 });
  const st = F7.stats([gm], [{ id: "a" }, { id: "b" }, { id: "c" }]);
  assert.equal(st.b.bestRound, 10);
  assert.equal(st.b.bestFinal, -11, "a negative game is still the best game they've had");
  assert.equal(st.b.pts, -11);
  assert.equal(F7.records([gm]).bigRound.v, 50);
  const lines = F7.backup([gm], [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }]).split("\n");
  assert.ok(lines.find(l => l.includes("\tB\t")).includes("\tBust -21 10\t"), lines.join("\n"));
});
t("byVersion keeps regular, vengeance or both", () => {
  const gs = [{ id: "a" }, { id: "b", v: true }, { id: "c", v: false }];
  deq(F7.byVersion(gs, "all").map(g => g.id), ["a", "b", "c"]);
  deq(F7.byVersion(gs, "v").map(g => g.id), ["b"]);
  deq(F7.byVersion(gs, "base").map(g => g.id), ["a", "c"]);
  const gs2 = [...gs, { id: "d", v: true, br: true }];
  deq(F7.byVersion(gs2, "v").map(g => g.id), ["b"], "Vengeance leaves out Brutal");
  deq(F7.byVersion(gs2, "br").map(g => g.id), ["d"]);
  deq(F7.byVersion(gs2, "all").map(g => g.id), ["a", "b", "c", "d"]);
});

console.log(`${n} passed`);
