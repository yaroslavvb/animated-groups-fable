// lib/geometry.mjs — the geometry of a family of lines in the hyperbolic plane, as the study's rules and drawings need
// it: crossings, the points where several lines meet, triangles of three lines and their clearance, the checkerboard
// (alternating) interlacing, and the motions of the group with how each acts on an interlacing.
//
// Conventions (those of the Fenchel–Nielsen page, standalone/fenchel-nielsen/src/hyp.js): the hyperboloid
// x0^2 + x1^2 - x2^2 = -1, x2 > 0, with <u, v> = u0 v0 + u1 v1 - u2 v2; a line is its unit spacelike normal n
// (<n, n> = 1), side(n, x) = <n, x>, and asinh |<n, x>| is the distance of the point x from the line. A point p is
// drawn in the disc at (p0, p1) / (1 + p2); the picture's middle is (0, 0, 1). An orientation of the tangent plane at
// p: (u, v) is positive when det[u, v, p] > 0, which is counterclockwise as the disc is drawn (y up).
//
// No import from the page's modules here but its hyp.js: this file is plain geometry. The scene (lib/engine.mjs)
// brings the tiles and their kinds that motionsOf needs.

import { mdot, mcross, mul, inv, apply, det, unitPt, unitLn, dist, halfTurn, reflect, turnAbout, frameAt, matDiff, I3 } from '../../fenchel-nielsen/src/hyp.js';

export { mdot, mcross, mul, inv, apply, det, unitPt, unitLn, dist, halfTurn, reflect, turnAbout };

export const MID = [0, 0, 1];
const TAU = 2 * Math.PI;
/** <n, x>: positive on the side the normal points to. */
export const side = (n, x) => n[0] * x[0] + n[1] * x[1] - n[2] * x[2];
/** det[a, b, c] (Euclidean). For tangent vectors a, b at p, det[a, b, p] > 0 iff (a, b) is positively oriented. */
export const det3 = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
/** The point of the line n nearest the middle. */
export const footOf = (n) => unitPt([n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]]);
/**
 * The direction of the line n at its point p, oriented so that the side where s <n, x> > 0 lies on its left (s = +1
 * or -1): a tangent vector t at p (<t, p> = 0, <t, n> = 0) with det[t, s n, p] > 0. (At p the vector n points into
 * the side <n, .> > 0.)
 */
export function tangentAt(n, s, p) {
  const t = [n[1] * p[2] - n[2] * p[1], n[2] * p[0] - n[0] * p[2], -(n[0] * p[1] - n[1] * p[0])];
  const k = det3(t, [s * n[0], s * n[1], s * n[2]], p) > 0 ? 1 : -1;
  return [k * t[0], k * t[1], k * t[2]];
}
/** Where a point is drawn in the unit disc. */
export const toDisc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
/** A point at distance d from the middle in the direction a (radians). */
export const pointAt = (d, a) => [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)];

/** Where two lines meet: a point of the hyperboloid, or null if they do not cross (ultraparallel or asymptotic). */
export function meet(a, b) {
  const c = mdot(a, b);
  if (!(Math.abs(c) < 1 - 1e-12)) return null;
  const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1];
  if (!(s > 0)) return null;
  const k = (q[2] < 0 ? -1 : 1) / Math.sqrt(s);
  return [q[0] * k, q[1] * k, q[2] * k];
}

/** Two lines are one if their normals agree, either way round, to tol times the normal's size (lab.mjs). */
export const sameLine = (a, b, tol = 1e-7) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0 ? -1 : 1, w = tol * (1 + Math.abs(a[0]) + Math.abs(a[1])); return Math.abs(a[0] - s * b[0]) < w && Math.abs(a[1] - s * b[1]) < w && Math.abs(a[2] - s * b[2]) < w; };

