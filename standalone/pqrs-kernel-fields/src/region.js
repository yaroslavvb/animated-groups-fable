// region.js — PQRS kernel fields: the allowed region R, each card's track, the stop rule, and Play.
// Pure: no DOM. It stands on PQRS pillows' engine (state.js, flips.js, play.js), which it only reads.
//
// THE REGION (decision 3 of the lead, Sun 29 Nov 2026; his ask, Sat 28 Nov 21:54: "restrict length to avoid extreme
// parameterizations"). R is a set of labelled orbifolds, read without frames:
//   every partition's SHORTEST loop >= the floor (5/8 of the shortest loop of the signature's opening state), and
//   every edge of the solid >= 1/2 (r_f + r_g) (own radii: cosh r_f = 1 + n_f A / 8 pi; 2222: r_f = sqrt(n_f A / 4 pi)).
// An edge f-g and the shortest loop X = cosh(length / 2) that parts {f, g} from the other two fix each other,
// cosh d = (X + cos(pi/n_f) cos(pi/n_g)) / (sin(pi/n_f) sin(pi/n_g)) (flips.js F1; 2222: d = X = the Length), so both
// clauses are LOWER bounds on the three shortest loops: R = { X_k >= B_k for the three partitions k }.
// The shortest loops are the reduced triple: the cards' natural triangle and a Vieta descent on Fricke's cubic.
//
// THE TRACKS. A card's track [lmin, lmax] is a constant of the signature: the largest interval of Lengths such that,
// with that card's loop as the cut, EVERY Twist of the circle gives a state of R in which the cut is still the
// shortest loop of its partition (no longer than its twin). The second clause is this part's, not the lead's (README):
// a press made while the cut is longer than its twin hands that long loop to an inactive card (pillows' flips keep
// the triangle), and Play of the new cut then lengthens it without end (dev/region/exp-growth.mjs: 3333, 4.0 -> 15.5
// in two turns, then pillows' cap swaps it with a jump). Kept no longer than its twin, every card always shows its
// partition's shortest loop, and so every Length the cards show is bounded by R itself.
// Inside its track a card's Twist is free all the way round. Exactly: on the track's rectangle the cards' loops are
// closed forms, X_j = M cosh((tw + j/2) L) + N_j with M > 0, N_j >= 0 (flips.js neighbour), convex in the Twist with
// their least values at Twist 0 and 1/2, and the cut's twin is 2 X_e X_o - 2 kappa - X_cut, whose product X_e X_o is
// log-convex (one minimum); with M, N decreasing in L that gives certified lower bounds on boxes, and the track's
// top is found by branch and bound on L (no grid), a hair (HAIR) inside.
//
// THE STOP RULE (limit). The cut's numbers move along the straight path toward the wanted ones, and stop at the first
// point where a clause would fail (the same certified branch and bound), a hair inside. A clause that already fails
// at the start (a state from outside) may not get worse, so a start outside may move inward and nothing freezes.
// A Length stops at its track's ends; a Length off its track (another card's Twist carried it there) only moves back
// toward the track. Moves keep pillows' bookkeeping of the cards (state.js withNumbers), with one rule added: a card's
// loop that is longer than its twin gives way to it (it only happens at a tie: after a press at a mirror-symmetric
// structure, where the engine's flips know a Twist of 0 or 1/2 to 1e-10, not 1e-12).
//
// PLAY (playStep). The cut's Twist round and round at pillows' pace (play.js), past +1/2 in again at -1/2 (state.js
// turnTwist); a Length off its track first glides onto it (GLIDE s, eased), then the loop runs for ever.
//
// EXPORTS (the fixed interface, and + additions)
//   tracksOf(state) -> [{ key, lmin, lmax }]            the cards' fixed order; memoised by signature
//   allowed(state) -> boolean                           intrinsic: one answer for one labelled orbifold
//   limit(state, want = { L?, tw? }) -> { state, stopped: null | 'L' | 'tw' | 'region' | 'budget' (the search ran out of
//                                       boxes before the path's end: not the region's edge; the move goes on next time) }
//   playStep(state, play | null, dt) -> { state, play }
//   rangesOf(state, cards?) -> [{ key, L: [lo, hi], track: [lmin, lmax], off }]
//   + margins(state), shortest(state), boundsOf(state), regionOf(k), regionAt(k, scale), tracksIn(R), trackShare(R),
//     admit(state), startPlay(state), moveTo(state, L, tw), turn(state, step),
//     exchanges(state) (each card's count of twin exchanges along the path, state.ex), otherEnd(state) (a cut at Twist
//     +-1/2 written from the other end; round 2),
//     FLOOR, EDGE, HAIR, TIE_SLACK, GLIDE, LOWERED, NATURAL, MIN_SHARE, _internals (for the checks)

import { stateFor, cardsOf, keyOf, featureOrder, CARD_KEYS } from '../../pqrs-pillows/src/state.js';
import { triangle, pairingKey } from '../../pqrs-pillows/src/flips.js';
import { advance as playAdvance, startAt as playStartAt } from '../../pqrs-pillows/src/play.js';

const PI = Math.PI;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

/** The lead's floors: every partition's shortest loop >= FLOOR x the opening's shortest; every edge >= EDGE (r_f + r_g). */
export const FLOOR = 5 / 8;
export const EDGE = 1 / 2;
/** How far inside a stop is held: every clause's relative margin is at least this at a state the page is moved to. */
export const HAIR = 1e-9;
/**
 * How much longer than its twin the cut may be (relative, in X): 3e-4. Every opening has Twist 0 (mirror symmetric),
 * so one card stands exactly AT a tie with its twin, just above the least Length at which the cut ties its twin over
 * the circle (mixed orders: by up to 6.4e-5 in Length, a lobe up to 2.5e-4 deep, over all 4096 signatures). Without
 * this the page would open with that card off its track and, pressed, its Twist stopped at once one way. The price:
 * a press made inside such a shallow lobe makes, at the next move, a twin exchange whose Length step is at most
 * about 6e-4 (carry below). R itself has no slack.
 */
