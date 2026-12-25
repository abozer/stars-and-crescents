/* Stars & Crescents: the puzzle engine (grid geometry, solver, generator, puzzle codes).
   Plain script with no page access: the game page and the puzzle-making worker both load it.
   © 2026 abozer. All rights reserved. No permission is given to copy, modify or redistribute this code. */
"use strict";
let N, NN, HALF, EDGES, LINES, PATTERNS, FULL;   // set by useSize()
const SUN = 0, MOON = 1, EMPTY = -1;
const EQ = 1, X = 2;
let rng = Math.random;   // swapped for a seeded generator while building numbered puzzles
const rand = n => Math.floor(rng() * n);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- geometry ----------
   Everything below works for any even grid size. useSize(n) switches the shared
   tables (cells, signs, rows/columns, legal row patterns) to an n×n grid. */
const SIZES = [6, 8, 10];
const GEO = {};
function useSize(n) {
  if (N === n) return;
  if (!GEO[n]) {
    const edges = [], lines = [], pats = [], full = (1 << n) - 1;
    for (let r = 0; r < n; r++) for (let c = 0; c < n - 1; c++) edges.push({ a: r * n + c, b: r * n + c + 1, dir: "h", r, c });
    for (let r = 0; r < n - 1; r++) for (let c = 0; c < n; c++) edges.push({ a: r * n + c, b: (r + 1) * n + c, dir: "v", r, c });
    const hIdx = (r, c) => r * (n - 1) + c, vIdx = (r, c) => n * (n - 1) + r * n + c;
    for (let r = 0; r < n; r++) lines.push({ cells: [...Array(n)].map((_, c) => r * n + c), edges: [...Array(n - 1)].map((_, k) => hIdx(r, k)) });
    for (let c = 0; c < n; c++) lines.push({ cells: [...Array(n)].map((_, r) => r * n + c), edges: [...Array(n - 1)].map((_, k) => vIdx(k, c)) });
    // A legal row/column: half ones, and never three equal in a row. Bit k = cell k (1 = moon).
    for (let m = 0; m <= full; m++) {
      let ones = 0; for (let k = 0; k < n; k++) ones += (m >> k) & 1;
      const z = ~m & full;
      if (ones === n / 2 && !(m & (m >> 1) & (m >> 2)) && !(z & (z >> 1) & (z >> 2))) pats.push(m);
    }
    GEO[n] = { edges, lines, pats, full };
  }
  ({ edges: EDGES, lines: LINES, pats: PATTERNS, full: FULL } = GEO[n]);
  N = n; NN = n * n; HALF = n / 2;
}
useSize(6);

// Cells and signs that break a rule (three alike in a line, too many of one kind, a wrong sign).
function errors(g, edg) {
  const cells = new Set(), edges = new Set();
  for (const { cells: cs } of LINES) {
    for (let k = 0; k < N - 2; k++) {
      const a = g[cs[k]];
      if (a !== EMPTY && a === g[cs[k + 1]] && a === g[cs[k + 2]]) [cs[k], cs[k + 1], cs[k + 2]].forEach(i => cells.add(i));
    }
    for (const v of [0, 1]) {
      const on = cs.filter(i => g[i] === v);
      if (on.length > HALF) on.forEach(i => cells.add(i));
    }
  }
  edg.forEach((t, e) => {
    if (!t) return;
    const { a, b } = EDGES[e];
    if (g[a] === EMPTY || g[b] === EMPTY) return;
    if ((t === EQ) !== (g[a] === g[b])) { cells.add(a); cells.add(b); edges.add(e); }
  });
  return { cells, edges };
}

/* ---------- solver ----------
   Techniques are ranked in tiers. A level says which tiers a puzzle may need.
   Tier 1 (basic): no-three, line counts, = / × propagation.
   Tier 2 (line):  whole-row/column reasoning over every legal arrangement.
   Tier 3 (what-if): assume a value in one cell, follow tiers 1–2; if that breaks
                     a rule, the cell must hold the other value. */