/** Points of the plane, found again within a distance tol (1e-3 at most). From RES/math/sidedness-hyperbolic/lab.mjs. */
export class PointIndex {
  constructor(cell = 2e-3) { this.map = new Map(); this.cell = cell; this.pts = []; }
  _xy(p) { const k = 1 / (1 + p[2]); return [p[0] * k, p[1] * k]; }
  add(p, id) {
    const [x, y] = this._xy(p), ix = Math.floor(x / this.cell), iy = Math.floor(y / this.cell), key = (ix + 4096) * 16384 + (iy + 4096);
    const at = this.pts.length;
    this.pts.push({ p, id });
    const c = this.map.get(key);
    if (c) c.push(at); else this.map.set(key, [at]);
  }
  /** Every stored point within tol of p: [{ p, id, d }], nearest first. */
  near(p, tol = 1e-6) {
    const [x, y] = this._xy(p), ix = Math.floor(x / this.cell), iy = Math.floor(y / this.cell), out = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const c = this.map.get((ix + a + 4096) * 16384 + (iy + b + 4096));
      if (!c) continue;
      for (const at of c) { const q = this.pts[at], d = dist(p, q.p); if (d <= tol) out.push({ p: q.p, id: q.id, d }); }
    }
    return out.sort((u, v) => u.d - v.d);
  }
}
const canon = (n) => { const s = n[2] < 0 ? -1 : 1; return [s * n[0], s * n[1], s * n[2]]; };
/** Lines, found again by their normals (either way round). From lab.mjs. */
export class LineIndex {
  constructor(tol = 1e-7) { this.map = new Map(); this.tol = tol; this.list = []; }
  _cells(n, spread) {
    const out = [];
    for (const sg of Math.abs(n[2]) < 1e-5 ? [1, -1] : [1]) {
      const c = canon(n).map((v) => v * sg), w = 1 + Math.abs(c[0]) + Math.abs(c[1]), Q = 512, fx = (c[0] / w) * Q, fy = (c[1] / w) * Q, ix = Math.floor(fx), iy = Math.floor(fy);
      if (!spread) { out.push((ix + 1024) * 4096 + (iy + 1024)); continue; }
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) out.push((ix + a + 1024) * 4096 + (iy + b + 1024));
    }
    return out;
  }
  add(n, id) { const at = this.list.length; this.list.push({ n, id }); for (const key of this._cells(n, false)) { const c = this.map.get(key); if (c) c.push(at); else this.map.set(key, [at]); } }
  /** The id of the stored line that n is, or -1. */
  find(n) {
    for (const key of this._cells(n, true)) { const c = this.map.get(key); if (!c) continue; for (const at of c) if (sameLine(this.list[at].n, n, this.tol)) return this.list[at].id; }
    return -1;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// crossings and the points where several lines meet

/**
 * Every crossing of two of the lines within Rx of the middle (all, if Rx is left out):
 *   [{ i, j, p, cos, angle }]   i < j indices into `lines` ({ n }), p on the hyperboloid, cos = |<n_i, n_j>| (the
 *                               cosine of the angle between the lines), angle in [0, pi/2].
 * Lines that meet a third at the same point are still listed pair by pair (verticesOf groups them).
 */
export function crossingsOf(lines, Rx = Infinity) {
  const out = [], zmax = Math.cosh(Rx), shx = Math.sinh(Rx), near = [];
  lines.forEach((l, i) => { if (!(Math.abs(l.n[2]) > shx)) near.push(i); });
  for (let a = 0; a < near.length; a++) {
    const i = near[a], u = lines[i].n;
    for (let b = a + 1; b < near.length; b++) {
      const j = near[b], v = lines[j].n, c = u[0] * v[0] + u[1] * v[1] - u[2] * v[2];
      if (!(Math.abs(c) < 1 - 1e-12)) continue;
      const q = mcross(u, v), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1];
      if (!(s > 0)) continue;
      const k = (q[2] < 0 ? -1 : 1) / Math.sqrt(s), p = [q[0] * k, q[1] * k, q[2] * k];
      if (p[2] <= zmax) out.push({ i, j, p, cos: Math.abs(c), angle: Math.acos(Math.min(1, Math.abs(c))) });
    }
  }
  return out;
}

/**
 * The vertices of the arrangement: crossings within tol of one another are one vertex (lab.mjs verticesOf).
 *   -> { V: [{ p, xs: [crossing index], lines: [line index] }], of: Int32Array (crossing -> vertex), most (the most
 *        lines through one vertex), multi (vertices with three lines or more), gap (the least distance between two
 *        different vertices nearer than 1e-3: Infinity if none) }
 */
export function verticesOf(X, tol = 1e-6) {
  const V = [], idx = new PointIndex(), of = new Int32Array(X.length);
  let gap = Infinity;
  X.forEach((x, q) => {
    const hits = idx.near(x.p, 1e-3);
    if (hits.length && hits[0].d <= tol) {
      const v = V[hits[0].id];
      v.xs.push(q); of[q] = hits[0].id;
      if (!v.lines.includes(x.i)) v.lines.push(x.i);
      if (!v.lines.includes(x.j)) v.lines.push(x.j);
      for (const h of hits) if (h.d > tol && h.d < gap) gap = h.d;
      return;
    }
    for (const h of hits) if (h.d < gap) gap = h.d;
    of[q] = V.length; idx.add(x.p, V.length); V.push({ p: x.p, xs: [q], lines: [x.i, x.j] });
  });
  let most = X.length ? 2 : 0;
  for (const v of V) if (v.lines.length > most) most = v.lines.length;
  return { V, of, idx, most, multi: V.filter((v) => v.lines.length > 2), gap };
}