export const TIE_SLACK = 3e-4;
/** Seconds Play takes to glide a Length onto its track. */
export const GLIDE = 0.4;
/**
 * Signatures whose floors had to be lowered so that every card's track is at least 20 % of the Length slider's natural
 * range (pillows' [0.4, 7], 2222: [0.5, 2]): sig -> the scale of both floors (FLOOR and EDGE times it), the largest
 * multiple of 0.005 that does it. All 28 have three 2s (222n in its four placements): their tracks are 0.166 .. 0.190
 * of that range at the lead's floors. Found over all 4096 typed signatures by dev/region/lower-floors.mjs (Sun 29 Nov
 * 2026, S/build/region/lowered.json); test/region-tracks.test.js holds it.
 */
export const LOWERED = Object.freeze({
  2223: 0.735, 2232: 0.735, 2322: 0.735, 3222: 0.735,
  2224: 0.945, 2242: 0.945, 2422: 0.945, 4222: 0.945,
  2225: 0.965, 2252: 0.965, 2522: 0.965, 5222: 0.965,
  2226: 0.95, 2262: 0.95, 2622: 0.95, 6222: 0.95,
  2227: 0.94, 2272: 0.94, 2722: 0.94, 7222: 0.94,
  2228: 0.935, 2282: 0.935, 2822: 0.935, 8222: 0.935,
  2229: 0.925, 2292: 0.925, 2922: 0.925, 9222: 0.925,
});
/** The natural range of a Length slider (pillows' BASE_RANGE) and the share of it a track must have. */
export const NATURAL = Object.freeze({ H: [0.4, 7], E: [0.5, 2] });
export const MIN_SHARE = 0.2;
/** Lengths are never searched beyond pillows' hard limits. */
const HARD = { H: [0.05, 16], E: [0.2, 5] };

const cosPi = (n) => (n === 2 ? 0 : Math.cos(PI / n));
const sinPi = (n) => (n === 2 ? 1 : Math.sin(PI / n));
const isFlat = (orders) => orders.every((n) => n === 2);

// ---- closed forms of the cut's fan (flips.js neighbour, regrouped) ----------------------------------------------------
// With p, q, r, s = cos(pi / n) of the slots A, B, C, D, ch = cosh(L/2), sh = sinh(L/2):
//   M  = W(p,q) W(r,s) / sh^2,   W(a,b)^2 = sh^2 + 2 a b ch + a^2 + b^2
//   Ne = (q s + p r + (q r + p s) ch) / sh^2,   No = (q r + p s + (q s + p r) ch) / sh^2
// (flips.js writes Ne = (q + p ch)(s + r ch) / sh^2 - p r; the two are equal since ch^2 - sh^2 = 1, and this form has
// no cancellation and shows that M, Ne, No are positive and DECREASING in L).
// The natural triangle at |tw| = a: the even loop (loop 0: A with C) X_e = M cosh(a L) + Ne, the odd loop (loop -1 for
// tw >= 0, loop 1 below: A with D) X_o = M cosh((1/2 - a) L) + No. 2222: X_e = hypot(2 a L, 1/L), X_o = hypot((1 - 2a) L, 1/L).
function hForms(c, L) {
  const [p, q, r, s] = c, h = L / 2, ch = Math.cosh(h), sh = Math.sinh(h), sh2 = sh * sh;
  const W = (a, b) => Math.sqrt(Math.max(0, sh2 + 2 * a * b * ch + a * a + b * b));
  return { ch, M: (W(p, q) * W(r, s)) / sh2, Ne: (q * s + p * r + (q * r + p * s) * ch) / sh2, No: (q * r + p * s + (q * s + p * r) * ch) / sh2 };
}

/** Loop j of the cut's fan at (L, tw): X_j (H: cosh of half its length; 2222: its Length, half the loop). */
function fanX(c, flat, L, tw, j) {
  if (flat) return Math.hypot((2 * tw + j) * L, 1 / L);
  const f = hForms(c, L), even = ((j % 2) + 2) % 2 === 0;
  return f.M * Math.cosh((tw + j / 2) * L) + (even ? f.Ne : f.No);
}

/**
 * The four clauses at a box of the cut's chart: L in [L1, L2], |tw| in [a1, a2] (a sub-interval of [0, 1/2]); with
 * L1 = L2 and a1 = a2, the exact values at that point. Each is a relative margin (>= 0: the clause holds) and the box's
 * is a certified LOWER bound of it over the box:
 *   cut    min(X_cut, X_twin) >= B_cut   (the cut's partition's shortest loop: the cut, or its twin within TIE_SLACK)
 *   even   X_e >= B_e          odd   X_o >= B_o     (the natural triangle's other two loops: their partitions' shortest)
 *   tie    X_twin / X_cut - 1 + TIE_SLACK >= 0   (the cut no longer than its twin X_twin = 2 X_e X_o - 2 kappa - X_cut,
 *          2222: X_twin^2 = 2 X_e^2 + 2 X_o^2 - X_cut^2, within TIE_SLACK)
 * Bounds: M, Ne, No fall with L; cosh(a L) rises with a and with L; X_cut = cosh(L/2) (2222: L) rises with L.
 */
function boxMargins(F, L1, L2, a1, a2, out) {
  const { c, flat, B, kappa } = F;
  let Xc1, Xc2, Xe, Xo;
  if (flat) {
    Xc1 = L1; Xc2 = L2;
    Xe = Math.hypot(2 * a1 * L1, 1 / L2);
    Xo = Math.hypot((1 - 2 * a2) * L1, 1 / L2);
  } else {
    const f2 = L2 === L1 ? hForms(c, L1) : hForms(c, L2);
    Xc1 = L2 === L1 ? f2.ch : Math.cosh(L1 / 2); Xc2 = f2.ch;
    Xe = f2.M * Math.cosh(a1 * L1) + f2.Ne;
    Xo = f2.M * Math.cosh((0.5 - a2) * L1) + f2.No;
  }
  // the cut's twin (a lower bound: X_e, X_o low, X_cut high); the cut's partition's shortest loop is the shorter of the two
  const twin = flat ? Math.sqrt(Math.max(0, 2 * Xe * Xe + 2 * Xo * Xo - Xc2 * Xc2)) : 2 * Xe * Xo - 2 * kappa - Xc2;
  out.cut = (Math.min(Xc1, twin) - B.cut) / B.cut;
  out.even = (Xe - B.even) / B.even;
  out.odd = (Xo - B.odd) / B.odd;
  if (flat) out.tie = twin / Xc2 - 1 + TIE_SLACK;
  else { const num = 2 * Xe * Xo - 2 * kappa; out.tie = num / (num >= 0 ? Xc2 : Xc1) - 2 + TIE_SLACK; }
  return out;
}
const CLAUSES = ['cut', 'even', 'odd', 'tie'];

