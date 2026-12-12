// clocks.js — the Clocks print: one scroll for every copy of the surface's own piece, filling and emptying once a
// period, each copy in its own colour and at its own time. Pure: no DOM (test/clocks.test.js); clocks-view.js draws it.
//
// His words (Fri 11 Dec 2026): "can you add another pattern in addition to jets which has an animation component?
// And it should be much simpler animation, maybe like spinning spirals something that I can see something that's
// much more obvious. So maybe I think earlier I had an animation of something filling up, like the bucket slowly
// filling up, and then emptying from the other side ... like a continuous thing. So add another layer that's there
// specifically to illustrate animation symmetry. ... look at the animations I've used for the animated groups fable."
// And of the first version, which drew that site's comma (Fri 11 Dec 2026, 11:01): "The commas look kind of ugly.
// Use the scrolls under clocks, the animated clocks. Use the sprite from the scrolls pattern rather commas".
//
// The figure is the Scrolls print's own (motifs.js): a band that comes in along a straight stem and coils round its
// eye. It has no symmetry of its own, so a turned copy looks turned and a mirrored copy mirrored. The animation is
// the Animated Groups site's "one-way wipe" (docs/js/motif.js), run along the band: in the first half of the period
// the colour runs in from the foot of the stem to the eye (the bucket fills), in the second it drains after itself,
// from the foot again (it empties from the other side). Always the same way; every moment of the period looks
// different from every other, and the round has no seam. (That site's notes say why not a spinning mark: inside a
// pattern that has turns of its own, a mark that turns reads as the pattern's turn and not as time.)
//
// The law drawn is the one the Jets are laid by ("Time + Color", tc-kernel.js): with φ = (σ, τ) the assignment's map,
// the scroll of the copy g · (piece) has the colour σ(g)(first colour) and does at the time t what the home copy's
// did at t − τ(g) T / m. Nothing here is a fluid: the picture has the law exactly, at every moment.

import { apply3, mul3, invIso } from './tc-group.js';
import { TC_PERIOD } from './tc-store.js';
import { scrollSpine } from './motifs.js';

export const CLOCK_PERIOD = TC_PERIOD;
/**
 * The scroll's reach is at least this part of the room its piece has round its place; it is then grown, as it
 * stands, for as long as it stays clear of the piece's walls by CLOCK_CLEAR of its reach.
 *
 * It is not turned to find more room. It was, at first (twelve turns were tried, and the one at which it grew
 * largest taken: a scroll in a long thin piece lay along it and was half as large again), and at a step of a slider
 * another turn would win and every scroll turn over at once: on a Length sweep of `3333` sixteen times, by a
 * twelfth of a turn to nearly a half (tools/clocks-slide.mjs; his rule of 30 Nov 2026 that nothing may jump while
 * a slider moves). Standing one way in its place's own frame, it goes with the piece: 257 of the 258 sweeps of
 * the pre-coded surfaces have no leap (the 258th is a Length of seven handles, where the fluid's ground itself
 * comes and goes).
 */
export const CLOCK_FILL = 0.84;
export const CLOCK_CLEAR = 0.07;
/** On a sphere a scroll reaches this far from its place at most (radians): one that went farther would wrap round. */
export const CLOCK_SPHERE_MOST = 1.05;
/**
 * And on the hyperbolic plane no farther than this, whatever room its piece has. A surface of handles has one piece
 * as large as the picture's whole disc (`ooo`: room for a scroll that reaches 2.2), and a scroll made to fill it
 * filled the picture: flat colour from side to side, and under Play a sheet of it going by. (His note of Fri 11 Dec
 * 2026, 15:15: "The clocks animation for OOO, it's obviously broken.") The Scrolls print's own largest figure
 * reaches 0.58; `3333` as it opens has room for 1.15.
 */
export const CLOCK_HYP_MOST = 1;

const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const frac = (x) => x - Math.floor(x);

