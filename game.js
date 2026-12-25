/* Stars & Crescents: the game page (board, play, hints, saves, sharing, daily puzzles, accounts).
   Needs engine.js loaded first.
   © 2026 abozer. All rights reserved. No permission is given to copy, modify or redistribute this code. */
(() => {
"use strict";
const $ = s => document.querySelector(s);

/* ---------- icons ---------- */
// Star: five points, slightly rounded corners.
const sunSVG = `<svg viewBox="0 0 40 40"><path d="M20.00 5.00L23.88 15.66L35.22 16.06L26.28 23.04L29.40 33.94L20.00 27.60L10.60 33.94L13.72 23.04L4.78 16.06L16.12 15.66Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;
// Crescent: a circle with a slightly smaller circle cut from its upper right. White, with an outline so it shows on light cells.
const moonSVG = `<svg viewBox="0 0 40 40"><path d="M33.95 23.96A14.5 14.5 0 1 1 16.04 6.05A12.90 12.90 0 1 0 33.95 23.96Z" fill="currentColor" stroke="var(--moon-edge)" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
const eqSVG = `<svg viewBox="0 0 10 10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M1.5 3.3h7M1.5 6.7h7"/></svg>`;
const xSVG = `<svg viewBox="0 0 10 10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 2l6 6M8 2l-6 6"/></svg>`;
$("#logoIcon").innerHTML = `<span style="color:var(--sun)">${sunSVG}</span><span style="color:var(--moon)">${moonSVG}</span>`;
document.querySelectorAll('[data-icon="sun"]').forEach(e => { e.innerHTML = sunSVG; e.style.color = "var(--sun)"; });
$("#winIcons").innerHTML = `<span style="color:var(--sun)">${sunSVG}</span><span style="color:var(--moon)">${moonSVG}</span>`;

/* ---------- saved puzzles ----------
   records[id] keeps every puzzle you have opened: its code, your progress and times. */
const STORE = "solluna-v2";
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
let autoErr = lsGet(STORE + "-autoErr") !== "0";   // outline rule breaks as you play
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let records = {};
try { records = JSON.parse(localStorage.getItem(STORE + "-records")); } catch {}
if (!records || typeof records !== "object" || Array.isArray(records)) records = {};
// Saves from before grid sizes existed were all 6×6: give them a size.
for (const [id, r] of Object.entries(records)) {
  if (!r || typeof r !== "object" || r.size || !/^[a-z]{2,10}-\d{1,7}$/.test(id)) continue;
  delete records[id];
  r.size = 6; r.id = `6-${r.level}-${r.num}`; records[r.id] = r;
}
/* Saved puzzles come from this browser's storage and from the account, so every one is
   checked before use: only well-formed ids, known levels, puzzle codes, grids and plain
   numbers get through. Anything else is dropped, so no saved text ever reaches the page as markup. */
const ID_RE = /^(6|8|10)-([a-z]{2,10})-([1-9]\d{0,6})$/, CODE_RE = /^[A-Za-z0-9_-]{10,120}$/;
const count = v => typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
function cleanRec(id, r) {
  const m = ID_RE.exec(id);
  if (!m || !r || typeof r !== "object" || !LEVELS[m[2]] || typeof r.code !== "string" || !CODE_RE.test(r.code)) return null;
  const size = +m[1];
  if (r.code[0] !== B64[size] || r.code.length !== 1 + Math.ceil((size * size + 2 * size * (size - 1)) / 3)) return null;   // a code for this grid size
  return {
    id, size, level: m[2], num: +m[3], code: r.code,
    grid: typeof r.grid === "string" && r.grid.length === size * size && /^[.01]+$/.test(r.grid) ? r.grid : null,
    elapsed: count(r.elapsed) || 0, won: r.won === true, hints: count(r.hints) || 0,
    best: count(r.best), first: count(r.first), solvedAt: count(r.solvedAt),
    openedAt: count(r.openedAt) || Date.now(), updatedAt: count(r.updatedAt) || 0,
  };
}
for (const id of Object.keys(records)) { const r = cleanRec(id, records[id]); if (r) records[id] = r; else delete records[id]; }
/* A puzzle that was opened but not really played (never solved, no hints, under 2 seconds on the clock)
   doesn't count: it isn't kept, uploaded or taken from the account, so Next puzzle offers it again.
   The puzzle open last time is kept, so the game reopens where you were. */
// Pieces placed count as playing too: a grid with more filled cells than the puzzle's clues has moves in it.
// (The code holds each cell as given+1, three cells to a character, so the clues can be counted without solving.)
function clueCount(code, size) {
  let n = 0;
  for (let k = 0; k < size * size; k++) if ((B64.indexOf(code[1 + ((k / 3) | 0)]) / 3 ** (k % 3) | 0) % 3) n++;
  return n;
}
const hasMoves = r => !!r.grid && [...r.grid].filter(c => c !== ".").length > clueCount(r.code, r.size);
const unplayed = r => !r.won && r.first == null && !r.hints && r.elapsed < 2 && !hasMoves(r);
{
  const cur = lsGet(STORE + "-current") || "";
  for (const id of Object.keys(records)) if (id !== cur && unplayed(records[id])) delete records[id];
}
let S = null;            // open puzzle: {id, size, level, num, giv, edg, sol, grid, elapsed, won, hints}
let undoStack = [], redoStack = [];
let paused = false;
const cellEls = [], markEls = new Map();
let shown = [];
const gridToStr = g => g.map(v => v === EMPTY ? "." : v).join("");
const strToGrid = s => [...s].map(c => c === "." ? EMPTY : +c);
const idOf = (size, level, num) => `${size}-${level}-${num}`;
const sizeName = n => `${n}×${n}`;
/* Daily puzzles are ordinary numbered puzzles with numbers from DAILY_BASE up, one per day
   (day 0 is 1 Jan 2026, local time), so they share, save and replay like any other. */
const DAILY_BASE = 100000;
const DAILY_LEVELS = ["expert", "easy", "medium", "medium", "hard", "hard", "veryhard"];   // by weekday, Sunday first
const isDaily = num => num >= DAILY_BASE;
const dayIndex = d => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(2026, 0, 1)) / 864e5);
const todayNum = () => DAILY_BASE + dayIndex(new Date());
const dateOfNum = num => new Date(2026, 0, 1 + num - DAILY_BASE);
const shortDate = d => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
const labelOf = (size, level, num) => isDaily(num)
  ? `${sizeName(size)} ${LEVELS[level].label} · Daily ${shortDate(dateOfNum(num))}`
  : `${sizeName(size)} ${LEVELS[level].label} #${num}`;
const kindOf = (size, level) => `${sizeName(size)} ${LEVELS[level].label}`;

function persist() {
  try {
    localStorage.setItem(STORE + "-records", JSON.stringify(records));
    localStorage.setItem(STORE + "-current", S ? S.id : "");
  } catch {}
}
function save(delay = 10000) {
  if (!S) return;
  Object.assign(records[S.id], { grid: gridToStr(S.grid), elapsed: S.elapsed, won: S.won, hints: S.hints, updatedAt: Date.now() });
  persist();
  markDirty(S.id, S.won ? 1500 : delay);   // send to the account soon (sooner after a win)
}
function nextNumber(size, level) { let n = 1; while (records[idOf(size, level, n)]) n++; return n; }