// ---------------------------------------------------------------------------------------------------------------
// clearance of three bands

const fOf = (n, w, q) => Math.asinh(Math.abs(side(n, q))) / w;
/** F(q) = max_i d(q, l_i) / w_i. */
const Fof = (ns, ws, q) => Math.max(fOf(ns[0], ws[0], q), fOf(ns[1], ws[1], q), fOf(ns[2], ws[2], q));

/**
 * The clearance of three bands, EXACT: rho = min over points q of max_i d(q, l_i) / w_i (l_i the lines, w_i the
 * half-widths of their bands). rho <= 1 iff the three bands (each the points within w_i of its line) have a point in
 * common; rho = 0 iff the three lines pass through one point. F(q) = max_i d(q, l_i) / w_i is convex along
 * geodesics, so its least value is where 0 lies in the convex hull of the gradients of the terms that are largest
 * there, which leaves three kinds of place (KKT):
 *   (a) all three terms equal: <n_i, q> = s_i sinh(rho w_i) for signs s_i, q on the hyperboloid. For each choice of
 *       signs q(rho) = M^-1 b(rho) (M's rows: n_i with the last entry negated) is linear in b, and <q, q> = -1 is a
 *       smooth equation in rho alone: its roots are found by a scan of (0, rhoUp] and bisection to machine
 *       precision;
 *   (b) two terms equal and the third smaller, which needs two lines that do not cross: on their common
 *       perpendicular, where d_a / w_a = d_b / w_b = gap / (w_a + w_b);
 *   (c) rho = 0: a crossing of two lines that the third passes through.
 * Every candidate's F is an upper bound and the true least value is one of them, so rho is their least F. As a
 * guard, a compass search on the plane round the best candidate must find nothing lower (to 1e-9 of rho): if it
 * does, the lower value is taken and `guarded` says so (this happens only for three lines that are nearly
 * concurrent in the projective plane, where M is nearly singular).
 *   ns  three unit normals; ws  three half-widths (> 0)
 *   -> { rho, q (the point where it is reached), kind: 'equal' | 'pair' | 'concurrent' | 'crossing', guarded }
 */
export function clearance(ns, ws) {
  let best = { rho: Infinity, q: null, kind: null };
  const take = (q, kind) => { const v = Fof(ns, ws, q); if (v < best.rho) best = { rho: v, q, kind }; };
  // (c) and an upper bound from every crossing
  const P = [];
  for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) { const p = meet(ns[a], ns[b]); if (p) { P.push(p); take(p, 'crossing'); } }
  // (b) two lines that do not cross: the weighted point of their common perpendicular
  for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
    const c = Math.abs(mdot(ns[a], ns[b]));
    if (!(c > 1 + 1e-12)) continue;
    const gap = Math.acosh(c), perp = unitLn(mcross(ns[a], ns[b])), fa = meet(perp, ns[a]), fb = meet(perp, ns[b]);
    if (!fa || !fb) continue;
    const da = (gap * ws[a]) / (ws[a] + ws[b]), sg = Math.sinh(gap);
    const q = unitPt([0, 1, 2].map((t) => (Math.sinh(gap - da) * fa[t] + Math.sinh(da) * fb[t]) / sg));
    take(q, 'pair');
  }
  // (a) all three equal
  const M = ns.map((n) => [n[0], n[1], -n[2]]), D = det3(M[0], M[1], M[2]);
  const scale = Math.max(...ns.map((n) => Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2])));
  if (Math.abs(D) > 1e-12 * scale * scale * scale) {
    // the inverse of M (rows M[i]): columns are cross products
    const cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const c0 = cr(M[1], M[2]), c1 = cr(M[2], M[0]), c2 = cr(M[0], M[1]);
    const qOf = (b) => [0, 1, 2].map((t) => (c0[t] * b[0] + c1[t] * b[1] + c2[t] * b[2]) / D);
    const up = Number.isFinite(best.rho) ? best.rho : 60 / Math.min(...ws);
    for (const s of [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1]]) {
      const h = (r) => { const q = qOf([0, 1, 2].map((i) => s[i] * Math.sinh(r * ws[i]))); return q[0] * q[0] + q[1] * q[1] - q[2] * q[2] + 1; };
      const N = 256;
      let r0 = 0, h0 = 1;
      for (let k = 1; k <= N; k++) {
        const r1 = (up * k) / N, h1 = h(r1);
        if ((h0 > 0) !== (h1 > 0)) {
          let lo = r0, hi = r1, hlo = h0;
          for (let it = 0; it < 200 && hi - lo > 1e-15 * (1 + hi); it++) { const mid = (lo + hi) / 2, hm = h(mid); if ((hm > 0) === (hlo > 0)) { lo = mid; hlo = hm; } else hi = mid; }
          const r = (lo + hi) / 2, q = qOf([0, 1, 2].map((i) => s[i] * Math.sinh(r * ws[i])));
          if (q[0] * q[0] + q[1] * q[1] - q[2] * q[2] < 0) take(unitPt(q[2] < 0 ? q.map((v) => -v) : q), 'equal');
        }
        r0 = r1; h0 = h1;
      }
    }
  }
  if (best.kind === 'crossing' && best.rho < 1e-9) best.kind = 'concurrent';
  // the guard: a compass search round the best candidate
  best.guarded = false;
  if (best.q && best.rho > 1e-12) {
    let q = best.q, v = best.rho, step = 0.05;
    const dirs = Array.from({ length: 12 }, (_, k) => (k * TAU) / 12);
    while (step > 1e-13) {
      let moved = false;
      const F = frameAt(q, Math.abs(q[0]) + Math.abs(q[1]) < 1e-14 ? [1, 0, 0] : unitLn([q[2] * q[0], q[2] * q[1], q[0] * q[0] + q[1] * q[1]]));
      for (const a of dirs) {
        const p = unitPt(apply(F, pointAt(step, a))), fp = Fof(ns, ws, p);
        if (fp < v - 1e-15 * (1 + v)) { v = fp; q = p; moved = true; break; }
      }
      if (!moved) step /= 2;
    }
    if (v < best.rho * (1 - 1e-9) - 1e-15) best = { rho: v, q, kind: best.kind, guarded: true };
  }
  return best;
}

