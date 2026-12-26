{
const F7 = globalThis.F7;
const cloud = globalThis.F7Cloud;
// Opened from a scanned code: a page that looks, and at most sends in one player's own score. It never touches a
// scorebook kept on the same phone.
const GUEST = cloud.readLink(location.hash);
const lk = k => (GUEST ? k.replace("flip7-", "flip7-guest-") : k);
const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// Number card colours, 0 to 12, read off the cards.
const NUM = ["#5d9db8", "#8b8a6b", "#a7b51a", "#e2383f", "#1c9c98", "#2f9e6e", "#8d47b0", "#b3304f", "#5fae3e", "#f08a1c", "#d22b3a", "#2f6fd6", "#6b7280"];
// The 12th is a brown: the 10 card's red can't be told from the 3's, and two players shared it.
const SEAT = [...[3, 11, 9, 4, 6, 8, 7, 2, 0, 12, 5].map(i => NUM[i]), "#a86a3d"];
// The same colours, darkened enough to draw a thin line on the cream chart.
const LINE = ["#d42a32", "#2f6fd6", "#cc6d00", "#0b8b87", "#8d47b0", "#3f8f22", "#9c2146", "#808b00", "#3f88a6", "#5b6270", "#1f8a5c", "#8a5428"];
// Seats (from 0) whose lines are hard to tell apart, some only for a colour-blind reader. They get different dashes.
const CLOSE = ["0-2", "0-5", "0-6", "0-7", "0-10", "0-11", "1-4", "1-8", "2-5", "2-7", "2-10", "2-11", "3-5", "3-8", "3-9", "3-10", "5-7", "5-10", "5-11", "6-9", "6-11", "7-10", "8-9", "8-10", "9-10", "9-11", "10-11"];
const DASH = ["", "7 4", "2 4", "9 3 2 3"];
const MODS = [2, 4, 6, 8, 10];
// With a Vengeance adds a 13 (and a gold Lucky 13) and swaps the plus cards for minus cards and ÷2.
const VNUM = [...NUM, "#3d3d8f"];
const VMODS = [-2, -4, -6, -8, -10];
const modTxt = m => (m < 0 ? `−${-m}` : `+${m}`);
const newHand = () => ({ n: [], m: [], x2: false, d2: false, l13: false });
const handCount = c => c.n.length + (c.l13 ? 1 : 0);
// Minus as a real minus sign, so −21 reads clearly next to a hyphenated name.
const num = n => (n < 0 ? `−${-n}` : String(n));
const signed = n => (n < 0 ? `−${-n}` : `+${n}`);
const verLabel = g => (g.v ? (g.br ? "With a Vengeance · Brutal" : "With a Vengeance") : "");
const VER = { all: "All", base: "Regular", v: "Vengeance", br: "Brutal" };
const TABS = ["game", "stats", "history", "setup"];
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clone = o => JSON.parse(JSON.stringify(o));
const day = ms => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/* ---------- storage: the online scorebook, or only this phone until one is connected ---------- */
// Edits the store hasn't confirmed yet, also kept on this device: a round scored with no signal
// is tried again until it goes through, and is still here if the page is closed first.
const BOX = lk("flip7-unsaved");
const readBox = () => { try { return JSON.parse(localStorage.getItem(BOX) || "{}"); } catch { return {}; } };
const writeBox = o => { try { Object.keys(o).length ? localStorage.setItem(BOX, JSON.stringify(o)) : localStorage.removeItem(BOX); } catch { } };
const RETRY = [1000, 3000, 8000, 20000, 30000];
const NEVER = ["invalid_argument", "transform_error", "quota_exceeded"]; // trying again can't help
function dbStore(db) {
  // path -> { b: body or null for a delete, t: when it was made, old: left over from an earlier visit }.
  // Laid over every snapshot, because one can arrive carrying an older copy of a document, and the
  // next edit would be built on that copy and erase the ones between.
  const mine = {}, busy = {}, tries = {}, timer = {}, last = {}, subs = {};
  for (const [p, e] of Object.entries(readBox())) mine[p] = { ...e, old: true };
  const split = p => [p.slice(0, p.indexOf("/")), p.slice(p.indexOf("/") + 1)];
  const stamped = e => (e.b === null ? null : { ...e.b, u: e.t });
  const report = () => {
    const es = Object.values(mine).filter(e => !e.old);
    S.unsaved = es.some(e => e.failed || Date.now() - e.t > 5000) ? es.length : 0;
    netbar();
  };
  const settle = (p, e) => {
    if (mine[p] === e) delete mine[p];
    const box = readBox();
    if (box[p] && box[p].t <= e.t) { delete box[p]; writeBox(box); }
    clearTimeout(timer[p]); tries[p] = 0; report();
  };
  // One write at a time per document; whatever is newest when it finishes goes next.
  function flush(p) {
    const e = mine[p];
    if (!e || e.old || busy[p]) return;
    clearTimeout(timer[p]);
    busy[p] = true;
    const body = stamped(e);
    let w;
    try { w = body === null ? db.doc(p).delete() : db.doc(p).set(body); } catch (x) { w = Promise.reject(x); }
    w.then(() => {
      busy[p] = false;
      const [c, id] = split(p), l = last[c];
      if (l) { l.rows = l.rows.filter(r => r.id !== id); if (body) l.rows.push({ ...clone(body), id }); }
      settle(p, e);
      flush(p);
    }, x => {
      busy[p] = false;
      if (mine[p] !== e) return flush(p);
      e.failed = true;
      if (NEVER.includes(x?.code)) { fail(x); if (x.code !== "quota_exceeded") { const box = readBox(); delete box[p]; writeBox(box); } }
      else timer[p] = setTimeout(() => flush(p), RETRY[Math.min(tries[p] = (tries[p] || 0) + 1, RETRY.length) - 1]);
      report();
    });
    setTimeout(report, 5100);
  }
  const flushAll = () => Object.keys(mine).forEach(p => { tries[p] = 0; flush(p); });
  addEventListener("online", flushAll);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) flushAll(); });
  // An edit left over from an earlier visit goes out only if nothing newer has been saved since.
  const settleOld = (p, saved) => {
    const e = mine[p];
    if (!e?.old) return;
    if ((saved?.u || 0) > e.t) return settle(p, e);
    e.old = false; flush(p);
  };
  // Lost for good only when the store says so; a listener that couldn't be set up is set up again.
  const listen = (make, next) => make().onSnapshot(next, x => {
    if (x?.code === "unavailable" || x?.code === "resource_exhausted") return setTimeout(() => listen(make, next), 4000);
    S.lost = true; netbar();
  });
  return {
    local: false,
    sub(col, cb) {
      const emit = subs[col] = () => {
        const l = last[col];
        const rows = new Map(l.rows.map(r => [r.id, r]));
        for (const [p, e] of Object.entries(mine)) {
          const [c, id] = split(p);
          if (c !== col) continue;
          if (e.b === null) rows.delete(id); else rows.set(id, { ...clone(e.b), id });
        }
        cb([...rows.values()], l.cache);
      };
      listen(() => db.collection(col), s => {
        last[col] = { rows: s.docs.filter(d => d.exists).map(d => ({ ...clone(d.data()), id: d.id })), cache: s.metadata.fromCache };
        if (!s.metadata.fromCache) for (const p of Object.keys(mine)) { const [c, id] = split(p); if (c === col) settleOld(p, last[col].rows.find(r => r.id === id)); }
        emit();
      });
    },
    subDoc(path, cb) {
      listen(() => db.doc(path), s => {
        const saved = s.exists ? clone(s.data()) : null;
        if (!s.metadata.fromCache) settleOld(path, saved);
        cb(path in mine ? clone(mine[path].b) : saved, s.metadata.fromCache);
      });
    },
    put(path, body) {
      const e = mine[path] = { b: body && clone(body), t: Date.now() };
      const box = readBox(); box[path] = { b: e.b, t: e.t }; writeBox(box);
      tries[path] = 0; flush(path);
    },
    retry: flushAll
  };
}
function localStore() {
  const KEY = lk("flip7-scorebook-v1");
  let data = {};
  try { data = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { data = {}; }
  const subs = [];
  const emit = () => subs.forEach(f => f());
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { } };
  return {
    local: true,
    sub(col, cb) {
      const f = () => cb(Object.entries(data[col] || {}).map(([id, v]) => ({ ...clone(v), id })), false);
      subs.push(f); queueMicrotask(f);
    },
    subDoc(path, cb) {
      const [c, id] = path.split("/");
      const f = () => cb(data[c]?.[id] ? clone(data[c][id]) : null, false);
      subs.push(f); queueMicrotask(f);
    },
    put(path, body) {
      const [c, id] = path.split("/");
      data[c] ||= {};
      if (body === null) delete data[c][id]; else data[c][id] = clone(body);
      save(); queueMicrotask(emit);
    }
  };
}
function fail(e) {
  toast(e?.code === "quota_exceeded" ? "The scorebook is full, so that didn't save." : "That didn't save. Try it once more.");
}
let toastT;
// act: an optional button in the message, as [data-act, label].
function toast(msg, act) {
  const t = $("#toast");
  t.innerHTML = `<div class="toast">${esc(msg)}${act ? `<button data-act="${act[0]}">${act[1]}</button>` : ""}</div>`;
  clearTimeout(toastT); toastT = setTimeout(() => (t.innerHTML = ""), act ? 8000 : 4000);
}
// The strip under the header: only there when saving isn't working the way it should.
function netbar() {
  if (GUEST) return;
  const n = S.unsaved, el = $("#net");
  const html = S.lost ? `<p><strong>This phone isn't the scorekeeper any more.</strong> The setup script was run from another phone. To score from here again, open Setup, copy the script from this phone and run it.</p>`
    : S.stray ? `<p><strong>${S.stray.n} game${S.stray.n === 1 ? " was" : "s were"} scored on this phone before it was connected.</strong> Add ${S.stray.n === 1 ? "it" : "them"} to your scorebook?</p>${ui.confirm === "straydrop" ? delForm(S.stray.n === 1 ? "throw it away" : "throw them away", S.stray.n === 1 ? "Keep it" : "Keep them") : `<button class="btn" data-act="strayadd">Add</button><button class="btn warn" data-act="straydrop">Throw away</button>`}`
    : n ? `<p><strong>Not saved yet.</strong> Your scores are kept on this phone and will save when the connection is back.</p><button class="btn" data-act="retry">Try now</button>` : "";
  if (el.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return; // being typed in
  if (el.innerHTML !== html) el.innerHTML = html;
}

// Games are only ever deleted by typing the word out.
const typedIt = () => (ui.word || "").replace(/[^a-z]/gi, "").toLowerCase() === "delete";
const delForm = (what, keep) => `<form class="delf" id="delf"><label for="delw">Type <b>delete</b> to ${what}.</label><input type="text" id="delw" value="${esc(ui.word || "")}" maxlength="20" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
  <div class="row"><button class="btn red" type="submit" ${typedIt() ? "" : "disabled"}>Delete</button><button class="btn" type="button" data-act="delx">${keep}</button></div></form>`;
function askDel(k) { ui.confirm = k; ui.word = ""; render(); netbar(); const i = $("#delw"); if (i) { i.focus(); i.scrollIntoView({ block: "center" }); } }
function delTyped() {
  const k = ui.confirm;
  if (!typedIt()) return;
  document.activeElement?.blur(); ui.confirm = ""; ui.word = "";
  if (k === "straydrop") return dropStray();
  const id = k.slice(4); if (!k.startsWith("del:") || !gById(id)) return render();
  ui.trash = gById(id); S.games = S.games.filter(g => g.id !== id); S.store.put("games/" + id, null); render(); toast("Game deleted.", ["undel", "Undo"]);
}

/* ---------- state ---------- */
const S = { store: null, players: [], games: [], settings: null, ready: { p: false, g: false, s: false }, seen: { p: false, g: false }, slow: false, unsaved: 0, lost: false, stray: null };
const ui = { tab: "game", pick: [], newVer: null, brutal: null, target: "", sheet: null, ending: false, confirm: "", pending: false, range: 0, backup: "" };
try { ui.range = Math.min(10, Math.max(0, +localStorage.getItem(lk("flip7-range")) || 0)); } catch { }
ui.ver = "all"; ui.sortK = "wins"; ui.sortDir = "desc";
try { ui.sortK = localStorage.getItem(lk("flip7-sort")) || "wins"; ui.sortDir = localStorage.getItem(lk("flip7-dir")) === "asc" ? "asc" : "desc"; } catch { }
try { const v = localStorage.getItem(lk("flip7-ver")); if (VER[v]) ui.ver = v; } catch { }
// The 3-game minimum can be switched off on the Stats page. On to start; remembered on this device.
ui.minOn = true;
try { ui.minOn = localStorage.getItem(lk("flip7-min")) !== "off"; } catch { }
const minGames = () => (ui.minOn ? F7.MIN_GAMES : 0);
const settings = () => ({ mode: "cards", target: 200, auto: true, seeAll: true, self: false, ...(S.settings || {}), track: { fz: false, sc: false, f3: false, f4: false, j1: false, ss: false, dc: false, ...(S.settings?.track || {}) } });
// Action cards a player's round can be marked with. They never change the score.
// only: "base" is the regular game's card, "v" is With a Vengeance's; neither means both.
const ACT = [
  { k: "fz", only: "base", toggle: true, row: "Frozen", name: "Freeze", tag: "FZ", stat: "Frozen", key: "frozen", col: "var(--ice)", desc: "A Freeze button beside Bust. The player keeps their points. Once per round." },
  { k: "sc", only: "base", row: "Second Chance", name: "Second Chance", tag: "SC", stat: "Second chances", key: "second chance", col: "var(--red)", desc: "Count each Second Chance a player uses." },
  { k: "f3", only: "base", row: "Flip Three", name: "Flip Three", tag: "F3", stat: "Flip threes", key: "flip three", col: "var(--yellow)", desc: "Count each time a player is hit with Flip Three." },
  { k: "f4", only: "v", row: "Flip Four", name: "Flip Four", tag: "F4", stat: "Flip fours", key: "flip four", col: "var(--orange)", desc: "Count each time a player is hit with Flip Four." },
  { k: "j1", only: "v", toggle: true, row: "Just One More", name: "Just One More", tag: "J1", stat: "Just one more", key: "just one more", col: "var(--teal)", desc: "A Just One More button beside Bust, for the player it hit: they take one more card, then have to stay. Once per round." },
  { k: "ss", only: "v", row: "Swap / Steal", name: "Swap / Steal", tag: "SS", stat: "Swaps and steals", key: "swap or steal", col: "var(--gold)", desc: "Count each Swap or Steal, on the player who played it." },
  { k: "dc", only: "v", row: "Discard", name: "Discard", tag: "DC", stat: "Discards", key: "discard", col: "#b58ad0", desc: "Count each Discard, on the player who played it." }
];
const actOn = () => ACT.filter(a => settings().track[a.k]);
// The cards that can turn up in a game of this version ("all" for stats across both).
const fitsVer = (a, ver) => !a.only || ver === "all" || a.only === ver;
const verOf = g => (g?.v ? "v" : "base");
const actFor = g => actOn().filter(a => fitsVer(a, verOf(g)));
const pById = id => S.players.find(p => p.id === id);
const nm = id => pById(id)?.name || "Someone";
const byNew = () => [...S.games].sort((a, b) => b.created - a.created);
const active = () => byNew().find(g => g.status === "active");
const latest = () => byNew()[0];
// A new game starts out as the type played last, until another is picked.
const verPick = () => ui.newVer || (latest() ? (latest().v ? "v" : "base") : null);
const brutalPick = () => ui.brutal ?? !!latest()?.br;
const gById = id => S.games.find(g => g.id === id);
const seatOf = id => {
  if (GUEST) return pById(id)?.seat ?? 0;
  const ps = [...S.players].sort((a, b) => (a.created || 0) - (b.created || 0) || a.id.localeCompare(b.id));
  return Math.max(0, ps.findIndex(p => p.id === id)) % SEAT.length;
};
const pColor = id => SEAT[seatOf(id)];
const ready = () => S.ready.p && S.ready.g && S.ready.s;

function putGame(g) {
  const i = S.games.findIndex(x => x.id === g.id);
  if (i < 0) S.games.push(g); else S.games[i] = g;
  S.store.put("games/" + g.id, g);
  render();
}
function putPlayer(p) {
  const i = S.players.findIndex(x => x.id === p.id);
  if (i < 0) S.players.push(p); else S.players[i] = p;
  const { id, ...body } = p;
  S.store.put("players/" + id, body);
  render();
}
function putSettings(patch) {
  // Before the saved settings arrive, saving would put the defaults over them.
  if (!S.ready.s) return toast("Still opening your scorebook. Try again in a moment.");
  S.settings = { ...settings(), ...patch };
  S.store.put("settings/app", S.settings);
  render();
}
// Game over is worked out from the rounds each time, never trusted from storage. A game ended early stays
// ended, but who led is worked out again.
function restatus(g) {
  if (g.status === "ended") { g.winners = g.rounds.length ? F7.leaders(g).ids : []; return g; }
  const st = F7.status(g);
  g.status = st.over ? "done" : "active";
  g.winners = st.winners;
  g.ended = st.over ? g.ended || Date.now() : null;
  return g;
}

/* ---------- actions ---------- */
function addPlayer(raw) {
  const name = raw.trim().replace(/\s+/g, " ").slice(0, 24);
  if (!name) return null;
  let p = S.players.find(x => x.name.toLowerCase() === name.toLowerCase());
  if (p) { if (p.hidden) putPlayer({ ...p, hidden: false }); return p.id; }
  p = { id: newId(), name, hidden: false, created: Date.now() };
  putPlayer(p);
  return p.id;
}
function startGame(ids, target, v, br, first) {
  if (active()) return;
  const g = { id: newId(), created: Date.now(), ended: null, target: Math.min(9999, Math.max(1, Math.round(+target) || 200)), ids: [...ids], rounds: [], draft: {}, status: "active", winners: [] };
  if (v) g.v = true;
  if (v && br) g.br = true;
  if (first && ids.indexOf(first) > 0) g.d0 = ids.indexOf(first);
  ui.pick = []; ui.ending = false; ui.newVer = null; ui.brutal = null; ui.target = "";
  putGame(g);
}
function openSheet(gid, pid, round) {
  const g = gById(gid);
  const e = (GUEST && mySent(g)?.e) || (round == null ? g.draft?.[pid] : g.rounds[round]?.[pid]);
  const typed = e ? !e.c : settings().mode === "type";
  const tv = e && !e.c ? typedPart(e) : 0; // what was typed: the score less the Flip 7 bonus the app added
  ui.sheet = {
    gid, pid, round, typed, len: g.rounds.length,
    c: { ...newHand(), ...(e?.c ? clone(e.c) : {}) },
    b: !!e?.b, f: !!e?.f, s: e && !e.c && !e.b ? String(Math.abs(tv)) : tv ? String(Math.abs(tv)) : "", neg: tv < 0, dup: null, blank: false,
    give: e?.g15 || null,
    x: Object.fromEntries(ACT.map(a => [a.k, a.toggle ? Math.min(1, +e?.[a.k] || 0) : +e?.[a.k] || 0]))
  };
  ui.sheet.was = sheetState(ui.sheet);
  // Closing goes back to this player's own score on the page behind.
  const act = round == null ? "enter" : "fix";
  ui.from = [...document.querySelectorAll(`#main [data-act=${act}]`)].find(b => b.dataset.p === pid && (round == null || (b.dataset.g === gid && +b.dataset.r === round)));
  ui.from = ui.from ? focusKey(ui.from) : null;
  renderSheet(true);
}
// What has been put in on the sheet, to tell whether anything changed since it opened.
const sheetState = sh => JSON.stringify([[...sh.c.n].sort(), sh.c.m, sh.c.x2, sh.c.d2, sh.c.l13, sh.b, sh.f, sh.s, sh.neg, sh.give, sh.x]);
// The next player round the table from this one; with need, the next who still has no score this round.
function nextSeat(g, pid, d, need) {
  const n = g.ids.length, i = g.ids.indexOf(pid);
  for (let k = 1; k < n; k++) { const id = g.ids[(i + d * k + n * n) % n]; if (!need || !g.draft?.[id]) return id; }
  return null;
}
const afterDone = (g, sh) => (!GUEST && sh.round == null && settings().auto ? nextSeat(g, sh.pid, 1, true) : null);
// The arrows beside Done. Anything put in is kept; nothing put in is just a look.
function stepSheet(d) {
  const sh = ui.sheet;
  if (sh.dup != null) return;
  if (sheetState(sh) !== sh.was) { sh.go = d; return commitSheet(); }
  openSheet(sh.gid, nextSeat(gById(sh.gid), sh.pid, d), sh.round);
}
function closeSheet() {
  ui.sheet = null; renderSheet();
  const el = ui.from && findKey($("#main"), ui.from);
  if (el) el.focus({ preventScroll: true });
  if (!shout.on && shout.queue.length) nextShout();
}
// The ×, a tap outside and Escape all go back to the main screen. A score that's been put in is kept, with a way to undo it.
function leaveSheet() {
  const sh = ui.sheet, g = sh && gById(sh.gid);
  if (!g || sheetState(sh) === sh.was) return closeSheet();
  const old = (sh.round == null ? g.draft : g.rounds[sh.round])?.[sh.pid], name = nm(sh.pid), dup = sh.dup, was = g.status;
  if (GUEST) {
    if (isBlank(sh)) { closeSheet(); return toast("No score was entered, so nothing was sent."); }
    const e = sheetEntry(sh); sh.dup = null; commitSheet();
    return toast(`Sent your ${e.b ? "bust" : num(e.s)}.`);
  }
  if (isBlank(sh)) { closeSheet(); return toast(old ? `No score was entered, so ${name}'s stays as it was.` : `No score was entered, so nothing was saved for ${name}.`); }
  sh.dup = null; sh.out = true;
  if (!commitSheet()) return;
  const now = gById(sh.gid), r = sh.round == null ? now.draft : now.rounds[sh.round];
  ui.kept = { gid: sh.gid, pid: sh.pid, round: sh.round, n: g.rounds.length, e: old ? clone(old) : null };
  toast(`Kept ${name}'s ${r[sh.pid].b ? "bust" : num(F7.ptsIn(r, sh.pid))}${dup != null ? `, without the second ${dup}` : ""}.${was === "done" && now.status === "active" ? " Nobody has won this game now, so it's open again on the Game tab." : ""}`, ["unkeep", "Undo"]);
}
function unkeep() {
  const u = ui.kept, g = u && gById(u.gid) && clone(gById(u.gid)), t = $("#toast");
  ui.kept = null; t.innerHTML = "";
  if (!g) return;
  if (u.round == null && (g.status !== "active" || g.rounds.length !== u.n)) return toast("That round has been saved. Tap the score in the table to change it.");
  const r = u.round == null ? (g.draft ||= {}) : g.rounds[u.round], was = g.status;
  if (!r) return;
  if (u.e) r[u.pid] = u.e; else delete r[u.pid];
  if (u.round != null) { restatus(g); if (was === "done" && g.status === "active" && active()) return toast("Finish the game you're playing first, then fix that score."); }
  putGame(g);
}
// Nothing tapped or typed yet, so Done would put in a 0 that may have been meant as a bust.
const isBlank = sh => !sh.b && !sh.x.fz && (sh.typed ? sh.s === "" : !handCount(sh.c) && !sh.c.m.length && !sh.c.x2 && !sh.c.d2);
// The most a hand can be worth, to catch a mistyped score: six or seven of the highest cards, plus every
// modifier. A regular Flip 7 is at least 0 to 6, which add to 21. Only a note; it never blocks a score.
function oddScore(sh, g) {
  if (!sh.typed || sh.b || sh.s === "" || sh.neg) return "";
  const v = +sh.s, V = !!g.v, max = V ? (sh.f ? 76 : 68) : sh.f ? 156 : 144;
  if (v > max) return `That's more than ${sh.f ? "a Flip 7 hand can add up to before the 15" : "a hand can be worth without a Flip 7"} (${max}). Check the number.`;
  if (sh.f && !V && v < 21) return "Seven different cards add up to at least 21. Check the number.";
  return "";
}
// Brutal: no floor, a bust keeps its minus cards, and a Flip 7 may give its 15 away (g15 = to whom).
// A typed Flip 7 gets its 15 added by the app, unless Brutal gave it away.
const f7Bonus = e => e.f && !e.b && !e.g15 ? 15 : 0;
const typedPart = e => (+e.s || 0) - f7Bonus(e);
function sheetEntry(sh) {
  const x = {}, br = !!gById(sh.gid)?.br;
  for (const a of ACT) if (sh.x?.[a.k]) x[a.k] = sh.x[a.k];
  if (sh.typed) {
    const v = Math.round(+sh.s || 0) * (br && sh.neg ? -1 : 1);
    const f = sh.f && !sh.b, give = br && f && sh.give ? { g15: sh.give } : {};
    return { s: sh.b ? (br ? -Math.abs(v) : 0) : (br ? v : Math.max(0, v)) + (f && !give.g15 ? 15 : 0), b: sh.b, f, ...give, ...x };
  }
  const r = F7.cardScore(sh.c, br);
  const f = r.f && !sh.b, give = br && f && sh.give ? { g15: sh.give } : {};
  const bust = br ? Math.min(0, (sh.c.m || []).reduce((a, m) => a + m, 0)) : 0;
  return { s: sh.b ? bust : r.s - (give.g15 ? 15 : 0), b: sh.b, f, c: clone(sh.c), ...give, ...x };
}
function commitSheet(zero) {
  const sh = ui.sheet, g = clone(gById(sh.gid));
  if (sh.dup != null) return;
  if (!zero && isBlank(sh)) { sh.blank = true; return renderSheet(); }
  const e = sheetEntry(sh), was = g.status;
  if (GUEST) { sendScore(g, sh.pid, e); return true; }
  // Looking at a score someone sent in, without changing it, leaves it theirs to fix.
  if (sh.round == null && g.draft?.[sh.pid]?.me && sheetState(sh) === sh.was) e.me = g.draft[sh.pid].me;
  if (sh.round == null) (g.draft ||= {})[sh.pid] = e;
  else { g.rounds[sh.round][sh.pid] = e; restatus(g); }
  if (was === "done" && g.status === "active") {
    // Fixing an old score can leave nobody at the target, which opens the game again.
    if (active() && sh.out) closeSheet();
    if (active()) return toast(`With that score nobody wins this game. Finish the one you're playing first, then fix it.`);
    toast(`Nobody has won this game now, so it's open again on the Game tab.`);
  }
  if (was === "active" && g.status === "active" && sh.round != null) g.draft ||= {};
  putGame(g);
  const to = sh.out ? null : sh.go ? nextSeat(g, sh.pid, sh.go) : afterDone(g, sh);
  if (!to) { closeSheet(); return true; }
  openSheet(sh.gid, to, sh.round);
  ui.sheet.at = Date.now();
}
function saveRound() {
  const g = clone(active());
  if (!g.ids.every(id => g.draft?.[id])) return;
  g.rounds.push(g.draft); g.draft = {};
  restatus(g);
  putGame(g);
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function undoRound(gid) {
  const g = clone(gById(gid));
  if (!g.rounds.length) return;
  if (g.status !== "active" && active()) return toast("Finish or end the current game first.");
  g.draft = g.rounds.pop();
  if (g.status === "ended") g.status = "active";
  restatus(g);
  putGame(g);
}
// The round being scored is kept with the game, so Keep playing picks up right where it stopped.
function endGame() {
  const g = clone(active());
  g.status = "ended"; delete g.counted; g.ended = Date.now();
  restatus(g);
  ui.ending = false;
  putGame(g);
}
function resumeGame(gid) {
  if (active()) return toast("Finish or end the current game first.");
  const g = clone(gById(gid));
  g.status = "active"; restatus(g);
  putGame(g);
  if (ui.tab !== "game") location.hash = "game";
}
// Pasted text can be anything, so only what a game is made of gets through.
const whole = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(+v) || 0));
const cleanEntry = e => {
  const hand = c => ({ n: (c.n || []).filter(n => n >= 0 && n <= 13).map(Number), m: (c.m || []).filter(m => Math.abs(m) <= 10).map(Number), x2: !!c.x2, d2: !!c.d2, l13: !!c.l13 });
  return { s: whole(e.s, -999, 999), b: !!e.b, f: !!e.f, ...(e.c && typeof e.c === "object" ? { c: hand(e.c) } : {}), ...(okId(e.g15) ? { g15: e.g15 } : {}), ...Object.fromEntries(ACT.filter(a => e[a.k]).map(a => [a.k, whole(e[a.k], 0, 9)])) };
};
const okId = x => typeof x === "string" && /^[\w-]{1,64}$/.test(x);
function cleanGame(g) {
  if (!g || !okId(g.id) || !Array.isArray(g.ids) || !Array.isArray(g.rounds) || g.ids.length < 2 || !g.ids.every(okId) || new Set(g.ids).size < g.ids.length) return null;
    const round = r => Object.fromEntries(g.ids.filter(id => r?.[id] && typeof r[id] === "object").map(id => [id, cleanEntry(r[id])]));
  return { id: g.id, created: +g.created || Date.now(), ended: +g.ended || null, target: whole(g.target, 1, 9999) || 200, ids: [...g.ids], rounds: g.rounds.map(round), draft: round(g.draft), status: g.status === "active" ? "active" : g.status === "ended" ? "ended" : "done", winners: [], ...(g.v ? { v: true } : {}), ...(g.v && g.br ? { br: true } : {}), ...(g.d0 ? { d0: whole(g.d0, 0, g.ids.length - 1) } : {}) };
}
// Adds players and games to this scorebook. Someone already here is matched by name; a game already here stays as it is.
function bringIn(d) {
  const ids = {}, out = { games: 0, players: 0 };
  for (const [id, p] of Object.entries(d.players || {})) {
    const name = String(p?.name || "").trim().replace(/\s+/g, " ").slice(0, 24);
    if (!name || !okId(id)) continue;
    const same = pById(id) || S.players.find(x => x.name.toLowerCase() === name.toLowerCase());
    ids[id] = same?.id || id;
    if (!same) { putPlayer({ id, name, hidden: !!p.hidden, created: +p.created || Date.now() }); out.players++; }
  }
  const swap = r => Object.fromEntries(Object.entries(r).map(([id, e]) => [ids[id] || id, e.g15 ? { ...e, g15: ids[e.g15] || e.g15 } : e]));
  for (const raw of Object.values(d.games || {})) {
    const g = cleanGame(raw);
    if (!g || gById(g.id)) continue;
    const x = { ...g, ids: g.ids.map(id => ids[id] || id), rounds: g.rounds.map(swap), draft: swap(g.draft) };
    if (new Set(x.ids).size < x.ids.length) continue;
    restatus(x);
    if (x.status === "active" && active()) { x.status = "ended"; x.ended = Date.now(); restatus(x); }
    putGame(x); out.games++;
  }
  if (d.settings && !S.settings && S.ready.s) putSettings({ mode: d.settings.mode === "type" ? "type" : "cards", auto: d.settings.auto !== false, target: Math.min(9999, Math.max(1, Math.round(+d.settings.target) || 200)), track: Object.fromEntries(ACT.map(a => [a.k, !!d.settings.track?.[a.k]])) });
  return out;
}
const everything = () => { const by = xs => Object.fromEntries(xs.map(({ id, u, ...b }) => [id, b])); return { players: by(S.players), games: Object.fromEntries(S.games.map(({ u, ...g }) => [g.id, g])), ...(S.settings ? { settings: (({ u, ...x }) => x)(S.settings) } : {}) }; };
// Games scored on this phone before it was connected to a scorebook that already had games in it.
function addStray() {
  if (!S.stray || !ready()) return;
  const { games: n } = bringIn(S.stray);
  dropStray(); toast(`Added ${n} game${n === 1 ? "" : "s"} to your scorebook.`);
}
function dropStray() {
  try { localStorage.removeItem(lk("flip7-scorebook-v1")); } catch { }
  S.stray = null; netbar();
}

