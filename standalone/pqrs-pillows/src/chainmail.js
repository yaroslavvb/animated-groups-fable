// chainmail.js — the Voronoi chainmail of PQRS weaves, for this page's states. Pure: no DOM.
//
// His ask (Sun 29 Nov 2026, 09:52, from the page's Session tab): 'add a checkbox called "Voronoi chainmail" which for
// the pattern, impplements Voronoi chainmail from https://spacesheep.dev/@yaroslavvb/pqrs-weaves'. This is that
// page's solution 5, "Intrinsic Voronoi Chainmail Collars" (docs/pqrs-weaves/weave-math.mjs computeVoronoiPrototypes),
// built again on this page's own engine imports:
//
// Round every copy of every cone point lies a COLLAR: the rim of that copy's Voronoi cell among ALL copies of all
// four cone points, pushed out by OVERLAP toward cone points of another name (so neighbouring collars lie over one
// another and link like mail) and held back to OWN from copies of its own name (two collars of one colour never
// touch). The cell is worked out in the chart round the cone point in which straight lines are geodesics (the Klein
// disc of the hyperbolic plane; the plane itself for 2222), where it is a convex polygon cut by one line a neighbour.
// It depends on the orbifold's shape alone: not on which loop is the engine's cut, and it moves continuously with
// every Length and Twist. Each cone point has one colour and one tier, P over Q over R over S.
//
//   const C = chainmailOf(state);              state: the engine's (state.js)
//   C.kind                 'H' | 'E'
//   C.cones[f]             by feature 0..3 (P, Q, R, S):
//       f, slot, order
//       centre             the cone point's home point in the engine's PAIR FRAME of `state` (hyperboloid [x, y, z];
//                          2222: the plane point [x, y, 1])
//       ring               the collar: N = order * m points of the pair frame, counter-clockwise round the centre,
//                          closed (the last joins the first); the cone point's own turn carries point i to i + m, so
//                          points 0 .. m are ONE closed ring on the orbifold
//       m                  points a turn of the cone point
//       fine               the same collar as a smooth curve through those points, FINE points for each (point i of
//                          `ring` is point FINE i of `fine`): for a large drawing, and for the solid
//       cell               the Voronoi cell itself: its corners, in the pair frame
//       reach              how far the collar reaches from the centre (a distance)
//       exact              every cone point near enough to cut the collar was looked at
//   C.copies(focus, radius)   the copies of the four cone points within `radius` of `focus` (a point of the pair
//                          frame): [{ f, M }], M the motion of the pair frame (row-major 9) that carries cone point
//                          f's home ring and cell onto that copy's. Each copy once.

import { fourConeCentered } from '../../two-features-two-handles/src/handles.js';
import { tilesPSU } from '../../two-features-two-handles/src/pattern-ext.js';
import { layout } from './flips.js';

export const OVERLAP = 1.08;            // a collar toward a cone point of another name: this share of the half distance
export const OWN = 0.84;                // ... toward a copy of its own name
export const RING_POINTS = 36;          // about this many points a collar
const SMOOTH_PASSES = 2;
export const FINE = 3;                  // the same collar as a smooth curve: this many points for each (for a large drawing)
const NO_COMMAS = [null, null, null, null];
const TAU = 2 * Math.PI;
const WALKS = [3.4, 4.6, 5.8, 6.8];     // how far the cone points round one are looked for (hyperbolic), tried in turn
const SEED_H = 0.9995, SEED_SIDES = 16;
const CELL_PIECES = 6;                  // a side of a hyperbolic cell is handed over in this many pieces