/**
 * The first-order clearance of a triangle of three crossing lines, as RES/scout/rps-census.mjs computes it:
 * rho = 2 A / (w_a s_a + w_b s_b + w_c s_c), with s_x the side of the triangle on line x (hyperbolic lengths) and A
 * the area by Heron's formula from those lengths (a Euclidean approximation). For a small triangle with equal widths
 * it is inradius / half-width. Null if two of the lines do not cross.
 */
export function clearanceFirstOrder(ns, ws) {
  const pab = meet(ns[0], ns[1]), pac = meet(ns[0], ns[2]), pbc = meet(ns[1], ns[2]);
  if (!pab || !pac || !pbc) return null;
  const sa = dist(pab, pac), sb = dist(pab, pbc), sc = dist(pac, pbc), sp = (sa + sb + sc) / 2;
  const A = Math.sqrt(Math.max(0, sp * (sp - sa) * (sp - sb) * (sp - sc)));
  return { rho: (2 * A) / (ws[0] * sa + ws[1] * sb + ws[2] * sc), sides: [sa, sb, sc], heron: A, area: triangleArea(pab, pac, pbc) };
}
/** The hyperbolic area of the triangle with corners a, b, c (hyp.js triArea, without its sign). */
export function triangleArea(a, b, c) {
  const d = det3(a, b, c);
  return Math.abs(2 * Math.atan2(d, 1 - mdot(a, b) - mdot(b, c) - mdot(c, a)));
}

/**
 * The triples of lines that pairwise cross and whose bands come within rhoMax of a common point:
 *   [{ a, b, c (line indices, a < b < c), xs: [crossing of a b, of a c, of b c] (indices into X), rho (exact),
 *      q, first (the first-order formula, or null) }]
 * widths: (line index) -> half-width (default lines[i].half). X: crossingsOf(lines, ...) (only its crossings are
 * used: a triple is found from the crossing of its first two lines, so give X out to where triples matter).
 * only: (a, b, c, xs) -> false to skip a triple before its clearance is worked out (e.g. keep the inconsistent ones).
 * Pruning is exact: if rho <= rhoMax the third line passes within rhoMax w_c + reach of the crossing of the first two,
 * reach being the farthest corner of the region within rhoMax w of both.
 */