/* ---------- scores people enter for themselves ---------- */
// What a phone sent in, worked out again here from its cards, so nothing impossible gets into the scorebook.
function theirEntry(raw, g, pid) {
  let e; try { e = cleanEntry(raw); } catch { return null; }
  const br = !!g.br, V = !!g.v;
  if (e.g15 && (!br || e.g15 === pid || !g.ids.includes(e.g15) || !e.f || e.b)) delete e.g15;
  for (const a of ACT) if (a.only !== (V ? "v" : "base")) delete e[a.k];
  if (e.c) {
    const c = e.c, x = e.c = { n: [...new Set(c.n.map(Math.round))].filter(n => n <= (V ? 13 : 12)), m: [...new Set(c.m)].filter(m => (V ? VMODS : MODS).includes(m)), x2: !V && c.x2, d2: V && c.d2, l13: V && c.l13 };
    if (handCount(x) > 7) return null;
    const r = F7.cardScore(x, br); e.f = r.f && !e.b; if (!e.f) delete e.g15;
    e.s = e.b ? (br ? Math.min(0, x.m.reduce((a, m) => a + m, 0)) : 0) : r.s - (e.g15 ? 15 : 0);
  } else {
    if (e.b) { e.f = false; e.s = br ? Math.min(0, e.s) : 0; } else if (!br) e.s = Math.max(0, e.s);
  }
  return e;
}
// The scorekeeper has the last word: a score put in here is never replaced by one sent in.
const took = new Set();
function takeScores(rows) {
  const done = [], g = active() && clone(active()); let any = false;
  if (!ready()) return done;
  for (const r of rows) {
    if (ui.sheet?.pid === r.pid && ui.sheet.round == null) continue; // being scored here right now
    const had = g?.draft?.[r.pid], now = g && r.game === g.id && r.round === g.rounds.length && g.ids.includes(r.pid);
    if (!took.has(r.n) && now && (!had || had.me < r.n)) {
      const e = theirEntry(r.body, g, r.pid);
      if (e) { (g.draft ||= {})[r.pid] = { ...e, me: r.n }; any = true; }
    }
    took.add(r.n); done.push(r.n);
  }
  if (any) putGame(g);
  return done;
}