const mul3 = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) C[3 * r + k] = A[3 * r] * B[k] + A[3 * r + 1] * B[3 + k] + A[3 * r + 2] * B[6 + k]; return C; };
const app = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
/** The slide of the hyperbolic plane that takes the point p to the origin (0, 0, 1), and the one that takes the origin to p. */
const slideTo0 = (p) => { const [x, y, z] = p, k = 1 / (z + 1); return [1 + x * x * k, x * y * k, -x, x * y * k, 1 + y * y * k, -y, -x, -y, z]; };
const slideFrom0 = (p) => { const [x, y, z] = p, k = 1 / (z + 1); return [1 + x * x * k, x * y * k, x, x * y * k, 1 + y * y * k, y, x, y, z]; };
const onH = (v) => [v[0], v[1], Math.sqrt(1 + v[0] * v[0] + v[1] * v[1])];

/**
 * The part of a convex polygon with x . u <= rhs. A corner within `tol` of the line counts as on it: so the same line
 * a second time (a cone point is met through several tiles, to rounding) cuts nothing and leaves no corner.
 */
function clip(poly, ux, uy, rhs, tol = 0) {
  const out = [], n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], da = a[0] * ux + a[1] * uy - rhs, db = b[0] * ux + b[1] * uy - rhs;
    if (da <= tol) out.push(a);
    if ((da < -tol && db > tol) || (da > tol && db < -tol)) { const t = da / (da - db); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
  }
  return out;
}
/** A polygon with every side cut into k equal pieces (in the Klein disc a side's points are the geodesic's). */
function pieces(poly, k) {
  const out = [], n = poly.length;
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; for (let s = 0; s < k; s++) out.push([a[0] + (s / k) * (b[0] - a[0]), a[1] + (s / k) * (b[1] - a[1])]); }
  return out;
}
/** A polygon without the corners that fall on the one before (a line through a corner leaves two). */
function tidy(poly, eps) {
  const out = [];
  for (const v of poly) { const p = out[out.length - 1]; if (!p || Math.hypot(v[0] - p[0], v[1] - p[1]) > eps) out.push(v); }
  while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= eps) out.pop();
  return out;
}
/** Nearest first; of equally far ones, by direction (so that a cone point met twice stands next to itself). */
const byDistance = (a, b) => (Math.abs(a.d - b.d) > 1e-10 ? a.d - b.d : Math.atan2(a.uy, a.ux) - Math.atan2(b.uy, b.ux));
const reachOf = (poly) => { let m = 0; for (const v of poly) m = Math.max(m, Math.hypot(v[0], v[1])); return m; };
function seed(big) {
  const poly = [];
  for (let a = 0; a < SEED_SIDES; a++) { const t = (TAU * a) / SEED_SIDES; poly.push([big * Math.cos(t), big * Math.sin(t)]); }
  return poly;
}

/**
 * The cell and the collar round the origin of a chart whose straight lines are geodesics, from the other cone points
 * there, nearest first: [{ f, ux, uy, d }] (the unit direction to one, and its distance). chartOf maps a distance from
 * the origin to the chart's radius (tanh for the Klein disc, the identity for the plane). Returns the two polygons and
 * `need`: the chart radius out to which a cone point's half distance could still have cut either.
 */
function cellAndCollar(f, nbrs, chartOf, big, overlap) {
  const own = Math.min(OWN, overlap), least = Math.min(own, overlap, 1);
  let cell = seed(big), ring = seed(big), rc = big, rr = big, prev = null;
  for (const q of nbrs) {
    if (chartOf((least * q.d) / 2) >= Math.max(rc, rr)) break;          // (nearest first: no later one cuts either)
    // (the same cone point again, met through another tile)
    if (prev && Math.abs(q.d - prev.d) < 1e-9 && Math.abs(q.ux - prev.ux) + Math.abs(q.uy - prev.uy) < 1e-9) continue;
    prev = q;
    const tol = 1e-11 * Math.min(big, Math.max(rc, rr));
    cell = clip(cell, q.ux, q.uy, chartOf(q.d / 2), tol);
    ring = clip(ring, q.ux, q.uy, chartOf(((q.f === f ? own : overlap) * q.d) / 2), tol);
    if (cell.length < 3 || ring.length < 3) break;
    rc = reachOf(cell); rr = reachOf(ring);
  }
  const eps = 1e-7 * Math.max(rc, rr);
  return { cell: tidy(cell, eps), ring: tidy(ring, eps), need: Math.max(rc, rr), least };
}

