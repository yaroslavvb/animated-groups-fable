// tools/rules-sweep.mjs — the interlacing rules of SPEC section 4 under the sliders (work order rules-sweep).
// (The table's words alone, after an edit to tableHtml: merge again on the files it was merged from, RES/build/
// rules-sweep/out2 (the full rerun), a second's work. merge writes data/facts/rules.json too, whose provenance holds
// a hash of this file; to write the table alone, import merge and give it a factsFile elsewhere.)
//
// For the surfaces 3333 3344 2345 2233 2223 22222 234567 o33 oo 23** and every rule of lib/rules.mjs, over a grid of
// the first cut with a Twist (as audit-today: the first card that has a Length and a Twist, from the surface cut into
// pairs of pants; 31 Lengths log-spaced from 0.7 to 6.5 x 25 Twists from -0.5 to 0.5, the census's range), with the
// page's window and widths (lib/engine.mjs sceneOf: classes 'window', widths 'page', pane 541 px):
//   - is the rule defined (rule.applies), and the share of crossings it leaves undefined (answersOf: fellBack);
//   - the least clearance rho of an inconsistent triple (lib/rules.mjs contradictionsOf: exact, searched up to
//     RHO_MAX), and the states where some inconsistent triple has rho <= 1 (the rule cannot be laid there);
//   - how many crossings change their top band between neighbouring states of a sweep (a jump), and at how many steps.
//     A crossing is a pair of lines, followed from one state to the next through sub-steps (classes by their words,
//     weave.js weave(model, prev); lines by their ends on the rim); only crossings within RJ of the middle are
//     compared. The rules with a free sign (alternating; tiers and wovenPair, one sign for each woven family) are
//     pinned from state to state: each family takes the sign that agrees with the previous state at more crossings.
//
// Beside it, results/dynamics.md is read claim by claim against what this sweep measured (merge: facts.dynamics).
//
// Modes (each writes into --out, default RES/build/rules-sweep/out; RES: ORBIFOLD_WEAVES_RES or
// ~/drive.unsynced/artifacts/orbifold-weaves):
//   node tools/rules-sweep.mjs states --sig 3333 [--li 0-30] [--tj 0-24]    per state: definedness and clearance
//   node tools/rules-sweep.mjs sweeps --sig 3333 --dir len|tw [--which 0-24] jumps along sweeps (len: one sweep for
//                                                                            each Twist; tw: one for each Length)
//   node tools/rules-sweep.mjs line --sig 2345 --dir len|tw --fix V --from A --to B --n 800 [--rules cycle,alternating]
//                                                                            one finer line of states (the census's lines)
//   node tools/rules-sweep.mjs check --sig 3333 --grid 11x9                  self-checks (checkMode below)
//   node tools/rules-sweep.mjs points --sig 2233 --in DIR                    the colours at points on three lines, at
//                                                                            the states of DIR that have one
//   node tools/rules-sweep.mjs census --dir len|tw --seed 0..5 --in DIR [--dyn FILE]
//                                                                            the census's own sweep of one of its lines
//                                                                            beside the line file in DIR
//   node tools/rules-sweep.mjs merge [--in DIR]                              -> data/facts/rules.json, data/tables/rules.html
//   node tools/rules-sweep.mjs jobs states|sweeps|lines|checks|points|census [--out DIR] [--dyn FILE]
//                                                                            the full run's jobs, one per line
//   --grid 31x25 (default), or e.g. 5x4 for a quick try (merge reads the grid from the files)
// The full run is batch work: it ran on the mini (SPEC section 6), five jobs at a time, in this order (points after
// states, census after lines):
//   node tools/rules-sweep.mjs jobs states --out OUT | xargs -P 5 -L 1 node tools/rules-sweep.mjs
//   (then lines, sweeps, checks, points, census the same way) and merge ran here on the files brought back.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { sceneOf, generic, encode, decode } from '../lib/engine.mjs';
import { crossingsOf, verticesOf, LineIndex, halfTurn, apply, unitLn, sameLine, side as sideOf, dist as hypDist } from '../lib/geometry.mjs';
import * as RL from '../lib/rules.mjs';
import { weave, linesOf } from '../../fenchel-nielsen/src/weave.js';
import { scene as patternScene } from '../../fenchel-nielsen/src/pattern.js';
import { cutsOf, setLen, setTw, refresh } from '../../fenchel-nielsen/src/model.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), STUDY = path.resolve(HERE, '..');
const RES = process.env.ORBIFOLD_WEAVES_RES || path.join(os.homedir(), 'drive.unsynced/artifacts/orbifold-weaves');
const OUT0 = path.join(RES, 'build/rules-sweep/out');

export const SURFACES = ['3333', '3344', '2345', '2233', '2223', '22222', '234567', 'o33', 'oo', '23**'];
export const GRID = { nL: 31, nT: 25, Lmin: 0.7, Lmax: 6.5, Tmin: -0.5, Tmax: 0.5 };
/** How far the search for inconsistent triples goes (rho in units of the bands' own half-widths). */
export const RHO_MAX = 4;
/** Crossings within RX of the middle are judged (lines are listed within sceneOf's R = 4.3); jumps are counted within RJ. */
export const RX = 4.0, RJ = 2.5;
/** Sub-steps: lines followed within RT; a match must be mutual and nearer than RATIO times the next nearest. */
export const TRACK = { RT: 3.1, SUB0: 8, SUBMAX: 64, RATIO: 0.5, MOVE: 0.25, EDGE: 0.3, CUT: 2.6, FADE0: 2.5 };

/**
 * The rules, as lib/rules.mjs makes them: the variants whose jumps are counted (VARIANTS), and every variant whose
 * definedness and clearance are judged (ALL_VARIANTS: also the other sign, and the binder under everything).
 * Reversing every answer keeps a triple consistent or not, so where a rule answers at all three crossings of a triple
 * its sign does not matter; where it says nothing the pile answers, which does not reverse, and the signs differ
 * (direction on 23**, alternating on 22222: `check`). So each sign is judged.
 */
export const VARIANTS = [
  ['pile', () => RL.pile()],
  ['cycle', () => RL.cycle(1)],
  ['direction', () => RL.direction(1)],
  ['directionFused', () => RL.direction(1, true)],
  ['alternating', () => RL.alternating()],
  ['binder0', () => RL.clothAndBinder(0, true, 1)],
  ['binder1', () => RL.clothAndBinder(1, true, 1)],
  ['binder2', () => RL.clothAndBinder(2, true, 1)],
  ['tiers', () => RL.tiers(2)],
  ['wovenPair', () => RL.wovenPair()],
];
export const ALL_VARIANTS = [
  ...VARIANTS,
  ['cycle-', () => RL.cycle(-1)],
  ['direction-', () => RL.direction(-1)],
  ['directionFused-', () => RL.direction(-1, true)],
  ['alternating-', () => RL.alternating(null, -1)],
  ...[0, 1, 2].flatMap((b) => [
    [`binder${b}-`, () => RL.clothAndBinder(b, true, -1)],
    [`binder${b}u`, () => RL.clothAndBinder(b, false, 1)],
    [`binder${b}u-`, () => RL.clothAndBinder(b, false, -1)],
  ]),
];
/** The rules whose answers read ranks or a base point: their woven families carry a free sign, pinned in a sweep. */
export const PINNED = ['alternating', 'tiers', 'wovenPair'];
/** results/dynamics.md's census on 2345 (math/dynamics/small.mjs): its states generic('2345', s), s = 0..5, as (Length,
 * Twist) of the one cut. Its sweeps run each slider from end to end at the other's value, in 801 steps. */
export const SEEDS = [[2.53571, 0], [2.22876, -0.22043], [2.25644, -0.28585], [2.28411, 0.34873], [2.31179, 0.28331], [2.33947, 0.21788]];
const CENSUS_TXT = path.join(RES, 'math/dynamics/data/small.txt'), CENSUS_DYN = path.join(RES, 'math/dynamics/dyn.mjs');

// ---------------------------------------------------------------------------------------------------------------
// the grid and its states

export function gridOf(spec = '31x25') {
  const [nL, nT] = String(spec).split('x').map(Number);
  return { ...GRID, nL, nT };
}
export const lengthsOf = (g) => Array.from({ length: g.nL }, (_, i) => (g.nL === 1 ? g.Lmin : g.Lmin * Math.pow(g.Lmax / g.Lmin, i / (g.nL - 1))));
export const twistsOf = (g) => Array.from({ length: g.nT }, (_, j) => (g.nT === 1 ? 0 : g.Tmin + ((g.Tmax - g.Tmin) * j) / (g.nT - 1)));

const CARDS = new Map();
/** The first card with a Length and a Twist (audit-today firstTwistable), of the surface cut into pairs of pants. */
export function cardOf(sig) {
  if (!CARDS.has(sig)) {
    const m = generic(sig, 0), c = cutsOf(m).find((x) => x.mir === undefined && x.crown === undefined && !x.open);
    if (!c) throw new Error(sig + ': no card with a Twist');
    const no = cutsOf(m).findIndex((x) => x.id === c.id) + 1, base = encode(m);
    // (encode lists the cuts by their numbers, c=len_tw_vis[_mark]/...: the card's place in that list)
    const slot = Object.keys(m.st.cuts).map(Number).sort((a, b) => a - b).indexOf(c.id);
    CARDS.set(sig, { id: c.id, no, len0: +c.len.toFixed(5), tw0: c.tw, kind: c.o !== undefined ? "a handle's waist" : 'a cut', base, slot });
  }
  return CARDS.get(sig);
}
const num = (v) => String(Math.round(v * 1e5) / 1e5);                       // model.js encode's rounding
/**
 * The page's address of the surface with its first card at Length L and Twist T (the other cuts as the page opens
 * them): the base address with the card's two numbers written in (tree.js setLength and setTwist only set them, and
 * move the view, which the address does not carry; `check` compares with setLen, setTw and encode).
 */
export function addressAt(sig, L, T) {
  const c = cardOf(sig), [head, cs] = c.base.split('&c='), parts = cs.split('/'), f = parts[c.slot].split('_');
  f[0] = num(L); f[1] = num(T);
  parts[c.slot] = f.join('_');
  return head + '&c=' + parts.join('/');
}
/** The same address made as the page makes it (setLen, setTw, encode): for the check. */
export function addressByModel(sig, L, T) {
  const c = cardOf(sig), m = decode(c.base);
  setLen(m, c.id, L, true); setTw(m, c.id, T, true); refresh(m);
  return encode(m);
}

// ---------------------------------------------------------------------------------------------------------------
// one state: definedness and clearance of every rule

const r4 = (x) => (Number.isFinite(x) ? +x.toFixed(4) : x === Infinity ? null : x);
function sceneAt(address) { return sceneOf(address, { classes: 'window', widths: 'page' }); }
const classText = (c) => ({ len: r4(c.len), type: c.type, typeName: c.typeName, colour: c.colourName, half: r4(c.half) });