/* ---------- views ---------- */
const actTxt = e => ACT.filter(a => e[a.k]).map(a => `${a.row}${e[a.k] > 1 ? ` ×${e[a.k]}` : ""}`);
const actTags = e => ACT.filter(a => e[a.k]).map(a => `&nbsp;<span class="ca" style="--a:${a.col}">${a.tag}${e[a.k] > 1 ? `×${e[a.k]}` : ""}</span>`).join("");
function entryTag(e) {
  if (!e) return "";
  const extra = actTxt(e).map(t => ` · ${t}`).join("") + (e.g15 && e.f && !e.b ? ` · −15 to ${esc(nm(e.g15))}` : "");
  if (e.b) return `<span class="tag bust">Bust${F7.pts(e) < 0 ? ` ${num(F7.pts(e))}` : ""}${extra}</span>`;
  return `<span class="tag ${e.f ? "f7" : e.fz ? "frz" : ""}">${signed(e.s)}${e.f ? " · Flip 7" : ""}${extra}</span>`;
}
// Brutal: a Flip 7 elsewhere in the round that gave this player −15.
const hitsOn = (r, id) => Object.entries(r || {}).filter(([o, e]) => o !== id && e?.g15 === id && e.f && !e.b).map(([o]) => o);
function cellTxt(r, id) {
  const e = r[id];
  if (!e) return "–";
  const hit = hitsOn(r, id).map(() => `&nbsp;<span class="ca" style="--a:var(--red)">−15</span>`).join("");
  if (e.b) return `<span class="cb">Bust</span>${F7.ptsIn(r, id) < 0 ? ` ${num(F7.ptsIn(r, id))}` : ""}${hit}${actTags(e)}`;
  return `${num(F7.ptsIn(r, id))}${e.f ? `&nbsp;<span class="cf">F7</span>` : ""}${hit}${actTags(e)}`;
}
function roundTable(g) {
  if (!g.rounds.length) return "";
  const t = F7.totals(g);
  return `<div class="scroll" data-k="rt-${esc(g.id)}"${GUEST ? ` tabindex="0" role="group" aria-label="Scores round by round"` : ""}><table><thead><tr><th class="rn" scope="col">Rd</th>${g.ids.map(id => `<th scope="col">${esc(nm(id))}</th>`).join("")}</tr></thead>
  <tbody>${g.rounds.map((r, k) => `<tr><td class="rn">${k + 1}</td>${g.ids.map(id => GUEST ? `<td><span class="ro">${cellTxt(r, id)}</span></td>` : `<td><button data-act="fix" data-g="${esc(g.id)}" data-r="${k}" data-p="${esc(id)}" aria-label="Round ${k + 1}, ${esc(nm(id))}: ${cellTxt(r, id).replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim()}. Tap to fix.">${cellTxt(r, id)}</button></td>`).join("")}</tr>`).join("")}</tbody>
  <tfoot><tr><td class="rn"></td>${g.ids.map(id => `<td>${num(t[id])}</td>`).join("")}</tr></tfoot></table></div>
  ${(() => { const used = ACT.filter(a => g.rounds.some(r => g.ids.some(id => r[id]?.[a.k]))); return used.length ? `<p class="note">${used.map(a => `${a.tag} ${a.key}`).join(" · ")}</p>` : ""; })()}`;
}
function standings(g) {
  const t = F7.totals(g);
  return [...g.ids].sort((a, b) => t[b] - t[a]).map(id => `<li><span>${esc(nm(id))}</span><span>${num(t[id])}</span></li>`).join("");
}
// Undo puts the last round back to be scored again, so scores already in for the next round would be lost: ask first.
function undoBtn(g) {
  const n = g.status === "active" ? Object.keys(g.draft || {}).length : 0, ask = ui.confirm === "undo";
  return `<button class="btn ${ask ? "red" : ""}" data-act="undo" data-g="${esc(g.id)}">${ask ? `Press again: clears the ${n === 1 ? "score" : `${n} scores`} in round ${g.rounds.length + 1}` : "Undo last round"}</button>`;
}
function resultCard(g) {
  const w = g.winners || [];
  const t = F7.totals(g);
  const head = g.status === "done" ? `${esc(nm(w[0]))} won with ${t[w[0]]}`
    : w.length ? `${w.map(id => esc(nm(id))).join(" & ")} led when it ended` : "Ended before any rounds";
  const sub = (g.status === "done" ? `Last game · ${day(g.created)}` : `Ended early · ${day(g.created)} · not counted`) + (g.v ? ` · ${verLabel(g)}` : "");
  return `<section class="result"><p class="note">${sub}</p><p class="win">${head}</p><ol class="stand">${standings(g)}</ol>
   <div class="row">${g.status === "ended" ? `<button class="btn" data-act="resume" data-g="${esc(g.id)}">Keep playing</button>` : ""}<button class="btn" data-act="rematch" data-g="${esc(g.id)}">Rematch</button>${g.rounds.length && g.status === "done" ? undoBtn(g) : ""}</div>
   ${raceChart(g)}${g.rounds.length ? `<details data-k="res-${esc(g.id)}"><summary>Rounds (tap a score to fix it)</summary>${roundTable(g)}</details>` : ""}</section>`;
}
function viewNew() {
  const last = latest();
  // Whoever has played most of the last 20 games comes first; everyone else is A to Z after them.
  const often = {};
  for (const g of byNew().slice(0, 20)) for (const id of g.ids) often[id] = (often[id] || 0) + 1;
  const vis = S.players.filter(p => !p.hidden).sort((a, b) => (often[b.id] || 0) - (often[a.id] || 0) || a.name.localeCompare(b.name));
  const tgt = ui.target || settings().target;
  ui.pick = ui.pick.filter(id => vis.some(p => p.id === id));
  const n = ui.pick.length, ver = verPick(), br = brutalPick();
  return `${last ? resultCard(last) : ""}
  <h2>New game</h2>
  ${S.cloud ? "" : `<p class="alert">Your games are only on this phone for now. <a href="#setup">Connect them in Setup</a> to save them online and let people watch.</p>`}
  ${vis.length ? `<p class="lead">Tap players in seating order. The first one deals first.</p>
  <div class="chips">${vis.map(p => {
    const i = ui.pick.indexOf(p.id);
    return `<button class="chip" data-act="pick" data-p="${esc(p.id)}" aria-pressed="${i >= 0}">${i >= 0 ? `<b>${i + 1}</b>` : ""}${esc(p.name)}</button>`;
  }).join("")}</div>` : `<div class="empty-state"><p><strong>No players yet.</strong></p><p class="note">Add the people you play with. They're saved for next time.</p></div>`}
  <form class="addf" id="addf"><input type="text" id="newname" maxlength="24" placeholder="Add a player" autocomplete="off" aria-label="New player name"><button class="btn" type="submit">Add</button></form>
  <label class="tgt" for="target">Play to <input type="number" id="target" inputmode="numeric" min="1" value="${esc(tgt)}"></label>
  <div class="seg vpick" role="group" aria-label="Which game"><button data-act="ver" data-v="base" aria-pressed="${ver === "base"}">Regular</button><button data-act="ver" data-v="v" aria-pressed="${ver === "v"}">With a Vengeance</button></div>
  ${ver === "v" ? `<p class="blabel">Vengeance mode</p><div class="seg vpick bpick" role="group" aria-label="Vengeance mode"><button data-act="brutal" data-v="0" aria-pressed="${!br}">Regular</button><button data-act="brutal" data-v="1" aria-pressed="${br}">Brutal</button></div>
  ${br ? `<p class="note bnote">Brutal: rounds can go below 0, minus cards can hit busted players, and a Flip 7 can take 15 from someone instead.</p>` : ""}` : ""}
  <div class="dock"><button class="go" data-act="start" ${n < 2 || !ver ? "disabled" : ""}>${n < 2 ? "Pick at least 2 players" : !ver ? "Pick Regular or With a Vengeance" : `Start ${ver === "v" ? (br ? "Brutal Vengeance" : "Vengeance") : "regular"} game with ${n} players`}</button></div>`;
}
// Highest total first. Equal totals share a rank (1, 1, 3); gap is points behind the leader.
function ranked(g) {
  const t = F7.totals(g);
  const order = [...g.ids].sort((a, b) => t[b] - t[a]);
  const top = t[order[0]];
  return order.map(id => [id, t[id], 1 + order.filter(o => t[o] > t[id]).length, top - t[id]]);
}
// What a player's total becomes once this round is saved, so the sum can be checked before saving it.
const after = (g, id) => { const p = F7.ptsIn(g.draft, id); return p ? ` <span class="aft">makes ${num(F7.totals(g)[id] + p)}</span>` : ""; };
function viewGame(g) {
  const t = F7.totals(g), st = F7.status(g), top = Math.max(...g.ids.map(id => t[id]));
  const rd = g.rounds.length + 1;
  const missing = g.ids.filter(id => !g.draft?.[id]);
  const need = F7.needs(g);
  return `<div class="ghead"><h2>Round ${rd}</h2><span class="note">${g.v ? `<span class="vtag">${verLabel(g)}</span> ` : ""}Playing to ${g.target}</span></div>
  <div class="row note">${esc(nm(F7.dealer(g)))} deals this round.<button class="btn small" data-act="dealer">Move dealer</button></div>
  ${st.tie ? `<p class="alert">Tied at the top past ${g.target}. Play another round.</p>` : ""}
  ${need && missing.length ? `<p class="note">Needs is the least that wins the game this round. It goes up if someone else's score passes it.</p>` : ""}
  <ul class="players">${g.ids.map(id => `<li><button class="prow" data-act="enter" data-p="${esc(id)}" style="--c:${pColor(id)}">
    <span class="pname">${esc(nm(id))}${F7.dealer(g) === id ? `<span class="deal">Deals</span>` : ""}${g.rounds.length && t[id] === top && top > 0 ? `<span class="lead-mark">Leading</span>` : ""}</span>
    <span class="ptotal">${num(t[id])}</span>
    <span class="bar"><i style="width:${Math.max(0, Math.min(100, (t[id] / g.target) * 100))}%"></i></span>
    <span class="pnow">${g.draft?.[id] ? `This round: ${entryTag(g.draft[id])}${after(g, id)}${g.draft[id].me ? ` <span class="note">· from their phone</span>` : ""}` : need ? `Tap to score. <span class="aft">${!need[id] ? "Ahead for now" : !g.br && need[id] > F7.MOST[g.v ? "v" : "base"] ? "Can't win this round" : `Needs ${need[id]} to win`}</span>` : `Tap to score round ${rd}`}${hitsOn(g.draft, id).map(o => ` <span class="tag bust">−15 from ${esc(nm(o))}</span>`).join("")}</span>
  </button></li>`).join("")}</ul>
  <div class="dock"><button class="go" data-act="save" ${missing.length ? "disabled" : ""}>${missing.length ? `Waiting on ${missing.length > 3 ? `${missing.length} players` : missing.map(id => esc(nm(id))).join(", ")}` : `Save round ${rd}`}</button></div>
  ${g.rounds.length ? `<h3>Rounds</h3><p class="note">Tap a score to fix it.</p>${roundTable(g)}` : ""}
  ${g.rounds.length ? `<h3>Standings</h3><ol class="rank">${ranked(g).map(([id, tot, rk, gap]) =>
    `<li style="--c:${pColor(id)}"><b>${rk}</b><span class="rn">${esc(nm(id))}</span><span class="rt">${num(tot)}</span>${gap ? `<span class="rg">${gap} behind</span>` : ""}</li>`).join("")}</ol>` : ""}
  <div class="row" style="margin-top:16px">${g.rounds.length ? undoBtn(g) : ""}<button class="btn warn" data-act="end">End game</button></div>
  ${ui.ending ? `<div class="result" style="margin-top:14px"><p><strong>End this game now?</strong></p><p class="note">A game ended early stays in History but doesn't count toward stats. You can pick it back up later with Keep playing.</p>
    <div class="row"><button class="btn warn" data-act="endn">End game</button><button class="btn" data-act="endx">Keep playing</button></div></div>` : ""}`;
}
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const VTXT = { v: "With a Vengeance", br: "Brutal", base: "regular" };
const playerHref = id => `${GUEST ? GUEST.base + "/" : "#"}player-${encodeURIComponent(id)}`;
// The figures behind Stats for one game type. A page that only looks gets them ready-made, never the old games.
function calc(ver, range = 0, id = null) {
  if (GUEST) { const v = S.view.stats[ver]; return { n: v?.n || 0, total: v?.n || 0, st: v?.st || {}, stAll: v?.st || {}, h: v?.h || {}, rec: v?.rec || {}, tr: i => v?.tr[i] || [] }; }
  const all = F7.byVersion(S.games.filter(F7.counts), ver), gs = F7.recent(all, range).filter(g => !id || g.ids.includes(id));
  const st = F7.stats(gs, S.players);
  return { n: gs.length, total: all.length, st, stAll: range ? F7.stats(all, S.players) : st, h: F7.h2h(gs), rec: F7.records(id ? all : gs, minGames()), tr: i => F7.trend(gs, i).map(x => [x.avg, x.at]) };
}
function sparkFor(tr) {
  if (tr.length < 2) return `<div class="trend"><span class="note">Average round, game by game: shows after 2 games.</span></div>`;
  return `<div class="trend"><span class="tl">Average round, game by game</span>
    <svg class="spark" role="img" aria-label="Average round in each game: ${tr.map(x => x[0]).join(", ")}" data-v="${esc(JSON.stringify(tr))}"></svg>
    <span class="ends"><span>First: ${tr[0][0]}</span><span>Latest: <strong>${tr[tr.length - 1][0]}</strong></span></span></div>`;
}
// One player's numbers. On Stats the name opens their page; on that page it's the heading instead.
function playerCard(p, { st, stAll, tr }, ver, own) {
  const s = st[p.id], few = s.games < minGames(), dash = v => (v == null ? "–" : num(v));
  // Under the minimum the rates are shown greyed, because one or two games say very little.
  const rate = (v, label, pct = true) => `<div class="${few ? "few" : ""}"><b>${v == null ? "–" : num(v) + (pct ? "%" : "")}</b><span>${label}</span></div>`;
  return `<article class="pc${few ? " few" : ""}" style="--c:${pColor(p.id)}">
    ${own ? "" : `<h4><a class="plink" href="${playerHref(p.id)}">${esc(p.name)}</a>${p.hidden ? ` <span class="note">(hidden)</span>` : ""}</h4>`}
    <div class="big"><strong>${s.wins}</strong><span>${plural(s.wins, "win").replace(/^\d+ /, "")} of ${s.games} · ${s.winPct}%</span></div>
    ${few ? `<p class="fewn">Greyed numbers count once there are ${F7.MIN_GAMES} finished games.</p>` : ""}
    <div class="bar"><i style="width:${s.winPct}%"></i></div>
    ${ver === "all" ? `<div class="figs">${rate(s.beatPct, "Opponents beaten")}<div><b>${s.games}</b><span>Games</span></div></div></article>` : `<div class="figs">
      ${rate(s.avg, "Avg round", false)}
      <div><b>${dash(s.bestRound)}</b><span>Best round</span></div>
      <div><b>${dash(s.bestFinal)}</b><span>Best game</span></div>
      ${rate(s.bustPct, "Bust rate")}
      <div><b>${s.flip7}</b><span>Flip 7s</span></div>
      <div><b>${s.busts}</b><span>Busts</span></div>
      <div><b>${num(stAll[p.id].pts)}</b><span>Points, all time</span></div>
      ${actOn().filter(a => fitsVer(a, ver === "br" ? "v" : ver)).map(a => `<div><b>${s[a.k]}</b><span>${a.stat}</span></div>`).join("")}
      ${rate(s.beatPct, "Opponents beaten")}
      <div><b>${s.rounds}</b><span>Rounds</span></div>
    </div>${sparkFor(tr(p.id))}</article>`}`;
}
// One player: their numbers, how they do against each person, the records they hold, and every finished game.
const verSeg = () => ((GUEST || ui.tv) && S.view.kinds.length < 2 ? "" : `<div class="seg sver" role="group" aria-label="Which game">${Object.entries(VER).filter(([k]) => !GUEST || k === "all" || S.view.kinds.includes(k)).map(([k, t]) => `<button data-act="sver" data-v="${k}" aria-pressed="${ui.ver === k}">${t}</button>`).join("")}</div>`);
const viewPlayer = p => `<a class="btn" href="#stats">← Back to Stats</a>${playerTitle(p)}${playerBody(p)}`;
const playerTitle = p => `<h2 class="pname2" style="--c:${pColor(p.id)}">${esc(p.name)}${p.hidden ? ` <span class="note">(hidden)</span>` : ""}</h2>`;
function playerBody(p) {
  const ver = effVer(), k = calc(ver, 0, p.id), n = k.st[p.id]?.games || 0, seg = verSeg();
  if (!n) return kindsNow().length && ver !== "all" && ui.ver !== "all" ? `${seg}<p class="note">No ${VTXT[ver]} games for ${esc(p.name)} yet.</p>`
    : `<div class="empty-state"><p><strong>No finished games yet.</strong></p><p class="note">Their numbers show up here once they've played a game to the end.</p></div>`;
  const h = k.h[p.id] || {}, rec = k.rec;
  const vs = Object.entries(h).map(([id, c]) => ({ id, ...c, n: c.w + c.l })).filter(x => x.n).map(x => ({ ...x, r: x.w / x.n }));
  const enough = vs.filter(x => x.n >= Math.max(1, minGames())).sort((a, b) => b.r - a.r || b.n - a.n || nm(a.id).localeCompare(nm(b.id)));
  const line = x => `${esc(nm(x.id))}, ${x.w}–${x.l}`;
  const top = enough[0], low = [...enough].sort((a, b) => a.r - b.r || b.n - a.n || nm(a.id).localeCompare(nm(b.id)))[0];
  // Named only when they stand out: a best has to be a winning record, a toughest a losing one.
  const pick = [top?.r > 0.5 ? ["Best matchup", line(top)] : null, low?.r < 0.5 ? ["Toughest matchup", line(low)] : null].filter(Boolean);
  const held = [["Biggest round", "bigRound"], ["Highest game", "bigGame"], ["Most Flip 7s in a game", "mostF7"], ["Longest win streak", "streak"], ["Busts most often", "bustiest", "%"], ["Fewest rounds to 200", "fewest"], ["Biggest comeback", "comeback"]]
    .filter(([, k]) => rec[k]?.id === p.id && (ver !== "all" || k === "streak")).map(([t, k, u]) => [t, num(rec[k].v) + (u || "")]);
  const rows = GUEST ? [] : F7.byVersion(S.games.filter(g => F7.counts(g) && g.ids.includes(p.id)), ver).sort((a, b) => b.created - a.created).map(g => { const r = ranked(g).find(x => x[0] === p.id), w = g.winners?.[0]; return `<li><strong>${r[2] === 1 ? "Won" : `${ord(r[2])} of ${g.ids.length}`} with ${num(r[1])}</strong>${r[2] === 1 ? `<span>${g.ids.length} players</span>` : `<span>${esc(nm(w))} won with ${num(F7.totals(g)[w])}</span>`}<span class="note">${day(g.created)} · ${plural(g.rounds.length, "round")}${g.v ? ` · ${verLabel(g)}` : ""}</span></li>`; });
  const dl = xs => `<dl class="hls">${xs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
  return `${seg}
  <p class="note">${plural(n, "finished game")}, all time.${ver !== "all" && ui.ver === "all" ? ` All ${VER[ver]} so far.` : ""} Games ended early don't count.</p>
  <div class="lb one">${playerCard(p, k, ver, true)}</div>
  ${held.length ? `<h3>Records held</h3>${dl(held)}` : ""}
  <h3>Against each player</h3>
  ${pick.length ? dl(pick) : ""}
  <p class="note">Wins and losses in games they both played.${ui.minOn && !enough.length ? ` Best and toughest matchups show after ${F7.MIN_GAMES} games together.` : ""}</p>
  <ol class="rank vsl">${vs.sort((a, b) => nm(a.id).localeCompare(nm(b.id))).map(x => `<li style="--c:${pColor(x.id)}"><a class="rn plink" href="${playerHref(x.id)}">${esc(nm(x.id))}</a><span class="rt">${x.w}–${x.l}</span></li>`).join("") || ""}</ol>
  ${GUEST ? "" : `<h3>Games</h3>`}
  <ol class="rgames">${rows.slice(0, 10).join("")}</ol>
  ${rows.length > 10 ? `<details data-k="pg-${esc(p.id)}"><summary>${plural(rows.length - 10, "older game")}</summary><ol class="rgames" start="11">${rows.slice(10).join("")}</ol></details>` : ""}`;
}
const ord = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
const kindOf = g => (g.br ? "br" : g.v ? "v" : "base");
const kindsNow = () => (GUEST ? S.view.kinds : [...new Set(S.games.filter(F7.counts).map(kindOf))]);
const effVer = () => {
  const kinds = kindsNow(), v = (GUEST || ui.tv) && !kinds.includes(ui.ver) ? "all" : ui.ver;
  return v === "all" && kinds.length === 1 ? kinds[0] : v;
};
const byWins = (st, all) => S.players.filter(p => (all ? st[p.id] : st[p.id]?.games)).sort((a, b) => st[b.id].wins - st[a.id].wins || (st[b.id].winPct ?? 0) - (st[a.id].winPct ?? 0) || a.name.localeCompare(b.name));
// Everyone level on the most wins shares the headline, so nobody leads on a tiebreak.
function leadTitle(ps, st, most = 999) {
  const lead = ps[0], top = lead ? ps.filter(p => st[p.id].wins === st[lead.id].wins) : [];
  const andList = xs => (xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  return !lead || !st[lead.id].wins ? "Stats"
    : top.length === 1 ? `${esc(lead.name)} leads with ${plural(st[lead.id].wins, "win")}`
    : top.length <= 3 && top.reduce((n, p) => n + p.name.length, 0) < most ? `${andList(top.map(p => esc(p.name)).sort((a, b) => a.localeCompare(b)))} lead with ${plural(st[lead.id].wins, "win")}`
    : `${top.length} players tie with ${plural(st[lead.id].wins, "win")}`;
}
function viewStats() {
  if (!kindsNow().length) return `<h2>Stats</h2><div class="empty-state"><p><strong>No finished games yet.</strong></p><p class="note">Finish a game and everyone's numbers show up here.</p></div>`;
  // While every finished game is the same type there's nothing to mix, so All shows that type's full stats.
  const ver = effVer(), alone = ui.ver === "all" && ver !== "all";
  const k = calc(ver, GUEST ? 0 : ui.range), { st, stAll, h, rec } = k; // "Points, all time" ignores the range on purpose, but follows the version
  const ps = byWins(st);
  const title = leadTitle(ps, st);
  const opts = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<option value="${n}" ${ui.range === n ? "selected" : ""}>${n === 0 ? "All time" : n === 1 ? "Last game" : `Last ${n} games`}</option>`).join("");
  const verTxt = alone ? ` All ${VER[ver]} so far.` : { v: " With a Vengeance games, not Brutal.", br: " Brutal games only.", base: " Regular games only." }[ver] || "";
  // Points work differently in each game type, so All shows only what compares fairly: wins and who they beat.
  const mixed = ver === "all";
  const head = h => `<div class="ghead"><h2>${h}</h2></div>${verSeg()}${GUEST ? "" : `<div class="sels"><label class="rng" for="range"><span class="vh">Games to include</span><select id="range">${opts}</select></label></div>`}`;
  if (!k.n) return `${head("Stats")}<p class="note">No ${{ v: "With a Vengeance", br: "Brutal", base: "regular" }[ver]} games yet.</p>`;
  const recTile = (label, r, val, sub) => `<div class="rec"><b>${r ? val : "–"}</b><span class="rl">${label}</span><span class="note">${r ? sub : "Not yet"}</span></div>`;
  const when = r => (r?.at ? ` · ${day(r.at)}` : "");
  return `${GUEST ? "" : `<button class="btn rbtn" data-act="report">Today's report</button>`}${head(title)}
  <p class="note">From ${!GUEST && ui.range && ui.range < k.total ? `the last ${plural(k.n, "finished game")}` : `${plural(k.n, "finished game")}, all time`}.${verTxt} Games ended early don't count.</p>
  ${rankList(ps, st, stAll, ver)}
  <h3>Players</h3>
  <p class="note">Tap a name to see that player's ${GUEST ? "numbers" : "games"} and matchups.</p>
  ${mixed ? `<p class="note">All game types together shows wins and opponents beaten only, since points work differently in each type. Pick Regular, Vengeance or Brutal for points, busts, Flip 7s and records.</p>` : ""}
  <div class="lb" id="lb">${ps.map(p => playerCard(p, k, ver)).join("")}</div>
  <h3>Records</h3>
  ${mixed ? `<div class="recs">${recTile("Longest win streak", rec.streak, rec.streak?.v, `${esc(nm(rec.streak?.id))} · ${plural(rec.streak?.v || 0, "game")} in a row`)}</div>
  <p class="note">The other records are about points, so they're kept for each game type. Pick one above to see them.</p>` : `<div class="recs">
    ${recTile("Biggest round", rec.bigRound, num(rec.bigRound?.v ?? 0), `${esc(nm(rec.bigRound?.id))}${when(rec.bigRound)}`)}
    ${recTile("Highest game", rec.bigGame, num(rec.bigGame?.v ?? 0), `${esc(nm(rec.bigGame?.id))}${when(rec.bigGame)}`)}
    ${recTile("Most Flip 7s in a game", rec.mostF7, rec.mostF7?.v, `${esc(nm(rec.mostF7?.id))}${when(rec.mostF7)}`)}
    ${recTile("Longest win streak", rec.streak, rec.streak?.v, `${esc(nm(rec.streak?.id))} · ${plural(rec.streak?.v || 0, "game")} in a row`)}
    ${recTile("Busts most often", rec.bustiest, `${rec.bustiest?.v}%`, `${esc(nm(rec.bustiest?.id))} · of ${rec.bustiest?.rounds} rounds`)}
    ${recTile("Fewest rounds to 200", rec.fewest, plural(rec.fewest?.v || 0, "round"), `${esc(nm(rec.fewest?.id))}${when(rec.fewest)}`)}
    ${recTile("Biggest comeback", rec.comeback, `${rec.comeback?.v}`, `${esc(nm(rec.comeback?.id))} won from ${rec.comeback?.v} behind${when(rec.comeback)}`)}
  </div>
  <p class="note">${ui.minOn ? `Busts most often needs ${F7.MIN_GAMES} finished games. ` : ""}Highest game and fewest rounds count games played to 200. Comeback is the most points a winner was behind after any round. A tie goes to whoever set the record first.</p>`}
  ${ps.length > 1 ? `<h3>Head to head</h3>${(() => { const az = [...ps].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })); return `<p class="note">Each row is that player's wins and losses against the player at the top, in games they both played.</p>
  <div class="scroll" data-k="h2h" tabindex="0" role="region" aria-label="Head to head"><table class="h2h"><thead><tr><th><span class="vh">Player</span></th>${az.map(p => `<th scope="col">${esc(p.name)}</th>`).join("")}</tr></thead>
  <tbody>${az.map(a => `<tr><th scope="row">${esc(a.name)}</th>${az.map(b => {
    if (a.id === b.id) return `<td class="self"></td>`;
    const c = h[a.id]?.[b.id];
    if (!c || c.w + c.l === 0) return `<td class="note">–</td>`;
    return `<td class="${c.w > c.l ? "up" : c.w < c.l ? "dn" : ""}">${c.w}–${c.l}</td>`;
  }).join("")}</tr>`).join("")}</tbody></table></div>`; })()}` : ""}`;
}
// Tonight's report: every game since 4 AM (or the evening before, until 4 AM).
function tonightData() {
  const now = GUEST ? new Date(S.view.night + "T16:00").getTime() : Date.now(), all = GUEST ? S.games.filter(g => g.status !== "active") : F7.tonight(S.games, now), counted = all.filter(F7.counts);
  const st = F7.stats(counted, S.players);
  // Standings are wins, then share of opponents beaten: both mean the same in every game type.
  const ahead = (o, id) => st[o].wins > st[id].wins || (st[o].wins === st[id].wins && (st[o].beatPct ?? 0) > (st[id].beatPct ?? 0));
  const ids = S.players.filter(p => st[p.id]?.games).map(p => p.id)
    .sort((a, b) => st[b].wins - st[a].wins || (st[b].beatPct ?? 0) - (st[a].beatPct ?? 0) || nm(a).localeCompare(nm(b)));
  const rank = id => 1 + ids.filter(o => ahead(o, id)).length;
  // Points are only added up when every game tonight was the same type.
  const types = ["base", "v", "br"].filter(k => F7.byVersion(counted, k).length);
  const onePts = types.length === 1;
  const label = new Date(now - 4 * 3600 * 1000).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const games = all.map(g => {
    const t = F7.totals(g), order = [...g.ids].sort((a, b) => t[b] - t[a]), w = F7.counts(g) ? F7.winnersOf(g) : [];
    const who = g.status === "done" ? `${nm(w[0])} won` : w.length ? `${w.map(nm).join(" & ")} led when it ended` : "Ended early";
    const meta = [plural(g.rounds.length, "round"), g.v ? verLabel(g) : "Regular", F7.counts(g) ? "" : "ended early, not counted"].filter(Boolean).join(" · ");
    return { who, scores: order.map(id => `${nm(id)} ${num(t[id])}`).join(", "), meta };
  });
  // Highlights are about points, so each game type gets its own.
  const hls = types.map(k => {
    const gk = F7.byVersion(counted, k), rec = F7.records(gk), sk = F7.stats(gk, S.players);
    // Busts most often is a rate, so playing more games tonight doesn't win it. More rounds breaks a tie.
    const bustTop = ids.filter(id => sk[id].busts).reduce((b, id) => (!b || sk[id].bustPct > sk[b].bustPct || (sk[id].bustPct === sk[b].bustPct && sk[id].rounds > sk[b].rounds) ? id : b), null);
    const hl = [
      ["Biggest round", rec.bigRound && `${nm(rec.bigRound.id)}, ${num(rec.bigRound.v)}`],
      ["Highest game", rec.bigGame && `${nm(rec.bigGame.id)}, ${num(rec.bigGame.v)}`],
      ["Most Flip 7s in a game", rec.mostF7 && `${nm(rec.mostF7.id)}, ${rec.mostF7.v}`],
      ["Busts most often", bustTop && `${nm(bustTop)}, ${sk[bustTop].bustPct}% of ${plural(sk[bustTop].rounds, "round")}`],
      ["Biggest comeback", rec.comeback && `${nm(rec.comeback.id)}, won from ${rec.comeback.v} behind`],
      ["Fewest rounds to 200", rec.fewest && `${nm(rec.fewest.id)}, ${plural(rec.fewest.v, "round")}`]
    ].filter(x => x[1]);
    return { t: VER[k], hl, n: gk.length, rec: { ...rec, bustiest: bustTop && { id: bustTop, v: sk[bustTop].bustPct } } };
  }).filter(x => x.hl.length);
  return { all, counted, st, ids, rank, games, hls, onePts, label, plural };
}
function viewReport() {
  const d = tonightData();
  const back = `<button class="btn" data-act="report0">← Back to Stats</button>`;
  if (!d.all.length) return `${back}<h2>Game night</h2><div class="empty-state"><p><strong>No games yet tonight.</strong></p><p class="note">Finished games since 4 AM show up here.</p></div>`;
  return `${back}<section class="report"><h2>Game night · ${esc(d.label)}</h2>
  <p class="note">${d.plural(d.all.length, "game")}${d.counted.length < d.all.length ? `, ${d.counted.length} played to the end` : ""}. Only games played to the end count. Tonight runs until 4 AM.</p>
  ${d.ids.length ? `<h3>Standings</h3><ol class="rank">${d.ids.map(id => `<li class="${d.rank(id) === 1 ? "top" : ""}" style="--c:${pColor(id)}"><b>${d.rank(id)}</b><span class="rn">${esc(nm(id))}</span><span class="rt">${d.st[id].wins}</span><span class="rg">${d.plural(d.st[id].wins, "win")} in ${d.plural(d.st[id].games, "game")} · ${d.onePts ? `${num(d.st[id].pts)} points` : `beat ${d.st[id].beatPct}% of opponents`}</span></li>`).join("")}</ol>` : ""}
  <h3>Games</h3><ol class="rgames">${d.games.map(x => `<li><strong>${esc(x.who)}</strong><span>${esc(x.scores)}</span><span class="note">${esc(x.meta)}</span></li>`).join("")}</ol>
  ${d.hls.map(x => `<h3>Highlights · ${x.t}</h3><dl class="hls">${x.hl.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`).join("")}
  <button class="btn" data-act="rcopy" style="margin-top:16px">Copy as text</button>
  ${ui.rtext ? `<p class="note" style="margin-top:10px">Your phone didn't allow copying from here. Press and hold the text below, choose Select all, then Copy.</p><textarea id="rtext" class="bk" readonly rows="10">${esc(ui.rtext)}</textarea>` : ""}</section>`;
}
function reportText() {
  const d = tonightData();
  if (!d.all.length) return "No Flip 7 games yet tonight.";
  const lines = [`Flip 7 game night · ${d.label}`, d.plural(d.all.length, "game"), ""];
  if (d.ids.length) {
    lines.push("Standings");
    d.ids.forEach(id => lines.push(`${d.rank(id)}. ${nm(id)}: ${d.plural(d.st[id].wins, "win")}, ${d.onePts ? `${num(d.st[id].pts)} points` : `beat ${d.st[id].beatPct}% of opponents`}`));
    lines.push("");
  }
  lines.push("Games");
  d.games.forEach((x, i) => lines.push(`${i + 1}. ${x.who}: ${x.scores} (${x.meta})`));
  d.hls.forEach(x => { lines.push("", `Highlights · ${x.t}`); x.hl.forEach(([k, v]) => lines.push(`${k}: ${v}`)); });
  return lines.join("\n");
}
// Every stat a player can be ranked by. pct adds a % sign. min: needs F7.MIN_GAMES finished games to be ranked.
// all: also offered with All game types picked.
const SORTS = [
  { k: "wins", t: "Wins", all: true }, { k: "winPct", t: "Win %", pct: true, min: true, all: true }, { k: "games", t: "Games", all: true }, { k: "rounds", t: "Rounds" },
  { k: "avg", t: "Average round", min: true }, { k: "bestRound", t: "Best round" }, { k: "bestFinal", t: "Best game" },
  { k: "avgFinal", t: "Average final score", min: true }, { k: "beatPct", t: "% of opponents beaten", pct: true, min: true, all: true },
  { k: "flip7", t: "Flip 7s" }, { k: "f7Pct", t: "Flip 7 rate", pct: true, min: true }, { k: "busts", t: "Busts" }, { k: "bustPct", t: "Bust rate", pct: true, min: true },
  { k: "ptsAll", t: "Points, all time" }
];
function rankList(ps, st, stAll, ver) {
  const sorts = ver === "all" ? SORTS.filter(x => x.all) : [...SORTS, ...actOn().filter(a => fitsVer(a, ver === "br" ? "v" : ver)).map(a => ({ k: a.k, t: a.stat }))];
  const so = sorts.find(x => x.k === ui.sortK) || sorts[0];
  const rows = Object.fromEntries(ps.map(p => [p.id, { ...st[p.id], ptsAll: stAll[p.id].pts }]));
  const ids = [...ps].sort((a, b) => a.name.localeCompare(b.name)).map(p => p.id);
  const list = F7.rankBy(rows, ids, so.k, ui.sortDir, so.min ? minGames() : 0);
  const fmt = v => (v == null ? "–" : `${num(v)}${so.pct ? "%" : ""}`);
  return `<section id="rankl"><h3>Rankings</h3>
  <div class="sels"><label class="rng" for="sortk"><span class="vh">Rank by</span><select id="sortk">${sorts.map(x => `<option value="${x.k}" ${x.k === so.k ? "selected" : ""}>${x.t}</option>`).join("")}</select></label>
  <button class="btn" data-act="sortdir" title="Tap to flip the order">${ui.sortDir === "asc" ? "Low → High" : "High → Low"}</button></div>
  ${GUEST ? "" : `<button class="btn tog mintog" data-act="mintog" aria-pressed="${ui.minOn}">${F7.MIN_GAMES}-game minimum: ${ui.minOn ? "on" : "off"}</button>`}
  ${so.k === "beatPct" ? `<p class="note">How much of the table they beat each game, averaged. First is 100% and last is 0% however many played. A tie counts as half.</p>` : ""}
  ${so.min && ui.minOn ? `<p class="note">Ranked once a player has ${F7.MIN_GAMES} finished games. Anyone with fewer is listed last.</p>` : ""}
  <ol class="rank">${list.map(r => `<li class="${r.rank === 1 ? "top" : ""}${r.few ? " few" : ""}" style="--c:${pColor(r.id)}"><b>${r.rank ?? "–"}</b><a class="rn plink" href="${playerHref(r.id)}">${esc(nm(r.id))}</a><span class="rt">${fmt(r.v)}</span>${r.few ? `<span class="rg">Only ${st[r.id].games} of ${F7.MIN_GAMES} games</span>` : ""}</li>`).join("")}</ol></section>`;
}
// Everyone's running total, round by round. Lines are named at their ends, and sliding along shows any round.
function raceChart(g) {
  if (g.rounds.length < 2) return "";
  const r = F7.race(g), dash = {};
  // Two lines too alike in colour never share a dash. The winner picks first, so theirs is always solid.
  const won = id => (g.winners || []).includes(id);
  for (const id of [...g.ids].sort((a, b) => won(b) - won(a))) { const a = seatOf(id), used = Object.keys(dash).filter(o => { const b = seatOf(o); return a === b || CLOSE.includes(`${Math.min(a, b)}-${Math.max(a, b)}`); }).map(o => dash[o]); const i = DASH.findIndex((_, k) => !used.includes(k)); dash[id] = Math.max(0, i); }
  const v = { t: g.target, w: (g.winners || []).map(id => g.ids.indexOf(id)), p: g.ids.map(id => ({ n: nm(id), c: LINE[seatOf(id)], d: DASH[dash[id]], v: r.lines[id] })) };
  const say = r.changes ? `The lead changed ${r.changes === 1 ? "once" : `${r.changes} times`}.` : "The lead never changed hands.";
  return `<div class="trend race"><span class="tl">Race to ${g.target}</span>
    <svg id="race-${esc(g.id)}" ${ui.tv ? `role="img" aria-label="Running totals by round"` : `tabindex="0" role="slider" aria-label="Running totals by round" aria-valuemin="1" aria-valuemax="${g.rounds.length}" aria-valuenow="${g.rounds.length}"`} data-v="${esc(JSON.stringify(v))}"></svg>
    <p class="rout" data-say="${esc(say)}"></p></div>`;
}
const raceObs = new ResizeObserver(es => es.forEach(e => drawRace(e.target)));
const ctx2d = document.createElement("canvas").getContext("2d");
function drawRace(svg) {
  let v;
  try { v = JSON.parse(svg.dataset.v); } catch { return; }
  const n = v.p[0].v.length - 1, z = ui.tv ? Math.min(Math.min(innerWidth / 100, innerHeight / 56.25) * 0.115, svg.clientHeight / (v.p.length * 16 + 44)) : 1, W = svg.clientWidth / z;
  if (!(W > 0) || !isFinite(W)) return;
  const LH = 16, H = ui.tv ? svg.clientHeight / z : Math.max(190, v.p.length * LH + 44), top = 12, bot = 24, left = 34;
  ctx2d.font = "800 13px " + getComputedStyle(svg).fontFamily;
  const wide = t => ctx2d.measureText(t).width, room = W * 0.36;
  const label = p => { const tail = " " + num(p.v[n]); let t = p.n; while (t.length > 1 && wide(t + (t === p.n ? "" : "…") + tail) > room) t = t.slice(0, -1); return (t === p.n ? t : t.trim() + "…") + tail; };
  const names = v.p.map(label), right = Math.ceil(Math.max(...names.map(wide))) + 24;
  const all = v.p.flatMap(p => p.v), hi = Math.max(v.t, ...all), lo = Math.min(0, ...all);
  const x = k => left + (k * (W - left - right)) / n, y = q => top + ((hi - q) / (hi - lo)) * (H - top - bot);
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find(q => (hi - lo) / q <= 5) || 10000;
  const ticks = []; for (let q = Math.ceil(lo / step) * step; q <= hi; q += step) if (Math.abs(y(q) - y(v.t)) > 13) ticks.push(q);
  const every = Math.ceil((n * 24) / (W - left - right));
  // End labels keep a line's height apart, joined to their own line where they had to move.
  const ends = v.p.map((p, i) => ({ i, y: y(p.v[n]) })).sort((a, b) => a.y - b.y || a.i - b.i);
  ends.forEach((e, k) => { e.ly = Math.max(e.y, k ? ends[k - 1].ly + LH : 0); });
  for (let k = ends.length - 1, max = H - bot + 6; k >= 0; k--) { ends[k].ly = Math.min(ends[k].ly, max); max = ends[k].ly - LH; }
  const pts = p => p.v.map((q, k) => `${x(k).toFixed(1)},${y(q).toFixed(1)}`).join(" ");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); if (!ui.tv) svg.style.height = H + "px";
  svg.innerHTML = ticks.map(q => `<line class="gr" x1="${left}" x2="${x(n)}" y1="${y(q)}" y2="${y(q)}"/><text class="ax" x="${left - 6}" y="${y(q) + 4}" text-anchor="end">${num(q)}</text>`).join("")
    + `<line class="tg" x1="${left}" x2="${x(n)}" y1="${y(v.t)}" y2="${y(v.t)}"/><text class="ax tt" x="${left - 6}" y="${y(v.t) + 4}" text-anchor="end">${v.t}</text>`
    + Array.from({ length: n }, (_, k) => k + 1).filter(k => (n - k) % every === 0).map(k => `<text class="ax" x="${x(k)}" y="${H - 6}" text-anchor="middle">${k}</text>`).join("") + `<text class="ax" x="${left - 6}" y="${H - 6}" text-anchor="end">Rd</text>`
    + `<line class="cur" y1="${top}" y2="${H - bot}"/>`
    + v.p.map((p, i) => [p, i]).sort((a, b) => v.w.includes(a[1]) - v.w.includes(b[1])).map(([p, i]) => `<polyline class="rl${v.w.includes(i) ? " won" : ""}" points="${pts(p)}" style="stroke:${p.c}" stroke-dasharray="${p.d}"/>`).join("")
    + ends.map(e => `<polyline class="ld" points="${x(n)},${e.y} ${x(n) + 8},${e.ly} ${x(n) + 14},${e.ly}" style="stroke:${v.p[e.i].c}"/><text class="nl${v.w.includes(e.i) ? " won" : ""}" x="${x(n) + 17}" y="${e.ly + 4.5}">${esc(names[e.i])}</text>`).join("")
    + v.p.map(p => `<circle class="rp" r="4.5" style="fill:${p.c}"/>`).join("");
  svg._at = k => {
    k = Math.min(n, Math.max(1, k));
    const cur = svg.querySelector(".cur"); cur.setAttribute("x1", x(k)); cur.setAttribute("x2", x(k));
    svg.querySelectorAll(".rp").forEach((c, i) => { c.setAttribute("cx", x(k)); c.setAttribute("cy", y(v.p[i].v[k])); });
    const said = `Round ${k}: ${[...v.p].sort((a, b) => b.v[k] - a.v[k]).map(p => `${p.n} ${num(p.v[k])}`).join(", ")}`;
    if (ui.tv) svg.setAttribute("aria-label", said); else { svg.setAttribute("aria-valuenow", k); svg.setAttribute("aria-valuetext", said); }
    const on = ui.race?.id === svg.id, out = svg.parentElement.querySelector(".rout");
    svg.classList.toggle("on", on);
    out.textContent = on ? said : out.dataset.say + (ui.tv ? "" : " Slide along the chart to see any round.");
    // The line of text only ever grows, so sliding doesn't jolt what's below it.
    if (!ui.tv) out.style.minHeight = Math.max(parseFloat(out.style.minHeight) || 0, out.offsetHeight) + "px";
  };
  if (!ui.tv) svg._near = px => Math.round(((px - svg.getBoundingClientRect().left - left) / (W - left - right)) * n);
  svg._at(ui.race?.id === svg.id ? ui.race.k : n);
}
function raceTo(svg, k) { ui.race = { id: svg.id, k: Math.min(+svg.getAttribute("aria-valuemax"), Math.max(1, k)) }; svg._at?.(ui.race.k); }
// Sparklines are drawn at their real width, and again whenever that width changes.
const sparkRO = new ResizeObserver(es => es.forEach(e => drawSpark(e.target)));
function drawSpark(svg) {
  let v;
  try { v = JSON.parse(svg.dataset.v); } catch { return; }
  const W = svg.clientWidth, H = 64, px = 8, top = 8, bot = 8;
  if (!W) return;
  // Brutal games can average below zero, so the zero line rises to make room for them.
  const max = Math.max(1, ...v.map(x => x[0])), min = Math.min(0, ...v.map(x => x[0]));
  const y = val => top + ((max - val) / (max - min)) * (H - top - bot);
  const xy = v.map((x, i) => [px + (i * (W - 2 * px)) / (v.length - 1), y(x[0])]);
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.innerHTML = `<line x1="${px}" x2="${W - px}" y1="${y(0)}" y2="${y(0)}" class="base"/>
   <polyline points="${xy.map(p => p.join(",")).join(" ")}" class="ln"/>
   ${xy.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="${i === xy.length - 1 ? 5 : 4}" class="pt"><title>${day(v[i][1])}: ${v[i][0]} a round</title></circle>`).join("")}`;
}
function drawSparks() {
  sparkRO.disconnect();
  document.querySelectorAll("svg.spark").forEach(s => { drawSpark(s); sparkRO.observe(s); });
  raceObs.disconnect();
  document.querySelectorAll(".race svg").forEach(s => { drawRace(s); raceObs.observe(s); });
}
function viewHistory() {
  const gs = byNew().filter(g => g.status !== "active");
  if (!gs.length) return `<h2>History</h2><div class="empty-state"><p><strong>No games yet.</strong></p><p class="note">Finished games are listed here, newest first.</p></div>`;
  return `<h2>History</h2><ul class="games">${gs.map(g => {
    const t = F7.totals(g);
    const order = [...g.ids].sort((a, b) => t[b] - t[a]);
    const label = (g.status === "done" ? "Finished" : "Ended early · not counted") + (g.v ? ` · ${verLabel(g)}` : "");
    const del = ui.confirm === "del:" + g.id;
    return `<li class="gc"><div class="meta">${day(g.created)} · ${g.rounds.length} round${g.rounds.length === 1 ? "" : "s"} · ${label}</div>
     <p class="who">${order.map(id => { const x = `${esc(nm(id))} ${num(t[id])}`; return (g.winners || []).includes(id) ? `<strong>${x}</strong>` : x; }).join(" · ")}</p>
     <details data-k="his-${esc(g.id)}" ${del ? "open" : ""}><summary>Rounds</summary>${raceChart(g)}${g.rounds.length ? `<p class="note">Tap a score to fix it.</p>` : ""}${roundTable(g)}
      <div class="row" style="margin:12px 0 4px">${g.status === "ended" ? `<button class="btn" data-act="resume" data-g="${esc(g.id)}">Keep playing</button>` : ""}${del ? "" : `<button class="btn warn" data-act="del" data-g="${esc(g.id)}">Delete game</button>`}</div>${del ? delForm("delete this game", "Keep it") : ""}</details></li>`;
  }).join("")}</ul>`;
}
function viewSetup() {
  const s = settings();
  const ps = [...S.players].sort((a, b) => a.hidden - b.hidden || a.name.localeCompare(b.name));
  return `<h2>Setup</h2>
  ${onlineTop()}
  <h3>TV screen</h3>
  <p class="note"><b>From this phone:</b> cast its screen to the TV, then open the TV screen here. Tap a name on it to score, so you never have to leave it.</p>
  <p class="note"><b>From a computer:</b> ${S.cloud ? "press Show a code, send a TV link to the computer, open it in Chrome and cast that tab. This phone stays free." : "connect a project above first. Then you can open a TV link there and cast it, and this phone stays free."}</p>
  <button class="btn" data-act="tvopen">Open the TV screen</button>${tvRow()}
  <h3>Entering scores</h3>
  <div class="seg" role="group" aria-label="Score entry"><button data-act="mode" data-v="cards" aria-pressed="${s.mode === "cards"}">Tap cards</button><button data-act="mode" data-v="type" aria-pressed="${s.mode === "type"}">Type totals</button></div>
  <p class="note" style="margin-top:8px">${s.mode === "cards" ? "Tap the cards each player ended the round with. The app does the math." : "Type each player's round score. Tap Flip 7 and the app adds the 15."}</p>
  <div class="tracks" style="margin-top:12px"><button class="trk" data-act="auto" aria-pressed="${s.auto}"><span class="sw" aria-hidden="true"></span><span><b>Go to the next player after Done</b><span class="note">Done opens the next player who still needs a score. Off, it goes back to the list. The arrows beside Done move back and forward either way.</span></span></button></div>
  <h3>Action cards</h3>
  <p class="note">Switch one on to count it for each player when you score a round. Counts never change the score.</p>
  ${[["base", "Regular game"], ["v", "With a Vengeance"]].map(([ver, label]) => `<h4 class="trkh">${label}</h4>
  <div class="tracks">${ACT.filter(a => a.only === ver).map(a => `<button class="trk" data-act="track" data-k="${a.k}" aria-pressed="${s.track[a.k]}" style="--a:${a.col}"><span class="sw" aria-hidden="true"></span><span><b>${a.name}</b><span class="note">${a.desc}</span></span></button>`).join("")}</div>`).join("")}
  <h3>Default target</h3>
  <label class="tgt" for="deftarget">Play to <input type="number" id="deftarget" inputmode="numeric" min="1" value="${esc(s.target)}"></label>
  <h3>Players</h3>
  ${ps.length ? `<p class="note">Rename by editing a name. Hidden players are left off the new-game list. Their history stays.</p>
  <ul class="prl">${ps.map(p => `<li class="${p.hidden ? "off" : ""}"><input type="text" id="pn-${esc(p.id)}" data-p="${esc(p.id)}" class="ren" maxlength="24" value="${esc(p.name)}" aria-label="Name"><button class="btn" data-act="hide" data-p="${esc(p.id)}">${p.hidden ? "Show" : "Hide"}</button></li>`).join("")}</ul>` : `<p class="note">No players yet.</p>`}
  <form class="addf" id="addf2"><input type="text" id="newname2" maxlength="24" placeholder="Add a player" autocomplete="off" aria-label="New player name"><button class="btn" type="submit">Add</button></form>
  <h3>Backup</h3>
  <p class="note">Copies every game as text, one line per player per game. Paste it into a note or a spreadsheet.</p>
  <button class="btn" data-act="copy">Copy all games</button>
  ${ui.backup ? `<p class="note" style="margin-top:10px">Your phone didn't allow copying from here. Press and hold the text below, choose Select all, then Copy.</p>
  <textarea id="backup" class="bk" readonly rows="8">${esc(ui.backup)}</textarea>
  <button class="btn" data-act="bkhide">Done</button>` : ""}
  <h3>Move games</h3>
  <p class="note">Copy everything makes one block of text with every game, player and setting in it. Paste a block like that below to add its games here.</p>
  <button class="btn" data-act="allcopy">Copy everything</button>
  ${ui.allText ? `<p class="note" style="margin-top:10px">Your phone didn't allow copying from here. Press and hold the text below, choose Select all, then Copy.</p><textarea id="alltext" class="bk" readonly rows="6">${esc(ui.allText)}</textarea>` : ""}
  <div class="addf"><input type="text" id="paste" value="${esc(ui.paste || "")}" placeholder="Paste a copy here" autocomplete="off" aria-label="Paste a copy here"><button class="btn" data-act="bring">Add</button></div>
  <p class="note" style="margin-top:18px">${S.cloud ? "Games are saved online, and on this phone too." : "Games are saved on this phone only."} Not made by or connected with the makers of Flip 7.</p>`;
}
// Connecting a Supabase project. The script carries this phone's key (hashed), which is what makes it the scorekeeper.
function onlineSteps() {
  return `<ol class="steps3">
    <li><b>Make a free project</b><span>Skip this if you have one for Flip 7 already.</span><a class="btn" href="https://supabase.com/dashboard/projects" target="_blank" rel="noopener">Open Supabase</a></li>
    <li><b>Run the setup script</b><span>Copy it here. In your Supabase project, open SQL Editor, paste it and press Run. If Supabase asks whether you're sure, say yes. It never deletes scores.</span><button class="btn" data-act="sqlcopy">Copy the script</button>
      ${ui.sql ? `<span>Your phone didn't allow copying from here. Press and hold the text below, choose Select all, then Copy.</span><textarea id="sqltext" class="bk" readonly rows="6">${esc(ui.sql)}</textarea>` : ""}</li>
    <li><b>Paste two things from Supabase</b><span>The address of any page in your project (it has supabase.com/dashboard/project in it), and the publishable key from Settings, then API Keys. It starts with sb_publishable_.</span>
      <input type="text" id="cu" value="${esc(ui.cu || "")}" placeholder="Project address" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Project address">
      <input type="text" id="ck" value="${esc(ui.ck || "")}" placeholder="Publishable key" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Publishable key">
      ${ui.cerr ? `<span class="odd" role="alert">${esc(ui.cerr)}</span>` : ""}
      <button class="go" data-act="connect" ${ui.cbusy ? "disabled" : ""}>${ui.cbusy ? "Connecting…" : "Connect"}</button></li></ol>`;
}
function onlineTop() {
  return `<section class="online"><h3>${S.cloud ? "Let people watch" : "Save online and let people watch"}</h3>
  ${S.cloud ? `<p class="note">Anyone who scans your code sees the game as you score it and tonight's stats. You get a new code every time you open it, and codes stop working at 4 AM.</p>
  ${shareTogs()}
  <div class="row"><button class="go qrgo" data-act="qr">Show a code</button><button class="btn ${ui.confirm === "qrstop" ? "red" : ""}" data-act="qrstop">${ui.confirm === "qrstop" ? "Press again: everyone watching is cut off" : "Stop all codes"}</button></div>
  <details data-k="online"><summary>New phone, or a different project</summary><p class="note">To score from a new phone, open this page on it and follow these steps with the same project. Your games come with it, and this phone stops being the scorekeeper.</p>${onlineSteps()}</details>`
  : `<p class="note">Right now your games are only on this phone. Connect a free Supabase project and they're saved online too, and people can scan a code to watch the game live. If you change phones, the same steps bring your games back.</p>${onlineSteps()}`}</section>`;
}
// What people who scan the code can do. In Setup, and with the code itself.
function shareTogs(at) {
  const s = settings(), t = (k, on, name, desc) => `<button class="trk" data-act="${k}" aria-pressed="${on}"><span class="sw" aria-hidden="true"></span><span><b>${name}</b><span class="note">${desc}</span></span></button>`;
  return `<div class="tracks">${t("seeall", s.seeAll, "Show them all-time stats", "When this is off, people who scan see tonight only. The TV screen always has both.")}
  ${t("self", s.self, "Let them enter their own score", "They pick their name once, then send in their score each round. You can still enter or change anyone's, and yours wins. You save the round.")}</div>
  ${(s.self || !s.seeAll) && S.cloud?.ver?.() === 1 ? `<div class="alert"><p style="margin:0 0 10px"><strong>One more step.</strong> ${s.self ? "Entering scores" : "Keeping all-time stats on the TV only"} needs the newest setup script. Copy it and run it in Supabase again, the same way as before. Your games stay.</p>${at ? `<button class="btn" data-act="qrsetup">Go to Setup</button>` : `<button class="btn" data-act="sqlcopy">Copy the script</button>`}</div>` : ""}`;
}
// A TV opened from a TV link tonight can be switched from here. Each press counts once, so its own buttons still work.
const tvLinked = () => !!S.cloud && settings().tvUntil > Date.now();
const tvRow = () => { const at = settings().screen?.v || "tv"; return tvLinked() ? `<div class="tvrow"><span>On the TV</span><div class="seg" role="group" aria-label="Show on the TV">${[["tv", "Tonight"], ["tv-now", "All time", "Playing now"], ["tv-all", "All time", "Everyone"]].map(([v, t, who]) => `<button data-act="screen" data-v="${v}" aria-pressed="${at === v}">${t}${who ? ` <small>${who}</small>` : ""}</button>`).join("")}</div></div>` : ""; };
const tvSent = q => { putSettings({ tvUntil: q.until, ...(tvLinked() ? {} : { screen: null }) }); if (ui.qr === q) drawCode(); };
const WHY = { unavailable: "Couldn't reach that project. Check the address and your connection. A free project that hasn't been used for a week is paused: open it in Supabase to wake it up.", badkey: "Supabase didn't accept that key. Copy the publishable key again.", nosetup: "The setup script hasn't been run in that project yet. That's step 2." };
async function connect() {
  const p = cloud.parse(`${ui.cu || ""} ${ui.ck || ""}`), bad = t => { ui.cerr = t; ui.cbusy = false; render(); };
  if (p.secret) { ui.ck = ""; return bad("That's a secret key, which should never leave Supabase. Use the publishable one."); }
  if (!p.ref) return bad("Paste the address of your Supabase project first.");
  if (!p.key) return bad("Paste the publishable key too. It starts with sb_publishable_.");
  ui.cbusy = true; ui.cerr = ""; render();
  const cfg = { ...cloud.config(), ref: p.ref, key: p.key };
  let r;
  try { r = await cloud.probe(cfg); } catch (e) { return bad(WHY[e.code] || WHY.unavailable); }
  if (!r.ok) return bad("That project was set up with a script from another phone. Copy the script from this phone and run it there. Your games stay.");
  if (!r.docs.some(d => d.b)) {
    // An empty project: everything on this phone goes into it, by way of the not-saved-yet list.
    const box = readBox(), e = everything(), t = Date.now();
    for (const [c, docs] of [["players", e.players], ["games", e.games], ["settings", e.settings ? { app: e.settings } : {}]]) for (const [id, b] of Object.entries(docs)) box[`${c}/${id}`] ||= { b, t };
    writeBox(box);
    if (Object.keys(readBox()).length < Object.keys(box).length) return bad("This phone is out of room, so nothing was moved.");
    try { localStorage.removeItem(lk("flip7-scorebook-v1")); } catch { }
  }
  cloud.keep(cfg);
  for (const k of ["cu", "ck", "cerr"]) ui[k] = "";
  location.reload();
}
async function copyText(txt, said, fallback) {
  try { await navigator.clipboard.writeText(txt); toast(said); } catch { fallback(); render(); }
}
// A new random code each time it's opened. Ones already handed out keep working until 4 AM.
async function showCode() {
  if (!S.cloud) { location.hash = "setup"; return toast("Connect a project first. The steps are at the top of Setup."); }
  const box = $("#qr");
  queueShare(); // the page may have been open since yesterday
  ui.qr = {}; drawCode(); if (!box.open) box.showModal();
  const mine = ui.qr;
  try { const [r, t] = await Promise.all([S.cloud.code(), S.cloud.code(true)]); Object.assign(mine, { url: cloud.link(S.cfg, r.code), tv: cloud.link(S.cfg, t.code) + "/tv", until: r.until }); }
  catch (e) { mine.err = e.code === "revoked" ? "This phone isn't the scorekeeper any more." : "Couldn't get a code. It needs a connection."; }
  if (ui.qr === mine) drawCode();
}
function qrSvg(url, far) {
  // Q can lose a quarter of its squares and still scan, which leaves room for the 7 in the middle.
  // On a TV fewer, bigger squares matter more, so there it's the plainest kind.
  const q = globalThis.qrcode(0, far ? "L" : "Q"); q.addData(url); q.make();
  const n = q.getModuleCount(), m = 4, w = n + 2 * m, hole = far ? 0 : Math.round(n * 0.16) | 1, a = (n - hole) / 2;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x) && !(x >= a && x < a + hole && y >= a && y < a + hole)) d += `M${x + m} ${y + m}h1v1h-1z`;
  return `<svg class="qrs" viewBox="0 0 ${w} ${w}" role="img" aria-label="Code to scan"><path fill="#fff" d="M0 0h${w}v${w}H0z"/><path fill="#0b2f39" shape-rendering="crispEdges" d="${d}"/>${far ? "" : `
    <g transform="translate(${w / 2} ${w / 2}) rotate(-6)"><rect x="${-hole * 0.36}" y="${-hole * 0.46}" width="${hole * 0.72}" height="${hole * 0.92}" rx="1" fill="#f4d21c" stroke="#1b2340" stroke-width=".5"/><text y="${hole * 0.27}" text-anchor="middle" font-family="Lilita One" font-size="${hole * 0.76}" fill="#e2383f" stroke="#1b2340" stroke-width=".35" paint-order="stroke">7</text></g>`}</svg>`;
}
function drawCode() {
  const q = ui.qr || {};
  $("#qr").innerHTML = `<div class="qhead"><h2 id="qr-t">${settings().self ? "Scan to join in" : "Scan to watch"}</h2><button class="x" data-act="qrclose" aria-label="Close">×</button></div>
  <div class="qcard">${q.url ? qrSvg(q.url) : q.err ? `<p>${esc(q.err)}</p><button class="btn" data-act="qr">Try again</button>` : `<p>Making a new code…</p>`}</div>
  ${q.show ? `<textarea class="bk" readonly rows="4" aria-label="Link to copy">${esc(q.show)}</textarea>` : ""}
  <p class="note">Shows this game live and tonight's stats. ${settings().self ? "People can enter their own score." : "Nobody can change a score."} ${q.until ? `Works until ${new Date(q.until).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}.` : ""}</p>
  ${q.url ? `<div class="row"><button class="btn" data-act="qrsend" data-v="">${q.said === "" ? "Copied" : navigator.share ? "Send the link" : "Copy the link"}</button><button class="btn" data-act="qr">New code</button></div>
  ${shareTogs(true)}
  <h3>On a TV</h3><p class="note"><b>From this phone:</b> cast its screen, then open the TV screen here.<br><b>From a computer:</b> send it a TV link, open that in Chrome and cast the tab. This phone stays free.</p>
  <div class="row"><button class="btn" data-act="tvopen">Open the TV screen</button><button class="btn" data-act="qrsend" data-v="/tv">${q.said === "/tv" ? "Copied" : navigator.share ? "Send a TV link" : "Copy a TV link"}</button></div>
  ${tvLinked() ? `${tvRow()}<p class="note">This switch is on your Game screen too.</p>` : ""}` : ""}`;
}
// Redrawing replaces the whole tab, so what the person had open, scrolled or focused is put back after.
const focusKey = el => el?.id ? "#" + el.id : el?.dataset?.act ? JSON.stringify({ ...el.dataset }) : null;
const findKey = (root, k) => (k[0] === "#" ? root.querySelector("#" + CSS.escape(k.slice(1))) : [...root.querySelectorAll("[data-act]")].find(e => focusKey(e) === k));
function render() {
  if (GUEST && !S.view) return;
  const main = $("#main");
  const f = document.activeElement;
  // Not while a name is being typed, nor between press and release, or the click would land on nothing.
  if (ui.down || (f && main.contains(f) && f.tagName === "INPUT")) { ui.pending = true; return; }
  ui.pending = false;
  const tab = GUEST && ui.tab === "stats" && !seesAll() ? "game" : ui.tab;
  document.querySelectorAll("nav a").forEach(a => a.dataset.tab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  netbar();
  const any = S.seen.g && S.seen.p;
  if (!GUEST && (!S.store || (!ready() && !(S.slow && any)))) {
    const msg = S.slow ? "Still trying to open your scorebook. Check your connection." : "Opening your scorebook…";
    if (main.textContent !== msg) main.innerHTML = `<p class="wait">${msg}</p>`;
    return;
  }
  const warn = !GUEST && !ready() ? `<p class="alert red">Can't reach your saved games yet. What's below may be out of date.</p>` : "";
  const g = active();
  const open = [...main.querySelectorAll("details[open][data-k]")].map(d => d.dataset.k);
  const side = [...main.querySelectorAll(".scroll[data-k]")].filter(e => e.scrollLeft).map(e => [e.dataset.k, e.scrollLeft]);
  const fk = f && main.contains(f) ? focusKey(f) : null;
  // The scorekeeper's own phone as the TV shows the same thing a watcher's TV would, made here.
  const mineTv = !GUEST && ui.tv, before = mineTv && S.view, was = mineTv && rowsNow();
  if (mineTv) { S.view = { ...shown(), self: settings().self }; needTvCode(); }
  main.innerHTML = GUEST ? guestView() : ui.tv ? tvView() : warn + (ui.tab === "stats" ? (ui.who && pById(ui.who) ? viewPlayer(pById(ui.who)) : ui.report ? viewReport() : viewStats()) : ui.tab === "history" ? viewHistory() : ui.tab === "setup" ? viewSetup() : tvRow() + (g ? viewGame(g) : viewNew()));
  for (const d of main.querySelectorAll("details[data-k]")) if (open.includes(d.dataset.k)) d.open = true;
  for (const [k, x] of side) for (const e of main.querySelectorAll(".scroll[data-k]")) if (e.dataset.k === k) e.scrollLeft = x;
  if (fk) findKey(main, fk)?.focus({ preventScroll: true });
  drawSparks();
  if (before) celebrate(before, was);
  if (GUEST) return;
  queueShare();
  S.cloud?.inbox?.(ready() && settings().self && active() ? takeScores : null);
  // A sheet for a round that's no longer there (undone or deleted somewhere else) closes.
  if (ui.sheet) { const sg = gById(ui.sheet.gid); if (!sg || !sg.ids.includes(ui.sheet.pid) || (ui.sheet.round != null && !sg.rounds[ui.sheet.round])) closeSheet(); }
}
function renderSheet(fresh) {
  const box = $("#sheet"), sh = ui.sheet;
  // The page behind can't be reached while the sheet is up.
  for (const e of [$("#main"), $("header")]) e.inert = !!sh;
  if (!sh) { box.innerHTML = ""; document.body.style.overflow = ""; return; }
  document.body.style.overflow = "hidden";
  const old = box.querySelector(".sheet"), top = fresh ? 0 : old?.scrollTop || 0;
  let fk = old && old.contains(document.activeElement) ? focusKey(document.activeElement) : null;
  // A new player starts at the top of the sheet, so their name is read out; an arrow keeps its place to be pressed again.
  if (fresh && document.activeElement?.dataset?.act !== "step") fk = null;
  const g = gById(sh.gid), e = sheetEntry(sh);
  const rlabel = sh.round == null ? `Round ${g.rounds.length + 1}` : `Fixing round ${sh.round + 1}`;
  const acts = actFor(g);
  // Once-per-round cards are buttons beside Bust; the rest are counters further down.
  const frzBtn = acts.filter(a => a.toggle).map(a => `<button class="btn tog ${a.k}b" data-act="s${a.k}" aria-pressed="${!!sh.x[a.k]}">${a.name}</button>`).join("");
  const BR = !!g.br;
  const scoreLine = `<div class="score">${sh.b ? `<strong class="bust">Bust</strong><span class="note">scores ${num(e.s)}</span>` : `<strong>${num(e.s)}</strong>${e.f || sh.x.fz ? "" : `<span class="note">points</span>`}${sh.x.fz ? `<span class="frz">Frozen</span>` : ""}`}${e.f ? `<span class="badge">${e.g15 ? "Flip 7!" : "Flip 7! +15"}</span>` : ""}<button class="btn small" data-act="${sh.typed ? "scards" : "stype"}">${sh.typed ? "Tap cards" : "Type it"}</button></div>`;
  // Brutal Flip 7: keep the 15, or take it off someone else.
  const giveRow = BR && e.f ? `<div class="give" role="group" aria-label="Flip 7 bonus"><span class="gl">Flip 7 bonus</span>
    <button data-act="give" data-p="me" aria-pressed="${!sh.give}">+15 to me</button>${g.ids.filter(id => id !== sh.pid).map(id => `<button data-act="give" data-p="${esc(id)}" aria-pressed="${sh.give === id}">−15 to ${esc(nm(id))}</button>`).join("")}
    ${sh.typed && sh.give ? `<p class="note">Type ${GUEST ? "your" : "their"} score without the 15.</p>` : ""}</div>` : "";
  let body;
  const you = (t, y) => (GUEST ? y : t);
  if (sh.typed) {
    // An on-page keypad, not the phone keyboard: with the keyboard up, taps on this
    // bottom panel could land off target on a real phone and the Flip 7 button did nothing.
    const off = sh.b && !BR ? "disabled" : "", odd = oddScore(sh, g);
    body = `${odd ? `<p class="odd" role="status">${odd}</p>` : ""}<p class="note">${BR && sh.b ? `Type the minus cards ${you("they", "you")} were hit with.` : "Type the round score. Flip 7 adds the 15."}</p>
    <div class="keys" role="group" aria-label="Score keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => `<button class="key" data-act="key" data-k="${k}" ${off}>${k}</button>`).join("")}
      <button class="key small" data-act="kclr" ${off}>Clear</button><button class="key" data-act="key" data-k="0" ${off}>0</button><button class="key small kback" data-act="kdel" aria-label="Back, takes off the last number" ${off}><svg viewBox="0 0 26 18" aria-hidden="true"><path d="M9 1.5h14.5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H9L1.7 9z"/><path d="m13 6 6 6m0-6-6 6"/></svg>Back</button>
      ${BR && !sh.b ? `<button class="key small wide" data-act="ksign" aria-pressed="${!!sh.neg}">${sh.neg ? "Make it plus" : "Make it minus (−)"}</button>` : ""}</div>
    <div class="acts"><button class="btn tog" data-act="sbust" aria-pressed="${sh.b}">Bust</button>${frzBtn}<button class="btn tog f7" data-act="sf7" aria-pressed="${sh.f}" ${sh.b ? "disabled" : ""}>Flip 7</button></div>${giveRow}`;
  } else {
    const c = sh.c, V = !!g.v, full = handCount(c) >= 7, off = sh.b && !BR ? "disabled" : "";
    const hand = [...c.n].sort((a, b) => a - b).map(n => `<span class="mini" style="--c:${VNUM[n]}">${n}</span>`).join("")
      + (c.l13 ? `<span class="mini lucky" title="Lucky 13">13</span>` : "")
      + (c.x2 ? `<span class="mini mod">×2</span>` : "") + (c.d2 ? `<span class="mini mod minus">÷2</span>` : "")
      + c.m.map(m => `<span class="mini mod ${m < 0 ? "minus" : ""}">${modTxt(m)}</span>`).join("");
    const nums = (V ? VNUM : NUM).map((col, n) => { const on = c.n.includes(n); return `<button class="card" data-act="num" data-n="${n}" style="--c:${col}" aria-pressed="${on}" aria-label="${n}" ${sh.b || (full && !on) ? "disabled" : ""}>${n}</button>`; }).join("")
      + (V ? `<button class="card lucky" data-act="l13" aria-pressed="${!!c.l13}" aria-label="Lucky 13" ${sh.b || (full && !c.l13) ? "disabled" : ""}>13<small>Lucky</small></button>` : "");
    const mods = V
      ? `<button class="mod minus" data-act="d2" aria-pressed="${!!c.d2}" ${off}>÷2</button>${VMODS.map(m => `<button class="mod minus" data-act="mod" data-m="${m}" aria-pressed="${c.m.includes(m)}" aria-label="minus ${-m}" ${off}>${modTxt(m)}</button>`).join("")}`
      : `<button class="mod" data-act="x2" aria-pressed="${c.x2}" ${off}>×2</button>${MODS.map(m => `<button class="mod" data-act="mod" data-m="${m}" aria-pressed="${c.m.includes(m)}" ${off}>+${m}</button>`).join("")}`;
    body = `<div class="hand" aria-label="Cards">${hand || `<span class="empty">Tap the cards ${you("they", "you")} ended with.</span>`}</div>
    ${sh.dup != null ? `<div class="dup" role="alert"><strong>${you("They", "You")} already have a ${sh.dup}.</strong> A second ${sh.dup} is a bust.
      <div class="row"><button class="btn" data-act="dupbust">Bust</button><button class="btn" data-act="dupback">Take back the ${sh.dup}</button></div></div>` : ""}
    <div class="nums ${V ? "v" : ""}">${nums}</div>
    <div class="mods">${mods}</div>
    <div class="acts"><button class="btn tog" data-act="sbust" aria-pressed="${sh.b}">Bust</button>${frzBtn}<button class="btn" data-act="sclear">Clear</button></div>${giveRow}`;
  }
  const nx = afterDone(g, sh);
  const arrow = d => `<button class="btn arr" data-act="step" data-d="${d}" aria-label="${d < 0 ? "Back to" : "On to"} ${esc(nm(nextSeat(g, sh.pid, d)))}" ${sh.dup != null ? "disabled" : ""}><i class="${d < 0 ? "l" : "r"}"></i></button>`;
  box.innerHTML = `<div class="scrim" data-act="close"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sh-t" tabindex="-1">
    <div class="shead"><h2 id="sh-t">${esc(nm(sh.pid))}</h2><span class="note">${rlabel}</span><button class="x" data-act="close" aria-label="Close">×</button></div>
    ${scoreLine}${body}
    ${acts.some(a => !a.toggle) ? `<div class="steps">${acts.filter(a => !a.toggle).map(a => `<div class="step" data-k="${a.k}" style="--a:${a.col}"><span class="sl">${a.name}</span>
      <button class="sb" data-act="xsub" data-k="${a.k}" aria-label="One less ${a.name}" ${sh.x[a.k] ? "" : "disabled"}>−</button><span class="sn" aria-live="polite">${sh.x[a.k]}</span><button class="sb" data-act="xadd" data-k="${a.k}" aria-label="One more ${a.name}">+</button></div>`).join("")}</div>` : ""}
    <div class="sdock">${sh.blank && isBlank(sh) ? `<div class="dup" role="alert" style="margin:0"><strong>No ${sh.typed ? "score" : "cards"} yet${GUEST ? "" : ` for ${esc(nm(sh.pid))}`}.</strong> Did ${you("they", "you")} bust, or score 0?
      <div class="row"><button class="btn" data-act="blankbust">Bust</button><button class="btn" data-act="blank0">Scored 0</button></div></div>`
    : `<div class="drow">${GUEST ? "" : arrow(-1)}<button class="go" data-act="done" ${sh.dup != null ? "disabled" : ""}>${sh.dup != null ? `Second ${sh.dup}: bust or take it back?` : `<span>${GUEST ? "Send my score" : "Done"}${nx ? `<small>then ${esc(nm(nx))}</small>` : ""}</span>`}</button>${GUEST ? "" : arrow(1)}</div>`}</div>
  </div>`;
  const el = box.querySelector(".sheet");
  el.scrollTop = top;
  ((fk && findKey(el, fk)) || el).focus({ preventScroll: true });
}

/* ---------- events ---------- */
// All that a page opened from a code can do: look around, say who's playing, and fill in that one score.
const LOOK = ["sver", "tvwho", "sortdir", "full", "iam", "iamnot", "watching", "mine"];
const FILL = ["close", "done", "blankbust", "blank0", "scards", "stype", "num", "dupbust", "dupback", "x2", "d2", "l13", "sj1", "mod", "sbust", "sfz", "sf7", "xadd", "xsub", "sclear", "ksign", "give", "key", "kdel", "kclr"];
document.addEventListener("click", ev => {
  const b = ev.target.closest("[data-act]");
  if (!b || b.disabled) return;
  const a = b.dataset.act, sh = ui.sheet;
  if (GUEST && !LOOK.includes(a) && !(sh && FILL.includes(a))) return;
  // A phone can leave the cursor in a field when a button is tapped, which would hold up the redraw.
  if (document.activeElement?.tagName === "INPUT") document.activeElement.blur();
  if (!["del", "undo", "straydrop", "qrstop"].includes(a)) ui.confirm = "";
  switch (a) {
    case "pick": { const i = ui.pick.indexOf(b.dataset.p); i >= 0 ? ui.pick.splice(i, 1) : ui.pick.push(b.dataset.p); render(); break; }
    case "start": { const v = verPick(); if (v) startGame(ui.pick, $("#target")?.value || settings().target, v === "v", v === "v" && brutalPick()); break; }
    case "brutal": ui.brutal = b.dataset.v === "1"; render(); break;
    case "ver": ui.newVer = b.dataset.v; render(); break;
    case "sver": ui.ver = VER[b.dataset.v] ? b.dataset.v : "all"; try { localStorage.setItem(lk("flip7-ver"), ui.ver); } catch { } render(); break;
    case "enter": openSheet(active().id, b.dataset.p, null); break;
    case "fix": openSheet(b.dataset.g, b.dataset.p, +b.dataset.r); break;
    case "save": saveRound(); break;
    case "undo": {
      const g = gById(b.dataset.g);
      if (g.status === "active" && Object.keys(g.draft || {}).length && ui.confirm !== "undo") { ui.confirm = "undo"; render(); break; }
      ui.confirm = ""; undoRound(g.id); break;
    }
    case "resume": resumeGame(b.dataset.g); break;
    case "retry": S.store.retry?.(); break;
    case "strayadd": addStray(); break;
    case "straydrop": askDel("straydrop"); break;
    case "undel": if (ui.trash) { putGame(ui.trash); ui.trash = null; toast("Game put back."); } break;
    case "end": ui.ending = !ui.ending; render(); break;
    case "endn": endGame(); break;
    case "endx": ui.ending = false; render(); break;
    case "rematch": { const g = gById(b.dataset.g); if (!ui.tv) ui.tab = "game"; startGame(g.ids.filter(pById), g.target, !!g.v, !!g.br, F7.nextFirst(g, pById)); break; }
    case "dealer": { const g = clone(active()); g.d0 = ((g.d0 || 0) + 1) % g.ids.length; putGame(g); break; }
    case "copy": {
      const txt = F7.backup(S.games, S.players);
      const n = S.games.filter(g => g.status !== "active").length;
      const fallback = () => { ui.backup = txt; render(); };
      if (!n) { toast("No finished games to copy yet."); break; }
      try { navigator.clipboard.writeText(txt).then(() => toast(`Copied ${n} game${n === 1 ? "" : "s"}.`), fallback); } catch { fallback(); }
      break;
    }
    case "allcopy": { const t = "FLIP7 " + JSON.stringify(everything()); copyText(t, "Copied everything.", () => { ui.allText = t; }); break; }
    case "bring": {
      let d = null; const t = ui.paste || "";
      try { d = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { }
      if (!d || typeof d.games !== "object" || !d.games) { toast("That isn't a copy of a scorebook. Copy everything again and paste the whole thing."); break; }
      if (!ready()) { toast("Still opening your scorebook. Try again in a moment."); break; }
      const n = bringIn(d); ui.paste = "";
      render(); toast(n.games || n.players ? `Added ${plural(n.games, "game")} and ${plural(n.players, "player")}.` : "Everything in that copy is already here."); break;
    }
    case "sqlcopy": cloud.script().then(t => copyText(t, "Script copied. Paste it into Supabase's SQL Editor.", () => { ui.sql = t; }), () => toast("Couldn't load the script. Check your connection.")); break;
    case "connect": connect(); break;
    case "qr": showCode(); break;
    case "full": document.fullscreenElement ? document.exitFullscreen() : goFull(); break;
    case "tvopen": if ($("#qr").open) $("#qr").close(); location.hash = "tv"; if (matchMedia("(pointer:coarse)").matches) goFull(); break;
    case "seeall": putSettings({ seeAll: !settings().seeAll }); if (ui.qr) drawCode(); break;
    case "self": putSettings({ self: !settings().self }); if (ui.qr) drawCode(); break;
    case "tvwho": location.hash = tvHref(b.dataset.v); break;
    case "screen": putSettings({ screen: { v: b.dataset.v, n: Date.now() } }); if (ui.qr) drawCode(); break;
    case "qrsetup": $("#qr").close(); location.hash = "setup"; break;
    // someone who scanned
    case "iam": sitAs(b.dataset.p); break;
    case "iamnot": sitAs(null); break;
    case "watching": me.watch = me.watch === GUEST.code ? "" : GUEST.code; keepMe(); render(); break;
    case "mine": { const g = myGame(); if (g) openSheet(g.id, me.pid, null); break; }
    case "qrclose": $("#qr").close(); break;
    case "qrsend": {
      const q = ui.qr, v = b.dataset.v; if (!q?.url) break;
      // A TV gets a code of its own, asked for along with the one on show so it's ready by the time it's sent.
      const url = v ? q.tv : q.url;
      if (!url) break;
      if (navigator.share) navigator.share({ title: v ? "Flip 7 on the TV" : "Flip 7, live", url }).then(() => { if (v) tvSent(q); }, () => { });
      else navigator.clipboard.writeText(url).then(() => { q.said = v; q.show = ""; }, () => { q.show = url; }).then(() => { if (v) tvSent(q); if (ui.qr === q) drawCode(); });
      break;
    }
    case "qrstop": if (ui.confirm !== "qrstop") { ui.confirm = "qrstop"; render(); break; } ui.confirm = ""; render(); S.cloud.stop().then(() => { if (tvLinked()) putSettings({ tvUntil: 0 }); toast("Done. Every code given out so far has stopped working."); }, () => toast("That didn't go through. Check your connection.")); break;
    case "bkhide": ui.backup = ""; render(); break;
    case "report": ui.report = true; ui.rtext = ""; render(); window.scrollTo({ top: 0 }); break;
    case "report0": ui.report = false; ui.rtext = ""; render(); break;
    case "rcopy": {
      const txt = reportText();
      const fallback = () => { ui.rtext = txt; render(); };
      try { navigator.clipboard.writeText(txt).then(() => toast("Report copied."), fallback); } catch { fallback(); }
      break;
    }
    case "mode": putSettings({ mode: b.dataset.v }); break;
    case "hide": { const p = pById(b.dataset.p); putPlayer({ ...p, hidden: !p.hidden }); break; }
    case "del": askDel("del:" + b.dataset.g); break;
    case "delx": render(); netbar(); break;
    // sheet
    case "close": leaveSheet(); break;
    case "unkeep": unkeep(); break;
    // A second quick tap on Done lands on the next player's sheet. Ignore it.
    case "done": if (sh.at && Date.now() - sh.at < 500 && isBlank(sh)) break; sh.go = 0; commitSheet(); break;
    case "step": stepSheet(+b.dataset.d); break;
    case "auto": putSettings({ auto: !settings().auto }); break;
    case "blankbust": sh.b = true; sh.x.fz = 0; commitSheet(); break;
    case "blank0": commitSheet(true); break;
    case "scards": sh.typed = false; sh.f = false; sh.blank = false; renderSheet(); break;
    case "num": {
      const n = +b.dataset.n;
      if (sh.c.n.includes(n)) sh.dup = n;
      else if (handCount(sh.c) < 7) { sh.c.n.push(n); sh.dup = null; }
      renderSheet(); break;
    }
    case "dupbust": sh.b = true; sh.x.fz = 0; sh.dup = null; renderSheet(); break;
    case "dupback": sh.c.n = sh.c.n.filter(x => x !== sh.dup); sh.dup = null; renderSheet(); break;
    case "x2": sh.c.x2 = !sh.c.x2; renderSheet(); break;
    case "d2": sh.c.d2 = !sh.c.d2; renderSheet(); break;
    case "l13": if (sh.c.l13 || handCount(sh.c) < 7) sh.c.l13 = !sh.c.l13; sh.dup = null; renderSheet(); break;
    case "sj1": sh.x.j1 = sh.x.j1 ? 0 : 1; renderSheet(); break;
    case "mod": { const m = +b.dataset.m; sh.c.m = sh.c.m.includes(m) ? sh.c.m.filter(x => x !== m) : [...sh.c.m, m].sort((x, y) => x - y); renderSheet(); break; }
    case "sbust": sh.b = !sh.b; if (sh.b) sh.x.fz = 0; sh.dup = null; renderSheet(); break;
    case "sfz": sh.x.fz = sh.x.fz ? 0 : 1; if (sh.x.fz) sh.b = false; sh.dup = null; renderSheet(); break;
    case "sf7": sh.f = !sh.f; renderSheet(); break;
    case "xadd": sh.x[b.dataset.k] = Math.min(9, sh.x[b.dataset.k] + 1); renderSheet(); break;
    case "xsub": sh.x[b.dataset.k] = Math.max(0, sh.x[b.dataset.k] - 1); renderSheet(); break;
    case "mintog": ui.minOn = !ui.minOn; try { localStorage.setItem(lk("flip7-min"), ui.minOn ? "on" : "off"); } catch { } render(); break;
    case "sortdir": ui.sortDir = ui.sortDir === "asc" ? "desc" : "asc"; try { localStorage.setItem(lk("flip7-dir"), ui.sortDir); } catch { } render(); break;
    case "track": { const t = settings().track; putSettings({ track: { ...t, [b.dataset.k]: !t[b.dataset.k] } }); break; }
    case "sclear": sh.c = newHand(); sh.give = null; sh.neg = false; sh.b = false; sh.f = false; sh.s = ""; sh.dup = null; sh.blank = false; for (const k in sh.x) sh.x[k] = 0; renderSheet(); break;
    // The cards' worth is carried over even on a bust, so taking the bust back later isn't a 0.
    case "stype": { const en = sheetEntry(gById(sh.gid).br ? sh : { ...sh, b: false }), v = isBlank({ ...sh, b: false }) ? 0 : typedPart(en); sh.typed = true; sh.dup = null; sh.blank = false; sh.s = v ? String(Math.abs(v)) : ""; sh.neg = v < 0; sh.f = en.f; renderSheet(); break; }
    case "ksign": sh.neg = !sh.neg; renderSheet(); break;
    case "give": sh.give = b.dataset.p === "me" ? null : b.dataset.p; renderSheet(); break;
    case "key": if (sh.s.length < 3) sh.s = (sh.s === "0" ? "" : sh.s) + b.dataset.k; renderSheet(); break;
    case "kdel": sh.s = sh.s.slice(0, -1); renderSheet(); break;
    case "kclr": sh.s = ""; renderSheet(); break;
  }
});
document.addEventListener("submit", ev => {
  ev.preventDefault();
  if (ev.target.id === "delf") return delTyped();
  const inp = ev.target.querySelector("input");
  const id = addPlayer(inp.value);
  inp.value = "";
  if (id && ev.target.id === "addf" && !ui.pick.includes(id)) ui.pick.push(id);
  inp.blur();
  render();
});
document.addEventListener("input", ev => {
  if (ev.target.id === "target") ui.target = ev.target.value;
  if (ev.target.id === "delw") { ui.word = ev.target.value; ev.target.form.querySelector("[type=submit]").disabled = !typedIt(); }
  if (["cu", "ck", "paste"].includes(ev.target.id)) ui[ev.target.id] = ev.target.value;
});
document.addEventListener("change", ev => {
  const t = ev.target;
  if (t.classList.contains("ren")) {
    const p = pById(t.dataset.p), v = t.value.trim().replace(/\s+/g, " ").slice(0, 24);
    const twin = v && S.players.find(x => x.id !== p?.id && x.name.toLowerCase() === v.toLowerCase());
    if (twin) toast(`There's already someone called ${twin.name}.`);
    if (p && v && v !== p.name && !twin) putPlayer({ ...p, name: v }); else t.value = p?.name || "";
  }
  if (t.id === "sortk") {
    ui.sortK = t.value;
    try { localStorage.setItem(lk("flip7-sort"), ui.sortK); } catch { }
    t.blur(); render();
  }
  if (t.id === "range") {
    ui.range = +t.value || 0;
    try { localStorage.setItem(lk("flip7-range"), String(ui.range)); } catch { }
    t.blur(); render();
  }
  if (t.id === "deftarget" && +t.value > 0) putSettings({ target: Math.min(9999, Math.max(1, Math.round(+t.value))) });
});
const later = () => setTimeout(() => { if (ui.pending) render(); }, 0);
document.addEventListener("focusout", later);
// Held for a second at most, in case the release happens somewhere this page can't see.
let downT;
const press = on => { ui.down = on; clearTimeout(downT); if (on) downT = setTimeout(() => press(false), 1000); else later(); };
document.addEventListener("pointerdown", () => press(true), true);
// A finger slides along the race chart; a mouse only has to pass over it.
for (const t of ["pointerdown", "pointermove"]) document.addEventListener(t, ev => { const v = ev.target.closest?.(".race svg"); if (v?._near) raceTo(v, v._near(ev.clientX)); });
for (const t of ["pointerup", "pointercancel"]) document.addEventListener(t, () => press(false), true);
document.addEventListener("keydown", ev => {
  const sh = ui.sheet, k = ev.key;
  if (!sh && ev.target._at && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(k)) { ev.preventDefault(); const at = +ev.target.getAttribute("aria-valuenow"); return raceTo(ev.target, k === "Home" ? 1 : k === "End" ? 1e6 : at + (k === "ArrowLeft" ? -1 : 1)); }
  if (!sh && tvKeys(ev)) return;
  if (!sh) { if (k === "Enter" && ev.target.classList?.contains("ren")) ev.target.blur(); return; }
  if (k === "Escape") return leaveSheet();
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  // A real keyboard can type the score too.
  const act = sh.typed && /^[0-9]$/.test(k) ? `[data-act=key][data-k="${k}"]` : sh.typed && k === "Backspace" ? "[data-act=kdel]" : k === "Enter" && ev.target.tagName !== "BUTTON" ? "[data-act=done]" : k === "ArrowLeft" ? `[data-act=step][data-d="-1"]` : k === "ArrowRight" ? `[data-act=step][data-d="1"]` : "";
  const b = act && $("#sheet " + act);
  if (b && !b.disabled) { ev.preventDefault(); b.click(); }
});
// The all-time screen, for everyone or for whoever is playing. It remembers which.
const ALLT = ["tv-all", "tv-now"], allT = () => ALLT[+!!ui.now];
try { ui.now = !!localStorage.getItem(lk("flip7-tvnow")); } catch { }
function route() {
  // A code scanned (or left) in a page that's already open starts over as the right kind of page.
  if (cloud.readLink(location.hash)?.base !== GUEST?.base) return location.reload();
  const h = GUEST ? cloud.readLink(location.hash).sub : location.hash.slice(1), who = h.startsWith("player-") ? h.slice(7) : null, from = !ui.who && (GUEST || ui.tab === "stats");
  // Going to a player's page and back returns to the same place in Stats.
  if (GUEST && !who) ui.back = h === "stats" ? "stats" : "";
  if (who && from) ui.statsY = window.scrollY;
  const y = !who && ui.who && (GUEST || h === "stats") ? ui.statsY || 0 : who ? 0 : null;
  try { ui.who = who && decodeURIComponent(who); } catch { ui.who = null; }
  ui.tab = who ? (GUEST && ui.back !== "stats" ? "game" : "stats") : (GUEST ? h === "stats" : TABS.includes(h)) ? h : "game";
  ui.tv = h === "tv" || ALLT.includes(h); if (ui.tv) ui.tab = h === "tv" ? "tv" : "tvall";
  if (ALLT.includes(h)) { ui.now = h === "tv-now"; try { localStorage.setItem(lk("flip7-tvnow"), ui.now ? 1 : ""); } catch { } }
  document.body.classList.toggle("tv", ui.tv); stayAwake(); stir();
  if (!GUEST) S.view = null;
  if (!ui.tv && document.fullscreenElement) document.exitFullscreen().catch(() => { });
  ui.confirm = ""; ui.pending = false; ui.report = false; ui.rtext = "";
  if (ui.sheet) { ui.sheet = null; renderSheet(); }
  if (document.activeElement && $("#main").contains(document.activeElement)) document.activeElement.blur();
  render();
  if (y != null) window.scrollTo({ top: y });
}
addEventListener("hashchange", route);
for (const t of ["pointermove", "pointerdown", "keydown"]) document.addEventListener(t, stir);
document.addEventListener("visibilitychange", stayAwake);
document.addEventListener("fullscreenchange", () => { if (ui.tv) render(); });
// On a phone, full screen also turns it on its side, the shape of a TV.
const goFull = () => document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.("landscape")).catch(() => { });
$("#qr").addEventListener("click", ev => { if (ev.target.id === "qr") ev.target.close(); });
$("#qr").addEventListener("close", () => { ui.qr = null; $("#qr").innerHTML = ""; });