function openPuzzle(size, level, num, code) {
  num = Math.floor(+num); size = +size;
  if (!LEVELS[level] || !(num >= 1)) return false;
  let p = null;
  if (code) { p = decode(code); if (!p) return false; size = N; }   // a code carries its own size
  if (!SIZES.includes(size)) return false;
  const id = idOf(size, level, num);
  let rec = records[id];
  if (p && rec && rec.code !== code) rec = null;   // a different puzzle under the same name: start it fresh
  if (!p && rec) p = decode(rec.code);
  if (!p) { p = made.get(id) || puzzleFor(size, level, num); made.delete(id); }
  useSize(size);
  if (!rec) {
    const now = Date.now();
    rec = records[id] = { id, size, level, num, code: encode(p.giv, p.edg), grid: null, elapsed: 0, won: false, hints: 0,
                          best: null, first: null, solvedAt: null, openedAt: now, updatedAt: now };
  }
  S = { id, size, level, num, giv: p.giv, edg: p.edg, sol: p.sol,
        grid: rec.grid ? strToGrid(rec.grid) : p.giv.slice(), elapsed: rec.elapsed, won: rec.won, hints: rec.hints };
  undoStack = []; redoStack = [];
  setPaused(!S.won, S.grid.some((v, i) => v !== S.giv[i]) || S.elapsed > 0 ? "resume" : "start");   // the clock waits for Start
  document.querySelectorAll("dialog[open]").forEach(d => d.close());
  buildBoard(); render({ now: true });
  if (S.won) wrap.classList.add("won");
  save();
  try { window.history.replaceState(history.state, "", location.pathname + location.search + "#" + hashFor(rec)); } catch {}
  makeAhead(size, level);
  return true;
}
const hashFor = rec => `${rec.size}-${rec.level}-${rec.num}.${rec.code}`;
// Inside an embedded viewer (such as an artifact frame) location.href is not a link anyone can open: share the public site instead.
const PUBLIC_URL = "https://abozer.github.io/stars-and-crescents/";
const embedded = (() => { try { return window.top !== window; } catch { return true; } })();
const shareURL = rec => (embedded ? PUBLIC_URL : location.href.split("#")[0]) + "#" + hashFor(rec);
// Reads links (…#8-hard-17.CODE), old links (…#hard-17.CODE) and names ("8x8 Hard #17", "Hard 17").
const LEVEL_PATTERNS = LEVEL_KEYS.map(k => LEVELS[k].label.toLowerCase().split(" ").join("[\\s-]*")).sort((a, b) => b.length - a.length);
const levelFromText = t => LEVEL_KEYS.find(k => LEVELS[k].label.toLowerCase().replace(/\s/g, "") === t.toLowerCase().replace(/[\s-]/g, ""));
const LINK_RE = new RegExp(`(?:\\b(\\d{1,2})(?:\\s*[x×]\\s*\\d{1,2})?[\\s-]*)?\\b(${LEVEL_PATTERNS.join("|")})[\\s#-]*(\\d+)(?:\\.([A-Za-z0-9_-]+))?`, "i");
function openFromText(txt, defaultSize) {
  txt = decodeURIComponent(txt || "");
  if (/:\/\/|^#/.test(txt)) txt = txt.slice(txt.indexOf("#") + 1);   // a link: look only after the #
  const m = LINK_RE.exec(txt);
  return !!m && openPuzzle(m[1] || defaultSize || 6, levelFromText(m[2]), m[3], m[4]);
}
/* Big Expert and Ultra grids take a moment to make, so a worker makes them off the page
   (the game stays responsive) and makes the next one ahead of time. Without a worker
   (the page opened as a file, or workers blocked) they are made here, behind a note. */
const made = new Map();   // id → puzzle made ahead
const heavy = (size, level) => LEVELS[level].tier >= TIER_TRIAL && size >= 8;
let worker = null, jobN = 0, busyN = 0;
const jobs = new Map();
try {
  worker = new Worker("worker.js");
  worker.onmessage = e => { const done = jobs.get(e.data.job); jobs.delete(e.data.job); if (done) done(e.data.p); };
  worker.onerror = () => { worker = null; jobs.forEach(done => done(null)); jobs.clear(); };
} catch { worker = null; }
const makeInWorker = (size, level, num) => new Promise(done => {
  if (!worker) return done(null);
  const job = ++jobN; jobs.set(job, done);
  worker.postMessage({ job, size, level, num });
});
function busy(size, level, num, fn) {
  const id = idOf(size, level, num), mine = ++busyN;
  if (!heavy(size, level) || records[id] || made.has(id)) { wrap.classList.remove("loading"); return fn(); }
  wrap.classList.add("loading");
  makeInWorker(size, level, num).then(p => {
    if (p) made.set(id, p);
    if (mine !== busyN) return;   // something else was opened meanwhile
    setTimeout(() => { try { fn(); } finally { wrap.classList.remove("loading"); } }, p ? 0 : 40);
  });
}
// After opening a big puzzle, make the next new one of its kind ahead of time.
function makeAhead(size, level) {
  if (!heavy(size, level) || !worker) return;
  const num = nextNumber(size, level), id = idOf(size, level, num);
  if (made.has(id)) return;
  makeInWorker(size, level, num).then(p => {
    if (!p) return;
    made.set(id, p);
    if (made.size > 6) made.delete(made.keys().next().value);
  });
}
function newGame(size, level) {
  size = size || S.size; level = level || S.level;
  const num = nextNumber(size, level);
  busy(size, level, num, () => openPuzzle(size, level, num));
}
// A random puzzle you haven't opened yet, numbered 1–9999 so it can still be shared.
function randomNumber(size, level) {
  for (let k = 0; k < 100; k++) { const n = 1 + Math.floor(Math.random() * 9999); if (!records[idOf(size, level, n)]) return n; }
  return nextNumber(size, level);
}
function randomGame(size, level) {
  size = size || S.size; level = level || S.level;
  const num = randomNumber(size, level);
  busy(size, level, num, () => openPuzzle(size, level, num));
}
function switchTo(size, level) {
  // Resume your latest unfinished puzzle of that size and level, or start the next new one.
  const open = Object.values(records).filter(r => r.size === size && r.level === level && !isDaily(r.num) && !r.won && (r.elapsed > 0 || r.hints > 0))
    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
  open ? busy(size, level, open.num, () => openPuzzle(size, level, open.num)) : newGame(size, level);
}

/* ---------- rendering ---------- */
const board = $("#board"), marks = $("#marks"), wrap = $("#wrap");
function buildCells() {
  board.innerHTML = ""; cellEls.length = 0;
  const at = k => `calc(var(--pad) + (100% - 2 * var(--pad)) * ${(k + 0.5) / N})`;
  $("#coords").innerHTML = [...Array(N).keys()].map(k =>
    `<span style="left:calc(var(--pad) / 2);top:${at(k)}">${String.fromCharCode(65 + k)}</span>` +
    `<span style="top:calc(var(--pad) / 2);left:${at(k)}">${k + 1}</span>`).join("");
  for (let i = 0; i < NN; i++) {
    const b = document.createElement("button");
    b.className = "cell"; b.dataset.i = i;
    b.setAttribute("aria-label", `Row ${String.fromCharCode(65 + ((i / N) | 0))}, column ${(i % N) + 1}`);
    b.addEventListener("click", () => play(i, 1));
    b.addEventListener("contextmenu", e => { e.preventDefault(); play(i, -1); });
    board.appendChild(b); cellEls.push(b);
  }
}
// Where cell k's edge/centre sits, as a CSS length (k may be fractional).
const pos = k => `calc(${k} * (100% - ${N - 1} * var(--g)) / ${N} + ${Math.floor(k)} * var(--g))`;
function buildBoard() {
  if (cellEls.length) clearExplain();
  useSize(S.size);
  if (cellEls.length !== NN) buildCells();
  wrap.dataset.size = N; wrap.style.setProperty("--n", N);
  marks.innerHTML = ""; markEls.clear(); shown = new Array(NN).fill(null);
  wrap.classList.remove("won");
  // Cells are reused between puzzles: drop leftover effects (hint glow, pop, win ripple),
  // or they would replay on the new board for a moment.
  clearTimeout(errTimer);
  cellEls.forEach(el => { el.classList.remove("hinted", "pop", "err"); el.style.animationDelay = ""; });
  wrap.classList.add("no-anim");               // a new board appears at once, without fading cells
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.remove("no-anim")));
  S.edg.forEach((t, e) => {
    if (!t) return;
    const E = EDGES[e], m = document.createElement("div");
    m.className = "mark";
    m.innerHTML = t === EQ ? eqSVG : xSVG;
    if (E.dir === "h") { m.style.left = `calc(${pos(E.c + 1)} - var(--g) / 2)`; m.style.top = pos(E.r + .5); }
    else { m.style.left = pos(E.c + .5); m.style.top = `calc(${pos(E.r + 1)} - var(--g) / 2)`; }
    marks.appendChild(m); markEls.set(e, m);
  });
  document.querySelectorAll("#diff button").forEach(b => b.classList.toggle("on", b.dataset.d === S.level));
  document.querySelectorAll("#sizes button").forEach(b => b.classList.toggle("on", +b.dataset.n === S.size));
  $("#pnum").textContent = labelOf(S.size, S.level, S.num);
  $("#halfRule").textContent = `${HALF} stars and ${HALF} crescents`;
  $("#halfIc").textContent = HALF;
}
// Mistakes are shown after a short pause, so passing through a star on the way to a
// crescent (two quick taps) never flashes. Fixed mistakes clear right away.
const ERR_DELAY = 900;
let errTimer = 0;
function showErrors(err, now) {
  clearTimeout(errTimer);
  if (!autoErr) err = { cells: new Set(), edges: new Set() };   // hidden until you ask with Check
  cellEls.forEach((el, i) => { if (!err.cells.has(i)) el.classList.remove("err"); });
  markEls.forEach((m, e) => { if (!err.edges.has(e)) m.classList.remove("err"); });
  const add = () => {
    cellEls.forEach((el, i) => { if (err.cells.has(i)) el.classList.add("err"); });
    markEls.forEach((m, e) => { if (err.edges.has(e)) m.classList.add("err"); });
  };
  if (now) add(); else if (err.cells.size) errTimer = setTimeout(add, ERR_DELAY);
}
function render(opts = {}) {
  const err = errors(S.grid, S.edg);
  cellEls.forEach((el, i) => {
    const v = S.grid[i];
    el.classList.toggle("given", S.giv[i] !== EMPTY);
    if (shown[i] !== v) {
      el.dataset.v = v;
      el.innerHTML = v === SUN ? sunSVG : v === MOON ? moonSVG : "";
      el.classList.remove("pop"); void el.offsetWidth;
      if (v !== EMPTY && shown[i] !== null && opts.pop !== false) el.classList.add("pop");
      shown[i] = v;
    }
  });
  showErrors(err, opts.now);
  updateTimer(); updateStats();
  $("#undoBtn").disabled = S.won || !undoStack.length;
  $("#redoBtn").disabled = S.won || !redoStack.length;
  $("#pauseBtn").hidden = S.won;
  $("#dailyBtn").classList.toggle("on", isDaily(S.num));
  $("#dailyBtn").classList.toggle("due", !streakInfo().days.has(todayNum()));
  return err;
}
const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
function updateTimer() { $("#timer").textContent = fmt(S.elapsed); }
function levelStats(size, level) {
  const rs = Object.values(records).filter(r => r.size === size && r.level === level && r.first != null);
  if (!rs.length) return null;
  return { solved: rs.length, best: Math.min(...rs.map(r => r.best)), avg: Math.round(rs.reduce((s, r) => s + r.first, 0) / rs.length) };
}
function updateStats() {
  const st = levelStats(S.size, S.level), name = kindOf(S.size, S.level);
  $("#stats").textContent = st
    ? `${name}: ${st.solved} solved · best ${fmt(st.best)} · avg ${fmt(st.avg)}`
    : `${name}: no puzzles solved yet`;
}
let toastT;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg;
  (document.querySelector("dialog[open]") || document.body).appendChild(t);   // stay above open dialogs
  t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 1800);
}