/**
 * A convex polygon round the origin as N points evenly spaced along it, from the point where the ray in the direction
 * phi0 leaves it, rounded off by a few passes of averaging; then made the same under the turn by TAU / order exactly
 * (the polygon is, up to rounding; N is a multiple of the order).
 */
function ringOf(poly, order, phi0) {
  const n = poly.length, m = Math.max(4, Math.round(RING_POINTS / order)), N = order * m;
  if (n < 3) return { pts: [], m, fine: [] };
  // the start: where the ray leaves the polygon
  const dx = Math.cos(phi0), dy = Math.sin(phi0);
  let at = 0, start = poly[0], best = Infinity;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-14) continue;
    const t = (a[0] * ey - a[1] * ex) / den, u = (a[0] * dy - a[1] * dx) / den;
    if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) { best = t; at = i; start = [t * dx, t * dy]; }
  }
  const path = [start];
  for (let k = 1; k <= n; k++) path.push(poly[(at + k) % n]);
  path.push(start);
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const total = cum[cum.length - 1];
  if (!(total > 1e-12)) return { pts: [], m, fine: [] };
  let pts = [], seg = 1;
  for (let k = 0; k < N; k++) {
    const want = (k / N) * total;
    while (seg < path.length - 1 && cum[seg] < want) seg++;
    const span = Math.max(1e-15, cum[seg] - cum[seg - 1]), t = Math.min(1, Math.max(0, (want - cum[seg - 1]) / span)), a = path[seg - 1], b = path[seg];
    pts.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
  }
  for (let p = 0; p < SMOOTH_PASSES; p++) pts = pts.map((c, i) => { const a = pts[(i + N - 1) % N], b = pts[(i + 1) % N]; return [0.25 * a[0] + 0.5 * c[0] + 0.25 * b[0], 0.25 * a[1] + 0.5 * c[1] + 0.25 * b[1]]; });
  for (let j = 1; j < order; j++) {
    const c = Math.cos((TAU * j) / order), s = Math.sin((TAU * j) / order);
    for (let k = 0; k < m; k++) pts[j * m + k] = [c * pts[k][0] - s * pts[k][1], s * pts[k][0] + c * pts[k][1]];
  }
  return { pts, m, fine: finer(pts, FINE) };
}
/** A closed ring with k points for each one: the smooth curve through its points (Catmull and Rom's), point i at k i. */
function finer(pts, k) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n];
    for (let s = 0; s < k; s++) {
      const t = s / k, t2 = t * t, t3 = t2 * t;
      const wa = -0.5 * t3 + t2 - 0.5 * t, wb = 1.5 * t3 - 2.5 * t2 + 1, wc = -1.5 * t3 + 2 * t2 + 0.5 * t, wd = 0.5 * t3 - 0.5 * t2;
      out.push([wa * a[0] + wb * b[0] + wc * c[0] + wd * d[0], wa * a[1] + wb * b[1] + wc * c[1] + wd * d[1]]);
    }
  }
  return out;
}

// ---- the hyperbolic plane -------------------------------------------------------------------------------------------