// ---------------------------------------------------------------------------------------------------------------
// The scroll (the Scrolls print's lone figure: motifs.js, loneIn), in its own frame: y down, as the first version's
// comma had it; round the middle of its box, and scaled so that its farthest point is 1 from the middle.
//
// A scroll of K points along its middle line is { K, cap, n, u, spine, half, poly, lam, total, long, tip, rl }:
// u[i] the share of the line's length at point i; spine[i] and half[i] the middle line and the half width there;
// poly, the outline, n = 2 K + 2 cap points in this order:
//     the left side, K points from the foot of the stem to the eye        poly[i]
//     the round end at the eye, cap points                                 poly[K + j]
//     the right side, back from the eye to the foot                        poly[K + cap + (K − 1 − i)]
//     the round end at the foot, cap points                                poly[2 K + cap + j]
// lam[k]: how far along the band the outline's point k is, from the tip of the round end at the foot (0) to the tip
// of the one at the eye (total): a side's point is as far as its point of the middle line, a round end's as far as
// it stands along the band's own direction there.
//
// The outline is a ladder. Its rungs run across the band, K + cap + 1 of them from the foot's tip (rung 0, the
// outline's point `tip`) to the eye's tip: rung k joins the outline's points tip + k and tip − k (counted round the
// outline), which are equally far along the band, rl[k]. The part that is full is all of the band between two
// distances, and so between two places on the ladder (fillRungs): it lies in the scroll to the last digit, and it
// grows and shrinks through the round ends as evenly as along the band.
function scrollOf(K, cap, ref = null) {
  const S = scrollSpine([0.17, -0.2], 0.72, Math.PI, 1.05 * 0.72, K > 72 ? 8 : 4), fine = S.pts, len = [0];
  for (let i = 1; i < fine.length; i++) len.push(len[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const long = len[len.length - 1];
  // K points evenly along the line, by its length
  const at = (d) => {
    let i = 1;
    while (i < fine.length - 1 && len[i] < d) i++;
    const f = len[i] > len[i - 1] ? (d - len[i - 1]) / (len[i] - len[i - 1]) : 0;
    return [fine[i - 1][0] + f * (fine[i][0] - fine[i - 1][0]), fine[i - 1][1] + f * (fine[i][1] - fine[i - 1][1])];
  };
  const spine = [], u = new Float64Array(K), half = [];
  for (let i = 0; i < K; i++) { u[i] = i / (K - 1); spine.push(at(long * u[i])); half.push(S.half(u[i])); }
  const dirAt = (i) => { const a = spine[Math.max(0, i - 1)], b = spine[Math.min(K - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const L = [], R = [], h0 = half[0], h1 = half[K - 1];
  for (let i = 0; i < K; i++) { const d = dirAt(i), h = half[i]; L.push([spine[i][0] - d[1] * h, spine[i][1] + d[0] * h]); R.push([spine[i][0] + d[1] * h, spine[i][1] - d[0] * h]); }
  // (a half circle round an end, an odd count of points so that one of them is its tip: at the eye from the left
  // side round the front to the right; at the foot from the right round the back to the left. `along`: how far
  // each of its points stands past the end, along the band)
  const round = (i, far) => {
    const d = dirAt(i), h = half[i], pts = [], along = [], sg = far ? 1 : -1;
    for (let k = 1; k <= cap; k++) { const a = (Math.PI * k) / (cap + 1), c = Math.cos(a) * sg, f = Math.sin(a) * sg; pts.push([spine[i][0] + h * (-d[1] * c + d[0] * f), spine[i][1] + h * (d[0] * c + d[1] * f)]); along.push(h * Math.sin(a)); }
    return { pts, along };
  };
  const eye = round(K - 1, true), foot = round(0, false);
  const poly = [...L, ...eye.pts, ...R.slice().reverse(), ...foot.pts], side = (i) => h0 + long * u[i];
  const lam = [...L.map((_, i) => side(i)), ...eye.along.map((x) => h0 + long + x), ...R.map((_, i) => side(K - 1 - i)), ...foot.along.map((x) => h0 - x)];
  // (the frame: the middle of the outline's box, and its farthest point at 1. The coarser scrolls take the finest
  // one's frame, `ref`, so that a scroll does not change its size or its place when it is drawn with fewer points.)
  let cx, cy, far = 0;
  if (ref) ({ cx, cy, far } = ref.frame); else {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of poly) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    cx = 0.5 * (x0 + x1); cy = 0.5 * (y0 + y1);
    for (const q of poly) far = Math.max(far, Math.hypot(q[0] - cx, q[1] - cy));
  }
  // (y down: the model's second direction is taken the other way where the scroll is laid, buildClocks)
  const own = (q) => [(q[0] - cx) / far, -(q[1] - cy) / far];
  const n = poly.length, tip = 2 * K + cap + (cap - 1) / 2, rungs = K + cap + 1, rl = new Float64Array(rungs);
  for (let k = 0; k < rungs; k++) rl[k] = lam[(tip + k) % n] / far;
  rl[0] = 0;
  return { K, cap, n, tip, rl, frame: { cx, cy, far }, u, spine: spine.map(own), half: half.map((h) => h / far), poly: poly.map(own), lam: Float64Array.from(lam, (x) => x / far), total: (h0 + long + h1) / far, long: long / far };
}
/**
 * Seven places of the scroll's frame: its middle, one reach either way along each of its two directions, one aslant,
 * and one more aslant the other way. A small scroll is carried to the screen by the first six alone (buildClocks
 * gives them as `nodes`, points of the model): the map of the second order that takes them where they go takes the
 * rest of the outline with it. The seventh says whether it may: where that map puts it is compared with where the
 * chart does (clocks-view.js).
 */
export const CLOCK_NODES = Object.freeze([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.75, -0.55]]);
/**
 * The scroll: 72 points along its line. And the finer and the coarser ones the picture draws by a scroll's size on
 * the screen, the finest first: 144 points for one that fills the picture (a sphere of four copies), down to 12
 * for one a dozen pixels across, of which a fine tiling has hundreds. (The picture draws a smooth curve through
 * the points of a large one, clocks-view.js, so that few are needed.)
 */
const FINEST = scrollOf(144, 15);
export const SCROLL = scrollOf(72, 9, FINEST);
export const SCROLLS = Object.freeze([FINEST, SCROLL, scrollOf(36, 7, FINEST), scrollOf(18, 5, FINEST), scrollOf(12, 3, FINEST)]);

/** The stretch of the band that is full at the part `ph` of the period (0 to 1), as shares of its length: [from, to]. */
export function fillSpan(ph) {
  const q = frac(ph);
  return q < 0.5 ? [0, 2 * q] : [2 * q - 1, 1];
}
/** How much of the band is full at the part `ph` of the period: 0 at the turn of the period, 1 half way. */
export const fillShare = (ph) => { const [a, b] = fillSpan(ph); return b - a; };

/** Where on the scroll's ladder the distance `level` along the band is: a rung's number, or a place between two. */
function rungAt(M, level) {
  const rl = M.rl, last = rl.length - 1;
  if (!(level > 0)) return 0;
  if (level >= M.total) return last;
  let lo = 0, hi = last;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rl[mid] <= level) lo = mid; else hi = mid; }
  return lo + (level - rl[lo]) / (rl[lo + 1] - rl[lo]);
}
/**
 * The full part of a scroll at the part `ph` of the period, as two places on the scroll's ladder: [from, to], each
 * a rung's number or a place between two rungs (from the foot's tip, 0, to the eye's, K + cap). null when nothing
 * is full. The full part is what lies between the two: along the outline's left side from the point tip + from to
 * the point tip + to, across, and back along the right side from tip − to to tip − from (clocks-view.js carries the
 * outline to the screen once and reads every copy's full part off it by this).
 */
export function fillRungs(ph, M = SCROLL) {
  const [f0, f1] = fillSpan(ph);
  if (!(f1 - f0 > 1e-6)) return null;
  return [rungAt(M, f0 * M.total), rungAt(M, f1 * M.total)];
}
/** The point of the outline at the place s round it (a point's number, or a place between two; counted round). */
export function outlineAt(M, s) {
  const n = M.n, i = Math.floor(s), t = s - i, a = M.poly[((i % n) + n) % n];
  if (!(t > 0)) return a;
  const b = M.poly[(((i + 1) % n) + n) % n];
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}
/** The full part as a polygon in the scroll's frame ([] when nothing is full). */
export function fillPoly(ph, M = SCROLL) {
  const span = fillRungs(ph, M), out = [];
  if (!span) return out;
  const run = (a, b) => {
    out.push(outlineAt(M, a));
    for (let i = Math.floor(a) + 1; i < b; i++) out.push(outlineAt(M, i));
    if (b > a) out.push(outlineAt(M, b));
  };
  run(M.tip + span[0], M.tip + span[1]);
  run(M.tip - span[1], M.tip - span[0]);
  return out;
}

/** Whether the point (x, y) of the scroll's frame lies in the scroll. */
export function inScroll(x, y, M = SCROLL) {
  const poly = M.poly;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) inside = !inside;
  }
  return inside;
}
/**
 * How far along the band the point (x, y) of the scroll's frame is, as a share of the band's length from the tip of
 * its round end at the foot (0) to the tip of the one at the eye (1): by the nearest point of the middle line, and
 * past an end of that line by how far the point stands on along it.
 */