/* ---------- play ---------- */
function setCell(i, v) { undoStack.push({ i, prev: S.grid[i] }); redoStack = []; S.grid[i] = v; }
function play(i, dir) {
  if (S.won || paused || S.giv[i] !== EMPTY) return;
  if (explained) clearExplain();
  const order = [EMPTY, SUN, MOON];
  const next = order[(order.indexOf(S.grid[i]) + (dir > 0 ? 1 : 2)) % 3];
  setCell(i, next); after();
}
function after() {
  const err = render(); save();
  if (!S.grid.includes(EMPTY) && err.cells.size === 0) win();
}
function win() {
  const r = records[S.id];
  const prev = levelStats(S.size, S.level);
  const firstSolve = r.first == null;
  S.won = true;
  if (firstSolve) { r.first = S.elapsed; r.solvedAt = Date.now(); }
  const prevPuzzleBest = r.best;
  r.best = r.best == null ? S.elapsed : Math.min(r.best, S.elapsed);
  save(); updateStats();
  wrap.classList.add("won");
  cellEls.forEach((el, i) => el.style.animationDelay = `${((i / N | 0) + i % N) * 45}ms`);
  $("#winTitle").textContent = `${labelOf(S.size, S.level, S.num)} solved!`;
  $("#winTime").textContent = fmt(S.elapsed);
  const parts = [];
  if (!prev || S.elapsed < prev.best) parts.push(`New ${kindOf(S.size, S.level)} record!`);
  else if (!firstSolve) parts.push(S.elapsed < prevPuzzleBest ? "Beat your earlier time" : `Your best here: ${fmt(r.best)}`);
  else parts.push(`${kindOf(S.size, S.level)} best: ${fmt(prev.best)}`);
  if (S.hints) parts.push(`${S.hints} hint${S.hints > 1 ? "s" : ""}`);
  if (isDaily(S.num) && firstSolve && S.num === todayNum()) {
    const n = streakInfo().cur;
    parts.push(`Daily streak: ${n} day${n > 1 ? "s" : ""}`);
  }
  $("#winMeta").textContent = parts.join(" · ");
  setTimeout(() => winDlg.showModal(), 750);
}
function undo() {
  if (S.won || paused) return;
  if (explained) clearExplain();
  const h = undoStack.pop();
  if (!h) return toast("Nothing to undo");
  redoStack.push({ i: h.i, prev: S.grid[h.i] });
  S.grid[h.i] = h.prev; render({ pop: false }); save();
}
function redo() {
  if (S.won || paused) return;
  if (explained) clearExplain();
  const h = redoStack.pop();
  if (!h) return toast("Nothing to redo");
  undoStack.push({ i: h.i, prev: S.grid[h.i] });
  S.grid[h.i] = h.prev; after();
}
// Check my work (for when mistakes aren't shown as you play): outline rule breaks until the next move.
function checkWork() {
  if (S.won) return;
  const err = errors(S.grid, S.edg);
  if (!err.cells.size) return toast("No rules broken so far");
  cellEls.forEach((el, i) => el.classList.toggle("err", err.cells.has(i)));
  markEls.forEach((m, e) => m.classList.toggle("err", err.edges.has(e)));
  toast(`${err.cells.size} piece${err.cells.size > 1 ? "s" : ""} break${err.cells.size > 1 ? "" : "s"} a rule`);
}
const pauseSVG = `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="3.8" height="14" rx="1.2"/><rect x="13.7" y="5" width="3.8" height="14" rx="1.2"/></svg>`;
const playSVG = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.2-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5z"/></svg>`;
// mode: "pause" (the pause button), "start" (a new puzzle opens) or "resume" (one in progress opens).
function setPaused(p, mode = "pause") {
  if (!S || S.won) p = false;
  paused = p;
  $("#pauseCover").hidden = !p;
  if (p) {
    const name = labelOf(S.size, S.level, S.num), btn = mode === "start" ? "Start" : "Resume";
    $("#coverTitle").textContent = mode === "start" ? name : mode === "resume" ? "Welcome back" : "Paused";
    $("#coverSub").textContent = mode === "start" ? LEVELS[S.level].blurb : mode === "resume" ? `${name} · ${fmt(S.elapsed)} so far` : "Tap to resume";
    $("#coverIcon").hidden = mode !== "pause";
    $("#coverGo").hidden = mode === "pause";
    $("#coverGo").innerHTML = `${playSVG}${btn}`;
    $("#pauseCover").setAttribute("aria-label", mode === "pause" ? "Paused. Resume" : `${btn} ${name}`);
  }
  $("#pauseBtn").innerHTML = p ? playSVG : pauseSVG;
  $("#pauseBtn").setAttribute("aria-label", p ? "Resume" : "Pause");
  $("#pauseBtn").title = p ? "Resume (P)" : "Pause (P)";
  if (p) { if (explained) clearExplain(); toggleMenu("#hintMenu", false); toggleMenu("#newMenu", false); save(); }
}
/* Play view (body.playing): entered when a puzzle is started or resumed, left with Back,
   the browser's or phone's back gesture, Esc, or after a win. Leaving pauses the clock. */
let playing = false, leavingPlay = false;
function setPlaying(on) {
  if (on === playing) return;
  playing = on;
  document.body.classList.toggle("playing", on);
  if (on) {
    window.scrollTo(0, 0);
    if (!embedded) try { history.pushState({ play: 1 }, "", location.href); } catch {}   // so the back gesture leaves the play view
  } else {
    if (S && !S.won && !paused) setPaused(true, "resume");
    if (history.state && history.state.play) try { leavingPlay = true; history.back(); } catch { leavingPlay = false; }
  }
}
function startPlay() { setPaused(false); if (S && !S.won) setPlaying(true); }
// Leaving the play view steps back to the history entry from before it, which still has the address of the
// puzzle open then. Point it at the puzzle open now, so a puzzle started meanwhile (say with Next puzzle on
// the win screen) stays open instead of the old one reopening.
window.addEventListener("popstate", () => {
  if (history.state && history.state.play) return;
  if (!playing && !leavingPlay) return;
  leavingPlay = false;
  if (S && records[S.id]) try { history.replaceState(null, "", location.pathname + location.search + "#" + hashFor(records[S.id])); } catch {}
  if (playing) setPlaying(false);
});
winDlg.addEventListener("close", () => setPlaying(false));
function restart() {
  if (explained) clearExplain();
  const replay = S.won;
  if (replay) { S.won = false; S.elapsed = 0; S.hints = 0; wrap.classList.remove("won"); toast("Replaying — your best time is kept"); }
  undoStack = []; redoStack = []; S.grid = S.giv.slice(); render(); save();
  if (replay) setPaused(true, "start");
}
function shortHint() {
  if (S.won) return;
  const wrong = [...Array(NN).keys()].filter(i => S.grid[i] !== EMPTY && S.grid[i] !== S.sol[i]);
  if (wrong.length) {
    const i = wrong[rand(wrong.length)];
    setCell(i, EMPTY); S.hints++;
    flash(i); toast("That piece was wrong, so I removed it");
    return after();
  }
  let d = stepBasic(S.grid, S.edg);
  if (!d.size) d = stepLine(S.grid, S.edg);
  if (!d.size) d = stepTrial(S.grid, S.edg);
  let opts = [...d.entries()];
  if (!opts.length) opts = [...Array(NN).keys()].filter(i => S.grid[i] === EMPTY).map(i => [i, S.sol[i]]);
  if (!opts.length) return;
  const [i, v] = opts[rand(opts.length)];
  setCell(i, v); S.hints++; flash(i); after();
}
function flash(i) { const el = cellEls[i]; el.classList.remove("hinted"); void el.offsetWidth; el.classList.add("hinted"); }

/* ---------- long hints: find the next step and explain it ----------
   Each deduction carries its reason: {i, v, rule, from: cells it relies on, edges, line}.
   For harder steps we explain by contradiction: "suppose this cell were the other symbol…",
   follow the rules while remembering why each cell got filled, and keep only the steps
   that actually lead to the broken rule. */
const symName = (v, plural) => (v === SUN ? "star" : "crescent") + (plural ? "s" : "");
// Rows are lettered A, B, C… from the top; columns numbered 1, 2, 3… from the left. A cell is "C4".
const rowLetter = r => String.fromCharCode(65 + r);
const lineName = li => li < N ? `row ${rowLetter(li)}` : `column ${li - N + 1}`;
const cellName = i => `${rowLetter((i / N) | 0)}${(i % N) + 1}`;
const cap = s => s[0].toUpperCase() + s.slice(1);
const RULE_TAG = { pair: "No three in a row", gap: "No three in a row", count: "Half stars, half crescents",
                   eq: "= sign", x: "× sign", line: "Whole-row thinking", trial: "What if…" };