const TIER_BASIC = 1, TIER_LINE = 2, TIER_TRIAL = 3;
function stepBasic(g, edg) {
  const d = new Map();
  const put = (i, v) => {
    if (g[i] !== EMPTY) return;
    if (d.has(i) && d.get(i) !== v) d.conflict = true;
    d.set(i, v);
  };
  for (const { cells: cs } of LINES) {
    for (let k = 0; k < N - 2; k++) {
      const a = g[cs[k]], b = g[cs[k + 1]], c = g[cs[k + 2]];
      if (a !== EMPTY && a === b) put(cs[k + 2], 1 - a);
      if (b !== EMPTY && b === c) put(cs[k], 1 - b);
      if (a !== EMPTY && a === c) put(cs[k + 1], 1 - a);
    }
    let n0 = 0, n1 = 0;
    for (const i of cs) { if (g[i] === 0) n0++; else if (g[i] === 1) n1++; }
    if (n0 === HALF) cs.forEach(i => put(i, 1));
    if (n1 === HALF) cs.forEach(i => put(i, 0));
  }
  for (let e = 0; e < EDGES.length; e++) {
    const t = edg[e]; if (!t) continue;
    const { a, b } = EDGES[e];
    if (g[a] !== EMPTY) put(b, t === EQ ? g[a] : 1 - g[a]);
    if (g[b] !== EMPTY) put(a, t === EQ ? g[b] : 1 - g[b]);
  }
  return d;
}
// Whole-line reasoning: what must hold in every legal arrangement of a row/column
// that fits its filled cells and its = / × signs. Uses bitmasks, so it's fast on big grids.
// (Every rule lives inside a row or column, so this also covers all tier-1 rules.)
function stepLine(g, edg) {
  const d = new Map();
  for (const { cells: cs, edges: es } of LINES) {
    let km = 0, kv = 0, eqm = 0, xm = 0;
    for (let k = 0; k < N; k++) { const v = g[cs[k]]; if (v !== EMPTY) { km |= 1 << k; if (v) kv |= 1 << k; } }
    for (let k = 0; k < N - 1; k++) { const t = edg[es[k]]; if (t === EQ) eqm |= 1 << k; else if (t === X) xm |= 1 << k; }
    let and = FULL, or = 0, n = 0;
    for (const p of PATTERNS) {
      if ((p & km) !== kv) continue;
      const df = p ^ (p >> 1);                 // bit k set when cells k and k+1 differ
      if ((df & eqm) || (~df & xm)) continue;
      and &= p; or |= p; n++;
    }
    if (!n) { d.conflict = true; return d; }
    for (let k = 0; k < N; k++) {
      if ((km >> k) & 1) continue;
      const v = (and >> k) & 1 ? 1 : ((or >> k) & 1) ? EMPTY : 0;
      if (v === EMPTY) continue;
      const i = cs[k];
      if (d.has(i) && d.get(i) !== v) { d.conflict = true; return d; }
      d.set(i, v);
    }
  }
  return d;
}
// Apply deductions up to the given tier until stuck. Mutates g.
// Returns false if the grid breaks a rule along the way.
function propagate(g, edg, tier) {
  if (tier >= TIER_LINE) {
    for (;;) {
      const d = stepLine(g, edg);
      if (d.conflict) return false;
      if (!d.size) return true;
      for (const [i, v] of d) g[i] = v;
    }
  }
  for (;;) {
    const d = stepBasic(g, edg);
    if (d.conflict) return false;
    if (!d.size) break;
    for (const [i, v] of d) g[i] = v;
  }
  return errors(g, edg).cells.size === 0;
}
// Tier 3: find a cell where one value leads to a contradiction.
function stepTrial(g, edg) {
  const d = new Map();
  for (let i = 0; i < NN; i++) {
    if (g[i] !== EMPTY) continue;
    for (const v of [0, 1]) {
      const t = g.slice(); t[i] = v;
      if (!propagate(t, edg, TIER_LINE)) { d.set(i, 1 - v); break; }
    }
    if (d.size) break; // one at a time, like a person would
  }
  return d;
}
function solve(giv, edg, tier) {
  const g = giv.slice();
  for (;;) {
    if (!propagate(g, edg, Math.min(tier, TIER_LINE))) return null;
    if (!g.includes(EMPTY)) return g;
    if (tier < TIER_TRIAL) return null;
    const d = stepTrial(g, edg);
    if (!d.size) return null;
    for (const [i, v] of d) g[i] = v;
  }
}