export function triplesOf(lines, X, { widths = (i) => lines[i].half, rhoMax = 2, only = null } = {}) {
  const key = (i, j) => (i < j ? i * lines.length + j : j * lines.length + i), at = new Map();
  X.forEach((x, q) => at.set(key(x.i, x.j), q));
  const w = lines.map((l, i) => widths(i)), out = [];
  for (const x of X) {
    const a = x.i, b = x.j, A = Math.sinh(rhoMax * w[a]), B = Math.sinh(rhoMax * w[b]), g = x.cos, D = 1 - g * g;
    if (!(D > 0)) continue;
    const reach = Math.acosh(Math.sqrt(1 + (A * A + B * B + 2 * g * A * B) / D));
    for (let c = b + 1; c < lines.length; c++) {
      if (Math.abs(side(lines[c].n, x.p)) > Math.sinh(rhoMax * w[c] + reach)) continue;
      const qac = at.get(key(a, c)), qbc = at.get(key(b, c));
      if (qac === undefined || qbc === undefined) continue;
      if (only && !only(a, b, c, [at.get(key(a, b)), qac, qbc])) continue;
      const ns = [lines[a].n, lines[b].n, lines[c].n], ws = [w[a], w[b], w[c]], cl = clearance(ns, ws);
      if (!(cl.rho <= rhoMax)) continue;
      const fo = clearanceFirstOrder(ns, ws);
      out.push({ a, b, c, xs: [at.get(key(a, b)), qac, qbc], rho: cl.rho, q: cl.q, kind: cl.kind, first: fo ? fo.rho : null });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// the checkerboard interlacing

/** A point a little off the middle that lies on none of the lines (and not within 1e-6 of one). */
export function basePoint(lines) {
  for (const [d, a] of [[0.0137, 0.7], [0.0211, 2.9], [0.0173, 4.6], [0.0291, 1.9], [0.0071, 5.3], [0.0333, 3.7], [0.041, 0.2], [0.057, 2.2]]) {
    const b = pointAt(d, a);
    if (lines.every((l) => Math.abs(side(l.n, b)) > 1e-6)) return b;
  }
  throw new Error('no base point');
}

/**
 * The alternating interlacing by the checkerboard rule (recipe/weavelab.mjs alternate, lab.mjs interlace). The faces
 * of the arrangement are 2-coloured by whether an even or an odd number of lines part them from the base point; at a
 * crossing the line on top is the one that turns counterclockwise onto the other through the faces of colour 0.
 * sign -1 gives the other one of the two alternating interlacings.
 *   -> { top: Int32Array (line on top at each crossing; -1 where a third line passes through it: no rule there),
 *        N: Int8Array (the parity of the crossing, -1 where undefined), base, undefinedAt (how many) }
 * Only the lines given count: pass a sub-family to alternate it among itself.
 */
export function alternate(lines, X, { base = null, sign = 1 } = {}) {
  const o = base || basePoint(lines), so = lines.map((l) => side(l.n, o) > 0);
  const top = new Int32Array(X.length), N = new Int8Array(X.length);
  let undef = 0;
  X.forEach((x, q) => {
    const r = alternateAt(lines, so, x, sign);
    top[q] = r.top; N[q] = r.N;
    if (r.top < 0) undef++;
  });
  return { top, N, base: o, undefinedAt: undef };
}
/** The checkerboard rule at one crossing x ({ i, j, p }), the base point's sides so[] given. -> { top, N } (top -1 at a point where a third line passes). */
export function alternateAt(lines, so, x, sign = 1) {
  const a = lines[x.i].n, b = lines[x.j].n, p = x.p, tiny = 1e-7 * p[2];
  let N = 0;
  for (let k = 0; k < lines.length; k++) {
    if (k === x.i || k === x.j) continue;
    const s = side(lines[k].n, p);
    if (Math.abs(s) < tiny) return { top: -1, N: -1 };
    if ((s > 0) !== so[k]) N ^= 1;
  }
  const ta = mcross(a, p), tb = mcross(b, p);
  // the rays from the crossing that bound the sector on the base point's side of both lines
  const sa = Math.sign(mdot(b, ta)) * (so[x.j] ? 1 : -1), sb = Math.sign(mdot(a, tb)) * (so[x.i] ? 1 : -1);
  const ra = [ta[0] * sa, ta[1] * sa, ta[2] * sa], rb = [tb[0] * sb, tb[1] * sb, tb[2] * sb];
  const o3 = det3(ra, rb, p);
  return { top: ((o3 > 0) !== (N === 1)) === (sign > 0) ? x.i : x.j, N };
}

/**
 * Along each line its crossings in order: how many neighbours along a line are both over or both under (0 for an
 * alternating interlacing), out of how many pairs of neighbours; `same`: neighbours at one point (a vertex of three
 * lines or more), not counted. top: the line on top at each crossing (-1: fused or undefined, not counted).
 * Every crossing of the lines within some radius must be listed (the part of a line within a disc is one stretch).
 */
export function alternationDefects(lines, X, top) {
  const by = lines.map(() => []);
  X.forEach((x, q) => { by[x.i].push(q); by[x.j].push(q); });
  let bad = 0, pairs = 0, same = 0;
  by.forEach((list, i) => {
    if (list.length < 2) return;
    const n = lines[i].n, f = footOf(n), T = mcross(n, f);
    const s = new Map(list.map((q) => [q, Math.atanh(mdot(T, X[q].p) / -mdot(f, X[q].p))]));
    list.sort((u, v) => s.get(u) - s.get(v));
    for (let k = 1; k < list.length; k++) {
      const u = list[k - 1], v = list[k];
      if (s.get(v) - s.get(u) < 1e-6) { same++; continue; }
      if (top[u] < 0 || top[v] < 0) continue;
      pairs++;
      if ((top[u] === i) === (top[v] === i)) bad++;
    }
  });
  return { bad, pairs, same };
}

// ---------------------------------------------------------------------------------------------------------------
// motions of the group

/**
 * What a motion of the plane is (lab.mjs classify): { type: 'identity' | 'rotation' | 'parabolic' | 'translation' |
 * 'reflection' | 'glide', det, and: a rotation's centre c, angle and order; a translation's or glide's length len
 * and axis n; a reflection's axis n; d: how far it moves the middle }.
 */
export function classify(g) {
  const dt = det(g) < 0 ? -1 : 1, tr = g[0] + g[4] + g[8], d = Math.acosh(Math.max(1, g[8]));
  if (dt > 0) {
    if (matDiff(g, I3) < 1e-8) return { type: 'identity', det: 1, d };
    if (tr < 3 - 1e-7) {
      const ang = Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))), co = Math.cos(ang), gi = inv(g);
      let best = null, norm = 0;
      for (const u of [[0, 0, 1], [1, 0, 1.5], [0, 1, 1.5]]) { const a = apply(g, u), b = apply(gi, u), v = [a[0] + b[0] - 2 * co * u[0], a[1] + b[1] - 2 * co * u[1], a[2] + b[2] - 2 * co * u[2]], q = v[2] * v[2] - v[0] * v[0] - v[1] * v[1]; if (q > norm) { norm = q; best = v; } }
      const c = unitPt(best), order = Math.round(TAU / ang);
      return { type: 'rotation', det: 1, c, ang, order: Math.abs(TAU / ang - order) < 1e-5 ? order : TAU / ang, d };
    }
    if (tr < 3 + 1e-7) return { type: 'parabolic', det: 1, d };
    const len = Math.acosh((tr - 1) / 2), k = 1 / (2 * Math.sinh(len));
    return { type: 'translation', det: 1, len, n: unitLn([-(g[5] + g[7]) * k, (g[2] + g[6]) * k, (g[3] - g[1]) * k]), d };
  }
  const ch = (tr + 1) / 2;
  if (ch < 1 + 1e-9) {
    let best = null, norm = 0;
    for (const u of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) { const a = apply(g, u), v = [a[0] - u[0], a[1] - u[1], a[2] - u[2]], q = v[0] * v[0] + v[1] * v[1] - v[2] * v[2]; if (q > norm) { norm = q; best = v; } }
    return { type: 'reflection', det: -1, n: unitLn(best), d };
  }
  const len = Math.acosh(ch), h = mul(g, g), k = 1 / (2 * Math.sinh(2 * len));
  return { type: 'glide', det: -1, len, n: unitLn([-(h[5] + h[7]) * k, (h[2] + h[6]) * k, (h[3] - h[1]) * k]), d };
}