function basicReasons(g, edg, onlyLine = -1) {
  const out = [];
  LINES.forEach((L, li) => {
    if (onlyLine >= 0 && li !== onlyLine) return;
    const cs = L.cells;
    for (let k = 0; k < N - 2; k++) {
      const x = cs[k], y = cs[k + 1], z = cs[k + 2], a = g[x], b = g[y], c = g[z];
      if (a !== EMPTY && a === b && c === EMPTY) out.push({ i: z, v: 1 - a, rule: "pair", from: [x, y], line: li });
      if (b !== EMPTY && b === c && a === EMPTY) out.push({ i: x, v: 1 - b, rule: "pair", from: [y, z], line: li });
      if (a !== EMPTY && a === c && b === EMPTY) out.push({ i: y, v: 1 - a, rule: "gap", from: [x, z], line: li });
    }
    for (const v of [0, 1]) {
      const have = cs.filter(i => g[i] === v);
      if (have.length === HALF) cs.forEach(i => { if (g[i] === EMPTY) out.push({ i, v: 1 - v, rule: "count", from: have, line: li }); });
    }
    L.edges.forEach((e, k) => {
      const t = edg[e]; if (!t) return;
      const a = cs[k], b = cs[k + 1], rule = t === EQ ? "eq" : "x";
      if (g[a] !== EMPTY && g[b] === EMPTY) out.push({ i: b, v: t === EQ ? g[a] : 1 - g[a], rule, from: [a], edges: [e], line: li });
      if (g[b] !== EMPTY && g[a] === EMPTY) out.push({ i: a, v: t === EQ ? g[b] : 1 - g[b], rule, from: [b], edges: [e], line: li });
    });
  });
  return out;
}
// Every legal way to finish one row/column, summarised as bitmasks.
function lineInfo(g, edg, li) {
  const { cells: cs, edges: es } = LINES[li];
  let km = 0, kv = 0, eqm = 0, xm = 0;
  for (let k = 0; k < N; k++) { const v = g[cs[k]]; if (v !== EMPTY) { km |= 1 << k; if (v) kv |= 1 << k; } }
  for (let k = 0; k < N - 1; k++) { const t = edg[es[k]]; if (t === EQ) eqm |= 1 << k; else if (t === X) xm |= 1 << k; }
  let and = FULL, or = 0, n = 0;
  for (const p of PATTERNS) {
    if ((p & km) !== kv) continue;
    const df = p ^ (p >> 1);
    if ((df & eqm) || (~df & xm)) continue;
    and &= p; or |= p; n++;
  }
  return { n, and, or, km, cs, es: es.filter(e => edg[e]) };
}
function lineReasons(g, edg) {
  const out = [];
  for (let li = 0; li < LINES.length; li++) {
    const r = lineInfo(g, edg, li);
    if (!r.n) continue;
    const known = r.cs.filter(i => g[i] !== EMPTY);
    r.cs.forEach((i, k) => {
      if ((r.km >> k) & 1) return;
      const v = (r.and >> k) & 1 ? 1 : ((r.or >> k) & 1) ? EMPTY : 0;
      if (v !== EMPTY) out.push({ i, v, rule: "line", from: known, edges: r.es, line: li });
    });
  }
  return out;
}
// The first rule the grid breaks, described so it can be explained.
function findBreak(g, edg, onlyLine = -1) {
  for (let li = 0; li < LINES.length; li++) {
    if (onlyLine >= 0 && li !== onlyLine) continue;
    const cs = LINES[li].cells;
    for (let k = 0; k < N - 2; k++) {
      const a = g[cs[k]];
      if (a !== EMPTY && a === g[cs[k + 1]] && a === g[cs[k + 2]]) return { kind: "three", line: li, v: a, cells: [cs[k], cs[k + 1], cs[k + 2]] };
    }
    for (const v of [0, 1]) {
      const have = cs.filter(i => g[i] === v);
      if (have.length > HALF) return { kind: "many", line: li, v, cells: have };
    }
    const es = LINES[li].edges;
    for (let k = 0; k < N - 1; k++) {
      const t = edg[es[k]], a = cs[k], b = cs[k + 1];
      if (t && g[a] !== EMPTY && g[b] !== EMPTY && (t === EQ) !== (g[a] === g[b])) return { kind: "sign", t, cells: [a, b], edges: [es[k]] };
    }
  }
  return null;
}
function findStuck(g, edg) {
  for (let li = 0; li < LINES.length; li++) {
    const r = lineInfo(g, edg, li);
    if (!r.n) return { kind: "stuck", line: li, cells: r.cs.filter(i => g[i] !== EMPTY), edges: r.es };
  }
  return null;
}
// Suppose `cell` holds `assumed`; follow the rules until something breaks.
// onlyLine >= 0 keeps to simple rules inside that one row/column.
function refute(g0, edg, cell, assumed, onlyLine = -1) {
  const g = g0.slice(); g[cell] = assumed;
  const why = new Map([[cell, { rule: "assume", from: [], order: 0 }]]);
  let order = 1;
  const done = bad => {
    const need = new Set(), stack = [...bad.cells];
    while (stack.length) {
      const c = stack.pop();
      if (need.has(c) || !why.has(c)) continue;
      need.add(c); stack.push(...why.get(c).from);
    }
    if (!need.has(cell)) return null;   // the break doesn't come from the assumption
    const steps = [...need].filter(c => c !== cell).map(c => ({ i: c, v: g[c], ...why.get(c) })).sort((a, b) => a.order - b.order);
    return { cell, assumed, steps, bad, g };
  };
  for (let round = 0; round < NN * 2; round++) {
    const bad = findBreak(g, edg, onlyLine);
    if (bad) return done(bad);
    let ds = basicReasons(g, edg, onlyLine);
    if (!ds.length && onlyLine < 0) {
      const stuck = findStuck(g, edg);
      if (stuck) return done(stuck);
      ds = lineReasons(g, edg);
    }
    if (!ds.length) return null;
    const pick = new Map();
    for (const d of ds) {
      const p = pick.get(d.i);
      if (p && p.v !== d.v) return done({ kind: "both", i: d.i, a: p, b: d, cells: [...p.from, ...d.from] });
      if (!p) pick.set(d.i, d);
    }
    for (const d of pick.values()) { g[d.i] = d.v; why.set(d.i, { ...d, order: order++ }); }
  }
  return null;
}
const chainCost = r => r.steps.length + (r.bad.kind === "stuck" ? 4 : 0);

/* ----- wording ----- */
function directText(d) {
  const L = lineName(d.line), s = symName(d.v), o = symName(1 - d.v);
  switch (d.rule) {
    case "pair":  return `In ${L}, the two cells next to it are both ${o}s. Another ${o} here would make three in a row, which isn't allowed. So this cell must be a <b>${s}</b>.`;
    case "gap":   return `In ${L}, this cell sits between two ${o}s. A ${o} here would make three in a row, which isn't allowed. So this cell must be a <b>${s}</b>.`;
    case "count": return `${cap(L)} already has ${HALF} ${o}s. That's the most it can hold, because each row and column is half stars and half crescents. So every empty cell left in ${L} must be a <b>${s}</b>.`;
    case "eq":    return `This cell is joined to a ${s} by an <b>=</b> sign, and = means both cells hold the same symbol. So this cell must be a <b>${s}</b> too.`;
    case "x":     return `This cell is joined to a ${o} by a <b>×</b> sign, and × means the two cells are opposite. So this cell must be a <b>${s}</b>.`;
  }
}
function stepText(d) {
  const L = lineName(d.line), o = symName(1 - d.v);
  return {
    pair: `two ${o}s next to it in ${L}`,
    gap: `it sits between two ${o}s in ${L}`,
    count: `${L} already has ${HALF} ${o}s`,
    eq: `= sign with ${cellName(d.from[0])}`,
    x: `× sign with ${cellName(d.from[0])}`,
    line: `the only way left to finish ${L}`,
  }[d.rule];
}
// now = true describes the board as it is; otherwise what a guess would lead to.
function breakText(b, g, now = false) {
  if (now) switch (b.kind) {
    case "three": return `${cap(lineName(b.line))} has three ${symName(b.v, true)} in a row.`;
    case "many":  return `${cap(lineName(b.line))} has ${b.cells.length} ${symName(b.v, true)}, but it can only hold ${HALF}.`;
    case "sign":  return `The ${b.t === EQ ? "=" : "×"} sign between ${cellName(b.cells[0])} and ${cellName(b.cells[1])} is broken: those cells must be ${b.t === EQ ? "the same" : "opposite"}.`;
  }
  switch (b.kind) {
    case "three": return `${cap(lineName(b.line))} would have three ${symName(b.v, true)} in a row.`;
    case "many":  return `${cap(lineName(b.line))} would have ${b.cells.length} ${symName(b.v, true)}, but it can only hold ${HALF}.`;
    case "sign":  return `The ${b.t === EQ ? "=" : "×"} sign between ${cellName(b.cells[0])} and ${cellName(b.cells[1])} would be broken.`;
    case "both":  return `${cap(cellName(b.i))} would have to be a star (${stepText(b.a.v === SUN ? b.a : b.b)}) and a crescent (${stepText(b.a.v === MOON ? b.a : b.b)}) at the same time.`;
    case "stuck": return `${cap(lineName(b.line))} could no longer be finished: no mix of ${HALF} stars and ${HALF} crescents fits its cells and signs without three in a row.`;
  }
}
function chainHTML(r, intro) {
  const s = symName(1 - r.assumed), o = symName(r.assumed);
  const steps = r.steps.map(st => `<li>${cap(cellName(st.i))} must be a ${symName(st.v)}: ${stepText(st)}.</li>`).join("");
  return `<p>${intro} Suppose ${cellName(r.cell)} (marked <b>?</b>) were a <b>${o}</b>. Then:</p>` +
    (steps ? `<ol>${steps}</ol>` : "") +
    `<p class="bad">${breakText(r.bad, r.g)}</p><p>That breaks a rule, so the guess was wrong: ${cellName(r.cell)} must be a <b>${s}</b>.</p>`;
}

