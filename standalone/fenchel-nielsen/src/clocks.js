// clocks.js — the Clocks print: one comma for every copy of the surface's own piece, filling and emptying once a
// period, each copy in its own colour and at its own time. Pure: no DOM (test/clocks.test.js); clocks-view.js draws it.
//
// His words (Fri 11 Dec 2026): "can you add another pattern in addition to jets which has an animation component?
// And it should be much simpler animation, maybe like spinning spirals something that I can see something that's
// much more obvious. So maybe I think earlier I had an animation of something filling up, like the bucket slowly
// filling up, and then emptying from the other side ... like a continuous thing. So add another layer that's there
// specifically to illustrate animation symmetry. ... look at the animations I've used for the animated groups fable."
//
// The animation is that site's own (docs/js/motif.js, "comma, one-way wipe"): a comma, which has no symmetry of its
// own, so that a turned copy looks turned and a mirrored copy mirrored; and a line that crosses it from base to brim
// once in each half of the period, always the same way, the colour behind the line going up in the first half (the
// bucket fills) and ahead of it going out in the second (it empties from the other side). Every moment of the period
// looks different from every other, and the round has no seam. (That site's notes say why not a spinning mark: inside
// a pattern that has turns of its own, a mark that turns reads as the pattern's turn and not as time.)
//
// The law drawn is the one the Jets are laid by ("Time + Color", tc-kernel.js): with φ = (σ, τ) the assignment's map,
// the comma of the copy g · (piece) has the colour σ(g)(first colour) and does at the time t what the home copy's
// did at t − τ(g) T / m. Nothing here is a fluid: the picture has the law exactly, at every moment.

import { apply3, mul3, invIso } from './tc-group.js';
import { TC_PERIOD } from './tc-store.js';

export const CLOCK_PERIOD = TC_PERIOD;
/**
 * The comma's reach is at least this part of the room its piece has round its place; it is then turned about its
 * place and grown for as long as it stays clear of the piece's walls by CLOCK_CLEAR of its reach (a comma in a long
 * thin piece lies along it and is half as large again).
 */
export const CLOCK_FILL = 0.84;
export const CLOCK_CLEAR = 0.07;

const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const frac = (x) => x - Math.floor(x);

// ---------------------------------------------------------------------------------------------------------------
// The comma (the Animated Groups site's), in its own frame: y down, as that site draws it; round its middle, and
// scaled so that its farthest point is 1 from the middle.
const COMMA_BEZ = [
  [[0.40, -0.30], [0.52, 0.18], [0.32, 0.56], [-0.52, 0.74]],
  [[-0.52, 0.74], [-0.10, 0.52], [0.18, 0.26], [0.06, 0.02]],
  [[0.06, 0.02], [-0.14, 0.02], [-0.40, -0.10], [-0.40, -0.30]],
  [[-0.40, -0.30], [-0.40, -0.54], [-0.22, -0.68], [0.00, -0.68]],
  [[0.00, -0.68], [0.24, -0.68], [0.40, -0.54], [0.40, -0.30]],
];
function commaOf(per) {
  const pts = [];
  for (const [p0, p1, p2, p3] of COMMA_BEZ) {
    for (let i = 0; i < per; i++) {
      const t = i / per, m = 1 - t;
      pts.push([m * m * m * p0[0] + 3 * m * m * t * p1[0] + 3 * m * t * t * p2[0] + t * t * t * p3[0],
        m * m * m * p0[1] + 3 * m * m * t * p1[1] + 3 * m * t * t * p2[1] + t * t * t * p3[1]]);
    }
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const cx = 0.5 * (x0 + x1), cy = 0.5 * (y0 + y1);
  let far = 0;
  for (const p of pts) far = Math.max(far, Math.hypot(p[0] - cx, p[1] - cy));
  return pts.map((p) => [(p[0] - cx) / far, (p[1] - cy) / far]);
}
/** The comma's outline: 40 points, and coarser ones for a comma drawn small. */
export const COMMA = commaOf(8);
export const COMMA_COARSE = commaOf(4), COMMA_TINY = commaOf(2);
const spanOf = (poly) => { let top = Infinity, bot = -Infinity; for (const p of poly) { top = Math.min(top, p[1]); bot = Math.max(bot, p[1]); } return { top, bot }; };
const COMMA_SPAN = spanOf(COMMA);

/** Where the line stands at the part `ph` of the period (0 to 1), and which side of it is full: { y, rising }. */
export function wipeLine(ph) {
  const q = frac(ph), rising = q < 0.5, p = frac(q * 2);
  return { y: COMMA_SPAN.bot - p * (COMMA_SPAN.bot - COMMA_SPAN.top), rising };
}

/**
 * The part of a comma that is full at the part `ph` of the period, as a polygon in the comma's frame (it may run
 * back along the line where the comma has a bay: filled, that is the right shape). Empty at the turn of the period.
 */
export function wipePoly(ph, poly = COMMA) {
  const { y, rising } = wipeLine(ph), out = [], n = poly.length;
  // (the full side: at or below the line while the bucket fills, at or above it while it empties; y runs down)
  const inside = (p) => (rising ? p[1] >= y : p[1] <= y);
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], ia = inside(a), ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) { const t = (y - a[1]) / (b[1] - a[1]); out.push([a[0] + t * (b[0] - a[0]), y]); }
  }
  return out.length >= 3 ? out : [];
}

