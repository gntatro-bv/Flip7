/* Flip 7 scoring and stats. Pure functions, no DOM. */
(function (root) {
  const sum = a => a.reduce((x, y) => x + y, 0);
  // Action cards a round can be marked with, as counts: frozen, second chance used, hit by flip three.
  const ACTIONS = ["fz", "sc", "f3", "f4", "j1", "ss", "dc"];

  // Number cards added, x2 doubles only that sum, then + cards, then +15 for seven different numbers.
  // With a Vengeance: the Lucky 13 is a second 13 (l13), ÷2 halves the numbers rounding down (d2),
  // the modifiers in m are negative, and they can't take a round below zero. The rulebook's order:
  // add the numbers, halve (round down), subtract modifiers (not below 0), then +15 for a Flip 7.
  // Brutal mode drops the floor: a round can go below zero.
  function cardScore(c, brutal) {
    const n = c.n || [], m = c.m || [];
    const count = new Set(n).size + (c.l13 ? 1 : 0);
    const f = count >= 7;
    let nums = sum(n) + (c.l13 ? 13 : 0);
    if (c.x2) nums *= 2;
    if (c.d2) nums = Math.floor(nums / 2);
    const s = (brutal ? nums + sum(m) : Math.max(0, nums + sum(m))) + (f ? 15 : 0);
    return { s, f };
  }

  // "v" is With a Vengeance played the normal way; "br" is its Brutal mode.
  const byVersion = (games, ver) => (ver === "v" ? games.filter(g => g.v && !g.br) : ver === "br" ? games.filter(g => g.v && g.br)
    : ver === "base" ? games.filter(g => !g.v) : games);

  // A round entry: {s, b (bust), f (flip 7), c (cards, optional)}.
  // A bust scores 0, except in Brutal, where minus cards played on a busted player still count (s < 0).
  const pts = e => (!e ? 0 : e.b ? Math.min(0, +e.s || 0) : +e.s || 0);
  // A round's score for one player, after any Brutal Flip 7 that gave them -15 (g15 names who it went to).
  const ptsIn = (r, id) => pts(r[id]) - 15 * Object.values(r).filter(e => e && e.g15 === id && e.f && !e.b).length;

  function totals(game) {
    const t = {};
    for (const id of game.ids) t[id] = 0;
    for (const r of game.rounds || []) for (const id of game.ids) t[id] += ptsIn(r, id);
    return t;
  }

  function leaders(game) {
    const t = totals(game);
    const top = Math.max(...game.ids.map(id => t[id]));
    return { top, ids: game.ids.filter(id => t[id] === top) };
  }

  // Worked out from the rounds every time, so editing an old round can reopen a game.
  function status(game) {
    const { top, ids } = leaders(game);
    const reached = top >= game.target;
    return {
      over: reached && ids.length === 1,
      tie: reached && ids.length > 1,
      winners: reached && ids.length === 1 ? ids : []
    };
  }

  // Only games played to the end count toward stats. One ended early never does.
  const counts = g => g.status === "done";
  // Rates and averages need this many finished games before a player is ranked on them.
  const MIN_GAMES = 3;

  function winnersOf(g) {
    if (g.status === "done") return status(g).winners;
    return (g.rounds || []).length ? leaders(g).ids : [];
  }

  function stats(games, players) {
    const out = {};
    for (const p of players) out[p.id] = { games: 0, wins: 0, rounds: 0, pts: 0, busts: 0, flip7: 0, ...Object.fromEntries(ACTIONS.map(k => [k, 0])), bestRound: null, bestFinal: null, finals: 0, g200: 0, beat: 0 };
    for (const g of games.filter(counts)) {
      const t = totals(g), w = winnersOf(g);
      for (const id of g.ids) {
        const o = out[id];
        if (!o) continue;
        o.games++;
        if (w.includes(id)) o.wins++;
        // Final scores only compare between games played to the same target, so they use games to 200.
        if (+g.target === 200) {
          o.bestFinal = o.bestFinal == null ? t[id] : Math.max(o.bestFinal, t[id]);
          o.finals += t[id]; o.g200++;
        }
        // Share of the other players beaten this game, so table size doesn't matter. A tie is half a win.
        if (g.ids.length > 1) o.beat += g.ids.reduce((n, x) => n + (x === id ? 0 : t[x] < t[id] ? 1 : t[x] === t[id] ? 0.5 : 0), 0) / (g.ids.length - 1);
        for (const r of g.rounds || []) {
          const e = r[id];
          if (!e) continue;
          const p = ptsIn(r, id);
          o.rounds++;
          o.pts += p;
          if (e.b) o.busts++;
          if (e.f && !e.b) o.flip7++;
          for (const k of ACTIONS) o[k] += +e[k] || 0;
          o.bestRound = o.bestRound == null ? p : Math.max(o.bestRound, p);
        }
      }
    }
    for (const o of Object.values(out)) {
      o.winPct = o.games ? Math.round((o.wins / o.games) * 100) : null;
      o.avg = o.rounds ? Math.round((o.pts / o.rounds) * 10) / 10 : null;
      o.bustPct = o.rounds ? Math.round((o.busts / o.rounds) * 100) : null;
      o.f7Pct = o.rounds ? Math.round((o.flip7 / o.rounds) * 100) : null;
      o.avgFinal = o.g200 ? Math.round(o.finals / o.g200) : null;
      o.beatPct = o.games ? Math.round((o.beat / o.games) * 100) : null;
      delete o.finals; delete o.g200; delete o.beat;
    }
    return out;
  }

  // Players ranked by one stat. Equal values share a rank (1, 2, 2, 4); no value goes last, unranked.
  // With min, players under that many games come after the ranked ones, unranked, marked few.
  function rankBy(st, ids, key, dir, min = 0) {
    const val = id => st[id]?.[key] ?? null;
    const few = id => val(id) != null && (st[id]?.games || 0) < min;
    const has = ids.filter(id => val(id) != null && !few(id)).sort((a, b) => (dir === "asc" ? val(a) - val(b) : val(b) - val(a)));
    const ahead = id => has.filter(o => (dir === "asc" ? val(o) < val(id) : val(o) > val(id))).length;
    return [...has.map(id => ({ id, v: val(id), rank: 1 + ahead(id) })),
      ...ids.filter(few).map(id => ({ id, v: val(id), rank: null, few: true })),
      ...ids.filter(id => val(id) == null).map(id => ({ id, v: null, rank: null }))];
  }

  // h[a][b] = a's record against b, over counted games both played.
  function h2h(games) {
    const h = {};
    const cell = (a, b) => ((h[a] ||= {})[b] ||= { w: 0, l: 0 });
    for (const g of games.filter(counts)) {
      const t = totals(g);
      for (const a of g.ids) for (const b of g.ids) {
        if (a === b) continue;
        const c = cell(a, b);
        if (t[a] > t[b]) c.w++;
        else if (t[a] < t[b]) c.l++;
      }
    }
    return h;
  }

  // Deal passes one seat each round; d0 shifts it if the table started somewhere else.
  const dealer = g => g.ids[((g.d0 || 0) + (g.rounds || []).length) % g.ids.length];
  // Who deals first in a rematch: the seat after whoever dealt first this time.
  // still(id) skips a seat whose player is gone.
  const nextFirst = (g, still = () => true) => {
    for (let i = 1; i <= g.ids.length; i++) { const id = g.ids[((g.d0 || 0) + i) % g.ids.length]; if (still(id)) return id; }
  };

  // The most one round can be worth: 6 to 12 doubled, every plus card and the 15; or both 13s, 8 to 12 and the 15.
  const MOST = { base: 171, v: 91 };

  // Once someone is within reach of the target, the least each player has to score this round to win:
  // enough to reach it, and to pass everyone else as they stand with whatever is already in this round.
  function needs(g) {
    const t = totals(g), d = g.draft || {}, now = {};
    for (const id of g.ids) now[id] = t[id] + ptsIn(d, id);
    if (Math.max(...Object.values(now), ...Object.values(t)) < g.target * 0.75) return null;
    const out = {};
    for (const id of g.ids) {
      // Their own score isn't in the sum, only a Brutal 15 someone took off them.
      const mine = t[id] + ptsIn({ ...d, [id]: undefined }, id), best = Math.max(...g.ids.filter(o => o !== id).map(o => now[o]));
      out[id] = Math.max(0, Math.max(g.target, best + 1) - mine);
    }
    return out;
  }

  const chrono = gs => [...gs].sort((a, b) => a.created - b.created);

  // The n newest counted games (0 = all of them), oldest first.
  function recent(games, n) {
    const c = chrono(games.filter(counts));
    return n ? c.slice(-n) : c;
  }

  // Each record names one holder; a tie goes to whoever set it first.
  // min: finished games a player needs for "busts most often" (0 when the minimum is switched off).
  // With `only`, the best each of those players has done, in games with anyone.
  function records(games, min = MIN_GAMES, only = null) {
    const gs = chrono(games.filter(counts)), ok = id => !only || only.includes(id);
    const best = (cur, id, v, extra) => (ok(id) && v > (cur?.v ?? -Infinity) ? { id, v, ...extra } : cur);
    let bigRound = null, bigGame = null, mostF7 = null, streak = null, bustiest = null, fewest = null, comeback = null;
    const run = {}, rounds = {}, busts = {}, played = {};
    for (const g of gs) {
      const t = totals(g), w = winnersOf(g);
      // Fewest rounds: a race run to 200.
      const w0 = w.find(ok);
      if (+g.target === 200 && w0 && (!fewest || g.rounds.length < fewest.v)) fewest = { id: w0, v: g.rounds.length, gid: g.id, at: g.created };
      // Comeback: the furthest a winner was behind the leader after any round.
      for (const id of w) {
        const tot = Object.fromEntries(g.ids.map(x => [x, 0]));
        let worst = 0;
        for (const r of g.rounds || []) {
          for (const x of g.ids) tot[x] += ptsIn(r, x);
          worst = Math.max(worst, Math.max(...g.ids.map(x => tot[x])) - tot[id]);
        }
        if (worst > 0) comeback = best(comeback, id, worst, { gid: g.id, at: g.created });
      }
      for (const id of g.ids) {
        played[id] = (played[id] || 0) + 1;
        if (+g.target === 200) bigGame = best(bigGame, id, t[id], { gid: g.id, at: g.created });
        let f7 = 0;
        for (const r of g.rounds || []) {
          const e = r[id];
          if (!e) continue;
          rounds[id] = (rounds[id] || 0) + 1;
          if (e.b) busts[id] = (busts[id] || 0) + 1;
          if (e.f && !e.b) f7++;
          bigRound = best(bigRound, id, ptsIn(r, id), { gid: g.id, at: g.created });
        }
        if (f7) mostF7 = best(mostF7, id, f7, { gid: g.id, at: g.created });
        run[id] = w.includes(id) ? (run[id] || 0) + 1 : 0;
        if (run[id]) streak = best(streak, id, run[id]);
      }
    }
    for (const id of Object.keys(rounds)) {
      if ((played[id] || 0) < min || !busts[id]) continue;
      bustiest = best(bustiest, id, Math.round((busts[id] / rounds[id]) * 100), { rounds: rounds[id] });
    }
    return { bigRound, bigGame, mostF7, streak, bustiest, fewest, comeback };
  }

  // Everyone's total after each round, starting from 0, and how often the lead passed to someone else.
  // A tie at the top isn't a change of lead; the player who was ahead keeps it until someone passes them.
  function race(g) {
    const lines = Object.fromEntries(g.ids.map(id => [id, [0]]));
    let lead = null, changes = 0;
    (g.rounds || []).forEach((r, k) => {
      for (const id of g.ids) lines[id].push(lines[id][k] + ptsIn(r, id));
      const top = Math.max(...g.ids.map(id => lines[id][k + 1])), at = g.ids.filter(id => lines[id][k + 1] === top);
      if (at.length > 1) return;
      if (lead && lead !== at[0]) changes++;
      lead = at[0];
    });
    return { lines, changes };
  }

  // One player's average round in each counted game, oldest first.
  function trend(games, id) {
    return chrono(games.filter(g => counts(g) && g.ids.includes(id))).map(g => {
      const es = (g.rounds || []).map(r => r[id]).filter(Boolean);
      const final = totals(g)[id];
      return { gid: g.id, at: g.created, final, avg: es.length ? Math.round((final / es.length) * 10) / 10 : 0 };
    });
  }

  // A game night runs until 4 AM, so a game started after midnight counts with the evening before.
  function nightOf(ms) {
    const d = new Date(ms - 4 * 3600 * 1000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  const tonight = (games, now) => chrono(games.filter(g => g.status !== "active" && nightOf(g.created) === nightOf(now)));

  // Tab-separated, one line per player per game, ready to paste into a spreadsheet.
  function backup(games, players) {
    const name = id => players.find(p => p.id === id)?.name || "Unknown";
    const cell = v => {
      const s = String(v).replace(/[\t\r\n]+/g, " ");
      return /^[=+\-@]/.test(s) ? "'" + s : s; // a spreadsheet would run these as formulas
    };
    const pad = n => String(n).padStart(2, "0");
    const date = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
    const lines = [["Date", "Game", "Player", "Final", "Won", "Rounds", "Busts", "Flip 7s", "Round scores", "Frozen", "Second chances", "Flip threes", "Flip fours", "Just one more", "Swaps and steals", "Discards", "Version"].join("\t")];
    chrono(games.filter(g => g.status !== "active")).forEach((g, i) => {
      const t = totals(g), w = counts(g) ? winnersOf(g) : [];
      for (const id of g.ids) {
        const rs = (g.rounds || []).filter(r => r[id]), es = rs.map(r => r[id]);
        lines.push([date(g.created), i + 1, cell(name(id)), t[id], w.includes(id) ? "Yes" : "No", es.length,
          es.filter(e => e.b).length, es.filter(e => e.f && !e.b).length,
          rs.map(r => { const p = ptsIn(r, id); return r[id].b ? (p ? `Bust ${p}` : "Bust") : p; }).join(" "),
          ...ACTIONS.map(k => es.reduce((n, e) => n + (+e[k] || 0), 0)), g.v ? (g.br ? "With a Vengeance, Brutal" : "With a Vengeance") : "Regular"].join("\t"));
      }
    });
    return lines.join("\n");
  }

  root.F7 = { MIN_GAMES, rankBy, ACTIONS, cardScore, byVersion, pts, ptsIn, totals, leaders, status, counts, winnersOf, stats, h2h, dealer, nextFirst, needs, MOST, recent, records, trend, race, backup, nightOf, tonight };
})(globalThis);