/* ---------- what people who scan a code are sent ---------- */
// Tonight's games round by round, and everyone's figures. Older games themselves stay on the scorekeeper's phone.
function shown() {
  const night = F7.nightOf(Date.now()), done = S.games.filter(F7.counts), kinds = [...new Set(done.map(kindOf))].sort();
  const slim = r => Object.fromEntries(Object.entries(r || {}).map(([id, { c, u, ...e }]) => [id, e]));
  const games = S.games.filter(g => g.status === "active" || F7.nightOf(g.created) === night).sort((a, b) => a.created - b.created)
    .map(g => ({ id: g.id, created: g.created, target: g.target, ids: g.ids, status: g.status, winners: g.winners || [], d0: g.d0 || 0, ...(g.v ? { v: true } : {}), ...(g.br ? { br: true } : {}), rounds: g.rounds.map(slim), draft: slim(g.draft) }));
  const stats = {}, seen = new Set(games.flatMap(g => g.ids));
  for (const ver of kinds.length > 1 ? ["all", ...kinds] : kinds) {
    const gs = F7.recent(F7.byVersion(done, ver), 0), st = F7.stats(gs, S.players), ids = Object.keys(st).filter(id => st[id].games);
    ids.forEach(id => seen.add(id));
    stats[ver] = { n: gs.length, st: Object.fromEntries(ids.map(id => [id, st[id]])), h: F7.h2h(gs), rec: F7.records(gs), now: F7.records(gs, F7.MIN_GAMES, playing(games)), tr: Object.fromEntries(ids.map(id => [id, F7.trend(gs, id).slice(-40).map(x => [x.avg, x.at])])) };
  }
  return { v: 1, night, all: true, mode: settings().mode, live: games.some(g => g.status === "active"), kinds, stats, games, track: settings().track, players: S.players.filter(p => seen.has(p.id)).map(p => ({ id: p.id, name: p.name, seat: seatOf(p.id) })) };
}
// The same, in two parts: what everyone sees, and the all-time figures (with the names only they need), which the
// project passes on only while that's switched on.
function shareOut() {
  const { kinds, stats, players, ...v } = shown(), on = new Set(v.games.flatMap(g => g.ids)), s = settings();
  return { shown: { ...v, screen: (tvLinked() && s.screen) || null, all: false, kinds: [], stats: {}, players: players.filter(p => on.has(p.id)) }, more: { all: true, kinds, stats, players }, all: s.seeAll, self: s.self };
}
let shareT;
function queueShare() { if (S.cloud && ready()) { clearTimeout(shareT); shareT = setTimeout(() => S.cloud.share(shareOut()), 200); } }