/**
 * The least over |tw| in [0, 1/2] of the four clauses, certified for every L in [L1, L2] (L1 = L2: exact at L). The even
 * and odd loops are least at |tw| = 0 and 1/2; the tie clause's product (A cosh(a l) + Ne)(A cosh((1/2 - a) l) + No) is
 * log-convex in a (each factor is), so its one minimum is found by bisection on the sign of its log-derivative.
 */
function circleMargins(F, L1, L2, out) {
  const { c, flat, B, kappa } = F;
  if (flat) {
    const Xc1 = L1, Xc2 = L2, Xe = Math.hypot(0, 1 / L2), Xo = Math.hypot(0, 1 / L2);
    out.even = (Xe - B.even) / B.even;
    out.odd = (Xo - B.odd) / B.odd;
    // X_e^2 + X_o^2 >= L1^2 (4 a^2 + (1 - 2a)^2) + 2 / L2^2, least at a = 1/4: L1^2 / 2 + 2 / L2^2
    const sum = (L1 * L1) / 2 + 2 / (L2 * L2), twin = Math.sqrt(Math.max(0, 2 * sum - Xc2 * Xc2));
    out.cut = (Math.min(Xc1, twin) - B.cut) / B.cut;
    out.tie = twin / Xc2 - 1 + TIE_SLACK;
    return out;
  }
  const f2 = hForms(c, L2), Xc1 = L1 === L2 ? f2.ch : Math.cosh(L1 / 2), Xc2 = f2.ch, l = L1;
  const P = leastProduct(f2.M, f2.Ne, f2.No, l), num = 2 * P - 2 * kappa;
  out.cut = (Math.min(Xc1, num - Xc2) - B.cut) / B.cut;
  out.even = (f2.M + f2.Ne - B.even) / B.even;
  out.odd = (f2.M + f2.No - B.odd) / B.odd;
  out.tie = num / (num >= 0 ? Xc2 : Xc1) - 2 + TIE_SLACK;
  return out;
}
/** min over a in [0, 1/2] of (M cosh(a l) + Ne)(M cosh((1/2 - a) l) + No): log-convex, so one root of the log-derivative. */
function leastProduct(M, Ne, No, l) {
  const at = (a) => (M * Math.cosh(a * l) + Ne) * (M * Math.cosh((0.5 - a) * l) + No);
  const d = (a) => (M * l * Math.sinh(a * l)) / (M * Math.cosh(a * l) + Ne) - (M * l * Math.sinh((0.5 - a) * l)) / (M * Math.cosh((0.5 - a) * l) + No);
  let lo = 0, hi = 0.5;
  if (d(lo) >= 0) return at(lo);
  if (d(hi) <= 0) return at(hi);
  for (let i = 0; i < 64 && hi - lo > 1e-17; i++) { const m = 0.5 * (lo + hi); if (d(m) < 0) lo = m; else hi = m; }
  return Math.min(at(lo), at(hi), at(0.5 * (lo + hi)));
}

// ---- the signature: own radii, floors, the three bounds -----------------------------------------------------------------

const sigMemo = new Map();
/** The reduced triple from a triangle (X of three loops, one per partition, and each one's kappa): Vieta descent. */
function descend(flat, X, kap) {
  const x = X.slice();
  for (let n = 0; n < 400; n++) {
    let best = -1, gain = 1e-13, val = 0;
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3, l = (i + 2) % 3;
      const t = flat ? Math.sqrt(Math.max(0, 2 * x[j] * x[j] + 2 * x[l] * x[l] - x[i] * x[i])) : 2 * x[j] * x[l] - 2 * kap[i] - x[i];
      const g = (x[i] - t) / Math.max(1, x[i]);
      if (g > gain) { gain = g; best = i; val = t; }
    }
    if (best < 0) break;
    x[best] = val;
  }
  return x;
}

/** The cut's frame data of a state: slot cosines, the three partitions' keys, bounds and kappa. */
function frameOf(state, R = regionOf(state.k)) {
  const o = state.orders, perm = state.perm, flat = isFlat(o), c = o.map(cosPi);
  const keyCut = pairingKey([[perm[0], perm[1]], [perm[2], perm[3]]]);
  const keyEven = pairingKey([[perm[0], perm[2]], [perm[1], perm[3]]]);
  const keyOdd = pairingKey([[perm[0], perm[3]], [perm[1], perm[2]]]);
  return {
    c, flat, keys: { cut: keyCut, even: keyEven, odd: keyOdd },
    B: { cut: R.B[keyCut], even: R.B[keyEven], odd: R.B[keyOdd] },
    kappa: c[0] * c[1] + c[2] * c[3], kappaE: c[0] * c[2] + c[1] * c[3], kappaO: c[0] * c[3] + c[1] * c[2],
  };
}

/** The X of the natural triangle at a state's own numbers: [cut, even, odd]. */
function naturalX(F, L, tw) {
  const a = Math.min(0.5, Math.abs(tw));
  if (F.flat) return [L, Math.hypot(2 * a * L, 1 / L), Math.hypot((1 - 2 * a) * L, 1 / L)];
  const f = hForms(F.c, L);
  return [f.ch, f.M * Math.cosh(a * L) + f.Ne, f.M * Math.cosh((0.5 - a) * L) + f.No];
}

/**
 * The region of a signature (memoised): orders by feature, own radii, the floors (with LOWERED), and for each
 * partition key the bound B on its shortest loop's X: max(the floor, its two edges' bounds).
 */