/* ----- choosing what to explain ----- */
function explainNext() {
  const g = S.grid, edg = S.edg;
  const broken = findBreak(g, edg);
  if (broken) return { kind: "error", title: "Something's broken", tag: "Mistake",
    html: `<p class="bad">${breakText(broken, g, true)}</p><p>Fix the outlined cells first.</p>`,
    bad: broken.cells, edges: broken.edges || [] };
  const wrong = [...Array(NN).keys()].filter(i => g[i] !== EMPTY && S.giv[i] === EMPTY && g[i] !== S.sol[i]);
  if (wrong.length) {
    const i = wrong[0];
    return { kind: "wrong", i, title: "This piece is wrong", tag: "Mistake",
      html: `<p>The ${symName(g[i])} at ${cellName(i)} doesn't break a rule yet, but it can't be part of the solution. Keeping it will lead to a dead end later.</p>`,
      bad: [i] };
  }
  // 1. A step you can see directly.
  const ds = basicReasons(g, edg);
  if (ds.length) {
    const order = ["pair", "gap", "eq", "x", "count"];
    const best = order.map(r => ds.filter(d => d.rule === r)).find(a => a.length);
    const d = best[rand(best.length)];
    return { kind: "place", i: d.i, v: d.v, title: `${cellName(d.i)} must be a ${symName(d.v)}`, tag: RULE_TAG[d.rule],
      html: `<p>${directText(d)}</p>`, from: d.from, edges: d.edges || [] };
  }
  // 2. Look at a whole row or column.
  const lds = lineReasons(g, edg);
  if (lds.length) {
    let best = null, bestD = null;
    for (const d of lds) {
      const r = refute(g, edg, d.i, 1 - d.v, d.line);
      if (r && (!best || chainCost(r) < chainCost(best))) { best = r; bestD = d; }
    }
    if (best) return { kind: "place", i: bestD.i, v: bestD.v, title: `${cellName(bestD.i)} must be a ${symName(bestD.v)}`, tag: RULE_TAG.line,
      html: chainHTML(best, `Look at ${lineName(bestD.line)}.`), chain: best, edges: LINES[bestD.line].edges.filter(e => edg[e]) };
    const d = lds[0];
    return { kind: "place", i: d.i, v: d.v, title: `${cellName(d.i)} must be a ${symName(d.v)}`, tag: RULE_TAG.line,
      html: `<p>Look at ${lineName(d.line)}. Try every way to fill its empty cells with ${HALF} stars and ${HALF} crescents that avoids three in a row and keeps its signs. In all of them, this cell is a <b>${symName(d.v)}</b>.</p>`,
      from: d.from, edges: d.edges };
  }
  // 3. A "what if": try each empty cell and keep the shortest chain to a broken rule.
  let best = null;
  for (let i = 0; i < NN && !(best && best.steps.length <= 2); i++) {
    if (g[i] !== EMPTY) continue;
    const r = refute(g, edg, i, 1 - S.sol[i]);
    if (r && (!best || chainCost(r) < chainCost(best))) best = r;
  }
  if (best) return { kind: "place", i: best.cell, v: 1 - best.assumed, title: `${cellName(best.cell)} must be a ${symName(1 - best.assumed)}`, tag: RULE_TAG.trial,
    html: chainHTML(best, "No simple step is left, so try a “what if”."), chain: best };
  return null;
}

/* ----- showing it ----- */
let explained = null;
function clearExplain() {
  explained = null;
  $("#explain").hidden = true;
  wrap.classList.remove("coords");
  cellEls.forEach(el => {
    el.classList.remove("hl-target", "hl-from", "hl-bad", "hl-chain");
    el.querySelectorAll(".ghost,.stepn").forEach(x => x.remove());
  });
  markEls.forEach(m => m.classList.remove("hl"));
}
function ghost(i, v, label) {
  const el = cellEls[i];
  if (S.grid[i] === EMPTY && v != null) el.insertAdjacentHTML("beforeend", `<span class="ghost s${v}">${v === SUN ? sunSVG : moonSVG}</span>`);
  if (label != null) el.insertAdjacentHTML("beforeend", `<span class="stepn">${label}</span>`);
}
function longHint() {
  if (S.won) return;
  clearExplain();
  const ex = explainNext();
  if (!ex) return shortHint();
  explained = ex;
  wrap.classList.add("coords");
  if (ex.kind !== "error") { S.hints++; save(); }
  (ex.from || []).forEach(i => cellEls[i].classList.add("hl-from"));
  (ex.bad || []).forEach(i => cellEls[i].classList.add("hl-bad"));
  (ex.edges || []).forEach(e => markEls.get(e) && markEls.get(e).classList.add("hl"));
  if (ex.chain) {
    const r = ex.chain;
    cellEls[r.cell].classList.add("hl-target"); ghost(r.cell, r.assumed, "?");
    r.steps.forEach((st, k) => { cellEls[st.i].classList.add("hl-chain"); ghost(st.i, st.v, k + 1); });
    (r.bad.cells || []).forEach(i => cellEls[i].classList.add("hl-bad"));
    if (r.bad.kind === "both") { cellEls[r.bad.i].classList.add("hl-bad"); ghost(r.bad.i, null, "!"); }
    (r.bad.edges || []).forEach(e => markEls.get(e) && markEls.get(e).classList.add("hl"));
  } else if (ex.kind === "place") {
    cellEls[ex.i].classList.add("hl-target"); ghost(ex.i, ex.v);
  }
  const actions = ex.kind === "place" ? `<button class="btn" data-ex="close">Got it</button><button class="btn primary" data-ex="place">Place the ${symName(ex.v)}</button>`
    : ex.kind === "wrong" ? `<button class="btn" data-ex="close">Keep it</button><button class="btn primary" data-ex="remove">Remove it</button>`
    : `<button class="btn primary" data-ex="close">Got it</button>`;
  $("#explain").innerHTML = `<div class="tag">${ex.tag}</div><h3>${ex.title}</h3>${ex.html}<div class="ex-actions">${actions}</div>`;
  $("#explain").hidden = false;
  $("#explain").scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" });
}
$("#explain").onclick = e => {
  const b = e.target.closest("[data-ex]"); if (!b || !explained) return;
  const ex = explained; clearExplain();
  if (b.dataset.ex === "place") { setCell(ex.i, ex.v); flash(ex.i); after(); }
  if (b.dataset.ex === "remove") { setCell(ex.i, EMPTY); flash(ex.i); after(); }
};

/* ----- the Hint button: short or long ----- */
function toggleMenu(sel, show) {
  const m = $(sel);
  m.hidden = show === undefined ? !m.hidden : !show;
}
function toggleHintMenu(show) { if (show !== false) toggleMenu("#newMenu", false); toggleMenu("#hintMenu", show); }
document.addEventListener("click", e => {
  if (!$("#hintMenu").hidden && !e.target.closest("#hintMenu,#hintBtn")) toggleMenu("#hintMenu", false);
  if (!$("#newMenu").hidden && !e.target.closest("#newMenu,#newBtn")) toggleMenu("#newMenu", false);
});
$("#hintMenu").onclick = e => {
  const b = e.target.closest("[data-hint]"); if (!b) return;
  toggleHintMenu(false);
  const k = b.dataset.hint;
  k === "long" ? longHint() : k === "check" ? checkWork() : shortHint();
};

/* ---------- sharing ---------- */
let shareMsg = "";
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch {
    const ta = document.createElement("textarea");
    ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {}
    ta.remove(); return ok;
  }
}
function openShare(rec) {
  const name = labelOf(rec.size, rec.level, rec.num), url = shareURL(rec);
  shareMsg = rec.first != null
    ? `I solved Stars & Crescents ${name} in ${fmt(rec.best)}. Can you beat it?`
    : `Try Stars & Crescents ${name} with me:`;
  $("#shareTitle").textContent = `Share ${name}`;
  $("#shareText").textContent = shareMsg;
  $("#shareInput").value = url;
  $("#shareName").textContent = name;
  $("#shareNameNote").hidden = isDaily(rec.num);
  $("#shareLocal").hidden = embedded || location.protocol !== "file:";
  $("#nativeShare").hidden = embedded || !navigator.share;
  shareDlg.showModal();
}