/* ---------- the live scoreboard: what a scanned code opens ---------- */
const liveGame = v => v?.games.find(g => g.status === "active");
// Who's at the table: the game being played or, between games, tonight's last one.
const lastGame = games => games.filter(g => g.status === "done").pop(), playing = games => (liveGame({ games }) || lastGame(games))?.ids || [];
const link = (id, cls = "") => ui.tv ? (!GUEST && active()?.ids.includes(id) ? `<button class="tvn rowb" data-act="enter" data-p="${esc(id)}">${esc(nm(id))}</button>` : `<span class="tvn">${esc(nm(id))}</span>`) : `<a class="plink ${cls}" href="${playerHref(id)}">${esc(nm(id))}</a>`;
const tiles = xs => `<div class="tiles">${xs.map(([v, t, sub]) => `<div><b>${v ?? "–"}</b><span>${t}</span>${sub ? `<small>${sub}</small>` : ""}</div>`).join("")}</div>`;
// Seven different cards in a fan, for when there's nothing to show.
const fan = `<div class="fan" aria-hidden="true">${[3, 8, 12, 0, 11, 5, 7].map((n, i) => `<i style="--c:${NUM[n]};--i:${i - 3}">${n}</i>`).join("")}</div>`;
const quiet = (h, p) => `<section class="quiet">${fan}<h2>${h}</h2><p>${p}</p></section>`;