export function regionOf(k) {
  let R = sigMemo.get(k);
  if (!R) { R = regionAt(k, LOWERED[k] || 1); sigMemo.set(k, R); }
  return R;
}
/** The region of a signature with both floors scaled by `scale` (not memoised: for the search of LOWERED). */
export function regionAt(k, scale = 1) {
  const open = stateFor(k);
  if (!open) throw new Error(`region: no such signature: ${k}`);
  const orders = [0, 1, 2, 3].map((f) => featureOrder(open, f)), flat = isFlat(orders);
  const A = flat ? 2 : 2 * PI * (2 - orders.reduce((s, n) => s + 1 / n, 0));
  const radii = orders.map((n) => (flat ? Math.sqrt((n * A) / (4 * PI)) : Math.acosh(1 + (n * A) / (8 * PI))));
  const floor = FLOOR * scale, edge = EDGE * scale;
  // the opening's shortest loop (H: its length; 2222: the engine's Length, half of it)
  const F0 = frameOf(open, { B: { [pairingKey([[0, 1], [2, 3]])]: 1, [pairingKey([[0, 2], [1, 3]])]: 1, [pairingKey([[0, 3], [1, 2]])]: 1 } });
  const red0 = descend(flat, naturalX(F0, open.L, open.tw), [F0.kappa, F0.kappaE, F0.kappaO]);
  const len0 = Math.min(...red0.map((x) => (flat ? x : 2 * Math.acosh(Math.max(1, x)))));
  const xFloor = flat ? floor * len0 : Math.cosh((floor * len0) / 2);
  const xEdge = (f, g) => {
    const d = edge * (radii[f] + radii[g]);
    return flat ? d : sinPi(orders[f]) * sinPi(orders[g]) * Math.cosh(d) - cosPi(orders[f]) * cosPi(orders[g]);
  };
  const B = {}, why = {};
  for (const key of CARD_KEYS) {
    const [[f, g], [h, l]] = key.split('|').map((s) => s.split('').map(Number));
    const parts = [['floor', xFloor], [`edge ${'PQRS'[f]}${'PQRS'[g]}`, xEdge(f, g)], [`edge ${'PQRS'[h]}${'PQRS'[l]}`, xEdge(h, l)]];
    let best = parts[0];
    for (const p of parts) if (p[1] > best[1]) best = p;
    B[key] = best[1]; why[key] = best[0];
  }
  return { k, orders, flat, area: A, radii, scale, floor, edge, len0, xFloor, B, why, tracks: null, open };
}

/** The bounds of a state's signature, by partition key, and in Lengths: { B, lengths, why, floor, edge, scale }. */
export function boundsOf(state) {
  const R = regionOf(state.k), lengths = {};
  for (const key of CARD_KEYS) lengths[key] = R.flat ? R.B[key] : 2 * Math.acosh(Math.max(1, R.B[key]));
  return { B: { ...R.B }, lengths, why: { ...R.why }, floor: R.floor, edge: R.edge, scale: R.scale, len0: R.len0 };
}

// ---- the shortest loops, the margins, allowed ---------------------------------------------------------------------------

/**
 * The three partitions' shortest loops, in the cards' fixed order: X (H: cosh of half the length; 2222: the Length)
 * and Length. From the natural triangle at the state's own numbers by Vieta descent: the same for every cut.
 */
export function shortest(state) {
  const F = frameOf(state), X0 = naturalX(F, state.L, state.tw);
  const red = descend(F.flat, X0, [F.kappa, F.kappaE, F.kappaO]), byKey = { [F.keys.cut]: red[0], [F.keys.even]: red[1], [F.keys.odd]: red[2] };
  return CARD_KEYS.map((key) => ({ key, X: byKey[key], L: F.flat ? byKey[key] : 2 * Math.acosh(Math.max(1, byKey[key])) }));
}

/**
 * Everything the stop rule reads at a state:
 *   region   { [key]: relative margin of that partition's shortest loop over its bound } (intrinsic), least: the least
 *   clauses  { cut, even, odd, tie } at the state's own numbers (the cut's chart: see boxMargins)
 *   reduced  the cards' carried triangle has no loop longer than its twin (to 1e-12): the cards show the shortest loops
 */
export function margins(state) {
  const R = regionOf(state.k), F = frameOf(state, R), X0 = naturalX(F, state.L, state.tw);
  const red = descend(F.flat, X0, [F.kappa, F.kappaE, F.kappaO]);
  const byKey = { [F.keys.cut]: red[0], [F.keys.even]: red[1], [F.keys.odd]: red[2] }, region = {};
  let least = Infinity;
  for (const key of CARD_KEYS) { region[key] = (byKey[key] - R.B[key]) / R.B[key]; least = Math.min(least, region[key]); }
  const a = Math.min(0.5, Math.abs(state.tw)), clauses = boxMargins(F, state.L, state.L, a, a, {});
  return { region, least, clauses, reduced: carriedReduced(state, F) };
}

/** Inside R? Every partition's shortest loop at least its bound. A function of the labelled orbifold alone; no slack. */
export function allowed(state) {
  try { return margins(state).least >= 0; } catch (err) { return false; }
}

// ---- the cards' triangle: pillows' bookkeeping, with "a loop longer than its twin gives way" -------------------------------

/** The carried triangle's index (flips.js triOf): the stamped one if its stamp fits, else the natural one. */
function carriedIndex0(state) {
  let t = state.tri || null;
  if (t && typeof t.L === 'number' && (Math.abs(t.L - state.L) > 1e-12 * Math.max(1, state.L) || Math.abs(t.tw - state.tw) > 1e-12)) t = null;
  return t && Number.isInteger(t.k) ? t.k : state.tw >= -1e-12 ? -1 : 0;
}
/** Loops k, k + 1 with the cut: none longer than its twin (k + 2, k - 1, the cut's), to 1e-12. */
function reducedAt(F, L, tw, k) {
  const x = (j) => fanX(F.c, F.flat, L, tw, j), lo = x(k), hi = x(k + 1), cut = F.flat ? L : Math.cosh(L / 2);
  const ok = (a, b) => a <= b * (1 + 1e-12) + 1e-12;
  const twin = F.flat ? Math.sqrt(Math.max(0, 2 * lo * lo + 2 * hi * hi - cut * cut)) : 2 * lo * hi - 2 * F.kappa - cut;
  // the cut: the tie clause's own test (twin / cut - 1 + TIE_SLACK >= 0), to rounding
  return { lo: ok(lo, x(k + 2)), hi: ok(hi, x(k - 1)), cut: twin / cut - 1 + TIE_SLACK >= -1e-12 };
}
function carriedReduced(state, F = frameOf(state)) {
  const r = reducedAt(F, state.L, state.tw, carriedIndex0(state));
  return r.lo && r.hi && r.cut;
}