export function alongScroll(x, y, M = SCROLL) {
  const sp = M.spine, u = M.u, K = M.K, h0 = M.half[0];
  let best = Infinity, at = 0, seg = 0, part = 0;
  for (let i = 0; i + 1 < K; i++) {
    const a = sp[i], b = sp[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
    const d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
    if (d < best) { best = d; at = u[i] + t * (u[i + 1] - u[i]); seg = i; part = t; }
  }
  let lam = h0 + M.long * at;
  const past = (i, j, sign) => { const a = sp[i], b = sp[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return (sign * ((x - (sign > 0 ? b[0] : a[0])) * (b[0] - a[0]) + (y - (sign > 0 ? b[1] : a[1])) * (b[1] - a[1]))) / l; };
  if (seg === 0 && part <= 0) lam = h0 - Math.max(0, past(0, 1, -1));
  else if (seg === K - 2 && part >= 1) lam = h0 + M.long + Math.max(0, past(K - 2, K - 1, 1));
  return Math.max(0, Math.min(1, lam / M.total));
}

// ---------------------------------------------------------------------------------------------------------------
// The three geometries: a point of the model, the two directions at it, and the way out from it.
const mink = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const fixOf = (kind) => (kind === 'H' ? (x) => [x[0], x[1], Math.hypot(1, x[0], x[1])]
  : kind === 'S' ? (x) => { const l = Math.hypot(x[0], x[1], x[2]) || 1; return [x[0] / l, x[1] / l, x[2] / l]; } : (x) => [x[0], x[1], 1]);
export const clockDist = (kind, a, b) => (kind === 'H' ? Math.acosh(Math.max(1, -mink(a, b)))
  : kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, dot3(a, b)))) : Math.hypot(a[0] - b[0], a[1] - b[1]));