// How hard a puzzle feels: solve it like a person (simple steps whenever possible) and count
// how often a harder technique is needed. One harder step is used at a time, then back to simple ones.
// rounds: waves of simple steps (each wave places everything that is simple to see at that moment).
function grade(giv, edg) {
  const g = giv.slice();
  let rounds = 0, lineUses = 0, trialUses = 0;
  for (;;) {
    let d = stepBasic(g, edg);
    if (d.conflict) return null;
    if (d.size) { for (const [i, v] of d) g[i] = v; rounds++; continue; }
    if (!g.includes(EMPTY)) return { rounds, lineUses, trialUses };
    d = stepLine(g, edg);
    if (d.conflict) return null;
    if (d.size) { const [i, v] = d.entries().next().value; g[i] = v; lineUses++; continue; }
    d = stepTrial(g, edg);
    if (!d.size) return null;
    for (const [i, v] of d) g[i] = v;
    trialUses++;
  }
}

/* ---------- generator ---------- */
function genSolution() {
  for (;;) {
    const g = new Array(NN).fill(EMPTY);
    let nodes = 0;
    const ok = (i, v) => {
      const r = (i / N) | 0, c = i % N;
      if (c >= 2 && g[i - 1] === v && g[i - 2] === v) return false;
      if (r >= 2 && g[i - N] === v && g[i - 2 * N] === v) return false;
      let rc = 0, cc = 0;
      for (let k = 0; k < c; k++) if (g[r * N + k] === v) rc++;
      for (let k = 0; k < r; k++) if (g[k * N + c] === v) cc++;
      return rc < HALF && cc < HALF;
    };
    const bt = i => {
      if (i === NN) return true;
      if (++nodes > 200000) return false;     // unlucky search: start over
      for (const v of shuffle([0, 1])) if (ok(i, v)) { g[i] = v; if (bt(i + 1)) return true; }
      g[i] = EMPTY; return false;
    };
    if (bt(0)) return g;
  }
}

/* Difficulty levels.
   tier:        the hardest technique the puzzle may need (see solver tiers above)
   needs:       the puzzle must NOT be solvable without that tier
   extraGivens / extraSigns: clues added back after trimming to the minimum,
                as a fraction of the cell count, so they scale with grid size.
   band:        keeps levels from overlapping. When solved the human way (see grade()), the
                puzzle's `by` count must lie within [min, max] for its grid size:
                rounds = waves of simple steps, lineUses = whole-row steps, trialUses = "what if" steps.
                Bands were set from measured spreads, roughly at the neighbouring levels' middles.
   The key is part of each numbered puzzle's seed, so keys must never be renamed. */
const band = (by, min, max) => ({ by, min, max });
const LEVELS = {
  beginner: { label: "Beginner", tier: TIER_BASIC, needs: false, extraGivens: 0.17, extraSigns: 0.08,
              band: band("rounds", { 6: 0, 8: 0, 10: 0 }, { 6: 8, 8: 11, 10: 15 }),
              blurb: "Lots of clues, simple steps" },
  easy:     { label: "Easy",     tier: TIER_BASIC, needs: false, extraGivens: 0.08, extraSigns: 0.03,
              band: band("rounds", { 6: 6, 8: 8, 10: 12 }, { 6: 12, 8: 18, 10: 25 }),
              blurb: "Simple steps, a few extra clues" },
  medium:   { label: "Medium",   tier: TIER_BASIC, needs: false, extraGivens: 0, extraSigns: 0,
              band: band("rounds", { 6: 10, 8: 15, 10: 21 }, { 6: 99, 8: 99, 10: 99 }),
              blurb: "Simple steps, bare minimum of clues" },
  hard:     { label: "Hard",     tier: TIER_LINE,  needs: true,  extraGivens: 0, extraSigns: 0,
              band: band("lineUses", { 6: 2, 8: 4, 10: 9 }, { 6: 6, 8: 10, 10: 16 }),
              blurb: "Think about whole rows and columns" },
  veryhard: { label: "Very Hard", tier: TIER_LINE, needs: true,  extraGivens: 0, extraSigns: 0,
              band: band("lineUses", { 6: 8, 8: 12, 10: 18 }, { 6: 99, 8: 99, 10: 99 }),
              blurb: "Whole-row thinking again and again" },
  expert:   { label: "Expert",   tier: TIER_TRIAL, needs: true,  extraGivens: 0, extraSigns: 0,
              band: band("trialUses", { 6: 1, 8: 1, 10: 3 }, { 6: 2, 8: 4, 10: 9 }),
              blurb: "Needs “what if” reasoning" },
  ultra:    { label: "Ultra",    tier: TIER_TRIAL, needs: true,  extraGivens: 0, extraSigns: 0,
              band: band("trialUses", { 6: 3, 8: 6, 10: 11 }, { 6: 99, 8: 99, 10: 99 }),
              blurb: "Several “what if” steps" },
};
const LEVEL_KEYS = Object.keys(LEVELS);