/**
 * Motions of the group near the middle, from the scene's tiles (each { Mc, kind, y, par }: lib/engine.mjs gives them;
 * the group carries a tile onto every tile of its kind and onto no other). D: one tile of each kind, the nearest to
 * the middle; for every tile B of a kind whose centre lies within `far` of the middle, the motion that carries D's
 * tile of that kind onto B (lab.mjs bulkMotions); also the steps of the walk between D's tiles and their neighbours
 * (lab.mjs groupOf `gens`: they generate the group). Each motion once.
 *   -> [{ g, det, type, d, src: 'tile' | 'step' }], nearest first, `most` at most
 * These are the motions a test can trust: no motion is made up, each carries a tile to a tile of its kind.
 */
export function motionsOf(scene, { far = 1.6, most = 400, steps = true } = {}) {
  const tiles = scene.tiles, D = new Map();
  for (const t of tiles) { const cur = D.get(t.kind); if (!cur || t.Mc[8] < cur.Mc[8] - 1e-12) D.set(t.kind, t); }
  const out = [], seen = new Set();
  const add = (g, src) => {
    if (matDiff(g, I3) < 1e-8) return;
    const key = g.map((v) => Math.round(v * 1e5)).join(',');
    if (seen.has(key)) return;
    seen.add(key);
    const c = classify(g);
    out.push({ g, det: c.det, type: c.type, d: c.d, src });
  };
  if (steps && scene.steps) for (const s of scene.steps) add(s.g, 'step');
  const zf = Math.cosh(far);
  for (const B of tiles.filter((t) => t.Mc[8] <= zf).sort((a, b) => a.Mc[8] - b.Mc[8])) {
    const A = D.get(B.kind);
    if (!A || A === B) continue;
    add(mul(B.Mc, inv(A.Mc)), 'tile');
    if (out.length >= most) break;
  }
  return out.sort((a, b) => a.d - b.d).slice(0, most);
}