export function analyseState(sig, L, T, ids = null) {
  const address = addressAt(sig, L, T), t0 = performance.now();
  let S;
  try { S = sceneAt(address); } catch (e) { return { sig, L: r4(L), T: r4(T), address, error: String(e.message || e) }; }
  const X = crossingsOf(S.lines, RX), V = verticesOf(X), byK = new Map(S.classes.map((c) => [c.k, c]));
  // the ranks by length (ties by k, as tiers and pairOf take them): do the two shortest cross (some two of their lines
  // in the scene meet), and which ranks the woven pair has (pairOf: the shortest class that crosses another, with the
  // shortest class it crosses)
  const order = [...S.classes].sort((a, b) => a.len - b.len || a.k - b.k), nOf = new Map();
  for (const l of S.lines) { let a = nOf.get(l.k); if (!a) nOf.set(l.k, a = []); a.push(l.n); }
  const meets = (k1, k2) => (nOf.get(k1) || []).some((u) => (nOf.get(k2) || []).some((v) => Math.abs(u[0] * v[0] + u[1] * v[1] - u[2] * v[2]) < 1 - 1e-12));
  const pr = RL.pairOf(S);
  const out = {
    sig, L: r4(L), T: r4(T), address, lmin: r4(S.classes.length ? Math.min(...S.classes.map((c) => c.len)) : NaN),
    classes: S.classes.map(classText), lines: S.lines.length, crossings: X.length, most: V.most, multi: V.multi.length,
    multiCrossings: V.multi.reduce((s, v) => s + v.xs.length, 0),
    twoShortestCross: order.length >= 2 ? meets(order[0].k, order[1].k) : null, pairRanks: pr ? pr.map((k) => order.findIndex((c) => c.k === k)) : null,
    rules: {},
  };
  for (const [id, make] of ALL_VARIANTS) {
    if (ids && !ids.includes(id)) continue;
    const rule = make(), ap = rule.applies(S), ans = RL.answersOf(S, rule, X);
    const con = RL.contradictionsOf(S, ans.top, X, { rhoMax: RHO_MAX });
    const t = con.triples[0];
    out.rules[id] = {
      ok: ap.ok, ...(ap.ok ? {} : { whyNot: ap.why }), undef: ans.fellBack, fused: ans.fused, whyUndef: ans.why,
      least: con.triples.length ? +con.least.toPrecision(6) : null, within: con.within, near: con.near, found: con.triples.length,
      ...(t ? { at: { rho: +t.rho.toPrecision(6), kind: t.kind, d: r4(Math.acosh(Math.max(1, t.q ? t.q[2] : 1))), concurrent: V.of[t.xs[0]] === V.of[t.xs[1]] && V.of[t.xs[1]] === V.of[t.xs[2]], classes: [t.a, t.b, t.c].map((i) => classText(byK.get(S.lines[i].k))) } } : {}),
    };
  }
  out.ms = Math.round(performance.now() - t0);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// following lines from one state to the next

/** The two points of the rim a line ends at (angles), unordered. */
function endsOf(n) {
  const r = Math.hypot(n[0], n[1]), a = Math.atan2(n[1], n[0]), b = Math.acos(Math.max(-1, Math.min(1, n[2] / r)));
  return [a - b, a + b];
}
const angd = (x, y) => { let d = Math.abs(x - y) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
/** How far apart two lines are, by their ends on the rim: the larger of the two angles, the ends paired the nearer way. */
function lineGap(e, f) { return Math.min(Math.max(angd(e[0], f[0]), angd(e[1], f[1])), Math.max(angd(e[0], f[1]), angd(e[1], f[0]))); }
const distOf = (n) => Math.asinh(Math.abs(n[2]));

/** The lines of the followed classes at (L, T), in the frame a page opened on that state has (sceneOf's). */
function followedAt(sig, L, T, W, rT) {
  const m = decode(addressAt(sig, L, T));
  const W1 = W ? weave(m, W) : weave(m, null, { CUT: TRACK.CUT, FADE0: TRACK.FADE0 });
  const raw = patternScene(m, rT + 0.3), lines = linesOf(m, W1, raw.tiles, rT);
  if (lines.capped) throw new Error('linesOf capped while following at ' + encode(m));
  return { W: W1, lines: lines.map((l) => ({ n: l.n, k: l.k, e: endsOf(l.n), d: distOf(l.n) })) };
}

/** Match the lines P (one sub-step) to Q (the next): by class, nearest by their ends, mutual, with a ratio test. */
function matchStep(P, Q, rT) {
  const byK = new Map();
  Q.forEach((q, b) => { let a = byK.get(q.k); if (!a) byK.set(q.k, a = []); a.push(b); });
  const near = P.map((p) => {
    let b1 = -1, d1 = Infinity, d2 = Infinity;
    for (const b of byK.get(p.k) || []) { const d = lineGap(p.e, Q[b].e); if (d < d1) { d2 = d1; d1 = d; b1 = b; } else if (d < d2) d2 = d; }
    return { b1, d1, d2 };
  });
  // each q's nearest p of its class
  const back = new Int32Array(Q.length).fill(-1), backD = new Float64Array(Q.length).fill(Infinity);
  P.forEach((p, a) => { for (const b of byK.get(p.k) || []) { const d = lineGap(p.e, Q[b].e); if (d < backD[b]) { backD[b] = d; back[b] = a; } } });
  const to = new Int32Array(P.length).fill(-1);
  let ambiguous = 0, worst = 0;
  P.forEach((p, a) => {
    const { b1, d1, d2 } = near[a];
    const good = b1 >= 0 && back[b1] === a && d1 <= TRACK.RATIO * d2 && d1 <= TRACK.MOVE;
    if (good) { to[a] = b1; worst = Math.max(worst, d1 / (d2 || Infinity)); return; }
    // (a line near the edge of the followed disc may simply have left it; a class with no line at all at the next
    // sub-step has left the followed classes, CUT 2.6 times the shortest, far beyond the page's window of 1.9)
    if (p.d <= rT - TRACK.EDGE && b1 >= 0) ambiguous++;
  });
  return { to, ambiguous, worst };
}

/**
 * Follow the lines from state A = [L, T] to state B through nsub sub-steps (Length geometric, Twist linear), each
 * sub-step opened afresh from its address (the frame sceneOf has there). -> { first, last (lines with ids), ambiguous,
 * worst (largest nearest / next-nearest ratio accepted), nsub }. Refined (nsub doubled) while a line within RT - EDGE
 * of the middle has no clear match, up to SUBMAX.
 */
export function follow(sig, A, B, { rT = TRACK.RT } = {}) {
  let res = null;
  for (let nsub = TRACK.SUB0; nsub <= TRACK.SUBMAX; nsub *= 2) {
    res = followOnce(sig, A, B, nsub, rT);
    if (!res.ambiguous) break;
  }
  return res;
}
/** A followed line's ends in the order that keeps its direction: e (this sub-step's ends) paired with o (the last). */
function orient(o, e) {
  const straight = Math.max(angd(o[0], e[0]), angd(o[1], e[1])), crossed = Math.max(angd(o[0], e[1]), angd(o[1], e[0]));
  return crossed < straight ? [e[1], e[0]] : e;
}
function followOnce(sig, A, B, nsub, rT) {
  let W = null, prev = null, ids = null, next = 0, ambiguous = 0, worst = 0, first = null;
  for (let s = 0; s <= nsub; s++) {
    const f = s / nsub, L = s === nsub ? B[0] : A[0] * Math.pow(B[0] / A[0], f), T = s === nsub ? B[1] : A[1] + (B[1] - A[1]) * f;
    const got = followedAt(sig, L, T, W, rT);
    W = got.W;
    const lines = got.lines;
    if (!prev) { ids = Int32Array.from(lines, (_, i) => i); next = lines.length; lines.forEach((l) => { l.o = l.e; }); first = lines.map((l, i) => ({ ...l, id: i })); }
    else {
      const mt = matchStep(prev, lines, rT), nids = new Int32Array(lines.length).fill(-1);
      ambiguous += mt.ambiguous; worst = Math.max(worst, mt.worst);
      // (o: the ends ordered as at the first sub-step, so that a line keeps its direction from A to B)
      mt.to.forEach((b, a) => { if (b >= 0) { nids[b] = ids[a]; lines[b].o = orient(prev[a].o, lines[b].e); } });
      for (let b = 0; b < nids.length; b++) { if (nids[b] < 0) nids[b] = next++; if (!lines[b].o) lines[b].o = lines[b].e; }
      ids = nids;
    }
    prev = lines;
  }
  return { first, last: prev.map((l, i) => ({ ...l, id: ids[i] })), ambiguous, worst, nsub };
}

/** The id of each line of a scene, from the followed lines of the same state (same frame): -1 if not followed. */
function idsOfScene(S, followed) {
  const idx = new LineIndex(1e-7);
  followed.forEach((l) => idx.add(l.n, l.id));
  return Int32Array.from(S.lines, (l) => idx.find(l.n));
}

// ---------------------------------------------------------------------------------------------------------------
// a sweep: jumps

const keyOf = (i, j) => (i < j ? i * 1e6 + j : j * 1e6 + i);
const flip = (x, t) => (t === x.i ? x.j : t === x.j ? x.i : t);

/** What the jump count needs of one state: the scene, its crossings, every rule's answers, the woven families. */
function stateForJumps(sig, L, T) {
  const address = addressAt(sig, L, T);
  const S = sceneAt(address), X = crossingsOf(S.lines, RX), at = new Map();
  X.forEach((x, q) => at.set(keyOf(x.i, x.j), q));
  const ans = {}, fam = {};
  for (const [id, make] of VARIANTS) ans[id] = RL.answersOf(S, make(), X);
  // the woven families: crossings the rule's checkerboard answers, by family (one sign each)
  fam.alternating = Int32Array.from(X, (x, q) => (ans.alternating.asked[q] ? 0 : -1));
  const order = [...S.classes].sort((a, b) => a.len - b.len || a.k - b.k), tierOf = new Map(order.map((c, r) => [c.k, Math.floor(r / 2)]));
  fam.tiers = Int32Array.from(X, (x, q) => { const a = tierOf.get(S.lines[x.i].k), b = tierOf.get(S.lines[x.j].k); return ans.tiers.asked[q] && a === b ? a : -1; });
  const pr = RL.pairOf(S);
  fam.wovenPair = Int32Array.from(X, (x, q) => (pr && ans.wovenPair.asked[q] && pr.includes(S.lines[x.i].k) && pr.includes(S.lines[x.j].k) ? 0 : -1));
  const rank = order.map((c) => c.k);
  return { L, T, address, S, X, at, ans, fam, rank, pair: pr, signs: { alternating: [1], tiers: [], wovenPair: [1] } };
}
/** The top drawn at crossing q under the family signs (top line index, or -1 where fused). */
function drawnTop(st, rule, q) {
  const t = st.ans[rule].top[q];
  if (t < 0 || !PINNED.includes(rule)) return t;
  const f = st.fam[rule][q];
  return f >= 0 && (st.signs[rule][f] || 1) < 0 ? flip(st.X[q], t) : t;
}

/** Compare state B with state A (followed): per rule the crossings of A within RJ whose top changed. Pins B's signs. */
function compareStates(sig, A, B) {
  const tr = follow(sig, [A.L, A.T], [B.L, B.T]);
  const idA = idsOfScene(A.S, tr.first), idB = idsOfScene(B.S, tr.last), lineB = new Map();
  idB.forEach((id, i) => { if (id >= 0) lineB.set(id, i); });
  // classes: A's to B's through their lines
  const cls = new Map();
  A.S.lines.forEach((l, i) => { if (idA[i] < 0) return; const j = lineB.get(idA[i]); if (j === undefined) return; const kb = B.S.lines[j].k; let s = cls.get(l.k); if (!s) cls.set(l.k, s = new Set()); s.add(kb); });
  const kA = A.S.classes.map((c) => c.k), kB = B.S.classes.map((c) => c.k), mappedB = new Set([...cls.values()].flatMap((s) => [...s]));
  const leaving = kA.filter((k) => !cls.has(k)).length, entering = kB.filter((k) => !mappedB.has(k)).length, split = [...cls.values()].filter((s) => s.size > 1).length;
  // a swap: two classes in sight at both states whose lengths change order (ties within 1e-9 are no order)
  const lenA = new Map(A.S.classes.map((c) => [c.k, c.len])), lenB = new Map(B.S.classes.map((c) => [c.k, c.len]));
  const common = [...cls.entries()].map(([ka, s]) => [lenA.get(ka), lenB.get([...s][0])]);
  let swap = false;
  for (let u = 0; u < common.length && !swap; u++) for (let v = 0; v < common.length; v++) if (common[u][0] < common[v][0] - 1e-9 && common[u][1] > common[v][1] + 1e-9) { swap = true; break; }
  // the tiers of two (by rank, ties by the scene's own k) and the woven pair, in B's classes
  // ties: two classes in sight of one length (to 1e-7 of it) at A or at B; the rules that read ranks break a tie by
  // the scene's own numbering of the classes, which the page does not keep from one state to the next
  const tiesOf = (S) => { const ls = S.classes.map((c) => c.len).sort((a, b) => a - b); let n = 0; for (let u = 1; u < ls.length; u++) if (ls[u] - ls[u - 1] <= 1e-7 * ls[u]) n++; return n; };
  const ties = tiesOf(A.S) + tiesOf(B.S);
  const tierA = new Map(A.rank.map((k, r) => [k, Math.floor(r / 2)])), tierB = new Map(B.rank.map((k, r) => [k, Math.floor(r / 2)]));
  const tiersChanged = [...cls.entries()].some(([ka, s]) => tierA.get(ka) !== tierB.get([...s][0])) || entering > 0 || leaving > 0;
  const pairA = A.pair ? A.pair.map((k) => (cls.has(k) ? [...cls.get(k)][0] : -1)).sort().join(',') : '', pairB = B.pair ? [...B.pair].sort().join(',') : '';
  // crossings of A within RJ, and their partners in B
  // (unmatched, by why: a line of A not among the followed ones (a fault), a line whose class has left the window at B
  // or that has left the followed disc, two lines that no longer cross within RX at B)
  const zj = Math.cosh(RJ), pairs = [], why = { notFollowed: 0, goneAtB: 0, noCrossing: 0 };
  let inDisc = 0;
  A.X.forEach((x, q) => {
    if (x.p[2] > zj) return;
    inDisc++;
    const a = idA[x.i], b = idA[x.j];
    if (a < 0 || b < 0) { why.notFollowed++; return; }
    const i2 = lineB.get(a), j2 = lineB.get(b);
    if (i2 === undefined || j2 === undefined) { why.goneAtB++; return; }
    const q2 = B.at.get(keyOf(i2, j2));
    if (q2 === undefined) { why.noCrossing++; return; }
    pairs.push([q, q2]);
  });
  // (and the other way: crossings of B within RJ that come from no crossing of A)
  const hit = new Set(pairs.map(([, q2]) => q2));
  let newAtB = 0;
  B.X.forEach((x, q2) => { if (x.p[2] <= zj && !hit.has(q2)) newAtB++; });
  // a top as an id (-1: fused), in A's and in B's terms
  const idTopA = (t) => (t < 0 ? -1 : idA[t]), idTopB = (t) => (t < 0 ? -1 : idB[t]);
  // pin B's signs: each family takes the sign that agrees with A (as drawn, A's signs pinned) at more crossings
  for (const rule of PINNED) {
    const agree = new Map();
    for (const [q, q2] of pairs) {
      const f = B.fam[rule][q2];
      if (f < 0) continue;
      const tA = idTopA(drawnTop(A, rule, q)), t2 = B.ans[rule].top[q2];
      let g = agree.get(f);
      if (!g) agree.set(f, g = [0, 0]);
      if (idTopB(t2) === tA) g[0]++; else if (idTopB(flip(B.X[q2], t2)) === tA) g[1]++;
    }
    let nf = 1;
    for (const f of B.fam[rule]) if (f + 1 > nf) nf = f + 1;
    B.signs[rule] = Array.from({ length: nf }, (_, f) => { const g = agree.get(f), was = A.signs[rule][f] || 1; return !g || g[0] === g[1] ? was : g[0] > g[1] ? 1 : -1; });
  }
  // changes of the top band at the matched crossings: all of them (the pile answering where the rule says nothing), and
  // those where the rule itself answered at both states (asked)
  const changes = {}, changesAsked = {}, pinned = {}, pinnedAsked = {}, matchedAsked = {};
  for (const [rule] of VARIANTS) {
    let raw = 0, rawA = 0, pin = 0, pinA = 0, nA = 0;
    for (const [q, q2] of pairs) {
      const both = A.ans[rule].asked[q] && B.ans[rule].asked[q2];
      if (both) nA++;
      if (idTopA(A.ans[rule].top[q]) !== idTopB(B.ans[rule].top[q2])) { raw++; if (both) rawA++; }
      if (PINNED.includes(rule) && idTopA(drawnTop(A, rule, q)) !== idTopB(drawnTop(B, rule, q2))) { pin++; if (both) pinA++; }
    }
    changes[rule] = raw; changesAsked[rule] = rawA;
    if (PINNED.includes(rule)) { pinned[rule] = pin; pinnedAsked[rule] = pinA; matchedAsked[rule] = nA; }
  }
  // the page's pile: does the order of two classes in sight at both states change (above, fused, below)?
  const zA = new Map(), zB = new Map();
  A.S.pile.forEach((grp, z) => grp.forEach((k) => zA.set(k, z)));
  B.S.pile.forEach((grp, z) => grp.forEach((k) => zB.set(k, z)));
  const both = [...cls.entries()].map(([ka, s]) => [zA.get(ka), zB.get([...s][0])]);
  let pileChanged = false;
  for (let u = 0; u < both.length && !pileChanged; u++) for (let v = u + 1; v < both.length; v++) if (Math.sign(both[u][0] - both[v][0]) !== Math.sign(both[u][1] - both[v][1])) { pileChanged = true; break; }
  // triple points: the triangles of followed lines (a corner within RJ at A, all three crossings within RX at both
  // states) one of whose lines has passed over the crossing of the two others between A and B. Each line is directed
  // by its ends on the rim, followed through the sub-steps (orient); the corner opposite a line lies on its left or its
  // right (in the Klein model, a sign unchanged by the motions of determinant 1 that relate the frames), and a line
  // can pass over that corner only through a moment when the three lines meet in one point, after which all three
  // corners have changed side (the triangle turned inside out; a labelled triangle keeps its orientation, so the sign
  // of det of its corners does not see it). Triangles whose corners coincide at either state (three lines through one
  // point there) are standing, not judged; `mixed` counts triangles where one or two corners changed side only (none
  // expected). An alternating interlacing changes exactly at the corners of an odd number of turned triangles
  // (results/dynamics.md, first finding): compared below at the crossings the rule answers at both states.
  const nbr = new Map(), add = (a, b) => { let s = nbr.get(a); if (!s) nbr.set(a, s = new Set()); s.add(b); };
  A.X.forEach((x) => { add(x.i, x.j); add(x.j, x.i); });
  const oA = new Map(tr.first.map((l) => [l.id, l.o])), oB = new Map(tr.last.map((l) => [l.id, l.o]));
  const qOfB = (u, v) => { const a = lineB.get(idA[u]), b = lineB.get(idA[v]); return a === undefined || b === undefined ? undefined : B.at.get(keyOf(a, b)); };
  const gap = hypDist;      // (2 asinh(|p - q| / 2): exact for small distances, which acosh of <p, q> is not)
  const left = (o, p) => {
    const ax = Math.cos(o[0]), ay = Math.sin(o[0]), bx = Math.cos(o[1]), by = Math.sin(o[1]), kx = p[0] / p[2], ky = p[1] / p[2];
    return (bx - ax) * (ky - ay) - (by - ay) * (kx - ax) > 0;
  };
  const seen = new Set(), odd = new Map(), typeA = new Map(A.S.classes.map((c) => [c.k, c.type])), colourA = new Map(A.S.classes.map((c) => [c.k, c.colour])), rankA = new Map(A.rank.map((k, r) => [k, r]));
  let judged = 0, turned = 0, standing = 0, mixed = 0, turned3 = 0, turned3c = 0, turnedShort = 0;
  A.X.forEach((x) => {
    if (x.p[2] > zj || idA[x.i] < 0 || idA[x.j] < 0) return;
    const Ni = nbr.get(x.i), Nj = nbr.get(x.j);
    for (const c of Ni) {
      if (c === x.j || !Nj.has(c) || idA[c] < 0) continue;
      const [u, v, w] = [x.i, x.j, c].sort((a, b) => a - b), key = u + '.' + v + '.' + w;
      if (seen.has(key)) continue;
      seen.add(key);
      const qa = [A.at.get(keyOf(u, v)), A.at.get(keyOf(u, w)), A.at.get(keyOf(v, w))], qb = [qOfB(u, v), qOfB(u, w), qOfB(v, w)];
      if (qb.some((t) => t === undefined)) continue;
      const pa = qa.map((t) => A.X[t].p), pb = qb.map((t) => B.X[t].p);
      const size = (P) => Math.max(gap(P[0], P[1]), gap(P[0], P[2]), gap(P[1], P[2]));
      if (size(pa) < 1e-6 || size(pb) < 1e-6) { standing++; continue; }
      judged++;
      // the corner opposite each line: w opposite the crossing of u and v, and so on
      const ids3 = [idA[w], idA[v], idA[u]];
      let flips = 0;
      for (let t = 0; t < 3; t++) if (left(oA.get(ids3[t]), pa[t]) !== left(oB.get(ids3[t]), pb[t])) flips++;
      if (flips === 3) {
        turned++;
        for (const t of qa) odd.set(t, (odd.get(t) || 0) + 1);
        // (of three types, i.e. colours, on a sphere with four points; all three among the three shortest classes)
        // (types and colours agree on a sphere with four points; elsewhere the page paints several types in one colour)
        const ks = [u, v, w].map((i) => A.S.lines[i].k), ty = ks.map((k) => typeA.get(k)), co = ks.map((k) => colourA.get(k));
        if (ty.every((t) => t !== null && t !== undefined) && new Set(ty).size === 3) turned3++;
        if (co.every(Boolean) && new Set(co).size === 3) turned3c++;
        if (ks.every((k) => rankA.get(k) <= 2)) turnedShort++;
      } else if (flips) mixed++;
    }
  });
  const ev = { judged, turned, turned3, turned3c, turnedShort, standing, mixed, both: 0, onlyRule: 0, onlyTurned: 0 };
  for (const [q, q2] of pairs) {
    if (!(A.ans.alternating.asked[q] && B.ans.alternating.asked[q2])) continue;
    const ch = idTopA(drawnTop(A, 'alternating', q)) !== idTopB(drawnTop(B, 'alternating', q2)), t = (odd.get(q) || 0) % 2 === 1;
    if (ch && t) ev.both++; else if (ch) ev.onlyRule++; else if (t) ev.onlyTurned++;
  }
  return { inDisc, matched: pairs.length, unmatched: why, newAtB, nsub: tr.nsub, ambiguous: tr.ambiguous, worst: +tr.worst.toFixed(3), entering, leaving, split, swap, ties, tiersChanged, pairChanged: pairA !== pairB, pileChanged, classesA: kA.length, classesB: kB.length, changes, changesAsked, pinned, pinnedAsked, matchedAsked, events: ev };
}

export function runSweep(sig, dir, which, g) {
  const Ls = lengthsOf(g), Ts = twistsOf(g);
  const pts = dir === 'len' ? Ls.map((L, i) => [L, Ts[which], i]) : Ts.map((T, j) => [Ls[which], T, j]);
  const out = [];
  let prev = null;
  for (const [L, T, s] of pts) {
    const t0 = performance.now();
    let cur;
    try { cur = stateForJumps(sig, L, T); } catch (e) { out.push({ sig, dir, which, s, error: String(e.message || e) }); prev = null; continue; }
    if (prev) {
      try { out.push({ sig, dir, which, s, from: [r4(prev.L), r4(prev.T)], to: [r4(L), r4(T)], ...compareStates(sig, prev, cur), ms: Math.round(performance.now() - t0) }); }
      catch (e) { out.push({ sig, dir, which, s, error: 'compare: ' + String(e.message || e) }); }
    }
    prev = cur;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// self-checks

/** (1) Reversal: cycle(-1), direction(-1), alternating(-1) and cloth-and-binder with the binder under or sign -1 give
 * the same inconsistent triples, least rho and undefined crossings as the variants swept. (2) Flips: the alternating
 * answers of sign -1 are those of +1 turned over wherever the rule answers. (3) Following: along a Length sweep and a
 * Twist sweep the rules that read neither ranks nor a base point (cycle, direction) change no top band where no class's
 * type changes. */
export function checkMode(sig, g) {
  const Ls = lengthsOf(g), Ts = twistsOf(g), rep = { sig, addresses: [], reversal: [], flips: [], following: null };
  const pick = [[Math.floor(g.nL / 3), Math.floor(g.nT / 3)], [Math.floor((2 * g.nL) / 3), Math.floor((3 * g.nT) / 4)], [g.nL - 1, 0]];
  for (const i of [0, Math.floor(g.nL / 2), g.nL - 1]) for (const j of [0, Math.floor(g.nT / 2), g.nT - 1]) rep.addresses.push({ i, j, same: addressAt(sig, Ls[i], Ts[j]) === addressByModel(sig, Ls[i], Ts[j]), address: addressAt(sig, Ls[i], Ts[j]) });
  for (const [i, j] of pick) {
    const S = sceneAt(addressAt(sig, Ls[i], Ts[j])), X = crossingsOf(S.lines, RX);
    const same = (r1, r2, name) => {
      const a = RL.answersOf(S, r1, X), b = RL.answersOf(S, r2, X), ca = RL.contradictionsOf(S, a.top, X, { rhoMax: RHO_MAX }), cb = RL.contradictionsOf(S, b.top, X, { rhoMax: RHO_MAX });
      const key = (c) => c.triples.map((t) => [t.a, t.b, t.c].join('.')).sort().join(' ');
      // (a triple all of whose crossings the rule answers is consistent under both signs or under neither: so the two
      // lists can differ only by triples with a crossing where the pile answers)
      const answered = (ans, t) => t.xs.every((q) => ans.asked[q]);
      const onlyA = ca.triples.filter((t) => !cb.triples.some((u) => u.a === t.a && u.b === t.b && u.c === t.c)), onlyB = cb.triples.filter((t) => !ca.triples.some((u) => u.a === t.a && u.b === t.b && u.c === t.c));
      rep.reversal.push({ state: [i, j], name, same: key(ca) === key(cb) && a.fellBack === b.fellBack && ca.within === cb.within, found: ca.triples.length, undef: a.fellBack, differAnswered: onlyA.filter((t) => answered(a, t)).length + onlyB.filter((t) => answered(b, t)).length, differ: onlyA.length + onlyB.length, leastA: ca.least, leastB: cb.least });
    };
    same(RL.cycle(1), RL.cycle(-1), 'cycle +1 / -1');
    same(RL.direction(1), RL.direction(-1), 'direction +1 / -1');
    same(RL.direction(1, true), RL.direction(-1, true), 'direction fused +1 / -1');
    same(RL.alternating(null, 1), RL.alternating(null, -1), 'alternating +1 / -1');
    for (const b of [0, 1, 2]) for (const [top, s] of [[false, 1], [true, -1], [false, -1]]) same(RL.clothAndBinder(b, true, 1), RL.clothAndBinder(b, top, s), `binder ${b}: top +1 / ${top ? 'top' : 'bottom'} ${s > 0 ? '+1' : '-1'}`);
    const p = RL.answersOf(S, RL.alternating(null, 1), X), m = RL.answersOf(S, RL.alternating(null, -1), X);
    let bad = 0, asked = 0;
    X.forEach((x, q) => { if (!p.asked[q]) { if (p.top[q] !== m.top[q]) bad++; return; } asked++; if (m.top[q] !== flip(x, p.top[q])) bad++; });
    rep.flips.push({ state: [i, j], asked, bad });
  }
  const sw = [...runSweep(sig, 'len', Math.floor(g.nT / 3), g), ...runSweep(sig, 'tw', Math.floor(g.nL / 2), g)];
  rep.following = sw.map((e) => ({ s: e.s, dir: e.dir, nsub: e.nsub, ambiguous: e.ambiguous, worst: e.worst, matched: e.matched, inDisc: e.inDisc, unmatched: e.unmatched, newAtB: e.newAtB, enter: e.entering, leave: e.leaving, cycle: e.changes && e.changes.cycle, direction: e.changes && e.changes.direction, alt: e.pinned && e.pinned.alternating, altRaw: e.changes && e.changes.alternating, error: e.error }));
  return rep;
}

// ---------------------------------------------------------------------------------------------------------------
// points on three lines, and the census beside this tool

// (distances by hyp.js dist, 2 asinh(|p - q| / 2): acosh of the inner product loses small distances far from the
// middle, where a cone point met by three lines came out up to 1e-6 away from itself)
const readRows = (file) => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

/**
 * The points of the window (within RX) that lie on three lines or more, at every grid state of the states files in
 * dir where there is one: the colours (types) of their lines, the ranks by length of the classes where three colours
 * meet, and whether the point is a copy of a point feature (a cone point) or not.
 *
 * At each such point off the features, whether it is the centre of a hidden half turn (a motion of the plane that
 * carries the picture to itself but is not in the surface's group: on a sphere with cone points t,t,u,u the
 * involution exchanging the two of each order; results/dynamics.md's report, section 2.7): the half turn about the
 * point is applied to the point features within 2 of it (each must land on a point feature: which letter goes to
 * which) and to the lines within 1.5 (each must land on a line: of its own class or another); lines whose image falls
 * outside the listed ones (near the rim of the scene) are counted apart. On a line through the point that passes
 * through point features: whether the point is the midpoint of the nearest two, one on each side.
 */
export function pointsMode(sig, g, dir) {
  const Ls = lengthsOf(g), Ts = twistsOf(g), head = `states-${slug(sig)}-${g.nL}x${g.nT}-`;
  const rows = fs.readdirSync(dir).filter((f) => f.startsWith(head) && f.endsWith('.jsonl')).flatMap((f) => readRows(path.join(dir, f)));
  const look = rows.filter((e) => !e.error && e.multi > 0).sort((a, b) => a.i - b.i || a.j - b.j);
  // (on a sphere with four points the page paints each of the three types in its own colour; elsewhere it may paint
  // several types alike, so colours are counted by the colour the page paints, and the kinds are listed by type)
  const kinds = {}, ranks = {}, out = { sig, grid: [g.nL, g.nT], states: rows.length, looked: look.length, withThreeColours: 0, withThreeColoursOffFeatures: 0, withThreeTypes: 0, kinds, ranksWhereThreeColoursMeet: ranks };
  const centres = { points: 0, featuresMatched: 0, featuresOutside: 0, letters: {}, linesOwnClass: 0, linesOtherClass: 0, linesOutside: 0, midpoint: 0, notMidpoint: 0, pointsAllMatched: 0 };
  out.centres = centres;
  for (const e of look) {
    const S = sceneAt(addressAt(sig, Ls[e.i], Ts[e.j])), V = verticesOf(crossingsOf(S.lines, RX));
    const byK = new Map(S.classes.map((c) => [c.k, c])), rankOf = new Map([...S.classes].sort((a, b) => a.len - b.len || a.k - b.k).map((c, r) => [c.k, r]));
    let three = false, off = false, threeT = false;
    for (const v of V.V) {
      if (v.lines.length < 3) continue;
      const ks = [...new Set(v.lines.map((i) => S.lines[i].k))], ts = [...new Set(ks.map((k) => byK.get(k).type))], cs = new Set(ks.map((k) => byK.get(k).colour));
      const typed = ts.every((t) => t !== null && t !== undefined), at = (S.points || []).some((pt) => hypDist(v.p, pt.p) < 1e-6);
      const key = `${v.lines.length} lines, ${typed ? 'types ' + ts.sort((a, b) => a - b).join('') : 'no types'}, ${cs.size} colour${cs.size === 1 ? '' : 's'}, ${at ? 'at a point feature' : 'off the features'}`;
      kinds[key] = (kinds[key] || 0) + 1;
      if (typed && ts.length >= 3) threeT = true;
      if (cs.size >= 3) {
        three = true;
        if (!at) off = true;
        const rk = 'ranks ' + ks.map((k) => rankOf.get(k)).sort((a, b) => a - b).join(',');
        ranks[rk] = (ranks[rk] || 0) + 1;
      }
      if (!at) {
        // the half turn about v
        const H = halfTurn(v.p);
        let bad = 0;
        centres.points++;
        for (const q of S.points || []) {
          if (hypDist(q.p, v.p) > 2) continue;
          const im = apply(H, q.p), hit = S.points.find((r) => hypDist(r.p, im) < 1e-6);
          if (!hit) { centres.featuresOutside++; continue; }
          centres.featuresMatched++;
          const m = `${q.letter}${q.order} to ${hit.letter}${hit.order}`;
          centres.letters[m] = (centres.letters[m] || 0) + 1;
        }
        for (const l of S.lines) {
          if (Math.asinh(Math.abs(sideOf(l.n, v.p))) > 1.5) continue;
          const im = unitLn(apply(H, l.n)), hit = S.lines.find((r) => sameLine(r.n, im, 1e-6));
          if (!hit) centres.linesOutside++; else if (hit.k === l.k) centres.linesOwnClass++; else { centres.linesOtherClass++; bad++; }
        }
        if (!bad) centres.pointsAllMatched++;
        for (const i of v.lines) {
          const n = S.lines[i].n, on = (S.points || []).filter((q) => !q.cusp && Math.abs(sideOf(n, q.p)) < 1e-7 * Math.max(1, q.p[2]));
          if (!on.length) continue;
          // (the two sides of v along the line: the sign of <t, q> for t the line's direction at v)
          const t = [n[1] * v.p[2] - n[2] * v.p[1], n[2] * v.p[0] - n[0] * v.p[2], -(n[0] * v.p[1] - n[1] * v.p[0])];
          const d1 = on.filter((q) => sideOf(t, q.p) > 0).map((q) => hypDist(q.p, v.p)), d2 = on.filter((q) => sideOf(t, q.p) < 0).map((q) => hypDist(q.p, v.p));
          if (!d1.length || !d2.length) continue;
          if (Math.abs(Math.min(...d1) - Math.min(...d2)) < 1e-6) centres.midpoint++; else centres.notMidpoint++;
        }
      }
    }
    if (three) out.withThreeColours++;
    if (off) out.withThreeColoursOffFeatures++;
    if (threeT) out.withThreeTypes++;
  }
  return out;
}

/**
 * results/dynamics.md's census beside this tool, on one of its 2345 lines: its own sweep (math/dynamics/small.mjs: a
 * Follower of dyn.mjs carries the page's weave from step to step, so a class that came into sight fades out as the page
 * fades it) and this tool's line file of the same states (each opened afresh, as the page opens an address): the
 * number of classes in sight at each step.
 */
export async function censusMode({ dir: kind, seed, lineFile, dyn = CENSUS_DYN }) {
  process.env.AGF_REPO = process.env.AGF_REPO || path.resolve(STUDY, '../..');      // (dyn.mjs reads the page from there)
  const D = await import(dyn);
  const ours = readRows(lineFile).sort((a, b) => a.s - b.s), n = ours.length - 1;
  const m = D.surface('2345', { seed }), F = new D.Follower(m);
  F.deep();
  const range = kind === 'len' ? D.rangeOf(m) : { lo: -0.5, hi: 0.5 };
  const out = { sig: '2345', seed, dir: kind, from: range.lo, to: range.hi, steps: n + 1, censusMore: 0, censusFewer: 0, same: 0, threeOrMoreCensus: 0, threeOrMoreHere: 0, valueOff: 0, first: [] };
  for (let i = 0; i <= n; i++) {
    const v = range.lo + ((range.hi - range.lo) * i) / n;
    if (Math.abs(v - (kind === 'len' ? ours[i].L : ours[i].T)) > 1e-4) out.valueOff++;
    if (kind === 'len') D.setLen(m, '1', v, true); else D.setTw(m, '1', v, true);
    D.refresh(m); F.step();
    const t = F.inSight().length, o = ours[i].classes.length;
    if (t >= 3) out.threeOrMoreCensus++;
    if (o >= 3) out.threeOrMoreHere++;
    if (t > o) out.censusMore++; else if (t < o) out.censusFewer++; else out.same++;
    if (t !== o && out.first.length < 5) out.first.push({ at: +v.toFixed(4), census: t, here: o });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// merge: the facts and the table

/**
 * The table's rows: a rule with its signs folded together (and, for cloth and binder, the binder over or under).
 * label and needs are the table's words (TeX allowed); lib/rules.mjs's own `needs` goes into the facts.
 */
export const ROWS = [
  { id: 'pile', fam: 0, variants: ['pile'], label: 'pile, the page’s', needs: 'nothing: a pile of the colours, one a layer, in the page’s order' },
  { id: 'cycle', fam: 0, variants: ['cycle', 'cycle-'], label: 'cycle \\((\\pm1)\\)', needs: 'four point features; each class of a type 0 (PQ|RS), 1 (PR|QS) or 2 (PS|QR)' },
  { id: 'direction', fam: 0, variants: ['direction', 'direction-'], label: 'direction \\((\\pm1)\\)', needs: 'two classes or more with P‑sides: separating, no point feature on their lines' },
  { id: 'directionFused', fam: 0, variants: ['directionFused', 'directionFused-'], label: 'direction \\((\\pm1)\\), one type in one fill', needs: 'as direction; two bands of one type are one fill' },
  { id: 'binder0', fam: 0, variants: ['binder0', 'binder0-', 'binder0u', 'binder0u-'], label: 'cloth and binder, PQ|RS binds', needs: 'as cycle; the two cloth types with P‑sides; the binder (here blue) over or under all' },
  { id: 'binder1', fam: 0, variants: ['binder1', 'binder1-', 'binder1u', 'binder1u-'], label: 'cloth and binder, PR|QS binds', needs: 'as above (vermilion binds)' },
  { id: 'binder2', fam: 0, variants: ['binder2', 'binder2-', 'binder2u', 'binder2u-'], label: 'cloth and binder, PS|QR binds', needs: 'as above (purple binds)' },
  { id: 'alternating', fam: 1, variants: ['alternating', 'alternating-'], label: 'alternating \\((\\pm1)\\)', needs: 'lines in general position: two through a point at most' },
  { id: 'tiers', fam: 1, variants: ['tiers'], label: 'tiers of two', needs: 'the ranks by length; lines of one tier in general position' },
  { id: 'wovenPair', fam: 1, variants: ['wovenPair'], label: 'woven pair', needs: 'two classes in sight that cross' },
];
const VARIANT_WORDS = { '': '+1', '-': '−1', u: 'binder under, +1', 'u-': 'binder under, −1' };
const variantWord = (row, v) => (v === row.id ? (row.id.startsWith('binder') ? 'binder over, +1' : '+1') : row.id.startsWith('binder') ? { '-': 'binder over, −1', u: 'binder under, +1', 'u-': 'binder under, −1' }[v.slice(row.id.length)] : VARIANT_WORDS[v.slice(row.id.length)]);

const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const pctText = (x) => (!(x > 0) ? '0%' : x < 0.001 ? '<0.1%' : (100 * x).toFixed(x < 0.1 ? 1 : 0) + '%');
const rhoText = (r) => (r === null || r === undefined ? '&gt;4' : r < 1e-9 ? '0' : r < 0.01 ? String(+r.toPrecision(1)) : r.toFixed(2));
const intText = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const range = (a) => (a.length ? [Math.min(...a), Math.max(...a)] : null);
const median = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.floor((b.length - 1) / 2)]; };

/** Per variant and surface, over the states where the rule applies: definedness and clearance. */
function stateStats(list, v) {
  const r = (e) => e.rules[v], ok = list.filter((e) => r(e).ok), not = list.filter((e) => !r(e).ok);
  const whyNot = {}, whyUndef = {};
  for (const e of not) whyNot[r(e).whyNot] = (whyNot[r(e).whyNot] || 0) + 1;
  for (const e of ok) for (const [k, n] of Object.entries(r(e).whyUndef || {})) whyUndef[k] = (whyUndef[k] || 0) + n;
  const withX = ok.filter((e) => e.crossings > 0), X = sum(ok, (e) => e.crossings), U = sum(ok, (e) => r(e).undef);
  let best = null;
  for (const e of ok) if (r(e).least !== null && (best === null || r(e).least < r(best).least)) best = e;
  const failing = ok.filter((e) => r(e).within > 0);
  return {
    states: list.length, applies: ok.length, whyNot, crossings: X, undefined: U, undefShare: X ? U / X : 0,
    undefShareMostAtAState: withX.length ? Math.max(...withX.map((e) => r(e).undef / e.crossings)) : 0,
    statesWithCrossings: withX.length, statesAllAnswered: withX.filter((e) => r(e).undef === 0).length, whyUndef,
    least: best ? r(best).least : null,
    leastAt: best ? { i: best.i, j: best.j, L: best.L, T: best.T, address: best.address, ...r(best).at } : null,
    failing: failing.length, failingAtAPoint: failing.filter((e) => r(e).at && r(e).at.concurrent).length,
    failingStates: failing.map((e) => [e.i, e.j]),
    near: ok.filter((e) => r(e).near > 0).length, inconsistent: ok.filter((e) => r(e).found > 0).length,
  };
}

/**
 * Why a rule's picture may change at a step, the first of its list that holds: a class enters or leaves the window,
 * two classes swap lengths, two classes in sight have one length (a tie, broken by the scene's numbering), the woven
 * pair changes, the page's pile changes order, a triangle turns inside out (a triple point); else none. A rule hears
 * only what it reads: alternating no ranks (but the pile, where it says nothing), tiers no pile.
 */
const CAUSE_LISTS = { alternating: ['classes', 'triple point', 'pile'], tiers: ['classes', 'swap', 'tie'], wovenPair: ['classes', 'swap', 'tie', 'pair', 'pile'] };
const HOLDS = { classes: (e) => !!(e.entering || e.leaving || e.split), swap: (e) => e.swap, tie: (e) => e.ties > 0, pair: (e) => e.pairChanged, pile: (e) => e.pileChanged, 'triple point': (e) => e.events.turned > 0 };
const causesFor = (rule) => [...(CAUSE_LISTS[rule] || ['classes', 'pile']), 'none'];
const causeOf = (e, rule) => causesFor(rule).find((c) => c === 'none' || HOLDS[c](e));

/** Per rule (VARIANTS id) and surface: the steps at which some matched crossing changes its top band, among the steps
 * whose two states both have the rule defined (rule.applies). */
function jumpStats(edges, rule, defined) {
  const ok = edges.filter((e) => !e.error && defined(e)), pinned = PINNED.includes(rule);
  const cnt = (e) => (pinned ? e.pinned[rule] : e.changes[rule]), asked = (e) => (pinned ? e.pinnedAsked[rule] : e.changesAsked[rule]);
  const jumps = ok.filter((e) => cnt(e) > 0), byCause = Object.fromEntries(causesFor(rule).map((c) => [c, 0]));
  for (const e of jumps) byCause[causeOf(e, rule)]++;
  let most = null;
  for (const e of ok) if (e.matched && (!most || cnt(e) / e.matched > cnt(most) / most.matched)) most = e;
  const out = {
    steps: ok.length, errors: edges.filter((e) => e.error).length, stepsWithAJump: jumps.length, changed: sum(ok, cnt), matched: sum(ok, (e) => e.matched),
    byCause, askedSteps: ok.filter((e) => asked(e) > 0).length, askedChanged: sum(ok, asked),
    mostAtAStep: most && cnt(most) ? { share: +(cnt(most) / most.matched).toFixed(4), changed: cnt(most), matched: most.matched, dir: most.dir, from: most.from, to: most.to, cause: causeOf(most, rule) } : null,
  };
  if (pinned) out.unpinned = { stepsWithAJump: ok.filter((e) => e.changes[rule] > 0).length, changed: sum(ok, (e) => e.changes[rule]) };
  return out;
}

/** sha256 of a file (provenance: the library and the page's modules this run read). */
function hashOf(file) {
  try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16); } catch { return null; }
}

/** The census's own report of its 2345 lines (math/dynamics/data/small.txt), keyed 'len|seed' and 'tw|seed'. */
function readCensus(file) {
  const out = {};
  let txt;
  try { txt = fs.readFileSync(file, 'utf8'); } catch { return out; }
  let cur = null;
  for (const line of txt.split('\n')) {
    const h = /^2345 seed (\d+) (Length|Twist) 1: (\d+) steps; three classes or more in sight at (\d+)/.exec(line);
    if (h) { cur = out[`${h[2] === 'Length' ? 'len' : 'tw'}|${h[1]}`] = { seed: +h[1], dir: h[2] === 'Length' ? 'len' : 'tw', steps: +h[3], threeOrMore: +h[4] }; continue; }
    if (!/^\s/.test(line)) { cur = null; continue; }
    if (!cur) continue;
    let r;
    if ((r = /alternating, everything in sight: steps at which a cyclic triangle's three bands have a point in common (\d+)/.exec(line))) cur.alternatingSteps = +r[1];
    if ((r = /three colours, everything in sight: .*?least slack ([\d.]+) at ([-\d.]+) \(classes ([\d ]+)\); steps with a point in common (\d+)/.exec(line))) Object.assign(cur, { cycleLeast: +r[1], cycleLeastAt: +r[2], cycleLeastClasses: r[3], cycleSteps: +r[4] });
    if ((r = /three colours, the three shortest: .*?least slack ([\d.]+) at ([-\d.]+) \(classes ([\d ]+)\); steps with a point in common (\d+)/.exec(line))) Object.assign(cur, { shortestLeast: +r[1], shortestLeastAt: +r[2], shortestSteps: +r[4] });
  }
  return out;
}

export function merge({ dir, grid = '31x25', factsFile = path.join(STUDY, 'data/facts/rules.json'), tableFile = path.join(STUDY, 'data/tables/rules.html'), censusFile = CENSUS_TXT }) {
  const g = gridOf(grid), tag = `-${g.nL}x${g.nT}-`, Ls = lengthsOf(g), Ts = twistsOf(g), nSteps = g.nT * (g.nL - 1) + g.nL * (g.nT - 1);
  const names = fs.readdirSync(dir), read = (f) => readRows(path.join(dir, f)), readOne = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const stMap = new Map(), edMap = new Map();
  for (const f of names.filter((f) => f.startsWith('states-') && f.includes(tag) && f.endsWith('.jsonl'))) for (const e of read(f)) stMap.set(`${e.sig}|${e.i}|${e.j}`, e);
  for (const f of names.filter((f) => f.startsWith('sweeps-') && f.includes(tag) && f.endsWith('.jsonl'))) for (const e of read(f)) edMap.set(`${e.sig}|${e.dir}|${e.which}|${e.s}`, e);
  const lines = names.filter((f) => f.startsWith('line-') && f.endsWith('.jsonl')).sort().map((f) => ({ file: f, rows: read(f) }));
  const checks = names.filter((f) => f.startsWith('check-') && f.endsWith('.json')).sort().map(readOne);
  const points = Object.fromEntries(names.filter((f) => f.startsWith('points-') && f.endsWith(`-${g.nL}x${g.nT}.json`)).map(readOne).map((p) => [p.sig, p]));
  const sights = names.filter((f) => f.startsWith('census-') && f.endsWith('.json')).map(readOne);
  const census = readCensus(censusFile);
  const states = {}, edges = {};
  for (const sig of SURFACES) { states[sig] = []; edges[sig] = []; }
  for (const e of stMap.values()) states[e.sig] && states[e.sig].push(e);
  for (const e of edMap.values()) edges[e.sig] && edges[e.sig].push(e);
  const missing = SURFACES.filter((s) => states[s].length !== g.nL * g.nT || edges[s].length !== nSteps).map((s) => `${s}: ${states[s].length} states, ${edges[s].length} steps`);
  if (missing.length) console.warn('merge: incomplete: ' + missing.join('; '));

  // ---- the surfaces
  const surfaces = {};
  for (const sig of SURFACES) {
    const ok = states[sig].filter((e) => !e.error), n3 = ok.filter((e) => e.classes.length >= 3), two = ok.filter((e) => e.classes.length >= 2);
    const c = cardOf(sig);
    // (on a sphere with four points, the states with three classes or more in sight by the types of those classes,
    // e.g. '0,1,2' one of each, '0,1,1,2' type 1 twice: how many, and at how many some point lies on three lines)
    const fourPoints = ok.every((e) => e.classes.every((k) => k.type === 0 || k.type === 1 || k.type === 2));
    const byTypes = {};
    if (fourPoints) for (const e of n3) {
      const key = e.classes.map((k) => k.type).sort((a, b) => a - b).join(',');
      byTypes[key] ||= { states: 0, withAPointOnThreeLines: 0 };
      byTypes[key].states++;
      if (e.multi > 0) byTypes[key].withAPointOnThreeLines++;
    }
    surfaces[sig] = {
      card: { no: c.no, kind: c.kind, length0: c.len0, twist0: c.tw0, opening: c.base },
      states: states[sig].length, errors: states[sig].length - ok.length,
      classesInSight: range(ok.map((e) => e.classes.length)), statesNoClass: ok.filter((e) => !e.classes.length).length,
      statesOneClass: ok.filter((e) => e.classes.length === 1).length, statesThreeOrMore: n3.length,
      mostLinesThroughAPoint: Math.max(0, ...ok.map((e) => e.most)), statesWithAPointOnThreeLines: ok.filter((e) => e.multi > 0).length,
      ofThoseWithThreeClasses: n3.filter((e) => e.multi > 0).length,
      byTypesInSight: fourPoints ? byTypes : null,
      twoShortestDoNotCross: two.length && two[0].twoShortestCross !== undefined ? { states: two.filter((e) => e.twoShortestCross === false).length, of: two.length } : null,
      noClassAt: ok.filter((e) => !e.classes.length).map((e) => [e.L, e.T]),
      // (points mode: the colours of the lines through those points)
      pointsOnThreeLines: points[sig] ? { looked: points[sig].looked, withThreeColours: points[sig].withThreeColours, withThreeColoursOffFeatures: points[sig].withThreeColoursOffFeatures, kinds: points[sig].kinds, ranksWhereThreeColoursMeet: points[sig].ranksWhereThreeColoursMeet, centres: points[sig].centres || null } : null,
    };
  }

  // ---- the rules: definedness and clearance (every variant), jumps (the variants swept, over the steps whose two
  // states both have the rule defined)
  const stAt = Object.fromEntries(SURFACES.map((sig) => [sig, new Map(states[sig].map((e) => [e.i + '|' + e.j, e]))]));
  const ends = (e) => (e.dir === 'len' ? [[e.s - 1, e.which], [e.s, e.which]] : [[e.which, e.s - 1], [e.which, e.s]]);
  const bothDefined = (sig, v) => (e) => ends(e).every(([i, j]) => { const s = stAt[sig].get(i + '|' + j); return s && !s.error && s.rules[v].ok; });
  const rules = {}, libRules = Object.fromEntries(ALL_VARIANTS.map(([id, make]) => { const r = make(); return [id, { name: r.name, needs: r.needs, words: r.words }]; }));
  for (const row of ROWS) {
    const R = { label: row.label, needs: row.needs, lib: libRules[row.variants[0]], variants: {}, bySurface: {}, jumps: {} };
    for (const v of row.variants) R.variants[v] = { ...libRules[v], word: variantWord(row, v), bySurface: Object.fromEntries(SURFACES.map((sig) => [sig, stateStats(states[sig].filter((e) => !e.error), v)])) };
    for (const sig of SURFACES) {
      const all = row.variants.map((v) => R.variants[v].bySurface[sig]), key = (s) => [s.applies, s.undefined, rhoText(s.least), s.failing].join('|');
      const { failingStates, ...main } = all[0];
      R.bySurface[sig] = { ...main, variantsAgree: all.every((s) => key(s) === key(all[0])), others: row.variants.slice(1).map((v, u) => ({ v, word: variantWord(row, v), least: all[u + 1].least, failing: all[u + 1].failing, undefShare: all[u + 1].undefShare, applies: all[u + 1].applies })).filter((o, u) => key(all[u + 1]) !== key(all[0])) };
      R.jumps[sig] = jumpStats(edges[sig], row.id, bothDefined(sig, row.id));
    }
    for (const v of row.variants) for (const sig of SURFACES) delete R.variants[v].bySurface[sig].failingStates;
    rules[row.id] = R;
  }

  // ---- triple points and the other things a step can do
  const steps = {};
  for (const sig of SURFACES) {
    const ok = edges[sig].filter((e) => !e.error), quiet = ok.filter((e) => !e.entering && !e.leaving && !e.split);
    const perSweep = (dir, f) => { const by = new Map(); for (const e of ok.filter((x) => x.dir === dir)) by.set(e.which, (by.get(e.which) || 0) + f(e)); return range([...by.values()]); };
    const ev = (f) => sum(ok, (e) => e.events[f]);
    const enter = ok.filter((e) => e.entering >= 1 && !e.leaving && !e.split && !e.events.turned && e.matched > 0);
    const enterSweeps = new Map(), enterAsked = enter.filter((e) => e.matchedAsked && e.matchedAsked.alternating > 0);
    for (const e of enter) { const k = e.dir + e.which; const a = enterSweeps.get(k) || [0, 0]; a[0] += e.pinned.alternating; a[1] += e.matched; enterSweeps.set(k, a); }
    const swapSteps = ok.filter((e) => e.swap && !e.entering && !e.leaving && !e.split && e.matched > 0), tierSwaps = swapSteps.filter((e) => e.tiersChanged);
    const still = (e) => !e.entering && !e.leaving && !e.split, triple = ok.filter((e) => e.events.turned > 0), two = ok.filter((e) => still(e) && e.classesA === 2 && e.classesB === 2);
    const sweepsWith = (dir, f) => new Set(ok.filter((e) => e.dir === dir && f(e)).map((e) => e.which)).size;
    steps[sig] = {
      steps: ok.length, errors: edges[sig].length - ok.length,
      following: { nsub: Object.fromEntries([8, 16, 32, 64].map((n) => [n, ok.filter((e) => e.nsub === n).length])), ambiguous: sum(ok, (e) => e.ambiguous), worstRatio: Math.max(0, ...ok.map((e) => e.worst)),
        inDisc: sum(ok, (e) => e.inDisc), matched: sum(ok, (e) => e.matched), notFollowed: sum(ok, (e) => e.unmatched.notFollowed), goneAtB: sum(ok, (e) => e.unmatched.goneAtB), noCrossing: sum(ok, (e) => e.unmatched.noCrossing), newAtB: sum(ok, (e) => e.newAtB) },
      classesChange: ok.filter((e) => e.entering || e.leaving || e.split).length, split: ok.filter((e) => e.split).length, swaps: ok.filter((e) => e.swap).length,
      pileChanges: ok.filter((e) => e.pileChanged).length, pairChanges: ok.filter((e) => e.pairChanged).length,
      pairChangesPerSweep: { len: perSweep('len', (e) => (e.pairChanged ? 1 : 0)), tw: perSweep('tw', (e) => (e.pairChanged ? 1 : 0)) },
      // (the woven pair changing while the classes in sight stay: a swap or a tie of lengths)
      pairChangesWithoutAClassChange: ok.filter((e) => e.pairChanged && still(e)).length,
      pairChangesPerSweepWithoutAClassChange: { len: perSweep('len', (e) => (e.pairChanged && still(e) ? 1 : 0)), tw: perSweep('tw', (e) => (e.pairChanged && still(e) ? 1 : 0)) },
      tripleSteps: triple.length, turned: ev('turned'), turnedOfThreeTypes: ev('turned3'), turnedOfThreeColours: ev('turned3c'), turnedAmongThreeShortest: ev('turnedShort'),
      judged: ev('judged'), standing: ev('standing'), mixed: ev('mixed'),
      tripleStepsPerSweep: { len: perSweep('len', (e) => (e.events.turned ? 1 : 0)), tw: perSweep('tw', (e) => (e.events.turned ? 1 : 0)) },
      sweepsWithATriplePoint: { len: sweepsWith('len', (e) => e.events.turned > 0), tw: sweepsWith('tw', (e) => e.events.turned > 0), lenOf: g.nT, twOf: g.nL },
      tripleStepsWithoutAClassChange: triple.filter(still).length,
      tripleStepsWithoutASwapTieOrClassChange: triple.filter((e) => still(e) && !e.swap && !e.ties).length,
      tripleStepsAt: triple.length <= 40 ? triple.map((e) => ({ dir: e.dir, from: e.from, to: e.to, turned: e.events.turned, classChange: !still(e) })) : null,
      // two classes in sight at both ends and no class entering or leaving: what alternating does there
      twoClassSteps: { steps: two.length, alternatingChanged: sum(two, (e) => e.pinned.alternating), alternatingChangedAsked: sum(two, (e) => e.pinnedAsked.alternating) },
      ambiguousAt: ok.filter((e) => e.ambiguous > 0).map((e) => ({ dir: e.dir, from: e.from, to: e.to, ambiguous: e.ambiguous, nsub: e.nsub, matched: e.matched })),
      // alternating against the turned triangles, at the steps where no class enters or leaves
      alternatingVsTurned: { both: sum(quiet, (e) => e.events.both), onlyRule: sum(quiet, (e) => e.events.onlyRule), onlyTurned: sum(quiet, (e) => e.events.onlyTurned),
        tripleStepsWithoutAJump: quiet.filter((e) => e.events.turned > 0 && !e.pinnedAsked.alternating).length },
      alternatingAtAnEntry: enter.length ? { steps: enter.length, share: range(enter.map((e) => +(e.pinned.alternating / e.matched).toFixed(4))), median: +median(enter.map((e) => e.pinned.alternating / e.matched)).toFixed(4),
        perSweep: range([...enterSweeps.values()].filter((a) => a[1]).map((a) => +(a[0] / a[1]).toFixed(4))),
        // (only the crossings the rule itself answers at both states: the pile's are left out)
        askedShare: enterAsked.length ? range(enterAsked.map((e) => +(e.pinnedAsked.alternating / e.matchedAsked.alternating).toFixed(4))) : null,
        askedMedian: enterAsked.length ? +median(enterAsked.map((e) => e.pinnedAsked.alternating / e.matchedAsked.alternating)).toFixed(4) : null } : null,
      tiersAtASwap: swapSteps.length ? { steps: swapSteps.length, share: range(swapSteps.map((e) => +(e.pinned.tiers / e.matched).toFixed(4))), median: +median(swapSteps.map((e) => e.pinned.tiers / e.matched)).toFixed(4), withoutAChange: swapSteps.filter((e) => !e.pinned.tiers).length } : null,
      // (the swaps that move a class from one tier to another: ranks 2 and 3, 4 and 5, ...)
      tiersAtATierSwap: tierSwaps.length ? { steps: tierSwaps.length, share: range(tierSwaps.map((e) => +(e.pinned.tiers / e.matched).toFixed(4))), median: +median(tierSwaps.map((e) => e.pinned.tiers / e.matched)).toFixed(4), withoutAChange: tierSwaps.filter((e) => !e.pinned.tiers).length } : null,
      // the controls: a rule that reads only types, P-sides and the pile changes nothing where it answers at both states
      controls: Object.fromEntries(['cycle', 'direction', 'directionFused', 'binder0', 'binder1', 'binder2'].map((r) => [r, sum(ok, (e) => e.changesAsked[r])])),
      pileWithoutAReason: sum(ok.filter((e) => !e.pileChanged && !e.entering && !e.leaving && !e.split), (e) => e.changes.pile),
      tieSteps: ok.filter((e) => e.ties > 0).length,
      tiersAtQuietSteps: sum(ok.filter((e) => !e.swap && !e.ties && !e.tiersChanged && !e.entering && !e.leaving && !e.split), (e) => e.pinned.tiers),
      tiersAtTriplePoints: sum(ok.filter((e) => e.events.turned > 0 && !e.swap && !e.ties && !e.entering && !e.leaving && !e.split), (e) => e.pinned.tiers),
      pairAtQuietSteps: sum(ok.filter((e) => !e.pairChanged && !e.pileChanged && !e.swap && !e.ties && !e.entering && !e.leaving && !e.split), (e) => e.pinned.wovenPair),
    };
  }

  // ---- Twist -1/2 and +1/2 are a full Twist apart: the same picture line for line, so the same verdicts
  // (as the page opens each address: the classes in sight, by length and colour; then the crossings in the window and
  // every rule's verdicts, which also depend on where the page puts the middle)
  const fullTwist = {};
  for (const sig of SURFACES) {
    const at = new Map(states[sig].map((e) => [e.i + '|' + e.j, e]));
    let same = 0, of = 0, sameClasses = 0;
    const classesDiffer = [], verdictsDiffer = [];
    for (let i = 0; i < g.nL; i++) {
      const a = at.get(i + '|0'), b = at.get(i + '|' + (g.nT - 1));
      if (!a || !b || a.error || b.error) continue;
      of++;
      const cls = (e) => e.classes.map((c) => `${c.len}/${c.type}`).sort().join(' ');
      const sig1 = (e) => [e.classes.length, e.crossings, e.most, ...ALL_VARIANTS.map(([v]) => [e.rules[v].ok, e.rules[v].undef, rhoText(e.rules[v].least), e.rules[v].within].join(','))].join('|');
      if (cls(a) === cls(b)) sameClasses++; else classesDiffer.push({ L: a.L, atMinus: a.classes.map((c) => c.len), atPlus: b.classes.map((c) => c.len) });
      if (sig1(a) === sig1(b)) same++; else verdictsDiffer.push({ L: a.L, crossings: [a.crossings, b.crossings] });
    }
    fullTwist[sig] = { of, sameClasses, sameVerdicts: same, classesDiffer, verdictsDiffer };
  }

  // ---- the fine lines beside results/dynamics.md's 2345 census
  // (each line beside the census's report of it, math/dynamics/data/small.txt, and beside its own sweep of the same
  // states, census mode: the classes in sight)
  const fine = lines.map(({ file, rows }) => {
    const ok = rows.filter((e) => !e.error), r = (v) => ok.filter((e) => e.rules[v] && e.rules[v].ok);
    const lst = (v) => { const a = r(v).map((e) => e.rules[v].least).filter((x) => x !== null); return a.length ? +Math.min(...a).toPrecision(4) : null; };
    const fail = (v) => r(v).filter((e) => e.rules[v].within > 0);
    const dir = ok[0] && ok[0].dir, fix = ok[0] && ok[0].fix, seed = SEEDS.findIndex(([L, T]) => (dir === 'len' ? T : L) === fix);
    const sight = sights.find((c) => c.dir === dir && c.seed === seed);
    return { file, sig: ok[0] && ok[0].sig, dir, fix, seed, states: rows.length, errors: rows.length - ok.length, withThreeClasses: ok.filter((e) => e.classes.length >= 3).length,
      cycle: { least: lst('cycle'), failing: fail('cycle').length, failingAt: range(fail('cycle').map((e) => (e.dir === 'len' ? e.L : e.T))) },
      alternating: { least: lst('alternating'), failing: fail('alternating').length },
      census: census[`${dir}|${seed}`] || null,
      sight: sight ? { censusMore: sight.censusMore, censusFewer: sight.censusFewer, same: sight.same, threeOrMoreCensus: sight.threeOrMoreCensus, threeOrMoreHere: sight.threeOrMoreHere, valueOff: sight.valueOff, first: sight.first } : null };
  }).sort((a, b) => (a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : a.seed - b.seed));

  // ---- the self-checks (check mode)
  const checkSummary = checks.map((c) => ({ sig: c.sig, addressesSame: c.addresses.every((a) => a.same), reversalDifferAnswered: sum(c.reversal, (r) => r.differAnswered), reversalDiffer: sum(c.reversal, (r) => r.differ), flipsBad: sum(c.flips, (f) => f.bad), flipsAsked: sum(c.flips, (f) => f.asked), followingAmbiguous: sum(c.following.filter((f) => !f.error), (f) => f.ambiguous), followingErrors: c.following.filter((f) => f.error).length }));

  const facts = {
    about: 'The interlacing rules of SPEC section 4 under the sliders: for ten surfaces and every rule, over a grid of the first cut with a Twist, whether the rule is defined, the share of crossings it leaves to the pile, the least clearance of an inconsistent triple, the states where it cannot be laid (rho <= 1), and the top bands that jump between neighbouring states. tools/rules-sweep.mjs (work order rules-sweep); computed on the mini, merged here.',
    status: 'computed',
    grid: { ...g, lengths: Ls.map((x) => +x.toFixed(4)), twists: Ts.map((x) => +x.toFixed(4)), states: g.nL * g.nT, steps: nSteps, note: 'Lengths log-spaced, Twists evenly spaced (the census range; the order gave no range). A state is the page address of the surface cut into pants as generic(sig, 0) does, with the first card that has a Length and a Twist set to (L, T); the other cuts stay as the page opens them.' },
    window: { classes: "the page's window (weave.js: CUT 1.9, FADE0 1.35)", widths: "the page's half-widths at a 541 px pane (lib/engine.mjs sceneOf, widths 'page')", crossingsWithin: RX, jumpsWithin: RJ, rhoSearchedUpTo: RHO_MAX },
    method: {
      undefined: "answersOf: crossings where the rule says nothing, left to the page's pile (and counted); over the states where rule.applies(S).ok",
      leastRho: 'contradictionsOf: the least exact clearance rho of an inconsistent triple (two fused pairs count as inconsistent), searched up to rho 4; null: none up to 4',
      failing: 'states where some inconsistent triple has rho <= 1 (the rule cannot be laid there with flat bands of these widths)',
      jumps: 'Neighbouring states of a sweep (a Length sweep for each Twist, a Twist sweep for each Length): the crossings of the first state within RJ of the middle, followed to the next state (classes by their words, weave.js weave(model, previous); lines by their ends on the rim, through 8 to 64 sub-steps), whose top band differs. alternating, tiers and wovenPair have a free sign for each woven family (the whole picture; each tier; the pair): it is pinned from state to state, each family taking the sign that agrees with the previous state at more crossings (a tie keeps the sign), so that only real jumps are counted; the unpinned counts are kept as `unpinned`.',
      tripleSteps: 'A triangle of three followed lines turned inside out between two states (each corner changed side of the opposite line, the lines directed by their followed ends): one line passed over the crossing of the two others.',
      causes: 'Each step with a jump is put down to the first that holds, of those the rule can hear: a class enters or leaves the window (classes); two classes in sight swap lengths (swap); two classes in sight have one length, a tie broken by the scene\'s numbering (tie); the woven pair changes (pair); the page\'s pile changes order (pile); a triangle turned (triple point); else none. alternating hears classes, triple points and the pile (where it says nothing); tiers classes, swaps and ties; wovenPair all but triple points; the other rules classes and the pile.',
      variants: 'Each rule is judged with both signs (and cloth and binder with the binder over or under): reversing every answer keeps a triple consistent or not, so the variants can differ only through the crossings left to the pile, which is not reversed.',
      points: "points mode: at every grid state with a point of the window (within RX) on three lines or more, the types of those lines and the number of colours the page paints them in (on a sphere with four points one colour a type; elsewhere several types may share a colour), whether the point is a copy of a point feature (within 1e-6), and the ranks by length of the classes where three colours meet. At each such point off the point features, the half turn about it: where it sends the point features within 2 (onto which letters) and the lines within 1.5 (onto a line of their own class or another; images beyond the scene's lines are counted apart), and on each line through the point that passes through point features, whether the point is the midpoint of the nearest two, one on each side (centres).",
      census: "census mode: results/dynamics.md's census of 2345 (math/dynamics/small.mjs) run again on its own lines (801 steps from end to end of one slider at a seed's value of the other) beside this tool's line files of the same states: the number of classes in sight at each step. The census's Follower carries the page's weave from step to step; this tool opens each state as the page opens its address. The census's own numbers for those lines are read from math/dynamics/data/small.txt.",
    },
    provenance: {
      tool: 'tools/rules-sweep.mjs', ran: 'states, sweeps, lines, checks, points and census on the mini (node 26), 5 jobs at a time; merged on the Intel',
      files: Object.fromEntries(['lib/engine.mjs', 'lib/geometry.mjs', 'lib/rules.mjs', '../fenchel-nielsen/src/weave.js', '../fenchel-nielsen/src/pattern.js', '../fenchel-nielsen/src/model.js', 'tools/rules-sweep.mjs'].map((f) => [f, hashOf(path.join(STUDY, f))])),
      census: { 'math/dynamics/data/small.txt': hashOf(censusFile), 'math/dynamics/dyn.mjs': hashOf(CENSUS_DYN), 'results/dynamics.md': hashOf(path.join(RES, 'results/dynamics.md')) },
      incomplete: missing,
    },
    surfaces, rules, steps, fullTwist, fine, checks: checkSummary,
  };
  facts.libNotes = libNotes(facts);
  facts.dynamics = compareDynamics(facts);
  facts.ready = readyStrings(facts);
  fs.mkdirSync(path.dirname(factsFile), { recursive: true });
  fs.writeFileSync(factsFile, JSON.stringify(facts, null, 1) + '\n');
  fs.mkdirSync(path.dirname(tableFile), { recursive: true });
  fs.writeFileSync(tableFile, tableHtml(facts));
  console.log(`${factsFile}\n${tableFile}`);
  return facts;
}

/** What this run found in lib/ that a reader of the numbers must know (lib/ is not changed here). */
function libNotes(F) {
  const out = [];
  const b = ['binder0', 'binder1', 'binder2'].map((r) => [r, F.rules[r].bySurface['2223'], F.rules[r].bySurface['2233']]);
  out.push({
    file: 'lib/rules.mjs', function: 'clothAndBinder(...).applies',
    defect: "applies is cycleApplies (four point features and a class of type 0, 1 or 2): it does not ask that the two cloth types have P-sides, which the rule's own `needs` names. Where a cloth class has no P-side (its lines pass through two point features of order 2), direction says nothing and the pile answers, while the rule counts as defined.",
    input: "k=2223&p=01a.a23&c=1.31696_0_1 (2223 as the page opens it) and the grid of 2223 and 2233",
    expected: 'not defined there, or defined with the cloth crossings it cannot answer named',
    got: b.map(([r, s1, s2]) => `${r}: applies at ${s1.applies} of ${s1.states} states of 2223, leaving ${pctText(s1.undefShare)} of the crossings to the pile; on 2233 ${pctText(s2.undefShare)}`).join('; '),
    workaround: 'none needed for the table: the share left to the pile is reported beside every rule, so the row says it.',
  });
  const w = F.rules.wovenPair.bySurface;
  out.push({
    file: 'lib/rules.mjs', function: 'wovenPair()',
    defect: 'where no two classes in sight cross (applies false), the rule itself returns the pile at every crossing, so answersOf counts those crossings as answered by the rule (asked 1), never as left to the pile.',
    input: 'any state where pairOf(S) is null, e.g. the 22222 grid',
    expected: 'the crossings counted as left to the pile (fellBack) where the rule does not apply',
    got: SURFACES.map((s) => `${s} applies at ${w[s].applies} of ${w[s].states}`).join(', ') + '; undefined share 0 everywhere',
    workaround: 'the table counts states, least rho and failing states over the states where a rule applies (rule.applies), so wovenPair is judged only where a pair exists.',
  });
  return out;
}

const show = (sig) => sig.replace(/\*/g, '∗');
const pr = (x) => (x === null || x === undefined ? 'n/a' : (100 * x).toFixed(1) + '%');
const pc = (a, b) => (b ? (100 * a / b).toFixed(1) + '%' : 'n/a');
const rp = (r) => (r === null || r === undefined ? 'more than 4' : r < 1e-9 ? '0' : String(+r.toPrecision(3)));
const spanText = (x, f = pr) => (x ? (x[0] === x[1] ? f(x[0]) : `${f(x[0])} to ${f(x[1])}`) : 'n/a');
/** The types met at points on three lines (points mode), e.g. '01, 02, 12' (on a sphere with four points, the colours). */
const coloursAt = (p) => (p ? [...new Set(Object.keys(p.kinds).map((k) => (/types (\d+)/.exec(k) || [])[1]).filter(Boolean))].sort().join(', ') : 'n/a');
const kindCount = (p, re) => (p ? Object.entries(p.kinds).filter(([k]) => re.test(k)).reduce((s, [, n]) => s + n, 0) : 0);

/**
 * results/dynamics.md, claim by claim, beside what this sweep measured: { line (in results/dynamics.md), theirs (the
 * claim, shortened), status (its tag there), here (this sweep's numbers), verdict, note }. Verdicts: agrees; partly;
 * disagrees; differs in sample (another sample, no contradiction); differs in method (another measure); not tested.
 */
function compareDynamics(F) {
  const S = F.surfaces, T = (s) => F.steps[s], R = F.rules, out = [];
  const add = (line, theirs, status, here, verdict, note) => out.push({ line, theirs, status, here, verdict, ...(note ? { note } : {}) });
  const P = (s) => S[s].pointsOnThreeLines;
  const a = T('2345'), b = T('234567'), none = SURFACES.filter((s) => !T(s).tripleSteps);

  add(13, 'Rules, safest first: pile; one woven pair over a pile; tiers; the three colours in a cycle on four-point spheres; everything alternating.', 'summary',
    (() => {
      const c = (s) => R.cycle.bySurface[s], al = R.alternating.bySurface['2233'], alm = al.others.find((o) => o.v === 'alternating-');
      const safe = ['pile', 'wovenPair', 'tiers'].filter((id) => SURFACES.every((s) => R[id].bySurface[s].least === null));
      const n3 = S['2233'].statesThreeOrMore;
      return `${safe.join(', ')}: no inconsistent triple up to ρ = 4 at any state of the ten surfaces. cycle: least ρ ${rp(c('3333').least)} on 3333, ${rp(c('3344').least)} on 3344, ${rp(c('2345').least)} on 2345, ${rp(c('2223').least)} on 2223, but ${rp(c('2233').least)} on 2233, where it cannot be laid at ${c('2233').failing} of ${c('2233').applies} states (${c('2233').failing === n3 ? `the ${n3} with three classes or more in sight` : `of ${n3} with three classes or more in sight`}). On 2233 alternating fails nowhere (least ρ ${rp(al.least)} with sign +1${alm ? ', ' + rp(alm.least) + ' with −1' : ''}) and leaves ${pr(al.undefShare)} of its crossings to the pile.`;
    })(),
    R.cycle.bySurface['2233'].failing ? 'partly' : 'agrees', 'The order holds on 3333, 3344, 2345 and 2223. On 2233, which the census did not run, the cycle cannot be laid wherever three classes are in sight: lines of three colours meet at a centre of its hidden half turn (line 33).');

  add(17, 'At a transversal triple point an alternating interlacing changes at exactly the three crossings of the three lines, every copy at once.', 'verified',
    `At the grid's steps where no class enters or leaves, the alternating rule (sign pinned) changed its top band at exactly the crossings that are corners of an odd number of turned triangles: ${intText(a.alternatingVsTurned.both)} crossings on 2345 and ${intText(b.alternatingVsTurned.both)} on 234567; it changed at ${a.alternatingVsTurned.onlyRule + b.alternatingVsTurned.onlyRule} other crossings and kept its top at ${a.alternatingVsTurned.onlyTurned + b.alternatingVsTurned.onlyTurned} such corners.`,
    a.alternatingVsTurned.onlyRule + b.alternatingVsTurned.onlyRule + a.alternatingVsTurned.onlyTurned + b.alternatingVsTurned.onlyTurned === 0 ? 'agrees' : 'disagrees');

  {
    const n = a.tripleStepsWithoutAClassChange + b.tripleStepsWithoutAClassChange, miss = a.alternatingVsTurned.tripleStepsWithoutAJump + b.alternatingVsTurned.tripleStepsWithoutAJump;
    add(19, 'In an alternating interlacing every triangular face is cyclic, so every triple point is a jump.', 'verified',
      `Steps with a turned triangle and no class entering or leaving: ${a.tripleStepsWithoutAClassChange} on 2345 and ${b.tripleStepsWithoutAClassChange} on 234567; the alternating rule changed some crossing at ${n - miss} of these ${n}.`,
      miss === 0 ? 'agrees' : 'disagrees');
  }
  {
    const two = SURFACES.map((s) => T(s).twoClassSteps), steps = sum(two, (x) => x.steps), ch = sum(two, (x) => x.alternatingChanged);
    const unexplained = sum(SURFACES, (s) => R.alternating.jumps[s].byCause.none || 0);
    add(21, 'Two simple classes have no triangle, and their alternating interlacing is carried unchanged by every slider.', 'verified',
      `Steps with the same two classes in sight at both ends: ${intText(steps)} over the ten surfaces; the alternating rule (sign pinned) changed ${ch} crossings there. Every step at which alternating changes is put down to a class entering or leaving the window, a turned triangle or the page's pile where alternating says nothing (steps with none of these: ${unexplained}).`,
      ch === 0 && unexplained === 0 ? 'agrees' : 'partly');
  }
  {
    const clean = a.tripleStepsWithoutASwapTieOrClassChange + b.tripleStepsWithoutASwapTieOrClassChange, ch = sum(SURFACES, (s) => T(s).tiersAtTriplePoints), safe = SURFACES.every((s) => R.tiers.bySurface[s].least === null);
    add(23, 'Tiers (at most two woven classes a tier, tiers piled) have no cyclic triangle, so they pass every triple point unchanged.', 'verified',
      `tiers of two: ${safe ? 'no inconsistent triple up to ρ = 4 at any state of the ten surfaces' : 'an inconsistent triple somewhere (see the table)'}; at the ${clean} steps with a turned triangle and no swap, tie or class entering or leaving (2345 and 234567) tiers changed ${ch} crossings.`,
      safe && ch === 0 ? 'agrees' : 'disagrees');
  }
  add(25, 'On the octahedral arrangement exactly 18 of the 64 interlacings are acyclic on the four empty triangles.', 'verified', 'Not tested here: a count over the interlacings of one arrangement, not a sweep.', 'not tested');

  {
    const w = (t) => t.sweepsWithATriplePoint;
    add(27, "Triple points are events on 2345 (0 to 3 a Length sweep; under a Twist at longer cuts) and by hundreds on 234567; never in the page's window on 3333, 2223, 22222, o33, oo, 23**.", 'partly',
      `Steps of the grid with a turned triangle: 2345 ${a.tripleSteps} of ${intText(a.steps)} (in ${w(a).len} of ${w(a).lenOf} Length sweeps and ${w(a).tw} of ${w(a).twOf} Twist sweeps; at most ${a.tripleStepsPerSweep.len[1]} and ${a.tripleStepsPerSweep.tw[1]} a sweep), with ${a.turned} turned triangles; 234567 ${b.tripleSteps} (in ${w(b).len} Length and ${w(b).tw} Twist sweeps; up to ${b.tripleStepsPerSweep.len[1]} of a Length sweep's ${F.grid.nL - 1} steps and ${b.tripleStepsPerSweep.tw[1]} of a Twist sweep's ${F.grid.nT - 1}), with ${intText(b.turned)}; none on ${none.map(show).join(', ')}.`,
      none.length === SURFACES.length - 2 && !none.includes('2345') && !none.includes('234567') ? 'agrees' : 'disagrees',
      'A step of the grid can hold several events and every copy of a turned triangle in the window is counted: these are steps and triangles, not events. 3344 and 2233 were not in the census.');
  }
  // (the points on three lines: cone points of order 2, or centres of hidden half turns; and on the spheres with four
  // points, the states with three classes or more in sight split by whether some colour is there twice)
  const cen = (s) => (P(s) && P(s).centres) || null;
  const atCones = (s) => (P(s) ? kindCount(P(s), /at a point feature$/) : 0), offCones = (s) => (P(s) ? kindCount(P(s), /off the features$/) : 0);
  // (the letters a hidden half turn exchanges, as permutations: each exchange of two letters met beside the exchange
  // of the two others, when that was met too, e.g. (PQ)(RS))
  const swaps = (s) => {
    const c = cen(s);
    if (!c) return 'n/a';
    const pairs = new Set(Object.keys(c.letters).map((k) => k.split(' to ').map((z) => z[0]).sort().join('')).filter((p) => p[0] !== p[1]));
    const letters = [...new Set([...pairs].join(''))], out = [], used = new Set();
    for (const p of [...pairs].sort()) {
      if (used.has(p)) continue;
      const rest = letters.filter((x) => !p.includes(x)).sort().join('');
      used.add(p);
      if (rest.length === 2 && pairs.has(rest)) { used.add(rest); out.push(`(${p})(${rest})`); } else out.push(`(${p})`);
    }
    return out.join(', ') || 'no point features near';
  };
  const byT = (s) => S[s].byTypesInSight || {}, isOneEach = (k) => k === '0,1,2';
  const split = (s, f) => Object.entries(byT(s)).filter(([k]) => f(k)).reduce((a, [, x]) => [a[0] + x.withAPointOnThreeLines, a[1] + x.states], [0, 0]);
  const oneEach = (s) => split(s, isOneEach), twice = (s) => split(s, (k) => !isOneEach(k));
  const noneTwice = (s) => Object.entries(byT(s)).filter(([k, x]) => !isOneEach(k) && x.states && !x.withAPointOnThreeLines).map(([k, x]) => `0 of the ${x.states} with types ${k.split(',').join(', ')} in sight`);
  const FOUR = ['3333', '3344', '2233', '2223'];
  {
    const sym = ['3333', '2223', '22222', 'o33', 'oo'], f = (s) => `${show(s)} ${S[s].ofThoseWithThreeClasses} of ${S[s].statesThreeOrMore}`;
    const hidden = ['3333', '3344', '2233', 'o33', 'oo'].filter((s) => cen(s)), cones = ['2223', '22222', '23**'];
    const own = sum(hidden, (s) => cen(s).linesOwnClass), other = sum(hidden, (s) => cen(s).linesOtherClass), allAt = hidden.every((s) => cen(s).pointsAllMatched === cen(s).points);
    const offAtCones = sum(cones, (s) => offCones(s)), atHidden = sum(hidden, (s) => atCones(s));
    add(29, 'On 3333, 2223, 22222, o33, oo (and 3355) three bands pass through one point at every shape: crossings sit at centres of half turns (hidden ones, or cone points of order 2), and a third line passes through such a centre at every shape or at none.', 'verified',
      `States with three classes or more in sight at which some point within ${RX} of the middle lies on three lines: ${sym.map(f).join('; ')}; also ${['2233', '3344', '23**'].map(f).join('; ')}; none on 2345 (0 of ${S['2345'].statesThreeOrMore}) or 234567 (0 of ${S['234567'].statesThreeOrMore}). ` +
      (hidden.length ? `Every such point is a cone point of order 2 on ${cones.map((s) => `${show(s)} (${intText(atCones(s))} points)`).join(', ')}${offAtCones ? ` (and ${offAtCones} points off them)` : ''}, and off the cone points on ${hidden.map((s) => `${show(s)} (${intText(cen(s).points)})`).join(', ')}${atHidden ? ` (and ${atHidden} at them)` : ''} (counted at every such state, every copy in the window). Each of the latter is the centre of a hidden half turn: the half turn about it carries the lines within 1.5 of it to lines of their own class (${intText(own)} lines whose image is in the scene; to another class: ${other}) and the point features within 2 to point features, permuting their letters as ${hidden.map((s) => `${swaps(s)} on ${show(s)}`).join('; ')}. ` : '') +
      `On the spheres with four points, with one class of each colour in sight: ${FOUR.map((s) => `${s} ${oneEach(s)[0]} of ${oneEach(s)[1]}`).join(', ')} states with a point on three lines; with some colour twice: ${FOUR.map((s) => `${s} ${twice(s)[0]} of ${twice(s)[1]}`).join(', ')}${FOUR.some((s) => noneTwice(s).length) ? ` (${FOUR.filter((s) => noneTwice(s).length).map((s) => `${s}: ${noneTwice(s).join(', ')}`).join('; ')})` : ''}. These points stand: no triangle turned on those surfaces, and ${intText(sum(sym, (s) => T(s).standing))} triangles of three lines through one point were met at the steps of the five.`,
      'partly', `That the points sit at centres of half turns and stand agrees${allAt ? ', point by point' : ''}. "At every shape" holds for the classes, not for the page's window: where the classes in sight are one of each colour no three lines meet on 3333 and 2223, as report.md 2.7 says (three lines meet as soon as two of the classes in sight share a colour). On 3344 a colour twice is not enough when it is the colour {3,3}|{4,4}, whose classes pass through no centre.`);
  }
  {
    const p = P('3333'), [a1, b1] = oneEach('3333');
    add(31, 'tttt: three classes of three colours, two of them Farey neighbours, never pass through one point.', 'verified',
      p ? `3333: at the ${p.looked} states with a point on three lines, every such point has lines of two colours (types ${coloursAt(p)}); three colours meet at ${p.withThreeColours} states. With one class of each colour in sight, three lines meet at ${a1} of ${b1} states.` : 'points mode not run',
      p ? (p.withThreeColours === 0 ? 'agrees' : 'disagrees') : 'not tested');
  }
  {
    const p = P('3344'), q = P('2233'), cy = R.cycle.bySurface['2233'], cq = cen('2233'), [a2, b2] = oneEach('2233'), [a3, b3] = oneEach('3344');
    const ranks = q ? Object.entries(q.ranksWhereThreeColoursMeet).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k.replace(/^ranks /, '').split(',').join(', ')} at ${intText(n)}`).join('; ') : '';
    add(33, 'On t,t,u,u there is one hidden half turn with two centres: every triangle of a Farey triple has exactly one pinned corner and never collapses.', 'verified',
      p && q && cq ? `3344: at the ${p.looked} states with a point on three lines, lines of two colours only (types ${coloursAt(p)}), at centres of the half turn ${swaps('3344')}; with one class of each colour in sight no three lines meet (${a3} of ${b3} states). 2233: at ${q.withThreeColoursOffFeatures} of the ${S['2233'].statesThreeOrMore} states with three classes or more in sight (${a2} of the ${b2} with one class of each colour), lines of all three colours meet at one point that is not a cone point (${intText(kindCount(q, /^3 lines, types 012, 3 colours, off/))} such points on three lines and ${intText(kindCount(q, /^4 lines, types 012, 3 colours, off/))} on four, every copy in the window; the classes there by rank of length: ${ranks}). Each is a centre of the hidden half turn ${swaps('2233')} (${intText(cq.linesOwnClass)} lines carried to their own class, ${cq.linesOtherClass} to another), and where a line through it passes through cone points it is the midpoint of the nearest two, one on each side (${intText(cq.midpoint)} of ${intText(cq.midpoint + cq.notMidpoint)} lines). The cycle rule has ρ = 0 at ${cy.failingAtAPoint} states.` : 'points mode not run',
      q && q.withThreeColours > 0 ? 'disagrees' : 'agrees',
      'Holds on 3344 (t, u = 3, 4); fails on 2233 (t, u = 2, 3), which the census did not run (it checked 3355). A reading of the failure (an argument, not checked beyond the numbers here): the proof in report.md 2.7 takes a class of the colour {t,t}|{u,u} to be turned by the half turn through half its length, with no fixed point on it. For t = 2 such a class is an arc between the two cone points of order 2, run there and back; the half turn exchanges those two points, so it reverses the arc and fixes its midpoint, a centre. Every class of that colour then passes through one centre and the classes of the other two colours through both, so on a sphere with cone points 2, 2, u, u any three classes of three colours, a Farey triple among them, meet at one point at every shape. On 2233 a simple class meets cone points only as such an arc, between the two of order 2, so the lines through cone points counted above are those arcs.');
  }
  add(35, 'No triple point among the lines of the two shortest classes or of the three shortest at the moment.', 'verified',
    `Turned triangles all of whose lines belong to the three shortest classes in sight: ${a.turnedAmongThreeShortest} of ${a.turned} on 2345, ${b.turnedAmongThreeShortest} of ${intText(b.turned)} on 234567.`,
    a.turnedAmongThreeShortest + b.turnedAmongThreeShortest === 0 ? 'agrees' : 'disagrees');
  {
    const q = P('2233');
    add(37, 'On a four-point sphere three classes of three colours never pass through one point (beyond the Farey-triple cases proved on tttt, ttuu, 2223).', 'unverified',
      q ? `As events: ${a.turnedOfThreeColours} of the ${a.turned} turned triangles on 2345 have three colours, and no other sphere with four points has a turned triangle. As standing points: on 2233 three colours meet at one point at ${q.withThreeColours} of the ${S['2233'].statesThreeOrMore} states with three classes in sight; on ${['3333', '3344', '2223'].map((s) => `${s} at ${P(s) ? P(s).withThreeColours : 'n/a'} of ${P(s) ? P(s).looked : 'n/a'}`).join(', ')} states with a point on three lines.` : 'points mode not run',
      q && q.withThreeColours > 0 ? 'disagrees' : 'agrees', 'On 2233, a sphere with cone points t, t, u, u, the meeting is no event: it stands at every state with three classes in sight, at a centre of the hidden half turn (see line 33). As events, the claim holds on the grid.');
  }
  add(39, 'Every triple point seen on a sphere with four points has two classes of one colour and one of another.', 'verified',
    `2345: ${a.turned - a.turnedOfThreeColours} of the ${a.turned} turned triangles have fewer than three colours (one and two colours were not told apart; the ranks within a colour were not looked at).`,
    a.turnedOfThreeColours === 0 ? 'agrees' : 'disagrees');
  {
    const at = a.tripleStepsAt || [], tw = [...new Set(at.filter((e) => e.dir === 'tw').map((e) => e.from[0]))].sort((x, y) => x - y);
    add(41, '(Refuted there) 2345 has no triple point under a Twist.', 'refuted',
      `2345: ${a.sweepsWithATriplePoint.tw} of the ${a.sweepsWithATriplePoint.twOf} Twist sweeps of the grid have a turned triangle, at Lengths ${tw.join(', ')} (the opening Length is ${S['2345'].card.length0}).`,
      tw.length ? 'agrees' : 'disagrees', 'Agrees with the refutation: triple points occur under a Twist.');
  }
  {
    const e1 = a.alternatingAtAnEntry, e2 = b.alternatingAtAnEntry;
    add(43, 'A class coming into sight changes, in an alternating interlacing of everything in sight, the old crossings parted from the base point by an odd number of its lines: at least the share min(s, 1 − s); 19.9% to 45.5% summed over each of seven sweeps (the summary: 20% to 45%).', 'verified',
      `Steps at which a class enters and nothing else happens (no class leaves, no triangle turns): 2345 ${e1.steps}, where the share of the matched crossings within ${RJ} of the middle whose top changed (sign pinned) is ${spanText(e1.share)} a step (median ${pr(e1.median)}) and ${spanText(e1.perSweep)} summed over a sweep; 234567 ${e2.steps}: ${spanText(e2.share)} a step (median ${pr(e2.median)}), ${spanText(e2.perSweep)} a sweep.`,
      'differs in sample', 'The statement, a lower bound min(s, 1 − s), is not contradicted: pinning the sign takes the smaller side. The range is the sample\'s: on the grid an entering class can part none of the crossings near the middle from the base point.');
  }
  {
    const ft = F.fullTwist, sc = SURFACES.map((s) => `${show(s)} ${ft[s].sameClasses}`).join(', '), sv = SURFACES.map((s) => `${show(s)} ${ft[s].sameVerdicts}`).join(', ');
    const empty = SURFACES.flatMap((s) => ft[s].classesDiffer.filter((d) => !d.atMinus.length || !d.atPlus.length).map((d) => `${show(s)} at Length ${d.L} (${d.atMinus.length} class${d.atMinus.length === 1 ? '' : 'es'} at −0.5, ${d.atPlus.length} at +0.5${d.atPlus.length ? ', of length ' + d.atPlus.join(', ') : ''})`));
    const other = SURFACES.flatMap((s) => ft[s].classesDiffer.filter((d) => d.atMinus.length && d.atPlus.length).map((d) => `${show(s)} at Length ${d.L}`));
    add(45, 'A full Twist brings the picture back line for line.', 'verified',
      `The page opened at Twist −0.5 and at +0.5 (a full Twist apart) at each of the ${F.grid.nL} Lengths: the same classes in sight, by length and colour, at ${sc}; the same crossings in the window and the same verdicts of every rule at ${sv}.${empty.length ? ' Where the classes differ, the page finds no class at one end: ' + empty.join('; ') + '.' : ''}${other.length ? ' Other differences: ' + other.join('; ') + '.' : ''}`,
      'partly', `The classes in sight come back at ${sum(SURFACES, (s) => ft[s].sameClasses)} of ${sum(SURFACES, (s) => ft[s].of)} pairs. ${empty.length ? 'Where the page shows no class at Twist −0.5, it shows one short class at +0.5 on the same surface; whether its search or its window loses that class at one end was not established (an observation on the page, not on the rules). ' : ''}The crossings and verdicts are read in the window, which the page opens in a frame that depends on the Twist's value, so they differ more often than the classes.`);
  }
  add(47, 'The address cannot carry a count of full Twists, so a rule must name its classes by the surface alone.', 'verified', 'Not tested here (the grid stays within one full Twist).', 'not tested');
  add(49, 'An alternating interlacing is a pattern on the orbifold iff epsilon = det · kappa is +1 on the whole group.', 'verified', 'Not tested here.', 'not tested');
  add(51, 'At Twist 0 the three shortest change between neighbouring Farey triangles; the cycle 0 over 1 over 2 over 0 does not flip there.', 'verified', `Not tested as such. The cycle rule changed no top band it answered at both ends of any step (${sum(SURFACES, (s) => T(s).controls.cycle)} crossings over the ten surfaces), Twist 0 included.`, 'not tested');
  {
    const f = (s) => R.alternating.bySurface[s], lines = F.fine.filter((l) => l.census && l.census.alternatingSteps !== undefined);
    const fewer = lines.filter((l) => l.alternating.failing < l.census.alternatingSteps).length, sg = F.fine.filter((l) => l.sight);
    const word = (l) => `${l.dir === 'len' ? 'Length' : 'Twist'} line ${l.seed} ${l.alternating.failing}/${l.census.alternatingSteps}`;
    const reproduced = sg.filter((l) => l.census && l.sight.threeOrMoreCensus === l.census.threeOrMore).length;
    add(53, "With the page's band widths, everything alternating has a cyclic triangle whose bands overlap at 42.7% to 56.8% of slider positions on 2345, 3349, 3999, 2379, 3457, 3355 and at 79.3% on 234567.", 'verified',
      `On the grid alternating cannot be laid (ρ ≤ 1) at ${f('2345').failing} of ${f('2345').applies} states of 2345 (${pc(f('2345').failing, f('2345').applies)}; ${pc(f('2345').failing, S['2345'].statesThreeOrMore)} of the ${S['2345'].statesThreeOrMore} with three classes in sight) and ${f('234567').failing} of ${f('234567').applies} of 234567 (${pc(f('234567').failing, f('234567').applies)}). On the census's own twelve 2345 lines, state by state (801 states each; failing here / the census's steps with a point in common): ${lines.map(word).join(', ')}: fewer here on ${fewer} of ${lines.length}.`,
      'differs in method',
      sg.length ? `The census's sweep carries the page's weave from step to step (dyn.mjs Follower), so a class that came into sight stays while the page fades it; this tool opens every state as the page opens its address. Run again on ${sg.length} of its lines (census mode), the census had more classes in sight than this tool at ${spanText(range(sg.map((l) => l.sight.censusMore)), String)} of 801 steps and fewer at ${spanText(range(sg.map((l) => l.sight.censusFewer)), String)}, and its own counts of steps with three classes or more came out again on ${reproduced} of ${sg.length}. The grid also holds long cuts (Lengths up to 6.5), where few classes are in sight.` : 'census mode not run');
  }
  {
    const c = (s) => R.cycle.bySurface[s], L = F.fine.filter((l) => l.census && l.dir === 'len' && l.census.cycleLeast !== undefined), W = F.fine.filter((l) => l.census && l.dir === 'tw' && l.census.cycleLeast !== undefined);
    const lw = (l) => `${l.seed}: ${rp(l.cycle.least)} / ${l.census.cycleLeast}, ${l.census.shortestLeast}; ${l.cycle.failing} / ${l.census.cycleSteps}`;
    const twDiff = W.length ? Math.max(...W.map((l) => Math.abs(l.cycle.least - l.census.cycleLeast))) : null;
    const asShortest = L.filter((l) => l.cycle.failing === 0 && l.census.cycleSteps > 0 && Math.abs(l.cycle.least - l.census.shortestLeast) < 0.002).map((l) => l.seed);
    add(53, 'The three-colour triangles of the three shortest never overlap (least slack 1.28); those of everything in sight overlap at 1.1% to 2.2% of steps, on 2345 and 2379 only.', 'verified',
      `cycle (three colours, everything in the window): least ρ ${rp(c('2345').least)} on the 2345 grid, failing at ${c('2345').failing} states; ${rp(c('3333').least)} on 3333, ${rp(c('3344').least)} on 3344, ${rp(c('2223').least)} on 2223; on 2233 ρ = 0 at ${c('2233').failing} of ${c('2233').applies} states, where the three shortest classes meet at one point (line 33). The census's Length lines (seed: least ρ here / the census's least slack, everything in sight, the three shortest; failing states here / the census's): ${L.map(lw).join('; ')}. Its Twist lines: ${W.map(lw).join('; ')}.`,
      c('2233').failing ? 'disagrees' : 'agrees',
      `On 2345 the Twist lines agree within ${twDiff === null ? 'n/a' : twDiff.toFixed(3)}. The Length lines differ only where the census had classes in sight that a page opened afresh does not show${asShortest.length ? ' (at seeds ' + asShortest.join(' and ') + ' the least here is the census\'s for the three shortest, within 0.002)' : ''}. 2233 was not in the census: there the cycle cannot be laid wherever three classes are in sight.`);
  }
  add(55, 'A woven band lifted out of the pile cannot keep running into its colour-mates: (band, colour-mate, third class) is then cyclic unless the band passes over its mate.', 'verified',
    `Not tested as stated: lib/rules.mjs wovenPair (the pair woven, everything else in the page's pile) has no inconsistent triple up to ρ = 4 at any state where it applies (${SURFACES.map((s) => R.wovenPair.bySurface[s].applies).reduce((x, y) => x + y, 0)} states over the ten surfaces).`, 'not tested');
  {
    const d = (s) => S[s].twoShortestDoNotCross, f = (s) => `${show(s)} ${d(s).states} of ${d(s).of} (${pc(d(s).states, d(s).of)})`;
    const inRange = (s, lo, hi) => d(s).of && d(s).states / d(s).of >= lo && d(s).states / d(s).of <= hi;
    const twoOk = ['22222', 'oo', '23**'].every((s) => inRange(s, 0.92, 1)) && inRange('234567', 0.47, 0.8);
    const never = SURFACES.filter((s) => d(s) && d(s).of && !d(s).states);
    const pw = (s) => T(s).pairChangesPerSweepWithoutAClassChange, pa = (s) => T(s).pairChangesPerSweep, ts = (s) => T(s).tiersAtATierSwap;
    const pairOk = ['2345', '3333', '2223'].every((s) => pw(s).len[1] <= 3);
    const tierText = (s) => (ts(s) ? `${spanText(ts(s).share)} (median ${pr(ts(s).median)}; ${ts(s).steps} such steps, ${ts(s).withoutAChange} without a change) on ${show(s)}` : `no such step on ${show(s)}`);
    add(57, 'Rules that read ranks pay at ties: the two shortest do not cross at 92% to 100% of steps on 22222, oo, 23** (47% to 80% on 234567); a woven pair changes 0 to 3 times a Length sweep and twice a Twist sweep on 2345, 3333, 2223; tiers of two change the rule of 49% to 100% of the crossings at a swap on 2345 and 77% to 81% on 3333 and 2223.', 'verified',
      `The two shortest classes do not cross at ${['22222', 'oo', '23**', '234567'].map(f).join(', ')} of the states with two classes or more in sight, and never on ${never.map(show).join(', ')}. The woven pair changes, at steps where no class enters or leaves, ${spanText(pw('2345').len, String)} times a Length sweep and ${spanText(pw('2345').tw, String)} a Twist sweep on 2345, ${spanText(pw('3333').len, String)} and ${spanText(pw('3333').tw, String)} on 3333, ${spanText(pw('2223').len, String)} and ${spanText(pw('2223').tw, String)} on 2223 (with classes entering and leaving: ${spanText(pa('2345').len, String)} and ${spanText(pa('2345').tw, String)}, ${spanText(pa('3333').len, String)} and ${spanText(pa('3333').tw, String)}, ${spanText(pa('2223').len, String)} and ${spanText(pa('2223').tw, String)}). At a swap that moves a class from one tier to another, tiers of two change the top band of ${tierText('2345')}; ${tierText('3333')}; ${tierText('2223')}.`,
      twoOk && pairOk ? 'agrees' : 'partly',
      `The two shortest: ${twoOk ? 'agrees' : 'differs in sample'}. The woven pair: ${pairOk && ['2345', '3333', '2223'].every((s) => pw(s).tw[1] <= 2) ? 'agrees' : `more changes a sweep here than the census's 0 to 3 a Length sweep and 2 a Twist sweep (another sample: the grid's Length sweeps run from 0.7 to 6.5)`}. Tiers: the census bounds the crossings whose rule changes; this counts those whose top band changes, so lower shares here do not contradict it.`);
  }
  add(59, "'Never' on o33, oo, 23** is a statement about the page's window: in a window of 2.6 there are events.", 'verified',
    `In the page's window no triangle turned on o33, oo or 23** (${intText(T('o33').steps)} steps each; ${intText(T('o33').judged)}, ${intText(T('oo').judged)} and ${intText(T('23**').judged)} triangles judged).`, 'agrees', 'The wider window was not run here.');
  add(61, "(Refuted there) The census's shaken states are spread over the sliders' ranges as intended.", 'refuted',
    `Not a claim about the rules. This grid does not use the census's states: it runs the first cut's Length from ${F.grid.Lmin} to ${F.grid.Lmax} and its Twist from −0.5 to 0.5 end to end at every surface.`, 'not tested');
  add(63, "Singerman's list of never-maximal signatures, the mapping class group of the four-pointed sphere and the Haas–Susskind facts on genus 2 are as quoted.", 'unverified',
    'Citations, not tested here. The hidden half turns that list predicts were found where three lines meet off the cone points (line 29).', 'not tested');
  {
    const al = (s) => R.alternating.bySurface[s], syms = ['3333', '2223', '22222', 'o33', 'oo', '2233', '3344'];
    add(68, 'On the symmetric surfaces three bands pass through one point at every shape; an alternating rule has no value there once three classes of two colours are in sight, so a pile is forced at those points.', 'surprise',
      `The alternating rule says nothing where three lines pass through a crossing (lib/rules.mjs) and leaves to the page's pile ${pr(al(syms[0]).undefShare)} of the crossings on ${show(syms[0])}, ${syms.slice(1).map((s) => `${pr(al(s).undefShare)} on ${show(s)}`).join(', ')}; ${pr(al('2345').undefShare)} on 2345 and ${pr(al('234567').undefShare)} on 234567, where no three lines meet.`,
      syms.every((s) => al(s).undefShare > 0) && al('2345').undefShare === 0 && al('234567').undefShare === 0 ? 'agrees' : 'partly',
      'On 2233 the pile is forced at points where three colours meet, not two.');
  }
  {
    // (the census's colour of a class is what it parts, its type: math/dynamics/census.mjs typeText)
    const share = b.turned ? b.turnedOfThreeTypes / b.turned : 0;
    add(75, '234567 has hundreds of triple points a sweep (up to 591 in one Twist sweep), 94% of them of three colours (a colour there: what a class parts).', 'surprise',
      `234567: ${intText(b.turned)} turned triangles at ${b.tripleSteps} steps of the grid; ${intText(b.turnedOfThreeTypes)} of them (${pc(b.turnedOfThreeTypes, b.turned)}) have lines of three types, the census's colours; in the colours the page paints (several types alike) ${intText(b.turnedOfThreeColours)} (${pc(b.turnedOfThreeColours, b.turned)}).`,
      Math.abs(share - 0.94) <= 0.05 ? 'agrees' : 'differs in sample', 'Turned triangles counted with every copy in the window, not events.');
  }
  return out;
}

/** Ready strings for the page's prose ({{rules.ready.key}}): numbers formatted, words plain. */
function readyStrings(F) {
  const S = F.surfaces, T = (s) => F.steps[s], R = F.rules, g = F.grid;
  const fail = (id, s) => `${R[id].bySurface[s].failing} of ${intText(R[id].bySurface[s].applies)}`;
  const jumpsSpan = (id) => spanText(range(SURFACES.map((s) => R[id].jumps[s].stepsWithAJump)), intText);
  const d = (s) => S[s].twoShortestDoNotCross;
  return {
    grid: `${g.nL} Lengths from ${g.Lmin} to ${g.Lmax} and ${g.nT} Twists from −0.5 to 0.5 of the first cut: ${intText(g.states)} states and ${intText(g.steps)} steps a surface`,
    surfaces: SURFACES.map(show).join(', '),
    cycleFails2233: fail('cycle', '2233'),
    cycleLeast2345: rp(R.cycle.bySurface['2345'].least),
    alternatingFails2345: fail('alternating', '2345'),
    alternatingFails234567: fail('alternating', '234567'),
    alternatingPile2233: pr(R.alternating.bySurface['2233'].undefShare),
    tripleSteps2345: `${T('2345').tripleSteps} of ${intText(T('2345').steps)}`,
    tripleSteps234567: `${T('234567').tripleSteps} of ${intText(T('234567').steps)}`,
    tripleThreeTypes234567: pc(T('234567').turnedOfThreeTypes, T('234567').turned),
    tripleThreeColours234567: pc(T('234567').turnedOfThreeColours, T('234567').turned),
    threeColoursMeet2233: S['2233'].pointsOnThreeLines ? `${S['2233'].pointsOnThreeLines.withThreeColours} of ${S['2233'].statesThreeOrMore}` : 'n/a',
    oneOfEachColour2233: (() => { const x = (S['2233'].byTypesInSight || {})['0,1,2']; return x ? `${x.withAPointOnThreeLines} of ${x.states}` : 'n/a'; })(),
    oneOfEachColour3333: (() => { const x = (S['3333'].byTypesInSight || {})['0,1,2']; return x ? `${x.withAPointOnThreeLines} of ${x.states}` : 'n/a'; })(),
    midpoints2233: (() => { const c = S['2233'].pointsOnThreeLines && S['2233'].pointsOnThreeLines.centres; return c ? `${intText(c.midpoint)} of ${intText(c.midpoint + c.notMidpoint)}` : 'n/a'; })(),
    controlsChanged: intText(sum(SURFACES, (s) => sum(Object.values(T(s).controls), (x) => x))),
    alternatingJumps: jumpsSpan('alternating'),
    tiersJumps: jumpsSpan('tiers'),
    wovenPairJumps: jumpsSpan('wovenPair'),
    enteringPerSweep2345: spanText(T('2345').alternatingAtAnEntry && T('2345').alternatingAtAnEntry.perSweep, (x) => (100 * x).toFixed(0) + '%'),
    twoShortestApart: ['22222', 'oo', '23**', '234567'].map((s) => `${(100 * d(s).states / d(s).of).toFixed(0)}% on ${show(s)}`).join(', '),
    fullTwistSameClasses: `${sum(SURFACES, (s) => F.fullTwist[s].sameClasses)} of ${sum(SURFACES, (s) => F.fullTwist[s].of)}`,
    fullTwistSameVerdicts: `${sum(SURFACES, (s) => F.fullTwist[s].sameVerdicts)} of ${sum(SURFACES, (s) => F.fullTwist[s].of)}`,
    dynamicsDisagree: String(F.dynamics.filter((x) => x.verdict === 'disagrees').length),
  };
}

/** The table (data/tables/rules.html): rows the rules, a column for each surface, the reasons for the jumps last. */
function tableHtml(F) {
  const g = F.grid, nCols = 4 + SURFACES.length;
  const WHY = { classes: 'a class enters or leaves', swap: 'two classes swap lengths', tie: 'a tie of lengths', pair: 'the woven pair changes', pile: 'the pile reorders', 'triple point': 'a triangle turns', none: 'none found' };
  const cell = (id, sig) => {
    const s = F.rules[id].bySurface[sig], j = F.rules[id].jumps[sig];
    if (!s.applies) return '<td class="n">—</td>';
    const parts = [rhoText(s.least)];
    if (s.failing) parts.push(`<b>${s.failing}</b> fail`);
    if (s.applies < s.states) parts.push(`at ${s.applies}`);
    if (s.undefShare >= 0.0005) parts.push(`pile ${pctText(s.undefShare)}`);
    parts.push(`${j.stepsWithAJump} jump${j.stepsWithAJump === 1 ? '' : 's'}`);
    for (const o of s.others) parts.push(`${o.word}: ${rhoText(o.least)}${o.failing ? `, <b>${o.failing}</b> fail` : ''}`);
    return `<td class="n">${parts.join('<br>')}</td>`;
  };
  // (which surfaces and states: the cells say which surface, — where never, "at N" where at some states only)
  const where = (id) => {
    const B = F.rules[id].bySurface, on = SURFACES.filter((s) => B[s].applies > 0), n = sum(SURFACES, (s) => B[s].applies), all = sum(SURFACES, (s) => B[s].states);
    if (n === all) return 'every state';
    if (!n) return 'nowhere';
    return `${on.length === SURFACES.length ? 'all ten' : on.length} surface${on.length === 1 ? '' : 's'}, ${intText(n)} of ${intText(all)} states`;
  };
  // (least widths, as other tables of the study set theirs inline: on a desktop the ten columns of numbers, which do
  // not wrap, would squeeze these to their longest word)
  const W = { rule: 'min-width:8em', needs: 'min-width:10em', where: 'min-width:8em', why: 'min-width:13em' };
  const why = (id) => {
    const J = F.rules[id].jumps, tot = {};
    let steps = 0, withJ = 0, changed = 0, followed = 0, most = 0;
    for (const s of SURFACES) {
      steps += J[s].steps; withJ += J[s].stepsWithAJump; changed += J[s].changed; followed += J[s].matched;
      if (J[s].mostAtAStep) most = Math.max(most, J[s].mostAtAStep.share);
      for (const [c, n] of Object.entries(J[s].byCause)) tot[c] = (tot[c] || 0) + n;
    }
    if (!steps) return '—';
    if (!withJ) return `none in ${intText(steps)} steps`;
    return `${intText(withJ)} of ${intText(steps)} steps, ${intText(changed)} of ${intText(followed)} crossings (at most ${pctText(most)} at a step): ` + Object.entries(tot).filter(([, n]) => n).sort((x, y) => y[1] - x[1]).map(([c, n]) => `${WHY[c]} ${intText(n)}`).join(', ');
  };
  // (a family's name stays short: it is kept in sight on a phone, in a band as wide as the table's box; what more it
  // needs to say goes in the caption)
  const fam = ['Rules that read colours, sides and the page’s pile', 'Rules that read ranks by length or a base point'];
  const rows = [];
  for (const f of [0, 1]) {
    rows.push(`    <tr class="family"><th colspan="${nCols}" scope="colgroup">${fam[f]}</th></tr>`);
    for (const row of ROWS.filter((r) => r.fam === f)) rows.push(`    <tr><th scope="row" style="${W.rule}">${row.label}</th><td style="${W.needs}">${row.needs}</td><td style="${W.where}">${where(row.id)}</td>${SURFACES.map((s) => cell(row.id, s)).join('')}<td style="${W.why}">${why(row.id)}</td></tr>`);
  }
  // (the caption says what the table is, in two sentences; the grid and "fails" are defined just above the strategy
  // table, #interlacing-key, and the key to a cell is the table's foot: one cell across the table whose words the build
  // keeps in sight while the table scrolls, as it does a family's name, at most 44em a line)
  const cap = `The <a href="#interlacing-rules">rules of the Interlacing section</a> under the sliders, each on the ten surfaces of <a href="#interlacing-key">the sliders’ grid</a> with the page’s window and band widths, crossings judged within ${RX} of the middle. <span class="tag computed">computed</span> by <code>tools/rules-sweep.mjs</code>; every number, and the comparison with the research’s dynamics report, in <code>data/facts/rules.json</code>.`;
  const key = `Each cell, line by line: the least <a href="#interlacing-clearance">clearance</a> \\(\\rho\\) of three bands that contradict the rule (&gt;4: none up to 4; 0: three lines through a point); <i>fail</i>, in bold, the states where it fails; <i>at</i>, the states where it is defined, when not all ${intText(g.states)}; <i>pile</i>, the share of crossings it leaves to the page’s pile; <i>jumps</i>, the steps, of ${intText(g.steps)}, at which a crossing within ${RJ} of the middle changes its top band, where the rule is defined at both ends (a rule with a free sign holds it from state to state); last, where it differs, the other sign or the binder under. —: defined at no state. The last column adds up the ten surfaces: the steps with a jump, the crossings that change among those followed, and each step put down to its first cause.`;
  return [
    '<table class="grid rules">',
    `  <caption>${cap}</caption>`,
    `  <thead><tr><th scope="col">rule</th><th scope="col">what it needs</th><th scope="col">where it is defined</th>${SURFACES.map((s) => `<th scope="col"><a href="../fenchel-nielsen-cut.html#k=${s}&amp;print=weave"><b>${show(s)}</b></a></th>`).join('')}<th scope="col">why it jumps</th></tr></thead>`,
    '  <tbody>',
    ...rows,
    '  </tbody>',
    `  <tfoot><tr><td colspan="${nCols}" style="font-size:14px;line-height:1.45;color:var(--muted)"><span style="display:block;max-width:44em">${key}</span></td></tr></tfoot>`,
    '</table>',
    '',
  ].join('\n');
}

// ---------------------------------------------------------------------------------------------------------------
// the command line

const args = process.argv.slice(2), mode = args[0];
const opt = (k, d = null) => { const i = args.indexOf(k); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const spanArg = (s, n) => { if (s === null) return [0, n - 1]; const [a, b] = s.split('-').map(Number); return [a, b === undefined ? a : b]; };
const slug = (sig) => sig.replace(/\*/g, 's');
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const g = gridOf(opt('--grid', '31x25')), out = opt('--out', OUT0);
  if (mode === 'states') {
    const sig = opt('--sig'), [i0, i1] = spanArg(opt('--li'), g.nL), [j0, j1] = spanArg(opt('--tj'), g.nT), Ls = lengthsOf(g), Ts = twistsOf(g);
    fs.mkdirSync(out, { recursive: true });
    const file = path.join(out, `states-${slug(sig)}-${g.nL}x${g.nT}-L${i0}-${i1}-T${j0}-${j1}.jsonl`);
    fs.writeFileSync(file, '');
    const t0 = performance.now();
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) fs.appendFileSync(file, JSON.stringify({ i, j, grid: [g.nL, g.nT], card: cardOf(sig), ...analyseState(sig, Ls[i], Ts[j]) }) + '\n');
    console.log(`${file}: ${(i1 - i0 + 1) * (j1 - j0 + 1)} states in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  } else if (mode === 'sweeps') {
    const sig = opt('--sig'), dir = opt('--dir', 'len'), [w0, w1] = spanArg(opt('--which'), dir === 'len' ? g.nT : g.nL);
    fs.mkdirSync(out, { recursive: true });
    const file = path.join(out, `sweeps-${slug(sig)}-${g.nL}x${g.nT}-${dir}-${w0}-${w1}.jsonl`);
    fs.writeFileSync(file, '');
    const t0 = performance.now();
    for (let w = w0; w <= w1; w++) for (const e of runSweep(sig, dir, w, g)) fs.appendFileSync(file, JSON.stringify({ grid: [g.nL, g.nT], ...e }) + '\n');
    console.log(`${file}: ${w1 - w0 + 1} sweeps in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  } else if (mode === 'check') {
    const sig = opt('--sig', '3333');
    fs.mkdirSync(out, { recursive: true });
    const rep = checkMode(sig, g), file = path.join(out, `check-${slug(sig)}-${g.nL}x${g.nT}.json`);
    fs.writeFileSync(file, JSON.stringify(rep, null, 1));
    console.log(JSON.stringify({ addresses: rep.addresses.every((a) => a.same), reversalSameWhereAnswered: rep.reversal.every((r) => r.differAnswered === 0), reversalDiffer: rep.reversal.filter((r) => !r.same).map((r) => `${r.name} at ${r.state}: ${r.differ} triples differ, least ${r.leastA} / ${r.leastB}`), flips: rep.flips }));
    for (const f of rep.following) console.log(JSON.stringify(f));
  } else if (mode === 'merge') {
    merge({ dir: opt('--in', OUT0) });
  } else if (mode === 'points') {
    const sig = opt('--sig', '2233'), from = opt('--in', out);
    fs.mkdirSync(out, { recursive: true });
    const t0 = performance.now(), rep = pointsMode(sig, g, from), file = path.join(out, `points-${slug(sig)}-${g.nL}x${g.nT}.json`);
    fs.writeFileSync(file, JSON.stringify(rep, null, 1) + '\n');
    console.log(`${file}: ${rep.looked} states looked at in ${((performance.now() - t0) / 1000).toFixed(1)} s; three colours at a point at ${rep.withThreeColours}`);
  } else if (mode === 'census') {
    const dir = opt('--dir', 'len'), seed = Number(opt('--seed', 0)), from = opt('--in', out), [L, T] = SEEDS[seed];
    const lineFile = path.join(from, `line-2345-${dir}-${dir === 'len' ? T : L}-cycle+alternating.jsonl`);
    fs.mkdirSync(out, { recursive: true });
    const t0 = performance.now(), rep = await censusMode({ dir, seed, lineFile, dyn: opt('--dyn', CENSUS_DYN) }), file = path.join(out, `census-${dir}-${seed}.json`);
    fs.writeFileSync(file, JSON.stringify(rep, null, 1) + '\n');
    console.log(`${file}: ${rep.steps} steps in ${((performance.now() - t0) / 1000).toFixed(1)} s; the census has more classes in sight at ${rep.censusMore}, fewer at ${rep.censusFewer}`);
  } else if (mode === 'line') {
    // one line of states, finer than the grid and in linear steps, for a few rules: to put the grid beside a sweep of
    // results/dynamics.md (its census: 801 steps, Length 0.6 to 7 or Twist -0.5 to 0.5, at a seed's other value)
    const sig = opt('--sig'), dir = opt('--dir', 'len'), fix = Number(opt('--fix')), from = Number(opt('--from')), to = Number(opt('--to')), n = Number(opt('--n', 800));
    const want = opt('--rules', 'cycle,alternating').split(',');
    fs.mkdirSync(out, { recursive: true });
    const file = path.join(out, `line-${slug(sig)}-${dir}-${fix}-${want.join('+')}.jsonl`);
    fs.writeFileSync(file, '');
    const t0 = performance.now();
    for (let s = 0; s <= n; s++) {
      const v = from + ((to - from) * s) / n, [L, T] = dir === 'len' ? [v, fix] : [fix, v];
      const e = analyseState(sig, L, T, want);
      fs.appendFileSync(file, JSON.stringify({ s, dir, fix, ...e }) + '\n');
    }
    console.log(`${file}: ${n + 1} states in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  } else if (mode === 'jobs') {
    // the full run, split so that no job is long (234567 is about ten times slower than the others): its jobs first
    const what = args[1], lines = [], G = `--grid ${g.nL}x${g.nT} --out ${out}`;
    const parts = (n, k) => Array.from({ length: Math.ceil(n / k) }, (_, u) => `${u * k}-${Math.min(n, (u + 1) * k) - 1}`);
    // the self-checks, on a coarser grid (each runs one Length and one Twist sweep and three states)
    if (what === 'checks') for (const sig of SURFACES) lines.push(`check --sig ${sig} --grid 11x9 --out ${out}`);
    if (what === 'lines') {
      // results/dynamics.md's census on 2345 (math/dynamics/small.mjs): a Length sweep (0.6 to 7) and a Twist sweep at
      // each seed's state generic('2345', s), s = 0..5, 801 steps each: the same lines here, for cycle and alternating
      for (const [, T] of SEEDS) lines.push(`line --sig 2345 --dir len --fix ${T} --from 0.6 --to 7 --n 800 --rules cycle,alternating ${G}`);
      for (const [L] of SEEDS) lines.push(`line --sig 2345 --dir tw --fix ${L} --from -0.5 --to 0.5 --n 800 --rules cycle,alternating ${G}`);
    }
    // the colours at the points on three lines (after the states), and the census's own sweeps of its lines (after the
    // lines; --dyn: where math/dynamics/dyn.mjs is on the machine that runs the jobs)
    if (what === 'points') for (const sig of SURFACES) lines.push(`points --sig ${sig} --in ${out} ${G}`);
    if (what === 'census') for (const dir of ['len', 'tw']) for (let s = 0; s < SEEDS.length; s++) lines.push(`census --dir ${dir} --seed ${s} --in ${out} ${G}${opt('--dyn') ? ' --dyn ' + opt('--dyn') : ''}`);
    for (const sig of ['234567', ...SURFACES.filter((s) => s !== '234567')]) {
      const heavy = sig === '234567';
      if (what === 'states') for (const li of parts(g.nL, heavy ? 4 : 16)) lines.push(`states --sig ${sig} --li ${li} ${G}`);
      if (what === 'sweeps') {
        for (const w of parts(g.nT, heavy ? 7 : 13)) lines.push(`sweeps --sig ${sig} --dir len --which ${w} ${G}`);
        for (const w of parts(g.nL, heavy ? 8 : 16)) lines.push(`sweeps --sig ${sig} --dir tw --which ${w} ${G}`);
      }
    }
    console.log(lines.join('\n'));
  } else {
    console.error('usage: node tools/rules-sweep.mjs states|sweeps|line|check|points|census|merge|jobs ...');
    process.exit(2);
  }
}