function chainmailH(state, overlap) {
  const c = fourConeCentered(state.orders, state.L, state.tw, { commas: NO_COMMAS }), home = c.home.map(onH);
  const disc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
  const walk = (focus, radius, max, ms) => tilesPSU(c.D, c.A, { focus: disc(focus), radius, max, ms });
  const cones = new Array(4);
  for (let slot = 0; slot < 4; slot++) {
    const f = state.perm[slot], order = state.orders[slot], centre = home[slot], F = slideTo0(centre), Fi = slideFrom0(centre);
    let got = null, exact = false;
    for (const r of WALKS) {
      const nbrs = [];
      for (const t of walk(centre, r, 6000, 200)) {
        const FM = mul3(F, t.M);
        for (let s = 0; s < 4; s++) {
          const q = app(FM, home[s]), rho = Math.hypot(q[0], q[1]);
          if (rho < 1e-6) continue;                                        // the cone point itself
          nbrs.push({ f: state.perm[s], ux: q[0] / rho, uy: q[1] / rho, d: Math.asinh(rho) });
        }
      }
      nbrs.sort(byDistance);
      got = cellAndCollar(f, nbrs, Math.tanh, SEED_H, overlap);
      got.first = nbrs.length ? Math.atan2(nbrs[0].uy, nbrs[0].ux) : 0;
      // a cone point cuts only if its (shortened) half distance is under the reach: all those lie within `far`
      const far = (2 * Math.atanh(Math.min(0.999999, got.need))) / got.least;
      exact = got.need < SEED_H - 1e-9 && far + 0.3 <= r;
      if (exact) break;
    }
    const toFrame = ([u, v]) => { const s = 1 / Math.sqrt(Math.max(1e-12, 1 - u * u - v * v)); return onH(app(Fi, [u * s, v * s, s])); };
    const ring = ringOf(got.ring, order, got.first);
    cones[f] = {
      f, slot, order, centre, m: ring.m, exact,
      ring: ring.pts.map(toFrame), fine: ring.fine.map(toFrame), cell: got.cell.length >= 3 ? pieces(got.cell, CELL_PIECES).map(toFrame) : [],
      reach: Math.atanh(Math.min(0.999999, reachOf(ring.pts))),
    };
  }

  // the copies near a place: the tiles round it, each cone point of each tile once
  // (asked again from a place nearby, the list made last will do: it is made with room to spare, little the first time,
  // when a slider is moving and the next state is another, more once the view itself slides)
  let last = null, asked = 0;
  function copies(focus, radius) {
    const fo = onH(focus);
    if (last && Math.acosh(Math.max(1, last.focus[2] * fo[2] - last.focus[0] * fo[0] - last.focus[1] * fo[1])) + radius <= last.radius + 1e-9) return last.list;
    const R = radius + (asked++ ? 0.7 : 0.15), F = slideTo0(fo), list = [], seen = new Map(), K = 2048, zMax = Math.cosh(R);
    for (const t of walk(fo, R, 9000, 400)) {
      const FM = mul3(F, t.M);
      for (let s = 0; s < 4; s++) {
        const q = app(FM, home[s]), z = Math.sqrt(1 + q[0] * q[0] + q[1] * q[1]);
        if (z > zMax) continue;                                            // (a tile reaches farther than its nearest point)
        const k = 1 / (1 + z), x = q[0] * k, y = q[1] * k;
        const gx = Math.round(x * K), gy = Math.round(y * K), tol = 0.2 / K;
        let dup = false;
        for (let a = -1; a <= 1 && !dup; a++) for (let b = -1; b <= 1 && !dup; b++) {
          const cell = seen.get(s * 1e8 + (gx + a + 5000) * 10000 + (gy + b + 5000));
          if (cell) for (const w of cell) if (Math.abs(w[0] - x) < tol && Math.abs(w[1] - y) < tol) { dup = true; break; }
        }
        if (dup) continue;
        const key = s * 1e8 + (gx + 5000) * 10000 + (gy + 5000), cell = seen.get(key);
        if (cell) cell.push([x, y]); else seen.set(key, [[x, y]]);
        list.push({ f: state.perm[s], M: t.M });
      }
    }
    last = { focus: fo, radius: R, list };
    return list;
  }
  return { kind: 'H', cones, copies };
}

// ---- 2222: the plane ---------------------------------------------------------------------------------------------------