/* ---------- puzzle list ---------- */
const listFilter = { size: "all", level: "all" };
function renderList() {
  const chip = (kind, k, text) => `<button class="chip${String(listFilter[kind]) === String(k) ? " on" : ""}" data-kind="${kind}" data-k="${k}">${text}</button>`;
  $("#sizeFilter").innerHTML = chip("size", "all", "All sizes") + SIZES.map(n => chip("size", n, sizeName(n))).join("");
  $("#listFilter").innerHTML = chip("level", "all", "All levels") + LEVEL_KEYS.map(k => chip("level", k, LEVELS[k].label)).join("");
  const all = Object.values(records)
    .filter(r => (listFilter.size === "all" || r.size === +listFilter.size) && (listFilter.level === "all" || r.level === listFilter.level))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const solved = all.filter(r => r.first != null).length;
  $("#listSummary").textContent = all.length ? `${all.length} puzzle${all.length > 1 ? "s" : ""} · ${solved} solved` : "";
  if (!all.length) { $("#plist").innerHTML = `<div class="empty">No puzzles here yet.</div>`; return; }
  $("#plist").innerHTML = all.map(r => {
    const date = new Date(r.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const { st, sub } = statusOf(r);
    return `<div class="prow${S && r.id === S.id ? " cur" : ""}" data-id="${r.id}">${st}
      <div class="t"><b>${labelOf(r.size, r.level, r.num)}</b><span>${sub} · ${date}</span></div>
      <button class="icon-btn sm" data-share="${r.id}" title="Share" aria-label="Share ${labelOf(r.size, r.level, r.num)}">${shareIcon}</button></div>`;
  }).join("");
}
function statusOf(r) {
  if (!r) return { st: `<span class="st new"></span>`, sub: "Not started" };
  if (r.first != null) return { st: `<span class="st solved">✓</span>`,
    sub: `Solved in ${fmt(r.first)}` + (r.best < r.first ? ` · best ${fmt(r.best)}` : "") + (r.hints ? ` · ${r.hints} hint${r.hints > 1 ? "s" : ""}` : "") };
  if (r.elapsed > 0 || r.hints > 0) {
    const filled = r.grid ? [...r.grid].filter(c => c !== ".").length : 0;
    const pct = Math.round(filled / (r.size * r.size) * 100);
    return { st: `<span class="st prog" style="--p:${pct}%"></span>`, sub: `In progress · ${pct}% filled · ${fmt(r.elapsed)}` };
  }
  return { st: `<span class="st new"></span>`, sub: "Not started" };
}

/* ---------- daily puzzles and streak ---------- */
// A day counts when one of its daily puzzles was first solved on that same day.
function streakInfo() {
  const days = new Set();
  for (const r of Object.values(records))
    if (isDaily(r.num) && r.solvedAt && DAILY_BASE + dayIndex(new Date(r.solvedAt)) === r.num) days.add(r.num);
  const t = todayNum();
  let cur = 0;
  for (let d = days.has(t) ? t : t - 1; days.has(d); d--) cur++;
  let best = 0, run = 0, prev = null;
  [...days].sort((a, b) => a - b).forEach(d => { run = prev === d - 1 ? run + 1 : 1; prev = d; best = Math.max(best, run); });
  return { cur, best, days };
}
function openDaily() {
  const t = todayNum(), lv = DAILY_LEVELS[new Date().getDay()], info = streakInfo();
  $("#dailyDate").textContent = `${new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })} · ${LEVELS[lv].label} day`;
  $("#streakCur").textContent = info.cur;
  $("#streakBest").textContent = info.best;
  $("#week").innerHTML = [6, 5, 4, 3, 2, 1, 0].map(k => {
    const n = t - k, d = dateOfNum(n);
    return `<i class="${info.days.has(n) ? "done" : ""}${k ? "" : " today"}" title="${shortDate(d)}">${d.toLocaleDateString(undefined, { weekday: "narrow" })}</i>`;
  }).join("");
  $("#dailyList").innerHTML = SIZES.map(n => {
    const r = records[idOf(n, lv, t)], { st, sub } = statusOf(r);
    return `<div class="prow${S && S.id === idOf(n, lv, t) ? " cur" : ""}" data-size="${n}">${st}
      <div class="t"><b>${sizeName(n)} ${LEVELS[lv].label}</b><span>${sub}</span></div></div>`;
  }).join("");
  $("#dailySignIn").hidden = !!session || embedded;
  dailyDlg.showModal();
}
$("#dailyList").onclick = e => {
  const row = e.target.closest(".prow"); if (!row) return;
  const n = +row.dataset.size, lv = DAILY_LEVELS[new Date().getDay()];
  dailyDlg.close();
  busy(n, lv, todayNum(), () => openPuzzle(n, lv, todayNum()));
};

function openList() {
  $("#openSize").value = S.size;
  $("#openLevel").value = S.level;
  $("#openNum").value = "";
  updateNumHint();
  $("#openLink").value = "";
  listFilter.size = listFilter.level = "all";
  renderList(); listDlg.showModal();
}
function openFromForm() {
  const link = $("#openLink").value.trim();
  const size = +$("#openSize").value, level = $("#openLevel").value;
  if (link) { if (!openFromText(link, size)) toast("Couldn't read that — try a link or a name like 8x8 Hard #17"); return; }
  const num = $("#openNum").value || nextNumber(size, level);
  if (!openPuzzle(size, level, num)) toast("Enter a puzzle number of 1 or more");
}
function updateNumHint() { $("#openNum").placeholder = `next: #${nextNumber(+$("#openSize").value, $("#openLevel").value)}`; }

/* ---------- account: email sign-in and sync (Supabase) ----------
   Playing needs no account: saves always live in this browser. Signing in (with a code
   sent by email) also keeps them in the account, one row per puzzle, so they follow the
   player to other devices. The publishable key is meant to be public: what each player
   may read or write is decided by the database's row-level security rules. */
const SB_URL = "https://ksqklssqbrsmkbklvglr.supabase.co";
const SB_KEY = "sb_publishable_sjexWq8ipSMPvxt1xQocQA_5JAxTatc";
const lsDel = k => { try { localStorage.removeItem(k); } catch {} };
let session = null;
try {
  const s = JSON.parse(lsGet(STORE + "-auth"));
  if (s && ["access_token", "refresh_token"].every(k => typeof s[k] === "string" && s[k])) session = {
    access_token: s.access_token, refresh_token: s.refresh_token, expires_at: count(s.expires_at) || 0,
    email: typeof s.email === "string" ? s.email : "", uid: typeof s.uid === "string" ? s.uid : "" };
} catch {}
let dirty = new Set();
try { dirty = new Set((JSON.parse(lsGet(STORE + "-dirty")) || []).filter(id => typeof id === "string" && ID_RE.test(id))); } catch {}
let syncState = "", lastSync = 0, lastPull = 0, syncing = false, syncAgain = false, syncTimer = 0, syncDue = 0;

async function sb(path, { method = "GET", body, auth = true, headers = {}, keepalive = false } = {}) {
  const h = { apikey: SB_KEY, "Content-Type": "application/json", ...headers };
  if (auth) {
    const t = await accessToken();
    if (!t) throw Object.assign(new Error("Signed out"), { status: 401 });
    h.Authorization = "Bearer " + t;
  }
  const r = await fetch(SB_URL + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), keepalive });
  const text = await r.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
  if (!r.ok) throw Object.assign(new Error((data && (data.msg || data.message || data.error_description)) || r.statusText),
                                 { status: r.status, code: data && (data.error_code || data.code) });
  return data;
}
function setSession(s) {
  if (s) session = {
    access_token: s.access_token, refresh_token: s.refresh_token,
    expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600),
    email: (s.user && s.user.email) || (session && session.email) || "",
    uid: (s.user && s.user.id) || (session && session.uid) || "",
  };
  else session = null;
  session ? lsSet(STORE + "-auth", JSON.stringify(session)) : lsDel(STORE + "-auth");
  renderAccount();
}
// A fresh access token, renewed with the refresh token a minute before it runs out.
let refreshing = null;
async function accessToken() {
  if (!session) return null;
  if (session.expires_at * 1000 - Date.now() > 60000) return session.access_token;
  if (!refreshing) refreshing = (async () => {
    try { setSession(await sb("/auth/v1/token?grant_type=refresh_token", { method: "POST", auth: false, body: { refresh_token: session.refresh_token } })); }
    catch (e) { if (e.status === 400 || e.status === 401) signedOutElsewhere(); else throw e; }   // revoked, or just offline
    finally { refreshing = null; }
  })();
  await refreshing;
  return session && session.access_token;
}
function signedOutElsewhere() { setSession(null); toast("You've been signed out. Sign in again to keep syncing"); }

/* Two saves of one puzzle (this device's and the account's): keep the latest progress,
   the earliest first solve, the best time and the first time it was opened. */
function mergeRec(a, b) {
  if (!a) return b;
  if (!b) return a;
  const m = { ...((a.updatedAt || 0) >= (b.updatedAt || 0) ? a : b) };
  const first = [a, b].filter(r => r.first != null).sort((x, y) => (x.solvedAt || 0) - (y.solvedAt || 0))[0];
  if (first) { m.first = first.first; m.solvedAt = first.solvedAt; }
  const bests = [a.best, b.best].filter(v => v != null);
  m.best = bests.length ? Math.min(...bests) : null;
  m.openedAt = Math.min(a.openedAt || Infinity, b.openedAt || Infinity);
  if (!isFinite(m.openedAt)) m.openedAt = Date.now();
  return m;
}
const sameRec = (a, b) => !!a && !!b && ["code", "grid", "elapsed", "won", "hints", "best", "first", "solvedAt", "updatedAt"].every(k => a[k] === b[k]);