/** x brought into (-1/2, 1/2]. */
const wrapTurn = (x) => x - Math.ceil(x - 0.5);
/** state.js carriedIndex: the same triangle, a loop that was no longer than its twin and now is longer giving way. */
function carriedIndex(k, tw0, tw1) {
  const E = 1e-12;
  for (let i = 0; i < 4; i++) {
    const lo = (tw) => tw + k / 2 >= -0.5 - E, hi = (tw) => tw + k / 2 <= E;
    if (lo(tw0) && !lo(tw1)) k += 1; else if (hi(tw0) && !hi(tw1)) k -= 1; else break;
  }
  return k;
}
/**
 * How many times each card's loop has given way to its twin (CARD_KEYS' order), counted by carry below and kept on the
 * state (state.ex; [0, 0, 0] when a state has none). The page's cards read it: an inactive card's Twist that changes
 * because its loop gave way to its twin is SHOWN gliding there (page.js), and only then; every other change of a card's
 * Twist, however fast, is the same loop moving (verification round 2, Sun 29 Nov 2026: a threshold of 0.05 turn a frame
 * took ordinary brisk drags for exchanges, verify/revisual-1 inactive-card-twist-lags, verify/rejumps-1 C). The
 * count is a function of the path, not of the orbifold (the cards' bookkeeping is): compare two states of one path.
 */
const NO_EX = Object.freeze([0, 0, 0]);
export const exchanges = (state) => (state && Array.isArray(state.ex) && state.ex.length === 3 ? state.ex : NO_EX);

/**
 * state.js continued, with the region's rule added: after pillows' carriedIndex, a loop of the triangle that is
 * longer than its twin gives way to it (pillows does that only beyond a Length of 16). From a reduced triangle the
 * rule fires only at a tie; the card's Length continues there and its Twist changes sign, as at pillows' own exchange.
 * A card whose loop is not the one it had (its fan index changed: the twin, k +- 2) is counted in state.ex. (A wrap of
 * the cut's own Twist, oneTurnOn, re-indexes the fan by 2 for both loops alike: the same loops, not counted; carry
 * compares the loops in the re-indexed fan.)
 */
function carry(state, next) {
  let before;
  try { before = triangle(state); } catch (err) { return next; }
  const was = new Map(before.loops.filter((lp) => lp.id !== 'cut').map((lp) => [lp.key, lp]));
  const ex = exchanges(state).slice();
  let k = carriedIndex(before.k, state.tw, next.tw);
  const F = frameOf(next);
  for (let guard = 0; guard < 8; guard++) {
    const r = reducedAt(F, next.L, next.tw, k);
    if (!r.lo) k += 1; else if (!r.hi) k -= 1; else break;
  }
  let named;
  try { named = [0, 1].map((parity) => triangle({ ...next, tri: { k, lo: parity, hi: parity } })); } catch (err) { return next; }
  const index = (id) => {
    const i = id === 'lo' ? 1 : 2, now = named[0].loops[i], old = was.get(now.key);
    if (!old) return null;
    if (old.index !== now.index) { const c = CARD_KEYS.indexOf(now.key); if (c >= 0) ex[c] += 1; }
    const want = old.index === now.index ? old.tw : -old.tw, d = named.map((tr) => Math.abs(wrapTurn(tr.loops[i].tw - want)));
    const pick = d[0] <= d[1] ? 0 : 1, chosen = named[pick].tri[id] + 0, tw = named[pick].loops[i].tw;
    // A Twist exactly at an end: +1/2 and -1/2 are one Twist, written by two indices of one parity, and the parity's
    // own index (0 or 1) writes whichever end it does. The loop's old index, of the same parity, writes the end it came
    // from: kept, so that a card touching an end stays there (before: +0.498, then -0.5 for one step, then +0.498
    // again, its thumb across the whole slider and back, when the cut's Twist touched 0 or an end: verify/jumps)
    const oi = old.triIndex;
    if (Math.abs(Math.abs(tw) - 0.5) < 1e-9 && old.index === now.index && Number.isInteger(oi) && oi !== chosen && (((oi - chosen) % 2) + 2) % 2 === 0) {
      try {
        const alt = triangle({ ...next, tri: { k, lo: id === 'lo' ? oi : named[pick].tri.lo, hi: id === 'hi' ? oi : named[pick].tri.hi } });
        const a = alt.loops[i];
        if (a.key === now.key && Math.abs(wrapTurn(a.tw - tw)) < 1e-9 && Math.abs(a.tw - want) < Math.abs(tw - want)) return alt.tri[id] + 0;
      } catch (err) { /* the parity's own index */ }
    }
    return chosen;
  };
  const lo = index('lo'), hi = index('hi');
  return { ...next, ex, tri: { k, lo, hi, L: next.L, tw: next.tw } };
}

/** The state with the cut's numbers (L, tw), the cards carried (pillows' withNumbers with the rule above). No region test. */
export function moveTo(state, L, tw) {
  if (L === state.L && tw === state.tw) return state;
  const { tri, ...rest } = state;
  return carry(state, { ...rest, L, tw: clamp(tw, -0.5, 0.5) });
}
/** state.js oneTurnOn: the same state with the cut's Twist written one turn on (turns = -1: +1/2 becomes -1/2). */
function oneTurnOn(state, turns) {
  const tr = triangle(state).tri, tw = state.tw + turns, { tri, ...rest } = state;
  return { ...rest, tw, tri: { k: tr.k - 2 * turns, lo: tr.lo, hi: tr.hi, L: state.L, tw } };
}
/**
 * A state whose cut's Twist is exactly at an end, written from the other end (+1/2 and -1/2 are one Twist): the same
 * orbifold and the same cards, as Play goes round (turn). Any other state as it is. (page.js: a card shown at the end
 * its thumb came from, its own Twist a hair past it, is dragged on from there: verification round 2.)
 */
export function otherEnd(state) {
  if (state.tw === 0.5) return oneTurnOn(state, -1);
  if (state.tw === -0.5) return oneTurnOn(state, 1);
  return state;
}
/** state.js turnTwist with moveTo: the cut's Twist moved by `step` turns, going round. */
export function turn(state, step) {
  let st = state, left = Number(step);
  if (!Number.isFinite(left) || left === 0) return state;
  for (let guard = 0; guard < 16; guard++) {
    const end = left > 0 ? 0.5 : -0.5, room = end - st.tw;
    if (Math.abs(left) <= Math.abs(room)) return moveTo(st, st.L, st.tw + left);
    st = oneTurnOn(moveTo(st, st.L, end), left > 0 ? -1 : 1);
    left -= room;
    if (left === 0) return st;
  }
  return st;
}