/** Two unit directions at the point x, at right angles: [a, b] (as vectors of the model's own space). */
export function frameAt(kind, x) {
  if (kind === 'E') return [[1, 0, 0], [0, 1, 0]];
  const ip = kind === 'H' ? mink : dot3, sgn = kind === 'H' ? 1 : -1;
  // (the part of a vector e that lies along the surface at x: e + s <e, x> x, with <x, x> = -1 on the hyperboloid, 1 on the sphere)
  const along = (e) => { const k = sgn * ip(e, x); return [e[0] + k * x[0], e[1] + k * x[1], e[2] + k * x[2]]; };
  const unit = (v) => { const l = Math.sqrt(Math.max(1e-300, ip(v, v))); return [v[0] / l, v[1] / l, v[2] / l]; };
  const seed = kind === 'S' && Math.abs(x[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
  const a = unit(along(seed));
  let b = along(kind === 'S' && Math.abs(x[1]) > 0.9 ? [0, 0, 1] : (seed[0] ? [0, 1, 0] : [0, 0, 1]));
  const k = ip(b, a);
  b = unit([b[0] - k * a[0], b[1] - k * a[1], b[2] - k * a[2]]);
  return [a, b];
}

/** The point at (u, v) from x: the distance hypot(u, v) along the direction u a + v b. */
export function outFrom(kind, x, fr, u, v) {
  const [a, b] = fr;
  if (kind === 'E') return [x[0] + u * a[0] + v * b[0], x[1] + u * a[1] + v * b[1], 1];
  const rho = Math.hypot(u, v);
  if (!(rho > 1e-12)) return x.slice();
  const d = [(u * a[0] + v * b[0]) / rho, (u * a[1] + v * b[1]) / rho, (u * a[2] + v * b[2]) / rho];
  const c = kind === 'H' ? Math.cosh(rho) : Math.cos(rho), s = kind === 'H' ? Math.sinh(rho) : Math.sin(rho);
  return [c * x[0] + s * d[0], c * x[1] + s * d[1], c * x[2] + s * d[2]];
}

/** The other way round: where the point y stands as seen from x, (u, v) with hypot(u, v) its distance. */
export function seenFrom(kind, x, fr, y) {
  const [a, b] = fr;
  if (kind === 'E') return [(y[0] - x[0]) * a[0] + (y[1] - x[1]) * a[1], (y[0] - x[0]) * b[0] + (y[1] - x[1]) * b[1]];
  const ip = kind === 'H' ? mink : dot3, rho = clockDist(kind, x, y);
  if (!(rho > 1e-12)) return [0, 0];
  const s = kind === 'H' ? Math.sinh(rho) : Math.sin(rho);
  return [(rho * ip(y, a)) / s, (rho * ip(y, b)) / s];
}

// ---------------------------------------------------------------------------------------------------------------
/**
 * How much room the point x has in the piece round p0: the least, over the walls, of half of how much nearer x is to
 * p0 than to the wall's copy of p0. No more than its distance to the nearest wall; negative outside the piece.
 * `edge(x)`: more room there is not, whatever the walls say (a frieze's strip has edges that are no walls).
 */
export function roomAt(kind, p0, walls, x, edge = null) {
  const d0 = clockDist(kind, x, p0);
  let least = edge ? edge(x) : Infinity;
  for (const wl of walls) least = Math.min(least, 0.5 * (clockDist(kind, x, wl.w) - d0));
  return least;
}

/** The place in the piece with the most room, found by walking uphill from p0: { q, room }. */
export function roomiest(kind, p0, walls, edge = null) {
  let q = p0.slice(), best = roomAt(kind, p0, walls, q, edge), step = 0;
  for (const wl of walls) step = Math.max(step, 0.25 * clockDist(kind, p0, wl.w));
  for (let it = 0; it < 60 && step > 1e-7; it++) {
    const fr = frameAt(kind, q);
    let moved = false;
    for (let k = 0; k < 8; k++) {
      const th = (Math.PI * k) / 4, x = fixOf(kind)(outFrom(kind, q, fr, step * Math.cos(th), step * Math.sin(th))), r = roomAt(kind, p0, walls, x, edge);
      if (r > best + 1e-12) { best = r; q = x; moved = true; }
    }
    if (!moved) step *= 0.5;
  }
  return { q, room: best };
}

/**
 * The print's own account of a surface's piece.
 *   grp: tcGroup(base) of the surface's own piece (kind, p0, faces: the symmetries across its walls, scale).
 *   tc:  the assignment's plan on that piece (tc-kernel.js, tcPlan(...).tc), or null where none is on.
 *   flat: a flat surface's lattice ({ e1, e2, inv, frieze, stripHalf }), so that a point far off is found without a
 *         long walk; and a frieze's strip, which the scroll stays in (the strip lies along y = 0, stripHalf either way).
 * Gives { kind, p0, walls: [{ g, gInv, w, vi }], N, n, m, period, vals, mul, q, r, fr, bodies: the scroll's outline
 * as points of the model at the home copy, one for each of SCROLLS (fine to coarse), nodes: CLOCK_NODES there, tc
 * (what tcLocate reads a point's copy from) }, or null.
 */
export function buildClocks(grp, tc = null, flat = null) {
  // (a surface with no symmetry at all, the sphere 1 or the rosette 1•, has one copy, the whole of it, and no wall:
  // its one scroll stands at its point)
  if (!grp || !grp.faces || (!grp.faces.length && grp.kind === 'H')) return null;
  const kind = grp.kind, p0 = Array.from(grp.p0);
  const walls = tc && tc.walls && tc.walls.length === grp.faces.length
    ? tc.walls.map((wl) => ({ g: Array.from(wl.g), gInv: Array.from(wl.gInv), w: Array.from(wl.w), vi: wl.vi }))
    : grp.faces.map((M) => ({ g: Array.from(M), gInv: invIso(kind, M), w: fixOf(kind)(apply3(M, p0)), vi: 0 }));
  const on = !!(tc && tc.walls && tc.walls.length === grp.faces.length);
  const N = on ? tc.N : 1, vals = on ? tc.vals : [{ p: [0], t: 0 }], mulTab = on ? tc.mul : new Int16Array([0]);
  const edge = kind === 'E' && flat && flat.frieze && flat.stripHalf > 0 ? (x) => flat.stripHalf - Math.abs(x[1]) : null;
  const found = roomiest(kind, p0, walls, edge), q = found.q;
  // (on a sphere a scroll reaches no farther than a third of the way round, whatever room its piece has; on a
  // plane with no wall, as far as the piece's own length)
  const free = !walls.length;
  const room = kind === 'S' ? Math.min(found.room, CLOCK_SPHERE_MOST / CLOCK_FILL) : free ? (grp.scale || 1) : found.room;
  if (!(room > 0) || !Number.isFinite(room)) return null;
  const fr = frameAt(kind, q), fix = fixOf(kind);
  // (the scroll's frame has y down: the model's second direction is taken the other way)
  const at = (th, sc, p) => { const c = Math.cos(th), sn = Math.sin(th); return fix(outFrom(kind, q, fr, sc * (c * p[0] - sn * p[1]), -sc * (sn * p[0] + c * p[1]))); };
  const most = kind === 'S' ? CLOCK_SPHERE_MOST : kind === 'H' ? CLOCK_HYP_MOST : Infinity;
  const fits = (th, sc) => sc <= most + 1e-12 && SCROLLS[3].poly.every((p) => roomAt(kind, p0, walls, at(th, sc, p), edge) >= CLOCK_CLEAR * sc);
  // (as it stands: CLOCK_FILL of the room always fits, since a point that far from the place has the rest of the
  // room left; from there it is grown to where it would come too near a wall)
  const turn = 0;
  let r = Math.min(most, CLOCK_FILL * room);
  if (!free && r < most) {
    let lo = r, hi = Math.min(most, 3 * room);
    if (fits(turn, hi)) lo = hi;
    else for (let it = 0; it < 20; it++) { const mid = 0.5 * (lo + hi); if (fits(turn, mid)) lo = mid; else hi = mid; }
    r = lo;
  }
  const lay = (poly) => poly.map((p) => at(turn, r, p));
  // (what a point's copy is read from, where no assignment is on: one value for every copy)
  const plain = on ? null : {
    kind, N: 1, p0, scale: grp.scale || 1, mul: mulTab, inv: new Int16Array([0]), walls,
    lat: kind === 'E' && flat ? { e1: flat.e1, e2: flat.e2, inv: flat.inv, frieze: !!flat.frieze, pa: [0], pb: [0] } : null,
  };
  // (how far the scroll of a copy across a wall stands from this one, at most: a walk over the copies that a picture
  // shows has to go on through a copy whose scroll is that far outside it, since the next one's may be inside)
  let span = 0;
  for (const wl of walls) span = Math.max(span, clockDist(kind, q, fix(apply3(wl.g, q))));
  return {
    kind, p0, walls, N, vals, mul: mulTab, n: on ? tc.n : 1, m: on ? tc.m : 1, period: CLOCK_PERIOD, on,
    q, r, room, fr, turn, bodies: SCROLLS.map((M) => lay(M.poly)), nodes: lay(CLOCK_NODES), lay, tc: on ? tc : plain,
    scale: grp.scale || 1, span,
  };
}

/** The part of the period the copy of the value `vi` is at, at the time t (seconds): the home copy's, τ(vi) parts earlier. */
export const clockPhase = (set, vi, t) => frac(t / set.period - (set.m > 0 ? set.vals[vi].t / set.m : 0));
/** The number of the colour of the copy of the value `vi` (the home copy's is 0). */
export const clockColour = (set, vi) => (set.n > 1 ? set.vals[vi].p[0] : 0);

/**
 * The copies of the piece to draw, by walking over the walls from one copy: [{ M, vi, p, rank }], where M carries
 * the home copy onto the copy, vi is its value, and p is where it carries the scroll's place. `seed`: the copy to
 * start from ({ M, vi }; the home copy if left out). `keep(M)`: how large a copy is drawn, a number (0 or false: it
 * is not wanted; true counts as 1). It is asked once for each copy met; the walk goes on from wanted copies only,
 * and one step beyond them is looked at. At most `most` copies: the walk takes the largest copy it knows of next,
 * so that where `most` stops it, what is left out is no larger than anything taken (his note of Fri 11 Dec 2026,
 * 12:04: "the rim is blinking weirdly": a walk in the order of the steps left out whichever copies it came to
 * last, large ones among them, and other ones after the picture had moved a little).
 * The list has `has(p)`: whether a copy with its place at p was met and wanted.
 */
export function clockCopies(set, keep, seed = null, most = 3000) {
  const kind = set.kind, N = set.N, fix = fixOf(kind);
  // (a copy is known by where it carries the scroll's place, which no symmetry but the identity leaves)
  const tol = kind === 'E' ? 1e-5 * (set.scale || 1) : 1e-5, cell = 8 * tol, sphere = kind === 'S';
  // A table of the places met, by cells of eight tolerances. A cell's key is a number (the walk is made while the
  // picture is dragged: a key written out as text, nine of them a look, was most of its time). A point within a
  // tolerance of a cell's side is looked for in the cell beyond that side too.
  const OFF = 67108864, SPAN = 134217728;                       // 2^26, 2^27
  const keyOf = (ix, iy, iz) => (sphere ? ((ix + 32768) * 65536 + (iy + 32768)) * 65536 + (iz + 32768) : (ix + OFF) * SPAN + (iy + OFF));
  const seen = new Map();
  /**
   * The entry of the place (x, y, z) in the table, or null if there is none; with `add`, the place is then entered
   * (and null still given: it was not there). The walk is made while the picture is dragged: a place met before,
   * which two in three are, costs this one look and nothing more.
   */
  const look = (x, y, z, add) => {
    const fx = x / cell, fy = y / cell, fz = sphere ? z / cell : 0, ix = Math.round(fx), iy = Math.round(fy), iz = Math.round(fz);
    const edge = 0.5 - tol / cell;
    const ax = fx - ix > edge ? 1 : fx - ix < -edge ? -1 : 0, ay = fy - iy > edge ? 1 : fy - iy < -edge ? -1 : 0, az = !sphere ? 0 : fz - iz > edge ? 1 : fz - iz < -edge ? -1 : 0;
    for (let a = 0; a <= (ax ? 1 : 0); a++) for (let b = 0; b <= (ay ? 1 : 0); b++) for (let c = 0; c <= (az ? 1 : 0); c++) {
      const list = seen.get(keyOf(ix + a * ax, iy + b * ay, iz + c * az));
      if (list) for (const s of list) if (Math.abs(s.p[0] - x) < tol && Math.abs(s.p[1] - y) < tol && Math.abs(s.p[2] - z) < tol) return s;
    }
    if (add) {
      const key = keyOf(ix, iy, iz), list = seen.get(key), e = { p: [x, y, z], taken: false };
      if (list) list.push(e); else seen.set(key, [e]);
      added = e;
    }
    return null;
  };
  let added = null;
  // the copies known of and not yet walked from, the largest on top (of equally large ones, the first met)
  const heap = [];
  const above = (a, b) => a.rank > b.rank || (a.rank === b.rank && a.seq < b.seq);
  const push = (x) => {
    let i = heap.length;
    heap.push(x);
    while (i > 0) { const j = (i - 1) >> 1; if (!above(heap[i], heap[j])) break; const t = heap[i]; heap[i] = heap[j]; heap[j] = t; i = j; }
  };
  const pop = () => {
    const top = heap[0], end = heap.pop();
    if (heap.length) {
      heap[0] = end;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let b = i;
        if (l < heap.length && above(heap[l], heap[b])) b = l;
        if (r < heap.length && above(heap[r], heap[b])) b = r;
        if (b === i) break;
        const t = heap[i]; heap[i] = heap[b]; heap[b] = t; i = b;
      }
    }
    return top;
  };
  const rankOf = (r) => (r === true ? 1 : r > 0 ? r : 0);
  const first = seed || { M: I3.slice(), vi: 0 }, p1 = fix(apply3(first.M, set.q));
  look(p1[0], p1[1], p1[2], true);
  const out = [];
  // (where each wall's symmetry carries the scroll's place: a copy's neighbour across a wall stands at the copy's
  // matrix times this, so that its place is known before its matrix is worked out)
  const beyond = set.walls.map((wl) => fix(apply3(wl.g, set.q)));
  let seq = 0, asked = 0;
  // (the first copy is walked from whether it is wanted or not: the picture's middle may stand on a copy too small to draw)
  const r1 = rankOf(keep(first.M));
  push({ M: first.M, vi: first.vi, p: p1, e: added, rank: r1 > 0 ? r1 : Infinity, seq: seq++, left: !(r1 > 0) });
  const walls = set.walls, hyp = kind === 'H', flat = kind === 'E';
  while (heap.length && out.length < most && asked < 6 * most) {
    const cur = pop(), C = cur.M;
    if (!cur.left) { out.push({ M: C, vi: cur.vi, p: cur.p, rank: cur.rank }); if (cur.e) cur.e.taken = true; }
    for (let w = 0; w < walls.length; w++) {
      const b = beyond[w];
      let x = C[0] * b[0] + C[1] * b[1] + C[2] * b[2], y = C[3] * b[0] + C[4] * b[1] + C[5] * b[2], z = C[6] * b[0] + C[7] * b[1] + C[8] * b[2];
      if (hyp) z = Math.hypot(1, x, y); else if (flat) z = 1; else { const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; }
      if (!Number.isFinite(x) || look(x, y, z, true)) continue;
      const e = added, M = mul3(C, walls[w].g);
      asked++;
      const r = rankOf(keep(M));
      if (!(r > 0)) continue;
      push({ M: hyp ? tidyH(M) : M, vi: set.mul[cur.vi * N + walls[w].vi], p: e.p, e, rank: r, seq: seq++, left: false });
    }
  }
  out.has = (p) => { const e = look(p[0], p[1], p[2], false); return !!(e && e.taken); };
  // (whether the walk stopped at `most` with copies still waiting: what it left out is then no larger than `least`)
  out.cut = heap.length > 0 && out.length >= most;
  out.least = out.length ? out[out.length - 1].rank : 0;
  return out;
}

/** A motion of the hyperboloid, set right again after many products (its rows made to fit Minkowski's form). */
function tidyH(M) {
  // (Gram-Schmidt on the columns, the third the time-like one)
  const c = [[M[0], M[3], M[6]], [M[1], M[4], M[7]], [M[2], M[5], M[8]]];
  const nt = Math.sqrt(Math.max(1e-300, -mink(c[2], c[2])));
  c[2] = c[2].map((x) => x / nt);
  let k = mink(c[0], c[2]);
  c[0] = c[0].map((x, i) => x + k * c[2][i]);
  let n0 = Math.sqrt(Math.max(1e-300, mink(c[0], c[0])));
  c[0] = c[0].map((x) => x / n0);
  k = mink(c[1], c[2]);
  const k0 = mink(c[1], c[0]);
  c[1] = c[1].map((x, i) => x + k * c[2][i] - k0 * c[0][i]);
  n0 = Math.sqrt(Math.max(1e-300, mink(c[1], c[1])));
  c[1] = c[1].map((x) => x / n0);
  return [c[0][0], c[1][0], c[2][0], c[0][1], c[1][1], c[2][1], c[0][2], c[1][2], c[2][2]];
}

/**
 * What the print shows at the point x (of the model, in the piece's frame) at the time t: which copy x lies in
 * ({ vi, colour, phase }), whether x is on that copy's scroll (`inside`), and whether the scroll is full there
 * (`full`). `locate(tc, x)`: tc-kernel.js's tcLocate. For the checks of the law.
 */
export function clockAt(set, locate, x, t) {
  const loc = locate(set.tc, x), vi = loc.vi, home = fixOf(set.kind)(apply3(loc.f, x));
  // (back into the scroll's own frame: out of the model's two directions, y turned down, and the scroll's turn undone)
  const uv = seenFrom(set.kind, set.q, set.fr, home), ux = uv[0] / set.r, uy = -uv[1] / set.r, tc = Math.cos(set.turn || 0), ts = Math.sin(set.turn || 0);
  const cx = tc * ux + ts * uy, cy = -ts * ux + tc * uy;
  const inside = Math.hypot(cx, cy) <= 1 && inScroll(cx, cy), ph = clockPhase(set, vi, t);
  let full = false;
  if (inside) { const [f0, f1] = fillSpan(ph), f = alongScroll(cx, cy); full = f1 - f0 > 1e-6 && f >= f0 && f <= f1; }
  return { vi, colour: clockColour(set, vi), phase: ph, inside, full, at: [cx, cy] };
}