function liveBoard(g) {
  const t = F7.totals(g), d = g.draft || {}, need = F7.needs(g), now = id => t[id] + F7.ptsIn(d, id);
  const order = [...g.ids].sort((a, b) => now(b) - now(a) || g.ids.indexOf(a) - g.ids.indexOf(b)), inn = g.ids.filter(id => d[id]).length;
  const row = id => {
    const e = d[id], rk = 1 + g.ids.filter(o => now(o) > now(id)).length, hits = hitsOn(d, id).map(o => ` <span class="tag bust">−15 from ${esc(nm(o))}</span>`).join("");
    const wait = need ? (!need[id] ? "Ahead for now" : !g.br && need[id] > F7.MOST[g.v ? "v" : "base"] ? "Can't win this round" : `Needs ${need[id]} to win`) : "Still in the round";
    return `<li class="lrow${rk === 1 && now(id) > 0 ? " first" : ""}${e?.f && !e.b ? " hot" : ""}" data-id="${esc(id)}" style="--c:${pColor(id)};--w:${Math.max(0, Math.min(100, (now(id) / g.target) * 100))}%">
      <i class="lbar"></i><b class="lrk">${rk}</b><span class="lnm">${link(id)}${canEnter() && id === me.pid ? `<span class="deal you">You</span>` : ""}${F7.dealer(g) === id ? `<span class="deal">Deals</span>` : ""}</span>
      <strong class="ltot" data-n="${now(id)}">${num(now(id))}</strong><span class="lst">${e ? entryTag(e) : `<span class="lwait">${wait}</span>`}${hits}</span></li>`;
  };
  return `<section class="board" aria-label="Game being played"><div class="bhead"><span class="onair">Live</span><h2>Round ${g.rounds.length + 1}</h2><p>Race to ${g.target}${g.v ? ` · ${verLabel(g)}` : ""}<br>${inn} of ${g.ids.length} scored</p></div>
  <ol class="lrows" style="--n:${order.length}">${order.map(row).join("")}</ol></section>`;
}
// What stands out in one game so far.
const gameFacts = g => { const xs = factList(g); return xs.length ? tiles(xs) : ""; };
function factList(g) {
  const es = [...g.rounds, g.draft || {}].flatMap(r => g.ids.filter(id => r[id]).map(id => ({ id, e: r[id], p: F7.ptsIn(r, id) })));
  if (!es.length) return [];
  const big = es.reduce((a, x) => (x.p > a.p ? x : a)), n = f => es.filter(f).length;
  const busts = n(x => x.e.b), top = Math.max(...g.ids.map(id => n(x => x.id === id && x.e.b))), who = g.ids.filter(id => n(x => x.id === id && x.e.b) === top), ch = F7.race(g).changes;
  return [[num(big.p), "Biggest round", esc(nm(big.id))], [busts, "Busts", busts ? (who.length === 1 ? `${esc(nm(who[0]))} has ${top}` : `Most for one player: ${top}`) : "Nobody yet"], [n(x => x.e.f && !x.e.b), "Flip 7s"], [ch, ch === 1 ? "Lead change" : "Lead changes"]];
}
function podium(g) {
  const r = ranked(g), top = r.slice(0, 3), step = [2, 1, 3];
  return `<section class="board won" aria-label="Last game"><div class="bhead"><h2>${esc(nm(g.winners[0]))} won!</h2><p>${plural(g.rounds.length, "round")}${g.v ? ` · ${verLabel(g)}` : ""}</p></div>
  <ol class="pod">${step.filter(k => top[k - 1]).map(k => { const [id, tot, rk] = top[k - 1]; return `<li class="p${k}" style="--c:${pColor(id)};order:${step.indexOf(k)}">${link(id)}<div><b>${rk}</b><strong>${num(tot)}</strong></div></li>`; }).join("")}</ol>
  ${r.length > 3 ? `<ol class="lrows rest${r.length > 8 ? " two" : ""}" style="--n:${r.length > 8 ? Math.ceil((r.length - 3) / 2) : r.length - 3}">${r.slice(3).map(([id, tot, rk]) => `<li class="lrow" style="--c:${pColor(id)};--w:${Math.max(0, Math.min(100, (tot / g.target) * 100))}%"><i class="lbar"></i><b class="lrk">${rk}</b><span class="lnm">${link(id)}</span><strong class="ltot">${num(tot)}</strong></li>`).join("")}</ol>` : ""}</section>`;
}
function tonightPart(but) {
  const d = tonightData();
  if (!d.ids.length) return but ? `<h3>Tonight</h3><p class="note">This is the first game of the night. Standings start when it's finished.</p>` : "";
  const past = d.all.filter(g => g !== but).reverse();
  return `<h3>Tonight's standings</h3>
  <ol class="rank">${d.ids.map(id => `<li class="${d.rank(id) === 1 ? "top" : ""}" style="--c:${pColor(id)}"><b>${d.rank(id)}</b>${link(id, "rn")}<span class="rt">${d.st[id].wins}</span><span class="rg">${plural(d.st[id].wins, "win")} in ${plural(d.st[id].games, "game")} · ${d.onePts ? `${num(d.st[id].pts)} points` : `beat ${d.st[id].beatPct}% of opponents`}</span></li>`).join("")}</ol>
  ${d.hls.map(x => `<h3>Tonight's highlights${d.hls.length > 1 ? ` · ${x.t}` : ""}</h3><dl class="hls">${x.hl.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`).join("")}
  ${past.length ? `<h3>Tonight's games</h3><ul class="games">${past.map(g => { const w = g.winners || []; return `<li class="gc"><details data-k="tn-${esc(g.id)}"><summary>${g.status === "done" ? `${esc(nm(w[0]))} won with ${num(F7.totals(g)[w[0]])}` : "Ended early, not counted"}</summary><ol class="stand">${standings(g)}</ol>${raceChart(g)}${roundTable(g)}</details></li>`; }).join("")}</ul>` : ""}`;
}
function liveView() {
  const g = liveGame(S.view), over = S.games.filter(x => x.status === "done"), last = over[over.length - 1];
  if (!g && !last) return quiet("Shuffling…", "No game yet tonight. Leave this open and it starts by itself.");
  if (g) return `${pickMe(g)}<div class="cols"><div>${liveBoard(g)}${gameFacts(g)}</div><div>${raceChart(g)}${g.rounds.length ? `<details data-k="lr-${esc(g.id)}"><summary>Round by round</summary>${roundTable(g)}</details>` : ""}${tonightPart(null) || tonightPart(g)}</div></div>${myBar(g)}`;
  return `<div class="cols"><div>${podium(last)}${gameFacts(last)}${raceChart(last)}<details data-k="lr-${esc(last.id)}"><summary>Round by round</summary>${roundTable(last)}</details></div><div>${tonightPart(last)}</div></div>`;
}
// One player: this game, tonight, then everything since the scorebook began.
function guestPlayer(p) {
  const g = liveGame(S.view), d = tonightData(), s = d.st[p.id], one = xs => (xs ? tiles(xs) : "");
  let game = "";
  if (g?.ids.includes(p.id)) {
    const es = [...g.rounds, g.draft || {}].map(r => [r[p.id], F7.ptsIn(r, p.id)]).filter(x => x[0]), n = f => es.filter(f).length;
    const t = F7.totals(g), now = id => t[id] + F7.ptsIn(g.draft || {}, id), tot = now(p.id), all = g.ids.map(now), rk = 1 + all.filter(x => x > tot).length, gap = Math.max(...all) - tot;
    game = `<h3>This game</h3>${one([[num(tot), "Points", rk === 1 ? "In front" : `${gap} behind`], [ord(rk), "Place", `of ${g.ids.length}`], [es.length ? num(Math.round((tot / es.length) * 10) / 10) : null, "Average round"], [es.length ? num(Math.max(...es.map(x => x[1]))) : null, "Best round"], [n(x => x[0].b), "Busts"], [n(x => x[0].f && !x[0].b), "Flip 7s"]])}`;
  }
  const night = s?.games ? `<h3>Tonight</h3><p class="note">Finished games only.</p>${one([[s.wins, `${s.wins === 1 ? "Win" : "Wins"} of ${s.games}`], [`${s.beatPct}%`, "Opponents beaten"], ...(d.onePts ? [[num(s.avg), "Average round"], [num(s.bestRound), "Best round"]] : []), [s.busts, "Busts"], [s.flip7, "Flip 7s"]])}` : "";
  return `<a class="btn" href="${GUEST.base}/${ui.back || ""}">← Back</a>${playerTitle(p)}${game}${night}${seesAll() ? `<h3>All time</h3>${playerBody(p)}` : game || night ? "" : `<p class="note">Nothing yet tonight.</p>`}`;
}
const guestView = () => (ui.tv ? tvView() : ui.who && pById(ui.who) ? guestPlayer(pById(ui.who)) : ui.tab === "stats" && seesAll() ? viewStats() : liveView());
const seesAll = () => S.view.all !== false;

/* ---------- someone who scanned, entering their own score ---------- */
// Which player this phone is, and the last score it sent: { g: game, r: rounds before it, p: player, e: entry, n: its number once it's in }.
const ME = lk("flip7-me");
let me = {};
if (GUEST) {
  try { me = JSON.parse(localStorage.getItem(ME)) || {}; } catch { }
  if (!me.id || me.ref !== GUEST.ref) me = { id: [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join(""), ref: GUEST.ref };
}
const keepMe = () => { try { localStorage.setItem(ME, JSON.stringify(me)); } catch { } };
const canEnter = () => !!GUEST && !ui.tv && !!S.view?.self && !S.view.tv;
const myGame = () => { const g = canEnter() && me.pid && liveGame(S.view); return g && g.ids.includes(me.pid) ? g : null; };
const mySent = g => (me.sent && me.sent.g === g.id && me.sent.r === g.rounds.length && me.sent.p === me.pid ? me.sent : null);
function pickMe(g) {
  if (!canEnter() || g.ids.includes(me.pid)) return "";
  if (me.watch === GUEST.code) return `<button class="btn whob" data-act="watching">Playing? Enter your own score</button>`;
  return `<section class="whoami"><h2>Which one are you?</h2><p class="note">Pick your name once, then send in your own score each round from this phone.</p>
    <div class="row">${g.ids.map(id => `<button class="chip" data-act="iam" data-p="${esc(id)}" ${ui.sitting ? "disabled" : ""}>${esc(nm(id))}</button>`).join("")}<button class="btn" data-act="watching">Just watching</button></div></section>`;
}
function myBar(g) {
  if (myGame() !== g) return "";
  const had = g.draft?.[me.pid], m = mySent(g), fix = `<button class="btn" data-act="mine">Change it</button>`;
  const not = `<button class="lk" data-act="iamnot">Not ${esc(nm(me.pid))}?</button>`, say = (a, b, c = "") => `<div class="mebar"><p><strong>${a}</strong> <span class="note">${b}</span></p>${c}</div>`;
  if (had && !had.me) return say(`Your score: ${entryTag(had)}`, "The scorekeeper put this in. Ask them to change it.");
  if (m && !(m.n && had?.me >= m.n)) return say(`Your score: ${entryTag(m.e)}`, m.n ? "Sent. Waiting for the scorekeeper's phone to pick it up." : m.slow ? "No connection. It sends itself when that's back." : "Sending…", fix);
  if (had) return say(`Your score is in: ${entryTag(had)}`, "", fix);
  return `<div class="mebar"><button class="go" data-act="mine">Enter your score, ${esc(nm(me.pid))}</button>${not}</div>`;
}
const NOPE = { off: "The scorekeeper has switched off entering your own score.", late: "That round is already saved. Ask the scorekeeper to fix your score.", theirs: "The scorekeeper has already put in your score. Ask them to change it.", bad: "That score didn't go through. Ask the scorekeeper to put it in." };
async function sitAs(pid) {
  const was = me.pid; let r = null;
  if (ui.sitting) return;
  if (!pid) { me.pid = null; me.sent = null; keepMe(); render(); cloud.sit(GUEST, me.id, null).catch(() => { }); return; }
  ui.sitting = true; render();
  try { r = await cloud.sit(GUEST, me.id, pid); } catch { }
  ui.sitting = false;
  if (r?.ok) { me.pid = pid; me.sent = null; keepMe(); } else { me.pid = was; toast(!r ? "That didn't go through. Check your connection." : r.why === "taken" ? `Another phone is already entering scores for ${nm(pid)}.` : NOPE[r.why] || NOPE.bad); }
  render();
}
function sendScore(g, p, e) {
  me.sent = { g: g.id, r: g.rounds.length, p, e, n: 0 }; keepMe();
  closeSheet(); render(); deliver();
}
// One at a time, so an older score can't land on top of a newer one. No signal: it keeps trying.
let sending = false, sendT;
async function deliver() {
  clearTimeout(sendT);
  const m = me.sent; let r = null;
  if (!m || m.n || sending) return;
  sending = true;
  try { r = await cloud.enter(GUEST, me.id, m); } catch { }
  sending = false;
  if (me.sent !== m) return deliver();
  if (r?.ok) m.n = r.n;
  else if (!r || r.why === "wait") { m.slow = !r; sendT = setTimeout(deliver, 4000); }
  else {
    me.sent = null;
    if (r.why === "taken") { toast(`Another phone is already entering scores for ${nm(m.p)}.`); me.pid = null; } else if (r.why !== "old") toast(NOPE[r.why] || NOPE.bad);
  }
  keepMe(); render();
}
// A new copy of the night can mean the round has moved on without what's on this phone.
function checkMine() {
  const g = myGame(), sh = ui.sheet, m = me.sent;
  if (sh && (!g || g.id !== sh.gid || g.rounds.length !== sh.len || (g.draft?.[sh.pid] && !g.draft[sh.pid].me))) { closeSheet(); toast(!canEnter() ? NOPE.off : "The scorekeeper has put in your score for that round."); }
  if (m && S.view.self && !(g && mySent(g))) {
    const x = gById(m.g)?.rounds[m.r]?.[m.p];
    if (x && (x.s !== m.e.s || !!x.b !== !!m.e.b)) toast(`Round ${m.r + 1} was saved with ${x.b ? "a bust" : num(x.s)} for you, not ${m.e.b ? "a bust" : num(m.e.s)}. Ask the scorekeeper if that's wrong.`);
    me.sent = null; keepMe();
  }
  if (me.sent && !me.sent.n) deliver();
}