/** Whether the point (x, y) of the comma's frame lies in the comma. */
export function inComma(x, y, poly = COMMA) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) inside = !inside;
  }
  return inside;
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
 *         long walk; and a frieze's strip, which the comma stays in (the strip lies along y = 0, stripHalf either way).
 * Gives { kind, p0, walls: [{ g, gInv, w, vi }], N, n, m, period, vals, mul, q, r, fr, comma: the comma's outline as
 * points of the model at the home copy (and coarser ones), tc (what tcLocate reads a point's copy from) }, or null.
 */
export function buildClocks(grp, tc = null, flat = null) {
  if (!grp || !grp.faces || !grp.faces.length) return null;
  const kind = grp.kind, p0 = Array.from(grp.p0);
  const walls = tc && tc.walls && tc.walls.length === grp.faces.length
    ? tc.walls.map((wl) => ({ g: Array.from(wl.g), gInv: Array.from(wl.gInv), w: Array.from(wl.w), vi: wl.vi }))
    : grp.faces.map((M) => ({ g: Array.from(M), gInv: invIso(kind, M), w: fixOf(kind)(apply3(M, p0)), vi: 0 }));
  const on = !!(tc && tc.walls && tc.walls.length === grp.faces.length);
  const N = on ? tc.N : 1, vals = on ? tc.vals : [{ p: [0], t: 0 }], mulTab = on ? tc.mul : new Int16Array([0]);
  const edge = kind === 'E' && flat && flat.frieze && flat.stripHalf > 0 ? (x) => flat.stripHalf - Math.abs(x[1]) : null;
  const { q, room } = roomiest(kind, p0, walls, edge);
  if (!(room > 0)) return null;
  const fr = frameAt(kind, q), fix = fixOf(kind);
  // (the comma's frame has y down, as the site it comes from draws it: the model's second direction is taken the other way)
  const at = (th, sc, p) => { const c = Math.cos(th), sn = Math.sin(th); return fix(outFrom(kind, q, fr, sc * (c * p[0] - sn * p[1]), -sc * (sn * p[0] + c * p[1]))); };
  const fits = (th, sc) => COMMA_COARSE.every((p) => roomAt(kind, p0, walls, at(th, sc, p), edge) >= CLOCK_CLEAR * sc);
  let r = CLOCK_FILL * room, turn = 0;
  for (let k = 0; k < 12; k++) {
    const th = (Math.PI * k) / 6;
    if (!fits(th, 1.02 * r)) continue;
    let lo = 1.02 * r, hi = 3 * room;
    for (let it = 0; it < 16; it++) { const mid = 0.5 * (lo + hi); if (fits(th, mid)) lo = mid; else hi = mid; }
    if (lo > r) { r = lo; turn = th; }
  }
  const lay = (poly) => poly.map((p) => at(turn, r, p));
  // (what a point's copy is read from, where no assignment is on: one value for every copy)
  const plain = on ? null : {
    kind, N: 1, p0, scale: grp.scale || 1, mul: mulTab, inv: new Int16Array([0]), walls,
    lat: kind === 'E' && flat ? { e1: flat.e1, e2: flat.e2, inv: flat.inv, frieze: !!flat.frieze, pa: [0], pb: [0] } : null,
  };
  return {
    kind, p0, walls, N, vals, mul: mulTab, n: on ? tc.n : 1, m: on ? tc.m : 1, period: CLOCK_PERIOD, on,
    q, r, room, fr, turn, comma: lay(COMMA), commaCoarse: lay(COMMA_COARSE), commaTiny: lay(COMMA_TINY), lay, tc: on ? tc : plain,
    scale: grp.scale || 1,
  };
}

/** The part of the period the copy of the value `vi` is at, at the time t (seconds): the home copy's, τ(vi) parts earlier. */
export const clockPhase = (set, vi, t) => frac(t / set.period - (set.m > 0 ? set.vals[vi].t / set.m : 0));
/** The number of the colour of the copy of the value `vi` (the home copy's is 0). */
export const clockColour = (set, vi) => (set.n > 1 ? set.vals[vi].p[0] : 0);

/**
 * The copies of the piece to draw, by walking over the walls from one copy: [{ M, vi }], where M carries the home
 * copy onto the copy and vi is its value. `seed`: the copy to start from ({ M, vi }; the home copy if left out).
 * `keep(M)`: whether a copy is wanted (it is asked once for each copy met; the walk goes on from wanted copies
 * only, and one step beyond them is looked at). At most `most` copies.
 */
export function clockCopies(set, keep, seed = null, most = 3000) {
  const kind = set.kind, N = set.N, fix = fixOf(kind);
  // (a copy is known by where it carries the comma's place, which no symmetry but the identity leaves)
  const tol = kind === 'E' ? 1e-5 * (set.scale || 1) : 1e-5;
  const cellOf = (p) => `${Math.round(p[0] / (8 * tol))},${Math.round(p[1] / (8 * tol))},${kind === 'S' ? Math.round(p[2] / (8 * tol)) : 0}`;
  const seen = new Map();
  const meet = (p) => {
    // (a point near the edge of a cell of the table is looked for in the cells beside it too)
    const ix = Math.round(p[0] / (8 * tol)), iy = Math.round(p[1] / (8 * tol)), iz = kind === 'S' ? Math.round(p[2] / (8 * tol)) : 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = (kind === 'S' ? -1 : 0); c <= (kind === 'S' ? 1 : 0); c++) {
      const list = seen.get(`${ix + a},${iy + b},${iz + c}`);
      if (list) for (const s of list) if (Math.abs(s[0] - p[0]) < tol && Math.abs(s[1] - p[1]) < tol && Math.abs(s[2] - p[2]) < tol) return true;
    }
    const key = cellOf(p), list = seen.get(key);
    if (list) list.push(p); else seen.set(key, [p]);
    return false;
  };
  const first = seed || { M: I3.slice(), vi: 0 };
  const out = [], queue = [];
  meet(fix(apply3(first.M, set.q)));
  if (keep(first.M)) out.push(first);
  queue.push(first);
  for (let h = 0; h < queue.length && out.length < most && queue.length < 6 * most; h++) {
    const cur = queue[h];
    for (const wl of set.walls) {
      const M = mul3(cur.M, wl.g), p = fix(apply3(M, set.q));
      if (!Number.isFinite(p[0]) || meet(p)) continue;
      if (!keep(M)) continue;
      const next = { M: kind === 'H' ? tidyH(M) : M, vi: set.mul[cur.vi * N + wl.vi] };
      out.push(next); queue.push(next);
      if (out.length >= most) break;
    }
  }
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
 * ({ vi, colour, phase }), whether x is on that copy's comma (`inside`), and whether the comma is full there
 * (`full`). `locate(tc, x)`: tc-kernel.js's tcLocate. For the checks of the law.
 */
export function clockAt(set, locate, x, t) {
  const loc = locate(set.tc, x), vi = loc.vi, home = fixOf(set.kind)(apply3(loc.f, x));
  // (back into the comma's own frame: out of the model's two directions, y turned down, and the comma's turn undone)
  const uv = seenFrom(set.kind, set.q, set.fr, home), ux = uv[0] / set.r, uy = -uv[1] / set.r, tc = Math.cos(set.turn || 0), ts = Math.sin(set.turn || 0);
  const cx = tc * ux + ts * uy, cy = -ts * ux + tc * uy;
  const inside = Math.hypot(cx, cy) <= 1 && inComma(cx, cy), ph = clockPhase(set, vi, t);
  let full = false;
  if (inside) { const { y, rising } = wipeLine(ph); full = rising ? cy >= y : cy <= y; }
  return { vi, colour: clockColour(set, vi), phase: ph, inside, full, at: [cx, cy] };
}