/**
 * Points sorted into orbits of the group: p and q are in one orbit when a motion of the group carries p to q (to
 * tol). The motions are motionsOf(scene, { far }); every motion that carries a point within `reach` of the middle to
 * another within reach is among them, reach = (far - d0) / 2 with d0 the distance from the middle of the nearest
 * tile's reference point (Mc applied to the middle), provided the scene lists every tile whose reference point is
 * within far (default: scene.tileR, which lib/engine.mjs sceneOf lists out to; else 4.6). sceneOf at the default R
 * gives a reach of about 2.2; a larger R a larger one (R 5.5: about 2.8).
 *   pts  [p, ...] points of the hyperboloid, each within reach (a point beyond it throws)
 *   -> { orbit: Int32Array (point -> orbit, numbered by first point), count, sizes, fixed: Int32Array (how many
 *        motions other than the identity keep each point: the order of its stabiliser less 1), reach, motions }
 * "n per fundamental domain": give every point of some kind within a disc that holds a fundamental domain; n orbits,
 * a point kept by k motions counting 1 / (k + 1).
 */
export function orbitsOf(scene, pts, { far = scene.tileR || 4.6, tol = 1e-6 } = {}) {
  let d0 = Infinity;
  for (const t of scene.tiles) d0 = Math.min(d0, Math.acosh(Math.max(1, t.Mc[8])));
  const reach = (far - d0) / 2, zr = Math.cosh(reach);
  pts.forEach((p, i) => { if (p[2] > zr * (1 + 1e-12)) throw new Error(`orbitsOf: point ${i} lies ${Math.acosh(p[2]).toFixed(3)} from the middle, beyond reach ${reach.toFixed(3)}`); });
  const M = motionsOf(scene, { far, most: Infinity, steps: false }), idx = new PointIndex();
  pts.forEach((p, i) => idx.add(p, i));
  const up = Int32Array.from(pts, (_, i) => i), fixed = new Int32Array(pts.length);
  const find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (const m of M) {
    for (let i = 0; i < pts.length; i++) {
      const q = apply(m.g, pts[i]);
      if (q[2] > zr * 1.01) continue;
      for (const h of idx.near(q, tol)) {
        if (h.id === i) { fixed[i]++; continue; }
        const a = find(i), b = find(h.id);
        if (a !== b) up[Math.max(a, b)] = Math.min(a, b);
      }
    }
  }
  const number = new Map(), orbit = new Int32Array(pts.length), sizes = [];
  pts.forEach((p, i) => { const r = find(i); if (!number.has(r)) { number.set(r, sizes.length); sizes.push(0); } orbit[i] = number.get(r); sizes[orbit[i]]++; });
  return { orbit, count: sizes.length, sizes, fixed, reach, motions: M.length };
}

/**
 * How the motion g acts on the scene's lines and on an interlacing of them (lab.mjs actionOf, made to read any
 * interlacing). Sound: a motion is read only where the list of lines is complete.
 *   lines   the scene's lines [{ n, k }], all of them within R of the middle (classes: for the length test, a list
 *           [{ len }] by k, or null to require the same class)
 *   X, top  the crossings and the line on top at each (-1: not read there)
 *   -> { eps (+1: every tested crossing's top goes to the top at its image; -1: to the line underneath; 0: none
 *        tested; NaN: they disagree), plus, minus, lost (crossings whose image is no listed crossing of the image
 *        lines), tested, det, kappa (+1 / -1: whether an even or an odd number of lines part x from g x, x chosen so
 *        that x and g x lie within R - delta; 0 if no such point), sym { kept, lost } (listed lines whose image
 *        comes within R - delta: kept if it is a listed line of the same class (or length), lost if not) }
 * Only read eps where the family is in general position (no three lines through a point).
 */