// ---- the tracks ----------------------------------------------------------------------------------------------------------

/** A state with this card's loop as the cut, at the signature's opening (the frame a track is computed in). */
function cardFrame(R, key) {
  const cards = cardsOf(R.open), card = cards.find((cd) => cd.key === key);
  return frameOf({ ...R.open, perm: card.perm, orders: card.orders, L: card.L, tw: card.tw }, R);
}

/**
 * The first L >= from (up to `to`) where the least over the circle of the clauses `use` falls below HAIR, by branch
 * and bound on L with circleMargins' certified bounds; returns the last L certified, or `to`.
 */
function firstFailL(F, from, to, use) {
  const out = {}, res = 1e-12;
  const ok = (L1, L2) => { circleMargins(F, L1, L2, out); return use.every((c) => out[c] >= HAIR); };
  const walk = (a, b, depth) => {
    if (ok(a, b)) return null;
    if (b - a <= res * Math.max(1, a) || depth > 80) return a;
    const m = 0.5 * (a + b);
    const left = walk(a, m, depth + 1);
    return left !== null ? left : walk(m, b, depth + 1);
  };
  // in pieces, so that a loose bound on a wide piece costs little
  const pieces = 64, step = (to - from) / pieces;
  for (let i = 0; i < pieces; i++) {
    const a = from + i * step, b = i === pieces - 1 ? to : from + (i + 1) * step, r = walk(a, b, 0);
    if (r !== null) return r;
  }
  return to;
}

/** One card's track: [lmin, lmax], what ends it, and (for the record) where R alone would end it. */
function trackOf(R, key) {
  const F = cardFrame(R, key), kind = R.flat ? 'E' : 'H', hard = HARD[kind];
  // the low end: the cut's own bound (with the cut short, the other loops are long and the cut is its partition's shortest)
  const lmin = Math.max(hard[0], R.flat ? F.B.cut * (1 + 2 * HAIR) : 2 * Math.acosh(F.B.cut * (1 + 2 * HAIR)));
  const all = ['cut', 'even', 'odd', 'tie'];
  const out = {};
  circleMargins(F, lmin, lmin, out);
  if (!all.every((c) => out[c] >= HAIR)) return { key, lmin, lmax: lmin, empty: true, end: 'empty', lmaxR: lmin };
  const lmax = firstFailL(F, lmin, hard[1], all);
  // what ends it: the clause least at lmax + a little
  circleMargins(F, lmax + 1e-9, lmax + 1e-9, out);
  let end = 'hard';
  if (lmax < hard[1]) { end = all[0]; for (const c of all) if (out[c] < out[end]) end = c; }
  // where R alone would end it (no tie clause): the even and odd loops' least values at Twist 0 and 1/2. Beyond the
  // tie the descent moves the cut to its twin, so this number is R's only while the natural triangle is reduced; it is
  // the lead's track exactly when 'end' is not 'tie'. (For the record: made when first read, the page never reads it.)
  const track = { key, lmin, lmax, end, empty: false };
  let lmaxR = null;
  Object.defineProperty(track, 'lmaxR', { enumerable: true, get: () => (lmaxR === null ? (lmaxR = firstFailL(F, lmin, hard[1], ['cut', 'even', 'odd'])) : lmaxR) });
  return track;
}

/** The cards' tracks, in the fixed order: [{ key, lmin, lmax }] (memoised by signature; each with end, lmaxR). */
export function tracksOf(state) {
  return tracksIn(regionOf(state.k));
}
/** The tracks of a region object (regionOf, regionAt), memoised on it. */
export function tracksIn(R) {
  if (!R.tracks) R.tracks = CARD_KEYS.map((key) => trackOf(R, key));
  return R.tracks;
}
/** The least share of the Length slider's natural range that a track of the region object R covers. */
export function trackShare(R) {
  const nat = NATURAL[R.flat ? 'E' : 'H'];
  return Math.min(...tracksIn(R).map((t) => (t.lmax - t.lmin) / (nat[1] - nat[0])));
}

// ---- ranges -------------------------------------------------------------------------------------------------------------

/**
 * Off its track: beyond an end by more than rounding through a flip (a card's Length read through another cut agrees
 * to 1e-13), and far less than the hair the ends stand inside R by (HAIR in X is about 1e-9 in Length).
 */
const OFF = 1e-11;
/** On the track t = { lmin, lmax }, to OFF: the one test of "on its track" (rangesOf, limit, startPlay, playStep). */
const onTrack = (t, L) => L <= t.lmax + OFF * Math.max(1, t.lmax) && L >= t.lmin - OFF * Math.max(1, t.lmin);
/**
 * Each card's Length slider, in the fixed order: { key, L: [lo, hi] (the track, stretched to the card's Length when it
 * is off it), track: [lmin, lmax], off }. A function of the cards' own numbers: a press changes nothing here.
 */
export function rangesOf(state, cards = null) {
  const tracks = tracksOf(state), cs = cards || cardsOf(state);
  return CARD_KEYS.map((key, i) => {
    const t = tracks[i], c = cs.find((cd) => cd.key === key) || cs[i], L = c.L;
    const off = !onTrack(t, L);
    return { key, L: [Math.min(t.lmin, L), Math.max(t.lmax, L)], track: [t.lmin, t.lmax], off };
  });
}

// ---- the stop rule -------------------------------------------------------------------------------------------------------

/**
 * What a move from a state with clauses m must keep: a clause that holds by HAIR keeps HAIR; one that holds by less, or
 * fails (a state from outside), may not get worse. `goal` is that, exactly (it is tested at the point the move ends
 * on); `search` lets the branch and bound pass a clause that stands exactly at its goal at the start (a box that
 * touches the start can never be certified above a value the start has), by SLACK, far below what can be seen.
 */
const SLACK = 1e-10;
function thresholds(m) {
  const goal = {}, search = {};
  for (const c of CLAUSES) { goal[c] = Math.min(HAIR, m[c]); search[c] = goal[c] - SLACK * (1 + Math.abs(m[c])); }
  return { goal, search };
}

