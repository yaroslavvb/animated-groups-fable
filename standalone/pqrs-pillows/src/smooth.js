// smooth.js — the orbifold laid on a ROUND SPHERE, on which the cut's Twist is a plain turn. Pure: no DOM.
//
// His ask (Sun 29 Nov 2026, about 13:00): 'add a checkbox called "smooth" to the surface pane vis which allows me to
// do a twist without experiencing any creases. I still want to see the corners as special feature points, and I want
// to see the chainmail drawn over there. I want this visualization for better understanding why we can't have
// interlocking of all the rings'.
//
// The solid of solid.js is exact, and so it is creased, and its creases move with the Twist. This is the other
// thing: NOT to scale, and nothing on it moves under a Twist but the Twist itself.
//
//   the loop of the cut   is a parallel of the sphere (a circle about its axis);
//   each pillow           is a cap: the pillow of the cut's first pair below the loop, the other above;
//   a pillow's seal       is an arc of a great circle through its pole; its two cone points are the ends of that
//                         arc (round one of order n the pattern is opened n times as wide);
//   a Twist               slides everything on one side of the loop along it against the other side: here it TURNS
//                         the upper cap against the lower, by the Twist's share of a whole turn, and nothing else.
//
// HOW FAR THE CONE POINTS STAND APART (his word, Sun 29 Nov 2026, about 16:40: "the centers are coming quite close to
// each other, much closer than on the poincare disk … make sure that the visualization of spheres' centers on the
// sphere uses some kind of coordinate so that the distances between the centers on the sphere are a better
// approximation of true distances"). ONE GREAT CIRCLE IS TO SCALE: the one through both poles on which, at Twist 0,
// all four cone points stand. Going round it: from the loop up to a cone point (its height h above the loop), along
// its pillow's seal (d) to the other cone point, down to the loop (h'), and the same through the other pillow. So the
// sphere's radius is rho = (hP + d + hQ + hR + d' + hS) / (2 pi) of the pattern's lengths (M.scale); a pillow's cap
// reaches (hP + d + hQ) / (2 rho) from its pole; and a cone point stands h / rho from the loop. The four "sides" of
// the flat state (P to Q and R to S along the seals, Q to S and R to P across the loop) are then true arcs at Twist
// 0. With a Twist the two upper cone points turn: a distance across the loop is true where the two stand on one
// meridian and reads too long elsewhere (a sphere has no room for the width of a hyperbolic plane: on 3333 the
// diagonal reads 3.53 for 2.29). Till then a cone point stood where a conformal map happened to put it: on 2223, 13
// degrees from a neighbour that is as far from it as the next one, 167 degrees on.
//
// HOW A PILLOW IS LAID ON ITS HEMISPHERE. A pillow is a disc: in the loop's own chart (journey.js chartOf: Fermi
// coordinates, s the distance from the loop, theta along it) it is the strip between the loop and its roof, the seal,
// folded along the seal (theta and -theta from a cone point's foot meet there). That disc is given a grid (theta
// round, the share of the way from the loop to the roof across; the roof's points counted once), and the grid is laid
// in the unit disc so that the loop goes round the unit circle evenly and every other point lies at the mean of its
// neighbours, weighed by the pillow's own angles and lengths (Floater's mean value coordinates). Such a map is one to
// one (Tutte; Rado, Kneser and Choquet for the smooth one it stands for), and it is smooth ACROSS THE SEAL: the seal
// is not an edge of the disc, only a line in it, so what crosses the seal on the pillow crosses its arc on the sphere
// without a corner. The unit disc is then the cap seen from its pole (stereographic, for a cap of that size), after
// two smooth moves that leave its rim alone and put both cone points at their distance from the loop (capOf). The
// map depends on the pillow alone, not on the Twist: it is made anew only when a Length moves (and then from the
// map before).
//
// A pair of 2s in a hyperbolic orbifold has no pillow but its seal, which lies on the loop: the loop is that seal run
// there and back. Then the other pillow fills the whole sphere: its disc is closed along its rim as the loop is
// folded, round the pair's seal, an arc over the other pole as long as the seal is (in confocal coordinates about the
// arc's two ends: z -> cosh(mu + i nu), mu = -log |z|). Each of the pillow's own two cone points stands its height
// from the loop, at its foot on that arc, as on a cap (slitOf), and the coordinates are drawn after it. A Twist then
// slides the pillow round under that arc: no plain turn, but smooth.
//
//   const M = smoothOf(state, card, { radius, memo });   card: the cut's card (state.js cardsOf(state), the active one)
//   M.place(y, out) -> out | null     where a point y of the pair frame (any lift) lies on the sphere
//   M.trace(a, b, n) -> Float32Array  the geodesic from a to b (pair frame) as a chain of points on the sphere
//   M.mesh()                          { positions: Float64Array(3 n), triangles: Uint32Array(3 m), corners: Float64Array(9 m), weld, key }
//                                     corners: each corner's point of the pair frame (the print's chart); weld: for
//                                     each point, the first of the mesh's points that is the same point of the pillow
//   M.cones                           [{ feature, pillow, p: [x, y, z] } x 4]
//   M.equator                         Float32Array(3 k): the loop, a parallel (null where a pair of 2s lies on it)
//   M.scale                           rho: the sphere's radius in the pattern's own lengths (an arc a on the unit
//                                     sphere stands for the length a rho); M.caps: each pillow's cap, its angular radius
//   M.jumps                           the motions spherelift.js tries where the sphere's meshes only touch
//   M.radius, M.kind, M.degenerate, M.sweeps (how many rounds the two discs took)
//   memo: an object the caller keeps between calls ({}): the discs made last are kept in it and begun from.