export function actionOf({ lines, R, classes = null }, X, top, g, { delta = 0.15, Rx = null } = {}) {
  const shIn = Math.sinh(R - delta), zx = Math.cosh(Rx === null ? R - delta : Rx);
  const lidx = new LineIndex();
  lines.forEach((l, i) => lidx.add(l.n, i));
  const sameKind = (i, j) => (classes ? Math.abs(classes[lines[j].k].len - classes[lines[i].k].len) < 1e-6 * (1 + classes[lines[i].k].len) : lines[i].k === lines[j].k);
  let kept = 0, lostL = 0;
  const img = new Int32Array(lines.length).fill(-2);
  for (let i = 0; i < lines.length; i++) {
    const n = apply(g, lines[i].n);
    if (Math.abs(n[2]) > shIn) continue;
    const j = lidx.find(n);
    img[i] = j;
    if (j >= 0 && sameKind(i, j)) kept++; else lostL++;
  }
  // kappa at a point near the one half way between the middle and where g brings the middle from
  const far = apply(inv(g), MID), mid = unitPt([far[0], far[1], far[2] + 1]);
  const T = frameAt(mid, Math.abs(mid[0]) + Math.abs(mid[1]) < 1e-12 ? [1, 0, 0] : unitLn([mid[2] * mid[0], mid[2] * mid[1], mid[0] * mid[0] + mid[1] * mid[1]]));
  let kappa = 0;
  for (const [dd, a] of [[0.0137, 0.7], [0.0211, 2.9], [0.0173, 4.6], [0.0291, 1.9], [0.0071, 5.3], [0.0333, 3.7]]) {
    const x = apply(T, pointAt(dd, a)), gx = apply(g, x);
    if (x[2] > Math.cosh(R - delta) || gx[2] > Math.cosh(R - delta)) continue;
    let par = 0, ok = true;
    for (const l of lines) {
      const s = side(l.n, x), t = side(l.n, gx);
      if (Math.abs(s) < 1e-7 * x[2] || Math.abs(t) < 1e-7 * gx[2]) { ok = false; break; }
      if ((s > 0) !== (t > 0)) par ^= 1;
    }
    if (ok) { kappa = par ? -1 : 1; break; }
  }
  // eps, crossing by crossing: the image of a crossing must be a listed crossing of the image lines
  const vidx = new PointIndex();
  X.forEach((x, q) => vidx.add(x.p, q));
  let plus = 0, minus = 0, lost = 0, tested = 0;
  X.forEach((x, q) => {
    if (top[q] < 0) return;
    const gp = apply(g, x.p);
    if (gp[2] > zx || x.p[2] > zx) return;
    const ti = img[x.i] !== -2 ? img[x.i] : lidx.find(apply(g, lines[x.i].n)), tj = img[x.j] !== -2 ? img[x.j] : lidx.find(apply(g, lines[x.j].n));
    const hit = vidx.near(gp, 1e-5).map((h) => h.id).find((r) => (X[r].i === ti && X[r].j === tj) || (X[r].i === tj && X[r].j === ti));
    tested++;
    if (hit === undefined || top[hit] < 0) { lost++; return; }
    const topImg = top[q] === x.i ? ti : tj;
    if (top[hit] === topImg) plus++; else minus++;
  });
  const eps = plus && minus ? NaN : plus ? 1 : minus ? -1 : 0;
  return { eps, plus, minus, lost, tested, det: det(g) < 0 ? -1 : 1, kappa, sym: { kept, lost: lostL } };
}

/**
 * The half turn about the point c, and whether it keeps the lines that pass within r of c but not through it
 * (half-turns.mjs): each must be carried to a listed line of its own class (match 'class') or of a class of the same
 * length (match 'length', with classes [{ len }] by k). Points: optional copies of cone points [{ p, order }] within r
 * of c, each to be carried to a listed copy of the same order. -> { keeps, tested, kept, cones: { tested, kept } }
 */
export function halfTurnKeeps(lines, c, { r = 1.5, match = 'class', classes = null, cones = null } = {}) {
  let tested = 0, kept = 0;
  const lidx = new LineIndex();
  lines.forEach((l, i) => lidx.add(l.n, i));
  for (const l of lines) {
    const d = mdot(l.n, c);
    if (Math.abs(d) > Math.sinh(r) || Math.abs(d) < 1e-7) continue;
    const im = [-l.n[0] - 2 * d * c[0], -l.n[1] - 2 * d * c[1], -l.n[2] - 2 * d * c[2]];
    tested++;
    const j = lidx.find(im);
    if (j < 0) continue;
    if (match === 'class' ? lines[j].k === l.k : Math.abs(classes[lines[j].k].len - classes[l.k].len) < 1e-6 * (1 + classes[l.k].len)) kept++;
  }
  let ct = 0, ck = 0;
  if (cones) {
    const idx = new PointIndex();
    cones.forEach((q, i) => idx.add(q.p, i));
    const H = halfTurn(c);
    for (const q of cones) {
      if (dist(q.p, c) > r) continue;
      ct++;
      const im = apply(H, q.p), hit = idx.near(im, 1e-6);
      if (hit.length && cones[hit[0].id].order === q.order) ck++;
    }
  }
  return { keeps: tested > 0 && kept === tested && ck === ct, tested, kept, cones: { tested: ct, kept: ck } };
}