/**
 * The first exit along the straight path (L0, tw0) -> (L1, tw1) in the cut's chart, by branch and bound with
 * boxMargins' certified bounds: the last parameter s in [0, 1] up to which every clause keeps its threshold.
 * The path is cut at Twist 0 (the natural triangle changes there; |tw| is monotone on each piece).
 */
const BUDGET = 6000;
/** For the checks: boxes of the last search, the most in one search, searches made, of them by the scan. */
const STATS = { boxes: 0, worst: 0, calls: 0, scan: 0 };
function exitAlong(F, L0, tw0, L1, tw1, thr) {
  const th = thr.search, out = {}, span = Math.abs(L1 - L0) + Math.abs(tw1 - tw0), res = 1e-13 / Math.max(1e-300, span);
  const P = (s) => [L0 + s * (L1 - L0), tw0 + s * (tw1 - tw0)];
  const ok = (s1, s2) => {
    const [La, ta] = P(s1), [Lb, tb] = P(s2), A = Math.abs(ta), Bt = Math.abs(tb);
    boxMargins(F, Math.min(La, Lb), Math.max(La, Lb), Math.min(A, Bt), Math.min(0.5, Math.max(A, Bt)), out);
    for (const c of CLAUSES) if (!(out[c] >= th[c])) return false;
    return true;
  };
  // left to right; a box is certified, or split. Past BUDGET boxes the walk ends where it has got to: what is certified
  // so far is taken (the move stops early in this frame and goes on from there in the next), never more.
  let evals = 0;
  const walk = (a, b, depth) => {
    evals += 1;
    if (evals > BUDGET) return a;
    if (ok(a, b)) return null;
    if (b - a <= res || depth > 90) return a;
    const m = 0.5 * (a + b);
    const left = walk(a, m, depth + 1);
    return left !== null ? left : walk(m, b, depth + 1);
  };
  const cuts = [0];
  if (tw0 * tw1 < 0) cuts.push(-tw0 / (tw1 - tw0));
  cuts.push(1);
  let s = 1;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const r = walk(cuts[i], cuts[i + 1], 0);
    if (r !== null) { s = r; break; }
  }
  // the point the move ends on keeps every goal exactly (the slack above is for the search alone)
  const keeps = (t) => {
    const [L, tw] = P(t), a = Math.min(0.5, Math.abs(tw));
    boxMargins(F, L, L, a, a, out);
    for (const c of CLAUSES) if (!(out[c] >= thr.goal[c])) return false;
    return true;
  };
  if (s > 0 && !keeps(s)) {
    let lo = 0, hi = s;
    for (let it = 0; it < 64 && hi - lo > 1e-17; it++) { const m = 0.5 * (lo + hi); if (keeps(m)) lo = m; else hi = m; }
    s = lo;
  }
  return { s, evals, budget: evals > BUDGET };
}

/**
 * The same for a start whose cards' triangle is not reduced, or whose cut is longer than its twin (only a state from
 * outside: a link): the region read through the descent (intrinsic) at 512 points of the path, then bisection. Not
 * certified (a gap narrower than 1/512 of the path could be passed); every state the page itself makes avoids it.
 */
function exitAlongScan(state, L0, tw0, L1, tw1) {
  const m0 = margins(state), thR = {}, thT = Math.min(HAIR, m0.clauses.tie) - 1e-13;
  for (const key of CARD_KEYS) thR[key] = Math.min(HAIR, m0.region[key]) - 1e-13 * (1 + Math.abs(m0.region[key]));
  const good = (s) => {
    const st = { ...state, tri: undefined, L: L0 + s * (L1 - L0), tw: tw0 + s * (tw1 - tw0) }, m = margins(st);
    return CARD_KEYS.every((key) => m.region[key] >= thR[key]) && m.clauses.tie >= thT;
  };
  const N = 512;
  let last = 0;
  for (let i = 1; i <= N; i++) {
    const s = i / N;
    if (good(s)) { last = s; continue; }
    let lo = last, hi = s;
    for (let it = 0; it < 60; it++) { const mid = 0.5 * (lo + hi); if (good(mid)) lo = mid; else hi = mid; }
    return { s: lo, evals: N + 60 };
  }
  return { s: 1, evals: N };
}

/**
 * The cut's numbers moved toward want = { L?, tw? } along the straight path, as far as the region lets them:
 *   the Length within its slider's range (the track, or back toward it from off it): stopped 'L' at an end;
 *   the Twist within [-1/2, 1/2] (a slider does not wrap; Play does): stopped 'tw' at an end;
 *   every clause kept a hair inside (or, at a start outside, not made worse): stopped 'region' at the first exit.
 * Returns { state, stopped }; the state itself when nothing moved.
 */
export function limit(state, want = {}) {
  const R = regionOf(state.k), F = frameOf(state, R), i = CARD_KEYS.indexOf(F.keys.cut), t = tracksOf(state)[i];
  let stopped = null;
  let L1 = Number.isFinite(want.L) ? want.L : state.L, tw1 = Number.isFinite(want.tw) ? want.tw : state.tw;
  const lo = Math.min(t.lmin, state.L), hi = Math.max(t.lmax, state.L);
  if (L1 < lo || L1 > hi) { L1 = clamp(L1, lo, hi); stopped = 'L'; }
  if (tw1 < -0.5 || tw1 > 0.5) { tw1 = clamp(tw1, -0.5, 0.5); stopped = 'tw'; }
  if (L1 === state.L && tw1 === state.tw) return { state, stopped };
  // The clauses are read from the natural triangle at the cut's own numbers (closed forms): they are R's whenever the
  // cut is no longer than its twin (within TIE_SLACK), whatever loops the cards carry (that bookkeeping is carry's, and
  // a triangle a press left unreduced at a tie is set right by this very move). Otherwise (a state from outside) scan.
  const a = Math.min(0.5, Math.abs(state.tw)), m0 = boxMargins(F, state.L, state.L, a, a, {});
  const normal = m0.tie >= -1e-12;
  // a path that stays on the track needs no search: the track x the whole circle is inside, every clause by HAIR (its
  // certificate is the track's own branch and bound). This is every move of a card on its track, and all of Play.
  // "On the track" is rangesOf's own test (OFF): a Length at a track's end read back through a press away and back
  // comes back a rounding beyond it (4e-16 to 3e-15 above lmax after Play's glide, which ends on lmax exactly), and
  // with the strict test the move went to the search, whose bound is loose at the tie clause's interior minimum: the
  // box budget ran out and the Twist froze near -1/4 on a card shown on its track (verify/code F4, Sun 29 Nov 2026).
  // 1e-11 in Length is far inside the hair (HAIR in X, about 1e-9 in Length) the track stands inside R by.
  if (normal && onTrack(t, L1) && onTrack(t, state.L)) return { state: moveTo(state, L1, tw1), stopped };
  const ex = normal ? exitAlong(F, state.L, state.tw, L1, tw1, thresholds(m0)) : exitAlongScan(state, state.L, state.tw, L1, tw1);
  STATS.boxes = ex.evals; STATS.calls += 1; STATS.worst = Math.max(STATS.worst, ex.evals); STATS.scan += normal ? 0 : 1;
  if (ex.s < 1) {
    // a search that ran out of boxes is not the region's edge: it says so ('budget'), and the move goes on from where it
    // got to at the next input (the page does not hold the thumb there as at a stop)
    stopped = ex.budget ? 'budget' : 'region';
    if (ex.s <= 0) return { state, stopped };
    L1 = state.L + ex.s * (L1 - state.L);
    tw1 = state.tw + ex.s * (tw1 - state.tw);
  }
  return { state: moveTo(state, L1, tw1), stopped };
}