function chainmailE(state, overlap) {
  const K = layout(state), home = [K.X(0), K.X(1), K.Y(0), K.Y(1)];
  // the cone points are the lattice A + i a + j b; (i, j) even-even is A's name, odd-even B's, even-odd C's, odd-odd D's
  const A = home[0], a = [home[1][0] - A[0], home[1][1] - A[1]], b = [home[2][0] - A[0], home[2][1] - A[1]];
  const area = Math.abs(a[0] * b[1] - a[1] * b[0]), la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]);
  const slotOf = (i, j) => (j & 1 ? 2 : 0) + (i & 1 ? 1 : 0), at = [[0, 0], [1, 0], [0, 1], [1, 1]];
  const rows = Math.min(area / la, area / lb);                  // lattice lines are at least this far apart
  const cones = new Array(4);
  for (let slot = 0; slot < 4; slot++) {
    const f = state.perm[slot], centre = home[slot], [i0, j0] = at[slot];
    let got = null, exact = false;
    for (let span = 4; span <= 64; span *= 2) {
      const nbrs = [];
      for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) {
        if (!i && !j) continue;
        const x = i * a[0] + j * b[0], y = i * a[1] + j * b[1], d = Math.hypot(x, y);
        nbrs.push({ f: state.perm[slotOf(i0 + i, j0 + j)], ux: x / d, uy: y / d, d });
      }
      nbrs.sort(byDistance);
      got = cellAndCollar(f, nbrs, (x) => x, 40 * Math.max(la, lb), overlap);
      got.first = Math.atan2(nbrs[0].uy, nbrs[0].ux);
      exact = (2 * got.need) / got.least <= (span + 1) * rows;      // (every lattice point left out lies farther than that)
      if (exact) break;
    }
    const toFrame = ([u, v]) => [centre[0] + u, centre[1] + v, 1];
    const ring = ringOf(got.ring, 2, got.first);
    cones[f] = { f, slot, order: 2, centre: centre.slice(), m: ring.m, exact, ring: ring.pts.map(toFrame), fine: ring.fine.map(toFrame), cell: got.cell.map(toFrame), reach: reachOf(ring.pts) };
  }
  function copies(focus, radius) {
    const list = [], det = a[0] * b[1] - a[1] * b[0];
    const u0 = ((focus[0] - A[0]) * b[1] - (focus[1] - A[1]) * b[0]) / det, v0 = (a[0] * (focus[1] - A[1]) - a[1] * (focus[0] - A[0])) / det;
    const du = (radius * lb) / area + 1, dv = (radius * la) / area + 1;
    for (let i = Math.ceil(u0 - du); i <= Math.floor(u0 + du); i++) for (let j = Math.ceil(v0 - dv); j <= Math.floor(v0 + dv); j++) {
      const x = A[0] + i * a[0] + j * b[0], y = A[1] + i * a[1] + j * b[1];
      if (Math.hypot(x - focus[0], y - focus[1]) > radius) continue;
      const s = slotOf(i, j);
      list.push({ f: state.perm[s], M: [1, 0, x - home[s][0], 0, 1, y - home[s][1], 0, 0, 1] });
    }
    return list;
  }
  return { kind: 'E', cones, copies };
}

/**
 * The chainmail of a state: see the head of the file. Asked again for the SAME state object (the Pattern pane and the
 * solid both ask, every frame of a slider), the one made is handed back.
 */
const made = new WeakMap();
export function chainmailOf(state, { overlap = OVERLAP } = {}) {
  if (!state || !state.orders || state.orders.length !== 4) throw new Error('chainmail: a state of four cone points is wanted');
  const keep = overlap === OVERLAP, hit = keep ? made.get(state) : null;
  if (hit) return hit;
  const C = state.orders.every((n) => n === 2) ? chainmailE(state, overlap) : chainmailH(state, overlap);
  if (keep) made.set(state, C);
  return C;
}