function saveDirty() { lsSet(STORE + "-dirty", JSON.stringify([...dirty])); }
function markDirty(id, delay) {
  if (!session || embedded) return;
  dirty.add(id); saveDirty(); queueSync(delay);
}
// Send within `delay` ms. A send already due sooner stays (saves every few seconds must not keep pushing it back).
function queueSync(delay = 10000) {
  const due = Date.now() + delay;
  if (syncTimer && syncDue <= due) return;
  clearTimeout(syncTimer); syncDue = due;
  syncTimer = setTimeout(() => { syncTimer = 0; syncNow(); }, delay);
}
// The open puzzle changed in the account (played on another device): show that.
function refreshCurrent() {
  const r = records[S.id];
  if (!r) return;
  Object.assign(S, { grid: r.grid ? strToGrid(r.grid) : S.giv.slice(), elapsed: r.elapsed, won: r.won, hints: r.hints });
  undoStack = []; redoStack = [];
  wrap.classList.toggle("won", S.won);
  render({ now: true, pop: false });
}
async function pullAll() {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const page = await sb(`/rest/v1/puzzle_records?select=puzzle_id,data&order=puzzle_id&limit=1000&offset=${from}`);
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
async function syncNow({ pull = false, keepalive = false } = {}) {
  if (!session || embedded) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true; clearTimeout(syncTimer); syncTimer = 0; setSyncState("syncing");
  try {
    if (pull || Date.now() - lastPull > 60000) {
      const remote = await pullAll(), seen = new Set();
      let current = false;
      for (const { puzzle_id: id, data } of remote) {
        if (!data || typeof data !== "object") continue;
        seen.add(id);
        const theirs = cleanRec(id, data);
        if (!theirs) continue;                       // malformed row: ignore it
        if (unplayed(theirs) && !records[id]) continue;   // opened but never played: not worth keeping
        const merged = mergeRec(records[id], theirs);
        if (!sameRec(merged, data)) dirty.add(id);
        if (!sameRec(merged, records[id])) { records[id] = merged; if (S && id === S.id) current = true; }
      }
      for (const id of Object.keys(records)) if (!seen.has(id)) dirty.add(id);
      lastPull = Date.now();
      persist(); saveDirty();
      if (current) refreshCurrent(); else if (S) updateStats();
    }
    for (const id of [...dirty]) if (records[id] && unplayed(records[id])) dirty.delete(id);   // nothing worth sending yet
    const ids = [...dirty].filter(id => records[id]);
    if (ids.length) {
      const sent = new Map(ids.map(id => [id, records[id].updatedAt]));
      const rows = ids.map(id => ({ user_id: session.uid, puzzle_id: id, data: records[id],
                                    updated_at: new Date(records[id].updatedAt || Date.now()).toISOString() }));
      for (let k = 0; k < rows.length; k += 200)
        await sb("/rest/v1/puzzle_records?on_conflict=user_id,puzzle_id", { method: "POST", body: rows.slice(k, k + 200), keepalive,
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" } });
      // Drop only what didn't change while it was being sent.
      for (const [id, at] of sent) if (records[id] && records[id].updatedAt === at) dirty.delete(id);
      for (const id of [...dirty]) if (!records[id]) dirty.delete(id);
      saveDirty();
    }
    lastSync = Date.now(); setSyncState("ok");
  } catch (e) {
    setSyncState(!session ? "" : e.status ? "error" : "offline");
    if (session) queueSync(60000);   // try again in a minute
  } finally {
    syncing = false;
    if (syncAgain) { syncAgain = false; queueSync(500); }
  }
}
function setSyncState(st) { syncState = st; renderAccount(); }
const ago = t => { const s = Math.round((Date.now() - t) / 1000); return s < 45 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); };

const personSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/></svg>`;
function renderAccount() {
  const inside = !!session;
  const avatar = document.createElement("span");
  if (inside) { avatar.className = "avatar"; avatar.textContent = (session.email || "?")[0]; }
  $("#setBtn").replaceChildren();
  if (inside) $("#setBtn").append(avatar); else $("#setBtn").innerHTML = personSVG;
  $("#setBtn").title = inside ? `Signed in as ${session.email} · settings` : "Sign in & settings";
  $("#acctEmbed").hidden = !embedded;
  $("#acctOut").hidden = inside || embedded;
  $("#acctIn").hidden = !inside || embedded;
  $("#acctPrivacy").hidden = embedded;
  if (!inside) return;
  $("#acctAvatar").textContent = (session.email || "?")[0];
  $("#acctEmail").textContent = session.email;
  $("#syncNote").textContent =
      syncState === "syncing" ? "Saving to your account…"
    : syncState === "offline" ? "Offline: will save when you're back online"
    : syncState === "error" ? "Couldn't save just now, will try again"
    : dirty.size ? "Saving soon…"
    : lastSync ? `Saved · ${ago(lastSync)}` : "Signed in";
}

// Sign-in: email → 6-digit code → session.
let pendingEmail = "", resendAt = 0, resendT = 0;
const acctMsg = (t, bad) => { $("#acctMsg").textContent = t; $("#acctMsg").classList.toggle("err", !!bad); };
function showCodeStep(on) {
  $("#emailForm").hidden = on; $("#codeForm").hidden = !on; $("#codeLinks").hidden = !on;
  if (on) setTimeout(() => $("#codeIn").focus(), 50); else $("#emailIn").focus();
}
function tickResend() {
  clearTimeout(resendT);
  const left = Math.ceil((resendAt - Date.now()) / 1000);
  $("#resendBtn").disabled = left > 0;
  $("#resendBtn").textContent = left > 0 ? `Send a new code (${left}s)` : "Send a new code";
  if (left > 0) resendT = setTimeout(tickResend, 1000);
}
const authError = e =>
    e.status === 429 ? "Too many tries. Wait a minute and try again."
  : !e.status ? "Couldn't reach the server. Check your connection."
  : e.code === "otp_expired" || /expired|invalid/i.test(e.message) ? "That code didn't work. Check it, or send a new one."
  : e.message || "Something went wrong. Try again.";
async function sendCode(email) {
  $("#sendBtn").disabled = true; acctMsg("Sending…");
  try {
    await sb("/auth/v1/otp", { method: "POST", auth: false, body: { email, create_user: true } });
    pendingEmail = email; resendAt = Date.now() + 60000; tickResend();
    $("#codeIn").value = "";
    acctMsg(`We sent a code to ${email}. It can take a minute; check your spam folder too.`);
    showCodeStep(true);
  } catch (e) { acctMsg(authError(e), true); }
  finally { $("#sendBtn").disabled = false; }
}
$("#emailForm").onsubmit = e => {
  e.preventDefault();
  const email = $("#emailIn").value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return acctMsg("Enter a full email address, like you@example.com", true);
  sendCode(email);
};
$("#codeForm").onsubmit = async e => {
  e.preventDefault();
  const code = $("#codeIn").value.replace(/\D/g, "");
  if (code.length < 6) return acctMsg("Enter the code from the email", true);
  $("#verifyBtn").disabled = true; acctMsg("Signing in…");
  try {
    const s = await sb("/auth/v1/verify", { method: "POST", auth: false, body: { type: "email", email: pendingEmail, token: code } });
    setSession(s);
    acctMsg(""); showCodeStep(false); $("#emailIn").value = "";
    toast("Signed in · your puzzles are saved to your account");
    if (splashDlg.open) splashDlg.close();
    for (const id of Object.keys(records)) dirty.add(id);
    saveDirty(); syncNow({ pull: true });
  } catch (err) { acctMsg(authError(err), true); }
  finally { $("#verifyBtn").disabled = false; }
};
// Google: leave for Google's sign-in page; Supabase sends the player back here signed in.
$("#googleBtn").onclick = () => {
  // Google refuses to sign in inside apps' built-in browsers (Instagram, Facebook, …).
  if (/FBAN|FBAV|Instagram|Line\/|Messenger|Snapchat|; wv\)/.test(navigator.userAgent))
    return acctMsg("Google sign-in doesn't work inside this app's browser. Open the game in Safari or Chrome, or use your email below.", true);
  if (S) save();
  const back = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : PUBLIC_URL;
  pkcePair().then(({ verifier, challenge }) => {
    lsSet(PKCE_KEY, JSON.stringify({ v: verifier, t: Date.now() }));
    location.href = `${SB_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(back)}` +
                    `&code_challenge=${challenge}&code_challenge_method=s256`;
  }).catch(() => acctMsg("Couldn't start Google sign-in in this browser. Use your email below.", true));
};
$("#codeIn").oninput = e => { const v = e.target.value.replace(/\D/g, ""); if (v !== e.target.value) e.target.value = v; };
$("#resendBtn").onclick = () => pendingEmail && sendCode(pendingEmail);
$("#changeEmail").onclick = () => { acctMsg(""); showCodeStep(false); };

// Signing out removes this device's copy (it is in the account), after saving what's left.
async function signOut(force) {
  $("#signOutBtn").disabled = true; $("#outMsg").textContent = force ? "" : "Saving your progress…";
  try {
    if (!force) {
      if (S) save();
      while (syncing) await new Promise(r => setTimeout(r, 200));
      await syncNow({ pull: true });
      if (dirty.size) { $("#outMsg").textContent = "Couldn't reach your account, so recent progress isn't saved there yet. Try again when you're online."; $("#outForce").hidden = false; return; }
    }
    sb("/auth/v1/logout?scope=local", { method: "POST" }).catch(() => {});
    setSession(null);
    dirty.clear(); saveDirty(); lastSync = lastPull = 0;
    records = {}; persist();
    $("#outMsg").textContent = ""; $("#outForce").hidden = true;
    setDlg.close();
    openPuzzle(6, "easy", nextNumber(6, "easy"));
    toast("Signed out. Your puzzles are safe in your account");
    openSplash();
  } finally { $("#signOutBtn").disabled = false; }
}
$("#signOutBtn").onclick = () => signOut(false);
$("#forceOut").onclick = () => signOut(true);
$("#dailySignInBtn").onclick = () => { dailyDlg.close(); setDlg.showModal(); };

// Keep in step: save when the page is hidden, catch up when it comes back.
document.addEventListener("visibilitychange", () => {
  if (!session) return;
  if (document.hidden) { if (S) save(); if (dirty.size) syncNow({ keepalive: true }); }
  else syncNow();
});
window.addEventListener("online", () => session && syncNow());
// A sign-in link (if the email has a link instead of a code) comes back with the session in the address.
/* Google sign-in uses PKCE: before leaving for Google the game keeps a one-time secret
   (the verifier) in this browser and sends only its hash. Google's return carries a code
   that Supabase swaps for a session only together with that secret, so a link made by
   someone else can't sign this browser in to their account, and no tokens appear in the address. */
const PKCE_KEY = STORE + "-pkce";
const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function pkcePair() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  return { verifier, challenge };
}
// Reads a sign-in return from the address and cleans the address. Returns a promise of true once signed in, or null.
function sessionFromLink() {
  const q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1));
  const err = q.get("error") || h.get("error"), code = q.get("code");
  const stray = h.has("access_token") || h.has("refresh_token");   // tokens in the address are never accepted
  if (!err && !code && !stray) return null;
  ["code", "error", "error_code", "error_description", "state"].forEach(k => q.delete(k));
  const rest = q.toString();
  history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + (err || stray ? "" : location.hash));
  let pending = null; try { pending = JSON.parse(lsGet(PKCE_KEY)); } catch {}
  lsDel(PKCE_KEY);
  if (err) {
    setTimeout(() => toast(err === "access_denied" ? "Sign-in was cancelled" : "Couldn't sign in. Try again or use your email"), 300);
    return null;
  }
  if (!code || !/^[\w-]{8,128}$/.test(code) || !pending || typeof pending.v !== "string" || Date.now() - pending.t > 15 * 60e3) return null;
  return sb("/auth/v1/token?grant_type=pkce", { method: "POST", auth: false, body: { auth_code: code, code_verifier: pending.v } })
    .then(d => {
      setSession(d);
      toast("Signed in · your puzzles are saved to your account");
      return true;
    })
    .catch(() => { toast("Couldn't sign in. Try again or use your email"); return null; });
}

/* ---------- welcome screen: sign in, or continue as guest ----------
   Shown when the game opens signed out (not on reloads in the same tab, not inside
   embedded viewers where sign-in can't work). It borrows the sign-in form from Settings. */
function openSplash() {
  if (session || embedded) return;
  document.querySelectorAll("dialog[open]").forEach(d => d.close());
  $("#splashAcct").append($("#acctOut"));
  $("#acctOut").hidden = false;
  acctMsg(""); showCodeStep(false);
  splashDlg.showModal();
}
splashDlg.addEventListener("close", () => {
  $("#acct").prepend($("#acctOut"));
  renderAccount();
  try { sessionStorage.setItem(STORE + "-welcomed", "1"); } catch {}
  if (!lsGet(STORE + "-seen")) { lsSet(STORE + "-seen", "1"); helpDlg.showModal(); }   // first visit: then the rules
});
$("#guestBtn").onclick = () => splashDlg.close();
$("#splashIcons").innerHTML = `<span style="color:var(--sun)">${sunSVG}</span><span style="color:var(--moon)">${moonSVG}</span>`;

/* ---------- wiring ---------- */
document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => document.getElementById(b.dataset.close).close());
const shareIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.3 10.8 7.4-4.4M8.3 13.2l7.4 4.4"/></svg>`;
document.querySelectorAll("[data-share-icon]").forEach(e => e.insertAdjacentHTML("afterbegin", shareIcon));
$("#undoBtn").onclick = undo;
$("#redoBtn").onclick = redo;
$("#pauseBtn").onclick = () => paused ? startPlay() : setPaused(true);
$("#pauseCover").onclick = startPlay;
$("#backBtn").onclick = () => setPlaying(false);
$("#coverIcon").innerHTML = playSVG;
$("#dailyBtn").onclick = openDaily;
$("#clearBtn").onclick = restart;
$("#hintBtn").onclick = () => { if (!S.won && !paused) toggleHintMenu(); };
$("#shareBtn").onclick = () => openShare(records[S.id]);
$("#newBtn").onclick = () => {
  $("#newNextSub").textContent = labelOf(S.size, S.level, nextNumber(S.size, S.level));
  $("#newRandSub").textContent = `Any ${kindOf(S.size, S.level)} puzzle you haven't played`;
  toggleHintMenu(false); toggleMenu("#newMenu");
};
$("#newMenu").onclick = e => {
  const b = e.target.closest("[data-new]"); if (!b) return;
  toggleMenu("#newMenu", false);
  b.dataset.new === "random" ? randomGame() : newGame();
};
$("#winNext").onclick = () => newGame();
$("#winRandom").onclick = () => randomGame();
$("#winBack").onclick = () => winDlg.close();
$("#winShare").onclick = () => { winDlg.close(); openShare(records[S.id]); };
$("#helpBtn").onclick = () => helpDlg.showModal();
$("#listBtn").onclick = openList;
$("#pnum").onclick = openList;
$("#openGo").onclick = openFromForm;
["#openNum", "#openLink"].forEach(s => $(s).addEventListener("keydown", e => { if (e.key === "Enter") openFromForm(); }));
["#listFilter", "#sizeFilter"].forEach(s => $(s).onclick = e => {
  const b = e.target.closest(".chip");
  if (b) { listFilter[b.dataset.kind] = b.dataset.k; renderList(); }
});
$("#plist").onclick = e => {
  const sh = e.target.closest("[data-share]");
  if (sh) { const r = records[sh.dataset.share]; listDlg.close(); return openShare(r); }
  const row = e.target.closest(".prow");
  if (row) { const r = records[row.dataset.id]; openPuzzle(r.size, r.level, r.num); }
};
$("#openLevel").innerHTML = LEVEL_KEYS.map(k => `<option value="${k}">${LEVELS[k].label}</option>`).join("");
$("#openSize").innerHTML = SIZES.map(n => `<option value="${n}">${sizeName(n)}</option>`).join("");
$("#openSize").onchange = $("#openLevel").onchange = updateNumHint;
$("#copyBtn").onclick = async () => {
  const ok = await copyText(`${shareMsg}\n${$("#shareInput").value}`);
  toast(ok ? "Copied — paste it to your friends" : "Couldn't copy, select the link and copy it");
};
$("#nativeShare").onclick = () => navigator.share({ title: "Stars & Crescents", text: shareMsg, url: $("#shareInput").value }).catch(() => {});
$("#shareInput").onfocus = e => e.target.select();
$("#diff").innerHTML = LEVEL_KEYS.map(k => `<button data-d="${k}" title="${LEVELS[k].blurb}">${LEVELS[k].label}</button>`).join("");
document.querySelectorAll("#diff button").forEach(b => b.onclick = () => switchTo(S.size, b.dataset.d));
$("#sizes").innerHTML = SIZES.map(n => `<button data-n="${n}">${sizeName(n)}</button>`).join("");
document.querySelectorAll("#sizes button").forEach(b => b.onclick = () => switchTo(+b.dataset.n, S.level));
const applyTheme = t => {
  document.documentElement.dataset.theme = t; lsSet(STORE + "-theme", t);
  document.querySelectorAll("#themeSeg button").forEach(b => b.classList.toggle("on", b.dataset.t === t));
};
$("#themeSeg").onclick = e => { const b = e.target.closest("[data-t]"); if (b) applyTheme(b.dataset.t); };
const applyAutoErr = on => {
  autoErr = on; lsSet(STORE + "-autoErr", on ? "1" : "0");
  $("#autoErr").checked = on; $("#checkOpt").hidden = on;
  if (S) render({ now: true });
};
$("#autoErr").onchange = e => applyAutoErr(e.target.checked);
applyAutoErr(autoErr);
$("#setBtn").onclick = () => { renderAccount(); setDlg.showModal(); };
applyTheme(lsGet(STORE + "-theme") || lsGet("solluna-v1-theme") || document.documentElement.dataset.theme ||
           (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
document.addEventListener("keydown", e => {
  if (document.querySelector("dialog[open]")) return;
  const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey;
  if (mod && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); }
  else if (mod && k === "z") { e.preventDefault(); undo(); }
  else if (!mod && !e.altKey && k === "p" && !e.target.closest("input,select,textarea")) paused ? startPlay() : setPaused(true);
  else if (k === "escape" && playing) setPlaying(false);
});
window.addEventListener("hashchange", () => {
  if (S && location.hash.slice(1) !== hashFor(records[S.id])) openFromText(location.hash, S.size);
});
setInterval(() => {
  if (!S || S.won || paused || document.hidden || document.querySelector("dialog[open]")) return;
  S.elapsed++; updateTimer();
  if (S.elapsed % 5 === 0) save(30000);   // the clock alone: send to the account at most every 30 s
}, 1000);

/* ---------- start ---------- */
const fromLink = !embedded && sessionFromLink();
if (!(location.hash.length > 1 && openFromText(location.hash))) {
  const curId = lsGet(STORE + "-current") || "";
  const cur = records[curId] || records["6-" + curId];   // older saves had no size in the id
  if (cur) openPuzzle(cur.size, cur.level, cur.num);
  else openPuzzle(6, "easy", nextNumber(6, "easy"));
}
renderAccount();
let welcomed = false; try { welcomed = !!sessionStorage.getItem(STORE + "-welcomed"); } catch {}
if (!session && !embedded && !welcomed) openSplash();
else if (!lsGet(STORE + "-seen")) { lsSet(STORE + "-seen", "1"); helpDlg.showModal(); }
if (session && !embedded && !fromLink) syncNow({ pull: true });
// Back from Google: once signed in, this browser's puzzles join the account.
if (fromLink) fromLink.then(ok => {
  if (!ok) return;
  if (splashDlg.open) splashDlg.close();
  for (const id of Object.keys(records)) dirty.add(id);
  saveDirty(); renderAccount(); syncNow({ pull: true });
});
setInterval(() => { if (!$("#acctIn").hidden && setDlg.open) renderAccount(); }, 15000);   // keep "saved … ago" current
window.__solluna = { mergeRec, grade, stepBasic, stepLine, stepTrial, propagate, get state() { return S; }, get records() { return records; }, solve, generate, puzzleFor, encode, decode, errors, LEVELS, useSize, genSolution };
})();