/* ---------- the TV: one screen, read from the couch, nothing to scroll ---------- */
const alone = html => (ui.tv ? `<div class="tvs alone"><h1 class="vh">Flip 7</h1>${html}</div>` : html);
// The code on the screen. A TV opened from a TV link shows an ordinary code worked out from its own; the
// scorekeeper's phone asks for one; any other page shows the code it was opened with.
let tvQr = {}, tvMine = null;
const tvUrl = () => (GUEST ? (S.view.tv ? GUEST.scan && location.origin + location.pathname + GUEST.base.replace(GUEST.code, GUEST.scan) : location.origin + location.pathname + GUEST.base) : tvMine?.url);
const tvCode = () => { const u = tvUrl(); if (!u) return ""; if (tvQr.u !== u) tvQr = { u, svg: qrSvg(u, true) }; return `<figure class="tvqr">${tvQr.svg}<figcaption>${S.view.self ? "Scan to play" : "Scan to watch"}</figcaption></figure>`; };
async function needTvCode() {
  if (!S.cloud || tvMine?.busy || tvMine?.until > Date.now()) return;
  tvMine = { busy: true };
  try { const r = await S.cloud.code(); tvMine = { url: cloud.link(S.cfg, r.code), until: r.until }; render(); } catch { setTimeout(() => { tvMine = null; if (ui.tv) render(); }, 15000); }
}
const tvFoot = xs => `<div class="tvfoot">${tiles(xs)}${tvCode()}</div>`;
const tvTable = (cap, cols, rows) => `<table class="tvt" style="--n:${rows.length}"><caption class="vh">${cap}</caption><thead><tr><th scope="col"><span class="vh">Place</span></th><th scope="col"><span class="vh">Player</span></th>${cols.map(c => `<th scope="col">${c}</th>`).join("")}</tr></thead>
  <tbody>${rows.map(r => `<tr class="${r.rk === 1 ? "first" : ""}" style="--c:${pColor(r.id)}"><td><b>${r.rk}</b></td><th scope="row">${esc(nm(r.id))}</th>${r.v.map(v => (Array.isArray(v) ? `<td class="few">${v[0]}</td>` : `<td>${v}</td>`)).join("")}</tr>`).join("")}</tbody></table>`;