function generate(diff) {
  const L = LEVELS[diff] || LEVELS.easy;
  // Ultra rarely fails its band by much, and its tries are the costliest: fewer of them.
  const maxAttempts = diff === "ultra" && N > 6 ? 30 : 80;   // big Ultra tries are costly
  let fallback = null, best = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const sol = genSolution();
    const giv = sol.slice();
    const edg = EDGES.map(e => sol[e.a] === sol[e.b] ? EQ : X);
    const clues = shuffle([...Array(NN).keys()].map(i => ["c", i]).concat([...Array(EDGES.length).keys()].map(i => ["e", i])));
    const removed = [];
    for (const [t, i] of clues) {
      const arr = t === "c" ? giv : edg, bak = arr[i];
      arr[i] = t === "c" ? EMPTY : 0;
      if (solve(giv, edg, L.tier)) removed.push([t, i]); else arr[i] = bak;
    }
    const nGiv = giv.filter(v => v !== EMPTY).length;
    const rc = shuffle(removed.filter(x => x[0] === "c")).slice(0, Math.round(L.extraGivens * NN));
    rc.forEach(([, i]) => giv[i] = sol[i]);
    const re = shuffle(removed.filter(x => x[0] === "e")).slice(0, Math.round(L.extraSigns * NN));
    re.forEach(([, i]) => edg[i] = sol[EDGES[i].a] === sol[EDGES[i].b] ? EQ : X);

    const balanced = nGiv >= 2 && nGiv <= NN * 0.3;
    const needsTier = !L.needs || !solve(giv, edg, L.tier - 1);
    if (needsTier) fallback = { giv, edg, sol };
    if (!balanced || !needsTier) continue;
    // Within the level's band? (grade() uses no randomness, so puzzles that were already
    // inside their band keep their numbers.) Otherwise remember the closest one.
    const gr = grade(giv, edg);
    if (!gr) continue;
    const score = gr[L.band.by];
    const miss = Math.max(0, L.band.min[N] - score, score - L.band.max[N]);
    if (!miss) return { giv, edg, sol };
    if (!best || miss < best.miss) best = { miss, p: { giv, edg, sol } };
  }
  return (best && best.p) || fallback || generate("medium");
}

/* ---------- numbered puzzles ----------
   "8×8 Hard #17" is generated from a seed made of its size, level and number, so everyone
   running this same file gets the same puzzle for the same number.
   If the generator ever changes, bump GEN_VERSION so numbers don't silently change
   meaning. Share links also carry the puzzle itself, so they keep working anyway. */
const GEN_VERSION = 1;
function mulberry32(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function puzzleFor(size, level, num) {
  useSize(size);
  const prev = rng;
  rng = mulberry32(hashStr(`solluna/${GEN_VERSION}/${N}/${level}/${num}`));
  try { return generate(level); } finally { rng = prev; }
}

/* ---------- puzzle codes ----------
   A code is the grid size plus every given and sign, 3 cells/signs per character
   (33 characters for 6×6, 60 for 8×8, 95 for 10×10). Decoding re-solves it, so a code is all a friend needs.
   decode() switches to the code's grid size. */
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function encode(giv, edg) {
  const t = giv.map(v => v + 1).concat(edg);
  while (t.length % 3) t.push(0);
  let s = B64[N];
  for (let i = 0; i < t.length; i += 3) s += B64[t[i] + 3 * t[i + 1] + 9 * t[i + 2]];
  return s;
}
function decode(code) {
  if (typeof code !== "string" || code.length > 120 || !SIZES.includes(B64.indexOf(code[0]))) return null;
  useSize(B64.indexOf(code[0]));
  const t = [];
  for (const ch of code.slice(1)) {
    const v = B64.indexOf(ch);
    if (v < 0 || v > 26) return null;
    t.push(v % 3, ((v / 3) | 0) % 3, (v / 9) | 0);
  }
  if (t.length < NN + EDGES.length) return null;
  const giv = t.slice(0, NN).map(v => v - 1), edg = t.slice(NN, NN + EDGES.length);
  const sol = solve(giv, edg, TIER_TRIAL);
  return sol ? { giv, edg, sol } : null;
}