// ---- Play -----------------------------------------------------------------------------------------------------------------

const ease = (u) => 0.5 - 0.5 * Math.cos(PI * clamp(u, 0, 1));
/** A play of the cut's Twist from this state: a glide onto the track first when the cut's Length is off it. */
export function startPlay(state) {
  const key = keyOf(state), i = CARD_KEYS.indexOf(key), t = tracksOf(state)[i];
  // off its track as rangesOf says (OFF): a Length a rounding past an end (a press away and back after a glide) is on it,
  // and Play starts at once instead of gliding 1e-15 for GLIDE seconds (verify/code F3)
  if (!onTrack(t, state.L)) {
    const to = clamp(state.L, t.lmin, t.lmax);
    // the glide's path must stay inside: it does whenever the Lengths allowed at a Twist are one interval (checked for
    // every signature, dev/region); should it not, the glide goes as far as allowed and the loop starts there
    const r = limit(state, { L: to });
    return { key, phase: 'glide', t: 0, from: state.L, to: r.state.L, tw: state.tw, clock: null };
  }
  return { key, phase: 'loop', clock: playStartAt(state.tw) };
}
/**
 * One step of Play: { state, play } after dt seconds. play = null starts one (startPlay). The glide eases the Length
 * onto its track in GLIDE seconds; then the Twist goes round at pillows' pace for ever (turn: past +1/2 in at -1/2).
 */
export function playStep(state, play, dt) {
  let p = play && play.key === keyOf(state) ? play : startPlay(state);
  const h = clamp(Number(dt) || 0, 0, 0.25);
  if (p.phase === 'loop') {
    // the loop needs the cut on its track (there every Twist is inside); a state that is not (a play handed a state
    // it did not make) glides there first
    const t = tracksOf(state)[CARD_KEYS.indexOf(keyOf(state))], off = !onTrack(t, state.L);
    if (off) {
      const g = startPlay(state);
      if (g.phase === 'glide' && g.to !== state.L) p = g;
      else {
        // no way onto the track at this Twist (never seen: dev/region walks): the Twist goes on through the stop rule,
        // and past +1/2 in again at -1/2 as turn() goes (a clamp there would stand Play still for good)
        const clock = { tau: p.clock.tau, x: p.clock.x }, step = playAdvance(clock, h);
        if (!(step > 0)) return { state, play: { key: p.key, phase: 'loop', clock } };
        let next = limit(state, { tw: Math.min(0.5, state.tw + step) }).state;
        if (state.tw + step > 0.5 && next.tw >= 0.5) next = oneTurnOn(next, -1);
        return { state: next, play: { key: p.key, phase: 'loop', clock } };
      }
    }
  }
  if (p.phase === 'glide') {
    const u = Math.min(1, p.t + h / GLIDE), L = p.from + (p.to - p.from) * ease(u);
    const next = moveTo(state, u >= 1 ? p.to : L, state.tw);
    if (u >= 1) return { state: next, play: { key: p.key, phase: 'loop', clock: playStartAt(next.tw) } };
    return { state: next, play: { ...p, t: u } };
  }
  const clock = { tau: p.clock.tau, x: p.clock.x }, step = playAdvance(clock, h);
  return { state: step > 0 ? turn(state, step) : state, play: { key: p.key, phase: 'loop', clock } };
}

// ---- a state from outside ---------------------------------------------------------------------------------------------------

/**
 * A state the page may hold (for a link, or anything not made here): returned as it is when it is inside R, its cut
 * no longer than its twin and its cards' triangle reduced; otherwise its triangle is dropped (the natural one) and its
 * cut's Length moved toward its track at its Twist; failing that, the signature's opening. { state, changed, why }.
 */
export function admit(state) {
  try {
    const m = margins(state);
    if (m.least >= 0 && m.clauses.tie >= 0 && m.reduced) return { state, changed: false, why: null };
    const { tri, ...bare } = state, t = tracksOf(state)[CARD_KEYS.indexOf(keyOf(state))];
    const to = clamp(state.L, t.lmin, t.lmax), r = limit(bare, { L: to }), m2 = margins(r.state);
    if (m2.least >= 0 && m2.clauses.tie >= 0) return { state: r.state, changed: true, why: m.least < 0 ? 'outside the region' : m.clauses.tie < 0 ? 'the cut longer than its twin' : 'a card not on its shortest loop' };
  } catch (err) { /* the opening below */ }
  return { state: stateFor(state.k), changed: true, why: 'opened at the signature\'s opening' };
}

/** For the checks (test/, dev/region/): the internals, unchanged. */
export const _internals = { STATS, hForms, fanX, boxMargins, circleMargins, leastProduct, descend, frameOf, naturalX, cardFrame, firstFailL, exitAlong, exitAlongScan, thresholds, carriedIndex0, reducedAt, carry, CLAUSES };