// Records as tiles: the number, what it's for, whose it is.
const recTiles = (r, keys) => keys.map(k => r[k] && [k === "bustiest" ? `${r[k].v}%` : num(r[k].v), { bigRound: "Biggest round", bigGame: "Highest game", streak: "Wins in a row", comeback: "Biggest comeback", fewest: "Fewest rounds", bustiest: "Busts most often", mostF7: "Most Flip 7s" }[k], esc(nm(r[k].id)) + ({ fewest: ", to reach 200", mostF7: ", in one game" }[k] || "")]).filter(Boolean);
function tvTonight() {
  const g = liveGame(S.view), at = g || lastGame(S.view.games), d = tonightData();
  if (!at) return `<div class="tvwait">${quiet("Shuffling…", "The first game of the night shows up here by itself.")}${tvCode()}</div>`;
  let side;
  if (d.ids.length) {
    // With more than one game type tonight, the highlights are from the one played most.
    const hl = [...d.hls].sort((a, b) => b.n - a.n)[0], st = d.st;
    side = `<h2>Tonight's standings</h2>${tvTable("Tonight's standings", ["Wins", "Games", ...(d.onePts ? ["Points"] : []), "Opponents beaten"], d.ids.map(id => ({ id, rk: d.rank(id), v: [st[id].wins, st[id].games, ...(d.onePts ? [num(st[id].pts)] : []), `${st[id].beatPct}%`] })))}
    ${d.ids.length < 3 && at.ids.length < 3 ? raceChart(at) : ""}${tvFoot(hl ? recTiles(hl.rec, ["bigRound", "bustiest", "comeback", "bigGame", "fewest", "mostF7"]).slice(0, 4) : [])}`;
  } else side = `<h2>First game of the night</h2>${at.ids.length < 9 ? raceChart(at) : ""}${tvFoot(factList(at))}`;
  return `<div class="tvst"><div>${g ? liveBoard(g) : podium(at)}</div><div class="tvside">${side}</div></div>`;
}
const TVROWS = 14;
function tvAll() {
  const kinds = kindsNow();
  if (!kinds.length) return `<div class="tvwait">${quiet("No finished games yet", "Everyone's numbers show up here after the first one.")}${tvCode()}</div>`;
  const here = playing(S.view.games), only = ui.now && here.length ? here : null;
  // Someone in their first game is still listed, with nothing yet.
  const ver = effVer(), k = calc(ver), st = only ? Object.fromEntries(only.map(id => [id, k.st[id]?.games ? k.st[id] : { games: 0, wins: 0 }])) : k.st, ps = byWins(st, !!only), rk = p => 1 + ps.filter(o => st[o.id].wins > st[p.id].wins).length;
  // Points don't compare between game types, so with All picked the records are from the type played most.
  const rv = ver === "all" ? [...kinds].sort((a, b) => S.view.stats[b].n - S.view.stats[a].n)[0] : ver, rec = (only && S.view.stats[rv].now) || S.view.stats[rv].rec;
  const few = p => st[p.id].games < F7.MIN_GAMES, pc = (p, v, u = "%") => { const t = v == null ? "–" : num(v) + u; return few(p) ? [t] : t; };
  const rows = ps.slice(0, TVROWS).map(p => { const s = st[p.id]; return { id: p.id, rk: rk(p), v: [s.wins, pc(p, s.winPct), pc(p, s.beatPct), ...(ver === "all" ? [] : [pc(p, s.avg, ""), pc(p, s.bustPct)]), s.games] }; });
  const notes = [only ? `${plural(only.length, "player")} ${liveGame(S.view) ? "in this game" : "from the last game"}` : ui.now ? "everyone, until a game starts" : plural(k.n, "finished game"), ps.length > TVROWS && `top ${TVROWS} of ${ps.length} players`, ps.some(few) && `faded until ${F7.MIN_GAMES} games`].filter(Boolean).join(" · ");
  const rt = recTiles(rec, ["bigRound", "bigGame", "streak", "comeback", "fewest", "bustiest", "mostF7"]);
  const title = st[ps[0]?.id]?.wins ? leadTitle(ps, st, 32) : "No wins yet", long = title.length > 26;
  return `<div class="tvst all" style="--room:${32.2 - (long ? 1.8 : 0)}"><section class="board"><div class="bhead"><h2${long ? ` class="long"` : ""}>${title}</h2><p>${notes}</p></div><div class="tvpick"><div class="seg sver who" role="group" aria-label="Whose numbers">${[["tv-now", "Playing now"], ["tv-all", "Everyone"]].map(([v, t]) => `<button data-act="tvwho" data-v="${v}" aria-pressed="${allT() === v}">${t}</button>`).join("")}</div>${verSeg()}</div>
    ${tvTable("All time", ["Wins", "Win rate", "Opponents beaten", ...(ver === "all" ? [] : ["Average round", "Bust rate"]), "Games"], rows)}</section>
  <div class="tvside"><h2>${only ? "Their records" : "Records"}${kinds.length > 1 ? ` · ${VER[rv]}` : ""}</h2>${rt.length ? tiles(rt.slice(0, 4)) : `<p class="tvnone">None of them has finished a game${kinds.length > 1 ? " like this" : ""} yet.</p>`}${tvFoot(rt.slice(4))}</div></div>`;
}
const tvHref = sub => (GUEST ? `${GUEST.base}/${sub}` : "#" + (sub || "game"));
const tvTab = (id, sub, on, t) => `<a id="${id}" href="${esc(tvHref(sub))}"${on ? ` aria-current="page"` : ""}>${t}</a>`;
// On the scorekeeper's own phone the TV screen is worked from as well: save the round, start the next game.
function tvNext() {
  if (GUEST) return "";
  const g = active(), last = lastGame(S.view.games);
  if (g) return g.ids.every(id => g.draft?.[id]) ? `<button class="tvsave" data-act="save">Save round ${g.rounds.length + 1}</button>` : "";
  return last ? `<button class="tvsave" data-act="rematch" data-g="${esc(last.id)}">Play again</button>` : "";
}
function tvView() {
  const all = ui.tab === "tvall" && seesAll(), next = tvNext();
  return `<div class="tvs"><div class="tvbar"><h1 class="logo">FLIP 7</h1><nav class="tvtog" aria-label="What to show">${tvTab("tvn", "tv", !all, "Tonight")}${seesAll() ? tvTab("tva", allT(), all, "All time") : ""}</nav>
  <div class="tvx">${next}${document.fullscreenEnabled && !document.fullscreenElement && !next ? `<button data-act="full">Full screen</button>` : ""}<a href="${esc(tvHref(""))}">Close TV view</a></div></div>${all ? tvAll() : tvTonight()}</div>`;
}
// A TV left on all night shouldn't go to sleep, and nobody wants a mouse pointer sitting on the scores.
let awake = null, idleT;
async function stayAwake() {
  if (ui.tv && !document.hidden) { if (!awake || awake.released) try { awake = await navigator.wakeLock.request("screen"); } catch { } }
  else if (awake) { awake.release().catch(() => { }); awake = null; }
}
function stir() { document.body.classList.remove("idle"); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.toggle("idle", !!ui.tv), 5000); }
function tvKeys(ev) {
  if (!ui.tv || ev.ctrlKey || ev.metaKey || ev.altKey || !["ArrowLeft", "ArrowRight"].includes(ev.key)) return false;
  ev.preventDefault(); location.hash = tvHref(ev.key === "ArrowLeft" ? "tv" : allT()); return true;
}

const still = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
// What happened between two copies of the night, in the order it was scored.
function news(a, b) {
  const out = [];
  for (const g of b.games) {
    const was = a.games.find(x => x.id === g.id);
    if (!was) { if (g.status === "active" && !g.rounds.length) out.push({ k: "new" }); continue; }
    if (was.status !== "active") continue;
    const old = [...was.rounds, was.draft || {}];
    [...g.rounds, g.draft || {}].forEach((r, k) => g.ids.forEach(id => { const e = r[id]; if (e && !old[k]?.[id]) { if (e.b) out.push({ k: "bust", id }); else if (e.f) out.push({ k: "f7", id }); else if (e.fz) out.push({ k: "ice", id }); } }));
    if (g.status === "done") out.push({ k: "win", id: g.winners[0] });
    else if (g.rounds.length > was.rounds.length && was.rounds.length) { const x = F7.leaders(was).ids, y = F7.leaders(g).ids; if (y.length === 1 && !x.includes(y[0])) out.push({ k: "lead", id: y[0] }); }
  }
  // Coming back after a while away: only how it ended matters.
  return out.length > 8 ? out.filter(x => x.k === "win") : out;
}
function celebrate(before, was) {
  const list = before ? news(before, S.view) : [];
  moveRows(was, list);
  say(list.filter(x => ["f7", "win", "lead", "new"].includes(x.k)));
}
const shout = { queue: [], on: false };
// Held back while a score is being put in, so nothing flies across the cards.
function say(list) { shout.queue.push(...list); if (!shout.on) nextShout(); }
function nextShout() {
  const m = ui.sheet ? null : shout.queue.shift(), el = $("#shout");
  shout.on = !!m; el.className = m ? "on " + m.k : ""; el.innerHTML = "";
  if (!m) return;
  const who = m.id ? esc(nm(m.id)) : "";
  el.innerHTML = { f7: `<b>Flip 7!</b><span>${who}</span>`, win: `<b>${who} wins!</b>`, lead: `<span>${who}</span><b>takes the lead</b>`, new: `<b>New game</b>` }[m.k];
  if (m.k === "f7") burst(7); if (m.k === "win") burst(44);
  setTimeout(nextShout, m.k === "win" ? 4200 : 2400);
}
// Cards thrown across the screen: seven for a Flip 7, a deck's worth for a win.
function burst(n) {
  if (still()) return;
  const box = $("#shout"), W = innerWidth, H = innerHeight, big = ui.tv ? Math.min(W / 640, H / 360) : 1;
  for (let i = 0; i < n; i++) {
    const c = document.createElement("i"), v = i % 13;
    c.className = "fly"; c.setAttribute("aria-hidden", "true"); c.textContent = v; c.style.setProperty("--c", NUM[v]); box.append(c);
    const wide = n < 10, spin = (Math.random() - .5) * 720, x = wide ? (i - 3) * Math.min(60 * big, W / 9) : (Math.random() - .5) * W, y = wide ? (-90 + Math.abs(i - 3) * 14) * big : H * .75;
    const by = wide ? [{ transform: "translate(0,60px) scale(.2)", opacity: 0 }, { transform: `translate(${x}px,${y}px) rotate(${(i - 3) * 9}deg)`, opacity: 1, offset: .3 }, { transform: `translate(${x}px,${y}px) rotate(${(i - 3) * 9}deg)`, opacity: 1, offset: .8 }, { transform: `translate(${x * 2}px,${y - 160}px) rotate(${spin}deg)`, opacity: 0 }]
      : [{ transform: `translate(${x}px,${-H * .7}px)`, opacity: 1 }, { transform: `translate(${x + (Math.random() - .5) * 160}px,${y}px) rotate(${spin}deg)`, opacity: 1 }];
    c.animate(by, { duration: wide ? 2300 : 1800 + Math.random() * 1600, delay: wide ? i * 60 : Math.random() * 900, easing: wide ? "cubic-bezier(.2,.9,.3,1)" : "cubic-bezier(.3,.1,.7,1)", fill: "both" }).onfinish = () => c.remove();
  }
}
// Rows slide to their new place, bars grow and totals count up from what they were.
const rowsNow = () => Object.fromEntries([...document.querySelectorAll(".lrow[data-id]")].map(e => [e.dataset.id, { y: e.offsetTop, n: +e.querySelector(".ltot").dataset.n, w: e.style.getPropertyValue("--w") }]));
function moveRows(was, hits) {
  if (still()) return;
  for (const e of document.querySelectorAll(".lrow[data-id]")) {
    const o = was[e.dataset.id], tot = e.querySelector(".ltot"), to = +tot.dataset.n;
    if (!o) continue;
    const kinds = hits.filter(h => h.id === e.dataset.id).map(h => h.k);
    if (o.y !== e.offsetTop) e.animate([{ transform: `translateY(${o.y - e.offsetTop}px)` }, { transform: "none" }], { duration: 700, easing: "cubic-bezier(.2,.8,.2,1)" });
    else if (kinds.includes("bust")) e.animate([0, -9, 8, -6, 4, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 480 });
    e.querySelector(".lbar").animate([{ width: o.w }, { width: e.style.getPropertyValue("--w") }], { duration: 900, easing: "ease-out" });
    if (kinds.length) e.querySelector(".tag")?.animate([{ transform: "rotateX(90deg) scale(1.3)" }, { transform: "none" }], { duration: 450, easing: "ease-out" });
    if (o.n !== to) {
      const t0 = performance.now(), tick = t => { const k = Math.min(1, (t - t0) / 800); tot.textContent = num(Math.round(o.n + (to - o.n) * (1 - (1 - k) ** 3))); if (k < 1 && tot.isConnected) requestAnimationFrame(tick); };
      tick(t0); requestAnimationFrame(tick);
    }
  }
}
function startGuest() {
  document.body.classList.add("guest"); document.title = "Flip 7, live";
  $(".brand span").innerHTML = "Live<br>scoreboard";
  const tabs = all => `<a href="${esc(GUEST.base)}/" data-tab="game">Live</a>${all ? `<a href="${esc(GUEST.base)}/stats" data-tab="stats">All time</a>` : ""}<a href="${esc(GUEST.base)}/tv" data-tab="tv" class="tvnav">TV view</a>`;
  let turned = 0; try { turned = +localStorage.getItem(lk("flip7-turned")); } catch { }
  let had = true; $("nav").innerHTML = tabs(had);
  S.store = null; route();
  const net = $("#net"), main = $("#main");
  main.innerHTML = alone(`<p class="wait">Finding the game…</p>`);
  cloud.watch(GUEST, v => {
    if (!v) { S.view = null; main.innerHTML = alone(quiet("Nothing here yet", "The scorekeeper's phone hasn't sent anything yet. Leave this open.")); return; }
    const before = S.view, was = rowsNow();
    S.view = v; S.players = v.players.map(p => ({ ...p, hidden: false })); S.games = v.games; S.settings = { track: v.track, mode: v.mode || "cards" };
    // The scorekeeper switched the TV from their phone.
    if (v.screen && v.tv !== false && ui.tv && v.screen.n !== turned) {
      turned = v.screen.n; try { localStorage.setItem(lk("flip7-turned"), turned); } catch { }
      const to = ALLT.includes(v.screen.v) ? v.screen.v : "tv";
      if (to !== (ui.tab === "tvall" ? allT() : "tv")) location.hash = tvHref(to);
    }
    if (seesAll() !== had) { had = seesAll(); $("nav").innerHTML = tabs(had); }
    if (v.tv && !GUEST.scan) cloud.scanCode(GUEST.code).then(c => { GUEST.scan = c; render(); });
    render(); celebrate(before, was); checkMine();
  }, st => {
    net.innerHTML = st === "off" ? `<p><strong>Lost the connection.</strong> Trying again. Scores may be behind.</p>` : "";
    if (st === "old") { if (ui.sheet) closeSheet(); S.view = null; document.body.classList.add("over"); main.innerHTML = alone(quiet("This code has stopped working", ui.tv ? "Codes last until 4 AM. Open a new TV link from the scorekeeper's phone." : "Codes last until 4 AM. Ask the scorekeeper to show you a new one, then scan it.")); }
  }, () => ui.tv);
}

/* ---------- start ---------- */
const KEEP = ["pick", "newVer", "brutal", "target", "report"];
async function start(hot) {
  if (GUEST) return startGuest();
  if (hot?.tab) location.hash = hot.tab;
  if (hot?.ui) for (const k of KEEP) if (hot.ui[k] != null) ui[k] = hot.ui[k];
  const { report } = ui; route(); ui.report = !!report && ui.tab === "stats";
  let back = hot?.sheet;
  const slowT = setTimeout(() => { S.slow = true; render(); }, 10000);
  S.cfg = cloud.load(); S.cloud = S.cfg ? cloud.db(S.cfg) : null;
  S.store = S.cloud ? dbStore(S.cloud) : localStore();
  if (S.cloud) {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(lk("flip7-scorebook-v1")) || "null"); } catch { }
    const n = Object.values(d?.games || {}).filter(g => g.rounds?.length).length;
    if (n) S.stray = { ...d, n };
  }
  const done = k => {
    S.ready[k] = true;
    if (ready()) { clearTimeout(slowT); S.slow = false; }
    render();
    if (ready() && back) { const g = gById(back.gid); if (g?.ids.includes(back.pid) && (back.round == null ? g.status === "active" : g.rounds[back.round])) { ui.sheet = back; renderSheet(); } back = null; }
  };
  S.store.sub("players", (rows, cache) => { S.players = rows; S.seen.p = true; if (!cache) done("p"); else render(); });
  S.store.sub("games", (rows, cache) => { S.games = rows; S.seen.g = true; if (!cache) done("g"); else render(); });
  S.store.subDoc("settings/app", (doc, cache) => { S.settings = doc; if (!cache) done("s"); else render(); });
  render();
}
// A phone can close a page that's in the background. What was half done is picked up again.
const HOT = "flip7-hot";
let hot = null;
if (!GUEST) {
  try { hot = JSON.parse(sessionStorage.getItem(HOT) || "null"); sessionStorage.removeItem(HOT); } catch { }
  document.addEventListener("visibilitychange", () => { try { document.hidden ? sessionStorage.setItem(HOT, JSON.stringify({ tab: ui.who ? "player-" + encodeURIComponent(ui.who) : ui.tab === "tvall" ? allT() : ui.tab, ui: Object.fromEntries(KEEP.map(k => [k, ui[k]])), sheet: ui.sheet })) : sessionStorage.removeItem(HOT); } catch { } });
  if (location.protocol === "https:") navigator.serviceWorker?.register("sw.js").catch(() => { });
}
start(hot);
}