import { chartOf } from './journey.js';
import * as P from './pillow.js';
import { apply, mul } from '../../classification-of-surfaces/src/sym/geom.js';

const TAU = 2 * Math.PI;
const AROUND = 96, ACROSS = 18;             // the grid of a pillow: points round the loop, rows from the loop to the roof
const STEP = 0.06;                          // a chain's steps on the sphere are no longer than this (radians)
const WARP = 6;                              // the most a radius is drawn in or out by, as a power, to put a cone point at its place

/**
 * A pillow's disc: the complex numbers z of its grid, re and im, (A x (J + 1)): [j * A + i], row 0 the loop (the unit
 * circle, point i at the angle TAU i / A from the first cone point's foot), row J the roof (point i and point A - i
 * are one). pl: pillow.js's pillow; flat: 2222. `from`: the disc made last for this kind of pillow, to begin from.
 */
function discOf(pl, cuff, flat, from = null) {
  const A = AROUND, J = ACROSS, n = A * (J + 1), re = new Float64Array(n), im = new Float64Array(n);
  const id = (i, j) => { const k = ((i % A) + A) % A; return j * A + (j === J && k > A / 2 ? A - k : k); };
  // the grid's points on the pillow: Fermi coordinates (s, theta)
  const th = new Float64Array(A), roof = new Float64Array(A);
  for (let i = 0; i < A; i++) { th[i] = cuff * (i <= A / 2 ? i / A : i / A - 1); roof[i] = pl.roofAt(Math.abs(th[i])); }
  const sOf = (i, j) => (j / J) * roof[((i % A) + A) % A], thOf = (i) => th[((i % A) + A) % A];
  // (a column across the seam at theta = cuff / 2: the nearer way round)
  const dist = (i1, j1, i2, j2) => {
    const s1 = sOf(i1, j1), s2 = sOf(i2, j2);
    let d = thOf(i1) - thOf(i2); d -= cuff * Math.round(d / cuff);
    if (flat) return Math.hypot(d, s1 - s2);
    return Math.acosh(Math.max(1, Math.cosh(s1) * Math.cosh(s2) * Math.cosh(d) - Math.sinh(s1) * Math.sinh(s2)));
  };
  // the triangles: every square of the grid cut once, toward the nearer cone point's column (so that a cone point has
  // its neighbours all the way round)
  const nb = Array.from({ length: n }, () => new Map());
  const addTri = (a, b, c) => {
    // [i, j] three times; the angle at each corner, from the three sides
    const v = [a, b, c], L = [dist(b[0], b[1], c[0], c[1]), dist(c[0], c[1], a[0], a[1]), dist(a[0], a[1], b[0], b[1])];
    for (let k = 0; k < 3; k++) {
      const x = L[k], y = L[(k + 1) % 3], z = L[(k + 2) % 3];
      if (!(y > 1e-12 && z > 1e-12)) continue;
      const cos = flat ? (y * y + z * z - x * x) / (2 * y * z) : (Math.cosh(y) * Math.cosh(z) - Math.cosh(x)) / (Math.sinh(y) * Math.sinh(z));
      const half = Math.tan(Math.acos(Math.max(-1, Math.min(1, cos))) / 2);
      const me = id(v[k][0], v[k][1]), p = id(v[(k + 1) % 3][0], v[(k + 1) % 3][1]), q = id(v[(k + 2) % 3][0], v[(k + 2) % 3][1]);
      // (side z joins this corner to the next one, side y to the one after)
      if (p !== me) nb[me].set(p, (nb[me].get(p) || 0) + half / z);
      if (q !== me) nb[me].set(q, (nb[me].get(q) || 0) + half / y);
    }
  };
  for (let j = 0; j < J; j++) for (let i = 0; i < A; i++) {
    const quarter = Math.floor((4 * i) / A), a = [i, j], b = [i + 1, j], c = [i + 1, j + 1], d = [i, j + 1];
    if (quarter === 0 || quarter === 2) { addTri(a, b, d); addTri(b, c, d); } else { addTri(a, b, c); addTri(a, c, d); }
  }
  // the start: the disc made last, or rings shrinking toward the roof's line
  if (from && from.re.length === n) { re.set(from.re); im.set(from.im); } else {
    for (let j = 0; j <= J; j++) for (let i = 0; i < A; i++) { const a = (TAU * i) / A, r = 1 - (0.85 * j) / J; re[id(i, j)] = r * Math.cos(a); im[id(i, j)] = (j === J ? 0 : r) * Math.sin(a); }
  }
  for (let i = 0; i < A; i++) { re[i] = Math.cos((TAU * i) / A); im[i] = Math.sin((TAU * i) / A); }
  // every other point at the mean of its neighbours (Gauss and Seidel, over-relaxed)
  const list = [];
  for (let v = A; v < n; v++) {
    if (!nb[v].size) continue;                       // (a roof point counted under its other name)
    let sum = 0;
    const ids = [], ws = [];
    for (const [p, w] of nb[v]) { ids.push(p); ws.push(w); sum += w; }
    list.push({ v, ids, ws: ws.map((w) => w / sum) });
  }
  const om = 1.6;
  let sweeps = 0;
  for (; sweeps < 900; sweeps++) {
    let worst = 0;
    for (const { v, ids, ws } of list) {
      let x = 0, y = 0;
      for (let k = 0; k < ids.length; k++) { x += ws[k] * re[ids[k]]; y += ws[k] * im[ids[k]]; }
      const dx = om * (x - re[v]), dy = om * (y - im[v]);
      re[v] += dx; im[v] += dy;
      worst = Math.max(worst, Math.abs(dx), Math.abs(dy));
    }
    if (worst < 1e-6) break;          // (a point is then within 3e-5 of its place: a hundredth of a pixel)
  }
  // the pillow is the same seen in its seal's mirror: so is its disc, exactly
  for (let j = 1; j <= J; j++) for (let i = 0; i <= A / 2; i++) {
    const a = id(i, j), b = id(A - i, j), x = (re[a] + re[b]) / 2, y = (im[a] - im[b]) / 2;
    re[a] = x; re[b] = x; im[a] = a === b ? 0 : y; im[b] = a === b ? 0 : -y;
  }
  return { re, im, id, roof, sweeps: sweeps + 1 };
}

export function smoothOf(state, card, { radius = 1, memo = null } = {}) {
  const C = chartOf(state, card), { kind, G, cuff, pillows, base, side, degenerate } = C, sX = C.state, flat = kind === 'E';
  const A = AROUND, J = ACROSS;
  const onH = (v) => (kind === 'H' ? [v[0], v[1], Math.sqrt(1 + v[0] * v[0] + v[1] * v[1])] : [v[0] / (v[2] || 1), v[1] / (v[2] || 1), 1]);
  // each pillow's disc: made once for a pillow (its two orders and the loop's length), begun from the one before
  const discs = pillows.map((pl, k) => {
    if (degenerate[k]) return null;
    const key = `${flat ? 'E' : 'H'}:${pl.p}:${pl.q}:${cuff}:${pl.hP}:${pl.hQ}`, slot = memo ? (memo[k] || (memo[k] = {})) : {}, shape = `${flat ? 'E' : 'H'}:${pl.p}:${pl.q}`;
    if (slot.key === key && slot.disc) return slot.disc;
    // begun from the disc made last for this kind of pillow; and where there are two (a Length that is being moved),
    // from the last one carried on by as much again as the loop has grown since: a third of the rounds
    let from = slot.disc && slot.shape === shape ? slot.disc : null;
    if (from && slot.before && slot.beforeCuff !== slot.cuff) {
      const t = (cuff - slot.cuff) / (slot.cuff - slot.beforeCuff);
      if (Math.abs(t) <= 3) {
        const re = new Float64Array(from.re.length), im = new Float64Array(from.im.length), old = slot.before;
        for (let v = 0; v < re.length; v++) { re[v] = from.re[v] + t * (from.re[v] - old.re[v]); im[v] = from.im[v] + t * (from.im[v] - old.im[v]); }
        from = { re, im };
      }
    }
    const disc = discOf(pl, cuff, flat, from);
    slot.before = slot.disc && slot.shape === shape ? slot.disc : null; slot.beforeCuff = slot.cuff;
    slot.key = key; slot.shape = shape; slot.cuff = cuff; slot.disc = disc;
    return disc;
  });
  const lonOf = (th) => (TAU * th) / cuff;
  const local = (k, th) => P.wrapSym(side[k] * (th - base[k]), cuff);

  // ---- the layout: one great circle to scale (see the head) ---------------------------------------------------------
  const meridian = pillows.map((pl) => pl.hP + pl.d + pl.hQ), scale = (meridian[0] + meridian[1]) / TAU;
  const caps = meridian.map((m) => (Math.PI * m) / (meridian[0] + meridian[1]));          // each pillow's cap: its angular radius
  const wrapPi = (x) => x - TAU * Math.round(x / TAU);
  const ease = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : t * (2 - t));
  // where each pillow's two cone points are in its disc: on the real axis, the first to the right
  const spots = discs.map((D) => (D ? [Math.abs(D.re[D.id(0, J)]), Math.abs(D.re[D.id(A / 2, J)])] : null));
  /**
   * A pillow with a pillow across the loop: its disc as a cap, each cone point at its height from the loop. Two
   * smooth moves do it, and both leave the rim where it is: the disc's inside is slid along the seal's line
   * (z -> z + a (1 - |z|^2): nothing at the rim, a at the middle), and every radius is then drawn in or out by one
   * power k. a and k are the two numbers that put the two cone points at their two places.
   */
  const capOf = (k) => {
    const cap = caps[k], T = Math.tan(cap / 2), f = (r) => (2 * Math.atan(r * T)) / cap;          // the cap seen from its pole
    const [xP, xQ] = spots[k], wantP = (cap - pillows[k].hP / scale) / cap, wantQ = (cap - pillows[k].hQ / scale) / cap;
    const none = { cap, f, a: 0, k: 1 };
    if (!(wantP > 1e-6 && wantP < 1 - 1e-9 && wantQ > 1e-6 && wantQ < 1 - 1e-9 && xP > 0.02 && xQ > 0.02 && xP < 0.999 && xQ < 0.999)) return none;
    const rP = (a) => xP + a * (1 - xP * xP), rQ = (a) => xQ - a * (1 - xQ * xQ), ratio = Math.log(wantP) / Math.log(wantQ);
    // (the slide keeps every point on its side of the middle, and is one to one: |a| < 1/2)
    let lo = Math.max(-0.45, -(xP - 0.02) / (1 - xP * xP)), hi = Math.min(0.45, (xQ - 0.02) / (1 - xQ * xQ));
    const off = (a) => Math.log(f(rP(a))) / Math.log(f(rQ(a))) - ratio;          // falls as a rises
    if (off(lo) <= 0) hi = lo; else if (off(hi) >= 0) lo = hi;
    for (let it = 0; it < 60 && hi - lo > 1e-14; it++) { const mid = (lo + hi) / 2; if (off(mid) > 0) lo = mid; else hi = mid; }
    const a = (lo + hi) / 2;
    return { cap, f, a, k: Math.min(WARP, Math.max(1 / WARP, Math.log(wantP) / Math.log(f(rP(a))))) };
  };
  /**
   * A pillow whose neighbour is a pair of 2s on the loop (pillow o): the confocal coordinates round that pair's seal,
   * an arc of half length `half` over pole o, and where they put this pillow's two cone points. The rule is the caps'
   * own: a cone point stands its height h (over rho) from the loop, at its foot; and its foot is as far along the
   * seal from the seal's end as it is along the loop. (So at Twist 0 it stands on the seal's own great circle, beyond
   * an end, and that circle is to scale. Its true distances to the seal's two ends cannot both be kept: a cone point
   * of order 2 is opened to twice its angle here, and what is straight through it on the sphere is not in the pattern.)
   */
  const slitOf = (k) => {
    const o = 1 - k, half = caps[o], sl = Math.tan(half / 2), fold = (TAU * local(k, base[o])) / cuff, pl = pillows[k];
    /** How far apart two points seen from the pole are on the sphere (an arc). */
    const arc = (ax, ay, bx, by) => 2 * Math.asin(Math.min(1, Math.hypot(ax - bx, ay - by) / Math.sqrt((1 + ax * ax + ay * ay) * (1 + bx * bx + by * by))));
    const cone = (angle, x, h) => {
      const nu = wrapPi(angle - fold), mu = -Math.log(Math.max(1e-9, x));          // where its foot is on the loop, and how far in it stands
      // its foot on the seal: as far from the seal's middle, along it, as the loop has it
      const along = half * (1 - (2 * Math.abs(nu)) / Math.PI), nuT = Math.acos(Math.max(-1, Math.min(1, Math.tan(along / 2) / sl))) * (nu < 0 ? -1 : 1);
      const c = Math.cos(nuT), sn = Math.sin(nuT), want = Math.min(Math.PI - 1e-6, h / scale);
      let lo = 0, hi = 12;
      for (let it = 0; it < 60; it++) {
        const m = (lo + hi) / 2;
        if (arc(sl * Math.cosh(m) * c, sl * Math.sinh(m) * sn, sl * c, 0) < want) lo = m; else hi = m;
      }
      return { nu, mu, k: Math.min(WARP, Math.max(1 / WARP, mu > 1e-9 ? (lo + hi) / 2 / mu : 1)), turn: wrapPi(nuT - nu) };
    };
    return { o, sl, fold, cf: Math.cos(fold), sf: Math.sin(fold), P: cone(0, spots[k][0], pl.hP), Q: cone(Math.PI, spots[k][1], pl.hQ) };
  };
  const layouts = discs.map((D, k) => (!D ? null : degenerate[1 - k] ? slitOf(k) : capOf(k)));

  /** A disc point of pillow k (z = x + i y) on the unit sphere. */
  function onSphere(k, x, y) {
    const o = 1 - k, W = layouts[k];
    if (!degenerate[o]) {
      // the cap seen from its pole; the loop's own angle runs with theta above, against it below. The disc's inside
      // slid along the seal's line, every radius drawn in or out by one power (capOf)
      const x1 = x + W.a * (1 - Math.min(1, x * x + y * y)), r = Math.hypot(x1, y);
      if (r < 1e-12) return [0, 0, side[k]];
      const colat = W.cap * Math.pow(W.f(Math.min(1, r)), W.k), az = lonOf(base[k]) + Math.atan2(side[k] * y, x1), sn = Math.sin(colat);
      return [sn * Math.cos(az), sn * Math.sin(az), side[k] * Math.cos(colat)];
    }
    // the other pair lies on the loop: the disc is closed along the unit circle as the loop is folded there, about
    // that pair's first point, in confocal coordinates round the pair's seal (mu = 0: the seal itself)
    const zx = x * W.cf + y * W.sf, zy = -x * W.sf + y * W.cf, r = Math.max(1e-9, Math.min(1, Math.hypot(zx, zy))), nu = Math.atan2(zy, zx), mu = -Math.log(r);
    const c2 = Math.cos((nu - W.P.nu) / 2) ** 2, muS = Math.min(30, mu * (W.P.k * c2 + W.Q.k * (1 - c2)));
    const nuS = nu + W.P.turn * ease(mu / W.P.mu) * c2 + W.Q.turn * ease(mu / W.Q.mu) * (1 - c2);
    // w = cosh(mu - i nu): (z + 1 / z) / 2 where nothing is drawn in or out (the print the right way round, seen from outside)
    const wx = W.sl * Math.cosh(muS) * Math.cos(nuS), wy = -W.sl * Math.sinh(muS) * Math.sin(nuS) * side[o];
    const lon = lonOf(base[o]), c = Math.cos(lon), sn = Math.sin(lon), ux = c * wx - sn * wy, uy = sn * wx + c * wy, d = 1 + ux * ux + uy * uy;
    return [(2 * ux) / d, (2 * uy) / d, (side[o] * (1 - ux * ux - uy * uy)) / d];
  }
  /** Pillow k's point `thl` along the loop from its first cone point's foot, the share t of the way from the loop to its roof. */
  function unit(k, thl, t) {
    const D = discs[k], fi = (((thl / cuff) % 1) + 1) % 1 * A, i0 = Math.min(A - 1, Math.floor(fi)), u = fi - i0, fj = Math.max(0, Math.min(1, t)) * J, j0 = Math.min(J - 1, Math.floor(fj)), v = fj - j0;
    const a = D.id(i0, j0), b = D.id(i0 + 1, j0), c = D.id(i0, j0 + 1), d = D.id(i0 + 1, j0 + 1), wa = (1 - u) * (1 - v), wb = u * (1 - v), wc = (1 - u) * v, wd = u * v;
    return onSphere(k, wa * D.re[a] + wb * D.re[b] + wc * D.re[c] + wd * D.re[d], wa * D.im[a] + wb * D.im[b] + wc * D.im[c] + wd * D.im[d]);
  }

  function place(y, out = [0, 0, 0]) {
    let Y = apply(C.toChart, y);
    if (kind === 'H') Y = G.norm(Y);
    const f = C.fold(Y);
    if (!f || !discs[f.k]) return null;
    let p = apply(f.M, Y);
    if (kind === 'H') p = G.norm(p);
    const [s, th] = G.fermi(p), k = f.k, thl = local(k, th), roof = pillows[k].roofAt(Math.abs(thl));
    const u = unit(k, thl, roof > 1e-12 ? (side[k] * s) / roof : 0);
    out[0] = radius * u[0]; out[1] = radius * u[1]; out[2] = radius * u[2];
    return out;
  }

  // the point the share t of the way along the geodesic from a to b (points of the pair frame)
  const mix = kind === 'H'
    ? (a, b, t) => {
      const d = Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
      if (d < 1e-9) return [a[0], a[1], a[2]];
      const sh = Math.sinh(d), wa = Math.sinh((1 - t) * d) / sh, wb = Math.sinh(t * d) / sh;
      return onH([wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], 0]);
    }
    : (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 1];
  const angle = (p, q) => Math.acos(Math.max(-1, Math.min(1, (p[0] * q[0] + p[1] * q[1] + p[2] * q[2]) / (radius * radius))));
  /** The geodesic from a to b of the pair frame, as a chain on the sphere: at least n steps, and none longer than STEP. */
  function trace(a, b, n = 1) {
    const pts = [];
    const push = (p) => pts.push(p[0], p[1], p[2]);
    const between = (ya, pa, yb, pb, depth) => {
      if (depth >= 7 || !pa || !pb || angle(pa, pb) <= STEP) return;
      const ym = mix(ya, yb, 0.5), pm = place(ym);
      if (!pm) return;
      between(ya, pa, ym, pm, depth + 1); push(pm); between(ym, pm, yb, pb, depth + 1);
    };
    let ya = a, pa = place(a);
    if (pa) push(pa);
    for (let i = 1; i <= n; i++) {
      const yb = i === n ? b : mix(a, b, i / n), pb = place(yb);
      between(ya, pa, yb, pb, 0);
      if (pb) push(pb);
      ya = yb; pa = pb;
    }
    return Float32Array.from(pts);
  }

  let made = null;
  function mesh() {
    if (made) return made;
    const positions = [], triangles = [], chart = [], weld = [];
    for (let k = 0; k < 2; k++) {
      const D = discs[k], pl = pillows[k];
      if (!D) continue;
      const first = positions.length / 3;
      // (a column more than the disc has: the last one is the first again, a whole loop on in the pattern's plane.
      // In that plane the pillow is the strip between the loop and its roof over ONE turn of the loop, and the grid
      // is that strip: every square has its four corners in one sheet of the pattern, also the squares at the roof,
      // where the sphere's points are counted once and the pattern's twice, once from either side of the seal.)
      for (let j = 0; j <= J; j++) for (let i = 0; i <= A; i++) {
        const v = D.id(i, j), u = onSphere(k, D.re[v], D.im[v]), thl = (cuff * i) / A, roof = D.roof[i % A];
        positions.push(radius * u[0], radius * u[1], radius * u[2]);
        const y = onH(apply(C.fromChart, G.point(side[k] * (j / J) * roof, base[k] + side[k] * thl)));
        chart.push(y[0], y[1], y[2]);
        // (which of the grid's points this one is: the last column is the first, a point of the roof its mirror twin)
        const i1 = i === A ? 0 : i;
        weld.push(first + j * (A + 1) + (j === J && i1 > A / 2 ? A - i1 : i1));
      }
      const at = (i, j) => first + j * (A + 1) + i;
      // counter-clockwise seen from outside: found on the first square that has a size
      let flip = false;
      for (let i = 0; i < A; i++) {
        const a = at(i, 0), b = at(i + 1, 0), c = at(i + 1, 1), ax = positions[3 * a], ay = positions[3 * a + 1], az = positions[3 * a + 2];
        const ux = positions[3 * b] - ax, uy = positions[3 * b + 1] - ay, uz = positions[3 * b + 2] - az, vx = positions[3 * c] - ax, vy = positions[3 * c + 1] - ay, vz = positions[3 * c + 2] - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, dot = nx * ax + ny * ay + nz * az;
        if (Math.abs(dot) > 1e-12) { flip = dot < 0; break; }
      }
      for (let j = 0; j < J; j++) for (let i = 0; i < A; i++) {
        const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1), quarter = Math.floor((4 * i) / A);
        const tris = quarter === 0 || quarter === 2 ? [[a, b, d], [b, c, d]] : [[a, b, c], [a, c, d]];
        for (const t of tris) { if (flip) triangles.push(t[0], t[2], t[1]); else triangles.push(t[0], t[1], t[2]); }
      }
    }
    const corners = new Float64Array(3 * triangles.length);
    for (let n = 0; n < triangles.length; n++) { const v = 3 * triangles[n]; corners[3 * n] = chart[v]; corners[3 * n + 1] = chart[v + 1]; corners[3 * n + 2] = chart[v + 2]; }
    made = { positions: Float64Array.from(positions), triangles: Uint32Array.from(triangles), corners, weld: Int32Array.from(weld), key: `${A}x${J}:${degenerate.map(Number).join('')}` };
    return made;
  }

  // the four cone points: the ends of each pillow's seal (a pair of 2s on the loop: the two ends of the loop's fold)
  const cones = [];
  for (let k = 0; k < 2; k++) for (let w = 0; w < 2; w++) {
    let u;
    if (discs[k]) u = unit(k, w ? cuff / 2 : 0, 1);
    else { const o = 1 - k, thl = local(o, base[k] + (w ? cuff / 2 : 0)); u = unit(o, thl, 0); }
    cones.push({ feature: sX.perm[2 * k + w], pillow: k, p: [radius * u[0], radius * u[1], radius * u[2]] });
  }
  // the loop: the parallel where the two caps meet
  let equator = null;
  if (!degenerate[0] && !degenerate[1]) {
    equator = new Float32Array(3 * 120);
    const rim = radius * Math.sin(caps[0]), z = radius * side[0] * Math.cos(caps[0]);
    for (let i = 0; i < 120; i++) { const a = (TAU * i) / 120; equator[3 * i] = rim * Math.cos(a); equator[3 * i + 1] = rim * Math.sin(a); equator[3 * i + 2] = z; }
  }

  // The motions of the pattern (pair frame) that carry a chain on across a line where the sphere's meshes only touch
  // (spherelift.js): whole turns of the loop, where the two caps' rims meet; with a pair of 2s on the loop, the half
  // turns about its cone points, where the other pillow's rim is folded on itself.
  //
  // WHICH whole turns. In the pattern's plane a cap is the strip over ONE turn of the loop, and the two caps' turns
  // may lie anywhere along the loop, one from the other (base: it is not kept within a turn). From one cap to the
  // other a chain goes on by the whole turns that bring the two stretches together, one more or one less; back
  // again, by as many the other way. (Till 29 Nov the list was one and two turns either way: at Length 4.6 the two
  // stretches lay two turns apart and a ring that went over the loop and back needed three; it was drawn broken.)
  // Each is made in one piece, as two half turns: a product of many turns loses its figures.
  const jumps = (() => {
    const inFrame = (Mc) => mul(C.fromChart, mul(Mc, C.toChart));
    const halfTurn = (th) => (kind === 'H' ? G.turn(G.point(0, th), Math.PI) : G.turn([th, 0]));
    const slide = (d) => mul(halfTurn(d / 2), halfTurn(0));          // along the loop by d
    const middle = (k) => base[k] + (side[k] * cuff) / 2, apart = Math.round((middle(0) - middle(1)) / cuff);
    const turns = new Set([1, -1, 2, -2]);
    for (const k of [apart - 1, apart, apart + 1]) if (k) { turns.add(k); turns.add(-k); }
    const out = [[1, 0, 0, 0, 1, 0, 0, 0, 1], ...[...turns].map((k) => inFrame(slide(k * cuff)))];
    const o = degenerate.indexOf(true);
    if (o >= 0) {
      // (the cone points of the pair of 2s nearest the other pillow's own turn of the loop)
      const near = Math.round((middle(1 - o) - base[o]) / (cuff / 2));
      for (let m = near - 5; m <= near + 5; m++) out.push(inFrame(halfTurn(base[o] + (m * cuff) / 2)));
    }
    return out;
  })();

  return { kind, radius, degenerate: degenerate.slice(), cuff, place, trace, mesh, cones, equator, scale, caps, jumps, chart: C, sweeps: discs.map((d) => (d ? d.sweeps : 0)) };
}
