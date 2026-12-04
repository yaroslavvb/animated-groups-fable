// tools/curves.mjs — bands along curves that are not geodesics (circles round cone points, horocycles round cusps,
// equidistants of a line), woven by a rule, as one static SVG panel in the look of lib/draw.mjs (SPEC section 5).
// fig-other-placements' own module: lib/draw.mjs draws bands of geodesics only (a band there is symmetric about its
// line, |<x, n>| <= sinh w); here a band may run along any level curve of a linear function on the hyperboloid.
//
// Every curve here is a LEVEL CURVE { x : <x, v> = c } of the hyperboloid x0^2 + x1^2 - x2^2 = -1 (the page's hyp.js
// conventions, <u, v> = u0 v0 + u1 v1 - u2 v2):
//   circle of radius r round the point P (v = P, timelike)          <x, P> = -cosh r
//   horocycle of length l round the cusp X (v = X, null; scaled as   <x, X> = -l
//     the page's pattern.js `ideal`: { <x, X> = -1 } is the horocycle of length 1, checked by fig-other-placements)
//   equidistant at signed distance delta from the line n (unit)      <x, n> = sinh delta (delta 0: the line itself)
// Its PLUS side is { <x, v> > c }: the inside of a circle or horocycle; for an equidistant the side n points to.
// Signed distance from the curve, positive on the plus side (exact; each is a distance along the normal):
//   circle r - acosh(-<x, P>);  horocycle log l - log(-<x, X>);  equidistant asinh <x, n> - delta.
// So the band of half-width w, { |d| <= w }, lies between two level curves of the same v, and every edge, halo and
// patch side is again a level curve: a Euclidean circle in the Poincaré disc. For A = c - v2 != 0 the circle of
// centre -(v0, v1) / A and radius sqrt(c^2 + <v, v>) / |A| (lib/draw.mjs circleOf is the case <v, v> = 1).
//
// Orientation: a curve runs with its plus side on its LEFT (as lib/geometry.mjs tangentAt: the pair (t, N) positive
// iff det[t, N, p] > 0, counterclockwise as drawn), so a circle or a horocycle runs anticlockwise round its centre.
//
// Rules, (curves, x) -> the index of the curve on top (x = { i, j, p }; -1 fused, -2 undefined):
//   pileRule(rank)       the curve of higher rank on top
//   cycleRule(sign)      by type 0, 1, 2 as lib/rules.mjs cycle: type s over type t iff (s - t + 3) % 3 === 2 (sign +1)
//   handedRule(sign)     each curve run with its plus side on its left; the upper strand is the one from which the
//                        other is a LEFT turn: i over j iff det[t_i, t_j, p] > 0 (sign +1). For circles: the ring whose
//                        disc the other enters is on top, so the two crossings of a pair disagree (linked).
//   altRule(base, sign)  the checkerboard rule, lib/geometry.mjs alternateAt with the level <x, v> - c in place of
//                        <x, n>: faces 2-coloured by the parity of the curves parting them from the base point.
//
// Drawing (what lib/draw.mjs layoutWeave does for lines, without its planner of dependent patches): groups in a base
// order, bottom first (the order needing the fewest patches; every order tried up to 8 groups); for each group the
// halos (ground colour, reach 1.34 w + gap) of its bands that cross a band of a lower group, then the dark edges
// (1.34 w), then the bands. At a crossing where the base order has the wrong band on top, a PATCH of the upper band U
// over the lower L: three four-sided pieces bounded by level curves of U and L, the halo {|d_U| <= 1.34 w_U + gap,
// |d_L| <= L's reach}, the dark {|d_U| <= 1.34 w_U, |d_L| <= L's reach + e}, the colour {|d_U| <= w_U, |d_L| <= L's
// reach + f}, e and f half a px and a px (lib/draw.mjs P.wr, P.wb: no seam where the patch meets U's own band), or
// 0.4 and 0.8 of the room left before a third band's reach. A patch is drawn only where no third band comes into it
// (the halo piece against the third band's dark edge with half a px at the middle to spare, a length in the plane
// like the gap, so that congruent crossings get one answer; the coloured pieces against its whole reach; 81 points
// of each piece tested); one that is not is counted UNRESOLVED and the crossing left as the base order has it (no
// planner of dependent patches here: a panel must be drawn where none is needed).
//
// The SVG is written by lib/draw.mjs svgOf (hundredths, relative coordinates, the disc's clip, the aria-label). No
// arc handed to it turns through 150 to 210 degrees, and a whole circle is two arcs of 240 and 120 degrees: an SVG
// arc near a half circle, its ends rounded to hundredths, has an ill-determined centre (see arcPieces).

import { GROUND, INK, RIM, RIM_INK, DISC_SHARE, SIZE, GAP, edgeOf, svgOf, bytesOf } from '../lib/draw.mjs';
import { mdot, mcross, apply, det3, unitPt, footOf, pointAt, classify, PointIndex } from '../lib/geometry.mjs';

export { GROUND, INK, RIM, SIZE, GAP };
const FLAT = 2e-4;

// ---------------------------------------------------------------------------------------------------------------
// curves

/** The circle of radius r round the point P (on the hyperboloid). props: k (group key), colour, type, name, ... */
export const circleCurve = (P, r, props = {}) => ({ kind: 'circle', v: P, c: -Math.cosh(r), r, ...props });
/** The horocycle of length l round the cusp X (a null vector, { <x, X> = -1 } the horocycle of length 1). */
export const horoCurve = (X, l, props = {}) => ({ kind: 'horo', v: X, c: -l, l, ...props });
/** The equidistant at signed distance delta from the line n (unit normal): { <x, n> = sinh delta }. */
export const equiCurve = (n, delta, props = {}) => ({ kind: 'equi', v: n, c: Math.sinh(delta), delta, ...props });

/** The level <x, v> of the points at signed distance t from the curve (t > 0 on its plus side). */
export function levelAt(C, t) {
  if (C.kind === 'circle') return -Math.cosh(C.r - t);
  if (C.kind === 'horo') return -C.l * Math.exp(-t);
  return Math.sinh(C.delta + t);
}
/** The signed distance of the point x from the curve (positive on its plus side). */
export function distTo(C, x) {
  const f = mdot(x, C.v);
  if (C.kind === 'circle') return C.r - Math.acosh(Math.max(1, -f));
  if (C.kind === 'horo') return Math.log(C.l) - Math.log(Math.max(1e-300, -f));
  return Math.asinh(f) - C.delta;
}
/** <x, v> - c: positive on the plus side. */
export const sideOf = (C, x) => mdot(x, C.v) - C.c;
/** How far the curve comes to the middle (0, 0, 1). */
export function nearestToMiddle(C) {
  if (C.kind === 'circle') return Math.abs(Math.acosh(Math.max(1, C.v[2])) - C.r);
  if (C.kind === 'horo') return Math.abs(Math.log(C.v[2] / C.l));
  return Math.abs(Math.asinh(-C.v[2]) - C.delta);
}
/** How far the curve reaches from the middle (Infinity unless a circle). */
export const farthestFromMiddle = (C) => (C.kind === 'circle' ? Math.acosh(Math.max(1, C.v[2])) + C.r : Infinity);

/** The level set { <x, v> = c } in the unit disc: { x, y, r } (a Euclidean circle; r Infinity for a straight line). */
export function discCircle(v, c) {
  const A = c - v[2], q = c * c + mdot(v, v);
  if (Math.abs(A) < 1e-12) return { x: 0, y: 0, r: Infinity };
  return { x: -v[0] / A, y: -v[1] / A, r: Math.sqrt(Math.max(0, q)) / Math.abs(A) };
}

/**
 * The points where { <x, v1> = c1 } and { <x, v2> = c2 } cross on the upper sheet: none or two (a tangency counts as
 * none). x = a v1 + b v2 + g w, with w = v1 x v2 (Minkowski cross product: orthogonal to both, <w, w> = -D) and a, b
 * from the Gram matrix.
 */
export function meetLevels(v1, c1, v2, c2) {
  const g11 = mdot(v1, v1), g12 = mdot(v1, v2), g22 = mdot(v2, v2), D = g11 * g22 - g12 * g12;
  if (!(Math.abs(D) > 1e-13 * (1 + Math.abs(g11 * g22) + g12 * g12))) return [];
  const a = (c1 * g22 - c2 * g12) / D, b = (c2 * g11 - c1 * g12) / D;
  const w = mcross(v1, v2), ww = mdot(w, w);
  if (!(Math.abs(ww) > 1e-300)) return [];
  const base = [a * v1[0] + b * v2[0], a * v1[1] + b * v2[1], a * v1[2] + b * v2[2]];
  const g2 = (-1 - mdot(base, base)) / ww;
  if (!(g2 > 1e-14 * (1 + Math.abs(base[2])))) return [];
  const g = Math.sqrt(g2), out = [];
  for (const sg of [1, -1]) {
    const x = [base[0] + sg * g * w[0], base[1] + sg * g * w[1], base[2] + sg * g * w[2]];
    if (x[2] > 0) out.push(x);
  }
  return out;
}
/** The point of the two level sets nearest the point `near` (or null). */
export function meetNear(v1, c1, v2, c2, near) {
  let best = null, bd = Infinity;
  for (const x of meetLevels(v1, c1, v2, c2)) { const d = -mdot(x, near); if (d < bd) { bd = d; best = x; } }
  return best;
}
/** The unit tangent of the curve at its point p, the plus side on its left (det[t, v, p] > 0). */
export function tangentOf(C, p) {
  const t = mcross(C.v, p), s = Math.sqrt(Math.max(1e-300, mdot(t, t))), k = det3(t, C.v, p) > 0 ? 1 / s : -1 / s;
  return [t[0] * k, t[1] * k, t[2] * k];
}
/** The angle (0..pi/2) between two curves at a point p of both. */
export function angleAt(A, B, p) {
  const c = Math.abs(mdot(tangentOf(A, p), tangentOf(B, p)));
  return Math.acos(Math.min(1, c));
}
/** Every crossing of two of the curves within Rx of the middle: [{ i, j, p, angle }], i < j. */
export function crossingsOfCurves(curves, Rx = Infinity) {
  const out = [], zmax = Math.cosh(Rx), disc = curves.map((C) => discCircle(C.v, C.c));
  for (let i = 0; i < curves.length; i++) for (let j = i + 1; j < curves.length; j++) {
    const A = disc[i], B = disc[j];
    if (Number.isFinite(A.r) && Number.isFinite(B.r)) {
      const d = Math.hypot(A.x - B.x, A.y - B.y);
      if (d > A.r + B.r + 1e-9 || d < Math.abs(A.r - B.r) - 1e-9) continue;
    }
    for (const p of meetLevels(curves[i].v, curves[i].c, curves[j].v, curves[j].c)) {
      if (p[2] > zmax) continue;
      out.push({ i, j, p, angle: angleAt(curves[i], curves[j], p) });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// rules: (curves, x) -> the index of the curve on top

/** The curve of higher rank on top. rank: (curve) -> number (equal ranks: fused, -1). */
export function pileRule(rank, name = 'pile') {
  const f = (curves, x) => { const a = rank(curves[x.i]), b = rank(curves[x.j]); return a === b ? -1 : a > b ? x.i : x.j; };
  f.ruleName = name;
  return f;
}
/** By type 0, 1, 2 as lib/rules.mjs cycle: type s over type t iff (s - t + 3) % 3 === 2 for sign +1 (one type: fused). */
export function cycleRule(sign = 1) {
  const f = (curves, x) => {
    const s = curves[x.i].type, t = curves[x.j].type;
    if (s === t) return -1;
    return ((s - t + 3) % 3 === 2) === (sign > 0) ? x.i : x.j;
  };
  f.ruleName = 'cycle(' + (sign > 0 ? '+1' : '-1') + ')';
  return f;
}
/** Handedness: each curve with its plus side on its left; i over j iff det[t_i, t_j, p] > 0 (sign +1). */
export function handedRule(sign = 1) {
  const f = (curves, x) => {
    const ti = tangentOf(curves[x.i], x.p), tj = tangentOf(curves[x.j], x.p);
    return (det3(ti, tj, x.p) > 0) === (sign > 0) ? x.i : x.j;
  };
  f.ruleName = 'handedness(' + (sign > 0 ? '+1' : '-1') + ')';
  return f;
}
/** A point a little off the middle on none of the curves (lib/geometry.mjs basePoint's candidates). */
export function basePointOf(curves) {
  for (const [d, a] of [[0.0137, 0.7], [0.0211, 2.9], [0.0173, 4.6], [0.0291, 1.9], [0.0071, 5.3], [0.0333, 3.7], [0.041, 0.2], [0.057, 2.2]]) {
    const b = pointAt(d, a);
    if (curves.every((C) => Math.abs(distTo(C, b)) > 1e-6)) return b;
  }
  throw new Error('no base point');
}
/**
 * The checkerboard rule (lib/geometry.mjs alternateAt with <x, v> - c for <x, n>): the faces 2-coloured by the parity
 * of the curves that part them from the base point; on top the curve that turns counterclockwise onto the other
 * through the faces of colour 0; sign -1 the other alternating interlacing. -2 where a third curve passes through.
 */
export function altRule(base = null, sign = 1) {
  const cache = new WeakMap();
  const f = (curves, x) => {
    let F = cache.get(curves);
    if (!F) { const o = base || basePointOf(curves); F = { o, so: curves.map((C) => sideOf(C, o) > 0) }; cache.set(curves, F); }
    const A = curves[x.i], B = curves[x.j], p = x.p;
    let N = 0;
    for (let k = 0; k < curves.length; k++) {
      if (k === x.i || k === x.j) continue;
      if (Math.abs(distTo(curves[k], p)) < 1e-9) return -2;
      if ((sideOf(curves[k], p) > 0) !== F.so[k]) N ^= 1;
    }
    const ta = mcross(A.v, p), tb = mcross(B.v, p);
    const sa = Math.sign(mdot(B.v, ta)) * (F.so[x.j] ? 1 : -1), sb = Math.sign(mdot(A.v, tb)) * (F.so[x.i] ? 1 : -1);
    const ra = [ta[0] * sa, ta[1] * sa, ta[2] * sa], rb = [tb[0] * sb, tb[1] * sb, tb[2] * sb];
    return ((det3(ra, rb, p) > 0) !== (N === 1)) === (sign > 0) ? x.i : x.j;
  };
  f.ruleName = 'alternating' + (sign < 0 ? '(-1)' : '');
  return f;
}
/** The rule's answer at every crossing: Int32Array (-1 fused, -2 undefined). */
export const answersOfCurves = (curves, X, rule) => Int32Array.from(X, (x) => rule(curves, x));

// ---------------------------------------------------------------------------------------------------------------
// facts about an interlacing

/** A coordinate along the curve: the angle round a circle's centre; for a horocycle or an equidistant one that runs monotonically along it. */
export function positionOn(C, p) {
  if (C.kind === 'circle') {
    const P = C.v, a = Math.abs(P[0]) + Math.abs(P[1]) < 1e-12 ? [1, 0, 0] : [P[0] * P[2], P[1] * P[2], P[0] * P[0] + P[1] * P[1]];
    const e1 = unitSp(a), e2 = unitSp(mcross(P, e1));
    return Math.atan2(mdot(p, e2), mdot(p, e1));
  }
  if (C.kind === 'horo') {
    // (Y: the other end of the line from the cusp through the middle; along the horocycle <p, X x Y> / -<p, X> runs one way)
    const X = C.v, Y = [-X[0], -X[1], X[2]], Z = mcross(X, Y);
    return mdot(p, Z) / -mdot(p, X);
  }
  const n = C.v, f = footOf(n), T = mcross(n, f);
  return Math.atanh(Math.max(-1 + 1e-16, Math.min(1 - 1e-16, mdot(T, p) / -mdot(f, p))));
}
const unitSp = (a) => { const s = Math.sqrt(Math.max(1e-300, mdot(a, a))); return [a[0] / s, a[1] / s, a[2] / s]; };

/**
 * Along each curve its crossings in order: neighbours both over or both under (0 for an alternating interlacing).
 * A circle is read round (its crossings must all be listed: keepCurve should pass only circles that lie wholly where
 * crossings were listed); a horocycle or an equidistant comes nearest the middle once, so its listed crossings are one
 * stretch. top: the curve on top at each crossing (< 0: not counted). -> { bad, pairs }
 */
export function alternationDefectsCurves(curves, X, top, keepCurve = () => true) {
  const by = curves.map(() => []);
  X.forEach((x, q) => { by[x.i].push(q); by[x.j].push(q); });
  let bad = 0, pairs = 0;
  by.forEach((list, i) => {
    if (list.length < 2 || !keepCurve(i)) return;
    const C = curves[i], pos = new Map(list.map((q) => [q, positionOn(C, X[q].p)]));
    list.sort((u, v) => pos.get(u) - pos.get(v));
    const m = list.length, wrap = C.kind === 'circle' && m > 2;
    for (let k = wrap ? 0 : 1; k < m; k++) {
      const u = list[(k - 1 + m) % m], v = list[k];
      if (top[u] < 0 || top[v] < 0) continue;
      pairs++;
      if ((top[u] === i) === (top[v] === i)) bad++;
    }
  });
  return { bad, pairs };
}

/** Pairs of curves that cross exactly twice: linked (the two crossings disagree) or stacked (agree). -> { linked, stacked, other } */
export function pairsOf(X, top) {
  const by = new Map();
  X.forEach((x, q) => { const k = x.i + ',' + x.j; if (!by.has(k)) by.set(k, []); by.get(k).push(q); });
  let linked = 0, stacked = 0, other = 0;
  for (const qs of by.values()) {
    if (qs.length !== 2 || top[qs[0]] < 0 || top[qs[1]] < 0) { other++; continue; }
    if (top[qs[0]] === top[qs[1]]) stacked++; else linked++;
  }
  return { linked, stacked, other };
}

/**
 * The clearance of three crossing curves at half-widths ws: the least rho at which the bands { |d_i| <= rho w_i }
 * share a point. That point is a corner where all three boundaries meet: for each choice of sides, the corner of the
 * first two bands at rho, followed continuously up from rho 0 starting at `near`, and the first rho at which the third
 * boundary passes through it (scanned by `step`, then bisected to 1e-12). With ws all 1 it is the distance
 * D = min over x of max_i |d_i(x)|. -> { rho, q }
 */
export function clearanceOf(cs, ws, near, { rhoMax = 2.5, step = 0.004 } = {}) {
  let best = Infinity, bq = null;
  for (let s = 0; s < 8; s++) {
    const sg = [s & 1 ? -1 : 1, s & 2 ? -1 : 1, s & 4 ? -1 : 1];
    let prevQ = near, prevV = null, prevR = 0;
    const at = (rho, from) => {
      const q = meetNear(cs[0].v, levelAt(cs[0], sg[0] * rho * ws[0]), cs[1].v, levelAt(cs[1], sg[1] * rho * ws[1]), from);
      return q ? { q, v: distTo(cs[2], q) - sg[2] * rho * ws[2] } : null;
    };
    for (let rho = 0; rho <= Math.min(rhoMax, best) + 1e-12; rho += step) {
      const g = at(rho, prevQ);
      if (!g || (prevV !== null && -mdot(g.q, prevQ) > Math.cosh(0.05 + 4 * step * Math.max(...ws)))) break;
      if (prevV !== null && (g.v === 0 || Math.sign(g.v) !== Math.sign(prevV))) {
        let lo = prevR, hi = rho, qlo = prevQ, vlo = prevV;
        for (let it = 0; it < 60 && hi - lo > 1e-12; it++) {
          const mid = (lo + hi) / 2, h = at(mid, qlo);
          if (!h) break;
          if (Math.sign(h.v) === Math.sign(vlo)) { lo = mid; qlo = h.q; vlo = h.v; } else hi = mid;
        }
        if (hi < best) { best = hi; bq = qlo; }
        break;
      }
      prevV = g.v; prevQ = g.q; prevR = rho;
    }
  }
  return { rho: best, q: bq };
}

/**
 * Triples of curves crossing pairwise with their three crossings within `span` of each other, each with its
 * clearance D at width 1 (clearanceOf with ws 1: min over x of max_i |d_i(x)|, sought up to Dmax) and whether the
 * answers form a cycle there. Only triples within Rx of the middle. -> [{ a, b, c, xs, D, q, cyclic }] by D
 */
export function curveTriples(curves, X, top, { span = 1, Rx = Infinity, Dmax = 1 } = {}) {
  const near = new Map(), key = (i, j) => (i < j ? i + ',' + j : j + ',' + i);
  X.forEach((x, q) => { const k = key(x.i, x.j); if (!near.has(k)) near.set(k, []); near.get(k).push(q); });
  const nb = curves.map(() => new Set());
  X.forEach((x) => { nb[x.i].add(x.j); nb[x.j].add(x.i); });
  const zmax = Math.cosh(Rx), chs = Math.cosh(span), out = [];
  for (let a = 0; a < curves.length; a++) for (const b of nb[a]) {
    if (b <= a) continue;
    for (const c of nb[b]) {
      if (c <= b || !nb[a].has(c)) continue;
      for (const qab of near.get(key(a, b))) for (const qac of near.get(key(a, c))) {
        if (-mdot(X[qab].p, X[qac].p) > chs || X[qab].p[2] > zmax) continue;
        for (const qbc of near.get(key(b, c))) {
          if (-mdot(X[qab].p, X[qbc].p) > chs || -mdot(X[qac].p, X[qbc].p) > chs) continue;
          const xs = [qab, qac, qbc], P = xs.map((q) => X[q].p);
          const ctr = unitPt([P[0][0] + P[1][0] + P[2][0], P[0][1] + P[1][1] + P[2][1], P[0][2] + P[1][2] + P[2][2]]);
          const cl = clearanceOf([curves[a], curves[b], curves[c]], [1, 1, 1], ctr, { rhoMax: Dmax, step: 0.002 });
          const tab = top[qab], tac = top[qac], tbc = top[qbc];
          const wa = (tab === a) + (tac === a), wb = (tab === b) + (tbc === b), wc = (tac === c) + (tbc === c);
          const cyclic = tab >= 0 && tac >= 0 && tbc >= 0 && wa === 1 && wb === 1 && wc === 1;
          out.push({ a, b, c, xs, D: cl.rho, q: cl.q, cyclic });
        }
      }
    }
  }
  return out.sort((u, v) => u.D - v.D);
}

/**
 * How a motion g of the group acts on the curves and an interlacing of them: each curve must go to a listed curve of
 * the same kind (the same level set: v to v and c to c; a line's normal up to sign, c's sign with it), each tested
 * crossing to a listed crossing of the image curves; eps +1 if the top goes to the top there, -1 if under. Crossings
 * within Rx of the middle whose image is within Rx are tested.
 *   -> { eps (+1, -1, 0 none tested, NaN mixed), plus, minus, lost, tested, det }
 */
export function actionOnCurves(curves, X, top, g, { Rx = 2, tol = 1e-6 } = {}) {
  // (each curve indexed by a point of the plane its v gives, the same for v and -v: a circle's centre, the point a
  // horocycle's cusp gives with the middle (v + (0, 0, |v|) made a point), a line's foot)
  const anchor = (kind, v) => (kind === 'circle' ? v : kind === 'horo' ? unitPt([v[0], v[1], v[2] + Math.hypot(v[0], v[1], v[2])]) : footOf(v));
  const idx = new PointIndex(2e-3);
  curves.forEach((C, i) => idx.add(anchor(C.kind, C.v), i));
  // (an equidistant is the same set as (-v, -c): compared both ways, not through a sign made canonical, which is
  // unstable for a line through the middle, v2 = 0 up to rounding)
  const same = (i, kind, v, c) => {
    const D = curves[i];
    if (D.kind !== kind) return false;
    const close = (s) => Math.abs(D.v[0] - s * v[0]) + Math.abs(D.v[1] - s * v[1]) + Math.abs(D.v[2] - s * v[2]) < tol * (1 + Math.abs(v[2])) && Math.abs(D.c - s * c) < tol * (1 + Math.abs(c));
    return close(1) || (kind === 'equi' && close(-1));
  };
  const img = new Int32Array(curves.length).fill(-3);
  const imageOf = (i) => {
    if (img[i] !== -3) return img[i];
    const C = curves[i], v = apply(g, C.v);
    const hit = idx.near(anchor(C.kind, v), 1e-4).map((h) => h.id).find((j) => same(j, C.kind, v, C.c));
    return (img[i] = hit === undefined ? -1 : hit);
  };
  const pidx = new PointIndex();
  X.forEach((x, q) => pidx.add(x.p, q));
  const zx = Math.cosh(Rx);
  let plus = 0, minus = 0, lost = 0, tested = 0;
  X.forEach((x, q) => {
    if (top[q] < 0 || x.p[2] > zx) return;
    const gp = apply(g, x.p);
    if (gp[2] > zx) return;
    tested++;
    const ti = imageOf(x.i), tj = imageOf(x.j);
    if (ti < 0 || tj < 0) { lost++; return; }
    const hit = pidx.near(gp, 1e-5).map((h) => h.id).find((r) => (X[r].i === ti && X[r].j === tj) || (X[r].i === tj && X[r].j === ti));
    if (hit === undefined || top[hit] < 0) { lost++; return; }
    if (top[hit] === (top[q] === x.i ? ti : tj)) plus++; else minus++;
  });
  return { eps: plus && minus ? NaN : plus ? 1 : minus ? -1 : 0, plus, minus, lost, tested, det: classify(g).det };
}

// ---------------------------------------------------------------------------------------------------------------
// the picture

/**
 * The arc of the circle circ from P to Q through M, as an SVG arc (a line where it is flat), or two where it turns
 * through 150 to 210 degrees. An arc near 180 degrees is not written as one: with its ends rounded to hundredths
 * its centre is ill determined (the error grows as tan of half the angle), and a half circle of radius 60 px whose
 * chord comes out a hundredth short bulges by 0.8 px (seen as a light sliver where a halo drawn that way passed a
 * patch's edge); outside that range the error stays under 4 times the rounding.
 */
function arcPieces(P, Q, M, circ) {
  const ux = Q[0] - P[0], uy = Q[1] - P[1], off = ux * (M[1] - P[1]) - uy * (M[0] - P[0]);
  if (!circ || !Number.isFinite(circ.r) || Math.abs(off) < FLAT * Math.hypot(ux, uy)) return [['L', Q[0], Q[1]]];
  const sweep = (M[0] - P[0]) * (Q[1] - M[1]) - (M[1] - P[1]) * (Q[0] - M[0]) > 0 ? 1 : 0;
  const a0 = Math.atan2(P[1] - circ.y, P[0] - circ.x);
  let da = Math.atan2(Q[1] - circ.y, Q[0] - circ.x) - a0;
  if (sweep) { while (da <= 0) da += 2 * Math.PI; } else { while (da >= 0) da -= 2 * Math.PI; }
  const turn = Math.abs(da), n = turn > (5 * Math.PI) / 6 && turn < (7 * Math.PI) / 6 ? 2 : 1, out = [];
  for (let j = 1; j <= n; j++) {
    const t = a0 + (da * j) / n, X = j === n ? Q : [circ.x + circ.r * Math.cos(t), circ.y + circ.r * Math.sin(t)];
    out.push(['A', circ.r, turn / n > Math.PI ? 1 : 0, sweep, X[0], X[1], circ.x, circ.y]);
  }
  return out;
}
/** A closed loop through the points P[j], side j from P[j] to P[j + 1] through M[j] on the circle circ[j], turned to a positive area (lib/draw.mjs loop). */
function loopPath(P, M, circ) {
  const m = P.length;
  let area = 0;
  for (let j = 0; j < m; j++) { const a = P[j], b = M[j], c = P[(j + 1) % m]; area += a[0] * b[1] - a[1] * b[0] + b[0] * c[1] - b[1] * c[0]; }
  const path = [['M', P[0][0], P[0][1]]];
  if (area >= 0) for (let j = 0; j < m; j++) path.push(...arcPieces(P[j], P[(j + 1) % m], M[j], circ[j]));
  else for (let j = m - 1; j >= 0; j--) path.push(...arcPieces(P[(j + 1) % m], P[j], M[j], circ[j]));
  return path;
}
/** A whole circle as arcs of 240 and 120 degrees (not two half circles: see arcPieces), run with the sweep given (1: the angle growing, as SVG's sweep flag). */
const ringPath = (c, sweep) => {
  const s = sweep ? 1 : -1, t = (s * 4 * Math.PI) / 3;
  return [['M', c.x + c.r, c.y], ['A', c.r, 1, sweep, c.x + c.r * Math.cos(t), c.y + c.r * Math.sin(t), c.x, c.y], ['A', c.r, 0, sweep, c.x + c.r, c.y, c.x, c.y]];
};

/**
 * The picture of curve bands woven by a rule, as a layout for lib/draw.mjs svgOf.
 *   curves  [{ kind, v, c, ..., k (group key), colour, half }]   half: the band's half-width
 *   rule    (curves, x) -> index on top (-1 fused: left as the base order has it, for curves of one group; -2
 *           undefined: likewise, counted)
 *   opts    size (360), gap (px at the middle, GAP), weaveMin (2.5 px: a crossing where a band is narrower is left
 *           as the base order has it), bandMin (1 px: a band narrower than this everywhere is left out), margin (1
 *           px), order (a base order, group keys bottom first; default the one needing the fewest patches), marks
 *           { cones: [{ p, r }], names: [{ p, text, dir?, off? }] }
 *   -> { layout, X (crossings of drawn bands within Rview), top, status [], stats, drawn, Rview, built }
 */
export function layoutCurves(curves, rule, opts = {}) {
  const o = { size: SIZE, gap: GAP, weaveMin: 2.5, bandMin: 1, margin: 1, marks: {}, ...opts };
  const width = o.size, height = o.size, cx = width / 2, cy = height / 2, Rpx = (DISC_SHARE * Math.min(width, height)) / 2;
  const hGap = o.gap > 0 ? o.gap / (Rpx / 2) : 0, unitPx = (p) => (1 + p[2]) / Rpx;
  const S = (p) => [cx + (Rpx * p[0]) / (1 + p[2]), cy - (Rpx * p[1]) / (1 + p[2])];
  const toPanel = (c) => (Number.isFinite(c.r) ? { x: cx + Rpx * c.x, y: cy - Rpx * c.y, r: Rpx * c.r } : null);
  const circleAt = (C, t) => toPanel(discCircle(C.v, levelAt(C, t)));
  const pxWide = (C, d) => (2 * C.half * Rpx) / (1 + Math.cosh(d));
  // ---- the bands drawn: bandMin px wide where they come nearest the middle
  const drawn = curves.map((C) => C.half > 0 && pxWide(C, nearestToMiddle(C)) >= o.bandMin);
  const hmax = Math.max(...curves.map((C) => C.half));
  const Rview = Math.acosh(Math.max(1, (2 * hmax * Rpx) / o.bandMin - 1));
  // ---- crossings among drawn bands, within the view, and the rule's answers
  const ids = curves.map((C, i) => i).filter((i) => drawn[i]);
  const X = crossingsOfCurves(ids.map((i) => curves[i]), Rview).map((x) => ({ ...x, i: ids[x.i], j: ids[x.j] }));
  const top = answersOfCurves(curves, X, rule);
  // ---- the base order of the groups
  const keys = [...new Set(ids.map((i) => curves[i].k))];
  const W = new Map(keys.map((a) => [a, new Map(keys.map((b) => [b, 0]))]));
  const pxAt = (x) => Math.min(pxWide(curves[x.i], Math.acosh(x.p[2])), pxWide(curves[x.j], Math.acosh(x.p[2])));
  X.forEach((x, q) => { const t = top[q]; if (t < 0) return; const lo = t === x.i ? x.j : x.i, A = curves[t].k, B = curves[lo].k; if (A !== B) W.get(A).set(B, W.get(A).get(B) + (pxAt(x) >= o.weaveMin ? 1 : 0.001)); });
  let order = o.order ? o.order.slice() : null;
  if (!order) {
    const cost = (ord) => { let s = 0; for (let a = 0; a < ord.length; a++) for (let b = a + 1; b < ord.length; b++) s += W.get(ord[a]).get(ord[b]); return s; };
    let best = keys.slice(), bc = cost(best);
    const perm = (arr, l) => { if (l === arr.length) { const c = cost(arr); if (c < bc - 1e-9) { bc = c; best = arr.slice(); } return; } for (let i = l; i < arr.length; i++) { [arr[l], arr[i]] = [arr[i], arr[l]]; perm(arr, l + 1); [arr[l], arr[i]] = [arr[i], arr[l]]; } };
    if (keys.length <= 8) perm(keys.slice(), 0);
    order = best;
  }
  const layer = new Map(order.map((k, z) => [k, z]));
  // ---- which crossings need a patch
  const reach = (C) => RIM * C.half + hGap;
  const status = new Array(X.length).fill('woven');
  const stats = { bands: ids.length, leftOut: curves.length - ids.length, crossings: X.length, agree: 0, patched: 0, nearRim: 0, fused: 0, undefinedAt: 0, unresolved: [], order, Rview: +Rview.toFixed(4) };
  const patches = [];
  X.forEach((x, q) => {
    const t = top[q];
    if (t === -1) { status[q] = 'fused'; stats.fused++; return; }
    if (t < -1) { status[q] = 'undefined'; stats.undefinedAt++; return; }
    if (pxAt(x) < o.weaveMin) { status[q] = 'nearRim'; stats.nearRim++; return; }
    const U = t, L = t === x.i ? x.j : x.i;
    if (layer.get(curves[U].k) > layer.get(curves[L].k)) { stats.agree++; return; }
    patches.push({ q, U, L, p: x.p });
  });
  /** The four-sided piece within a of U's curve and b of L's, at the crossing near p. */
  const quad = (Uc, Lc, p, a, b) => {
    const K = (s, t) => meetNear(Uc.v, levelAt(Uc, s), Lc.v, levelAt(Lc, t), p);
    const c = [K(a, -b), K(a, b), K(-a, b), K(-a, -b)], m = [K(a, 0), K(0, b), K(-a, 0), K(0, -b)];
    if (c.some((z) => !z) || m.some((z) => !z) || c.some((z) => -mdot(z, p) > Math.cosh(1.5))) return null;
    return { path: loopPath(c.map(S), m.map(S), [circleAt(Uc, a), circleAt(Lc, b), circleAt(Uc, -a), circleAt(Lc, -b)]), K, a, b };
  };
  /** The third curves near the patch P (whose band could come within 1.2 of the crossing). */
  const thirds = (P) => curves.map((C, k) => k).filter((k) => k !== P.U && k !== P.L && drawn[k] && Math.abs(distTo(curves[k], P.p)) < reach(curves[k]) + 1.2);
  /** The first of the curves Cs whose band (within lim(C) + tol px at the middle of it) comes into the piece (a grid of 9 x 9 points over it), or null. */
  const third = (Cs, piece, lim, tol) => {
    for (const C of Cs) {
      const Cc = curves[C];
      for (let s = -4; s <= 4; s++) for (let t = -4; t <= 4; t++) {
        const y = piece.K((s / 4) * piece.a, (t / 4) * piece.b);
        if (y && Math.abs(distTo(Cc, y)) < lim(Cc) + (tol * 2) / Rpx) return C;
      }
    }
    return null;
  };
  const built = [];
  for (const P of patches) {
    const Uc = curves[P.U], Lc = curves[P.L], m = o.margin * unitPx(P.p), Lext = reach(Lc), Cs = thirds(P);
    // (U's dark and colour run on past L's reach, by half a margin and a margin (lib/draw.mjs P.wr, P.wb), as far as
    // the room before a third band's reach allows: 0.4 and 0.8 of it)
    const Ua = RIM * Uc.half;
    let room = 2 * m;
    const clash = (C, s, e, x) => { const y = meetNear(Uc.v, levelAt(Uc, (s / 4) * Ua), Lc.v, levelAt(Lc, e * (Lext + x)), P.p); return !!y && Math.abs(distTo(curves[C], y)) < reach(curves[C]); };
    for (const C of Cs) for (let s = -4; s <= 4; s++) for (const e of [-1, 1]) {
      // the first of 16 steps out to the room found so far where C's reach is met, then 12 halvings back to its edge
      let hi = -1;
      for (let t = 0; t <= 16; t++) { const x = (t / 16) * 2 * m; if (x >= room) break; if (clash(C, s, e, x)) { hi = x; break; } }
      if (hi < 0) continue;
      let lo = Math.max(0, hi - (2 * m) / 16);
      if (hi === 0 || clash(C, s, e, lo)) { room = 0; continue; }
      for (let it = 0; it < 12; it++) { const mid = (lo + hi) / 2; if (clash(C, s, e, mid)) hi = mid; else lo = mid; }
      room = Math.min(room, lo);
    }
    const halo = hGap > 0 ? quad(Uc, Lc, P.p, Ua + hGap, Lext) : null;
    const dark = quad(Uc, Lc, P.p, Ua, Lext + Math.min(0.5 * m, 0.4 * room));
    const band = quad(Uc, Lc, P.p, Uc.half, Lext + Math.min(m, 0.8 * room));
    if (!dark || !band || (hGap > 0 && !halo)) { status[P.q] = 'unresolved'; stats.unresolved.push({ q: P.q, i: P.U, j: P.L, why: 'no piece' }); continue; }
    // (the halo piece must leave every third band's dark alone, with half a px to spare; U's dark and colour pieces
    // every third band's reach)
    const hits = [halo ? third(Cs, halo, (C) => RIM * C.half, 0.5) : null, third(Cs, dark, reach, 0), third(Cs, band, reach, 0)];
    const at = hits.findIndex((h) => h !== null);
    if (at >= 0) { status[P.q] = 'unresolved'; stats.unresolved.push({ q: P.q, i: P.U, j: P.L, why: 'a third band in the patch', third: hits[at], piece: ['halo', 'dark', 'colour'][at], room }); continue; }
    built.push({ P, halo, dark, band, colour: Uc.colour, room });
    stats.patched++;
  }
  // ---- the bands, group by group (bottom first): halos, dark edges, colours
  const bandPath = (C, a) => {
    if (C.kind === 'equi') {
      const n = C.v, f = footOf(n), T = mcross(n, f), endOf = (e) => [cx + (Rpx * (f[0] + e * T[0])) / (f[2] + e * T[2]), cy - (Rpx * (f[1] + e * T[1])) / (f[2] + e * T[2])];
      const mid = (s) => { const ch = Math.sqrt(1 + s * s); return S([ch * f[0] + s * n[0], ch * f[1] + s * n[1], ch * f[2] + s * n[2]]); };
      const sp = levelAt(C, a), sm = levelAt(C, -a);
      return loopPath([endOf(-1), endOf(1)], [mid(sp), mid(sm)], [toPanel(discCircle(n, sp)), toPanel(discCircle(n, sm))]);
    }
    // a circle or a horocycle: the ring between the outer (t = -a) and the inner (t = +a) curve, the inner turned back
    const out = circleAt(C, -a), inn = C.kind === 'circle' && a >= C.r ? null : circleAt(C, a);
    return inn ? [...ringPath(out, 1), ...ringPath(inn, 0)] : ringPath(out, 1);
  };
  const crossesLower = new Set();
  X.forEach((x) => {
    if (pxAt(x) < o.weaveMin) return;
    const a = layer.get(curves[x.i].k), b = layer.get(curves[x.j].k);
    if (a > b) crossesLower.add(x.i);
    if (b > a) crossesLower.add(x.j);
  });
  const fills = [];
  for (const k of order) {
    const mine = ids.filter((i) => curves[i].k === k);
    if (hGap > 0) { const hs = mine.filter((i) => crossesLower.has(i)); if (hs.length) fills.push({ role: 'halo', fill: GROUND, paths: hs.map((i) => bandPath(curves[i], reach(curves[i]))) }); }
    const byColour = new Map();
    for (const i of mine) { const c = curves[i].colour; if (!byColour.has(c)) byColour.set(c, []); byColour.get(c).push(i); }
    for (const [c, list] of byColour) fills.push({ role: 'edge', fill: edgeOf(c), paths: list.map((i) => bandPath(curves[i], RIM * curves[i].half)) });
    for (const [c, list] of byColour) fills.push({ role: 'band', fill: c, paths: list.map((i) => bandPath(curves[i], curves[i].half)) });
  }
  // ---- the patches: their halos, then darks and colours by colour
  if (hGap > 0 && built.length) fills.push({ role: 'patch-halo', fill: GROUND, paths: built.map((b) => b.halo.path) });
  const pc = new Map();
  for (const b of built) { if (!pc.has(b.colour)) pc.set(b.colour, []); pc.get(b.colour).push(b); }
  for (const [c, list] of pc) fills.push({ role: 'patch-edge', fill: edgeOf(c), paths: list.map((b) => b.dark.path) });
  for (const [c, list] of pc) fills.push({ role: 'patch-band', fill: c, paths: list.map((b) => b.band.path) });
  // ---- marks: cone points as the page dots them; names
  const dotAt = (p) => Math.max(0.7, Math.min(4.2, (0.045 * Rpx) / (1 + p[2])));
  const dots = [];
  for (const m of o.marks.cones || []) { const r = dotAt(m.p) * (m.r || 1); if (dotAt(m.p) >= 0.9) { const [x, y] = S(m.p); dots.push(ringPath({ x, y, r }, 1)); } }
  if (dots.length) fills.push({ role: 'cones', fill: INK, paths: dots });
  const names = [];
  for (const q of o.marks.names || []) {
    const [x, y] = S(q.p), r = dotAt(q.p), dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
    const ux = q.dir ? q.dir[0] : d > 1 ? dx / d : 0.6, uy = q.dir ? q.dir[1] : d > 1 ? dy / d : -0.8, off = q.off === undefined ? r + 8 : q.off;
    names.push({ x: x + ux * off, y: y + uy * off + 5, text: q.text });
  }
  const layout = { fills, names, frame: { width, height, cx, cy, Rpx, ground: GROUND, rimInk: RIM_INK, ink: INK }, stats };
  return { layout, X, top, status, stats, drawn, Rview, hGap, Rpx, built };
}

/** A panel of curve bands: layoutCurves and lib/draw.mjs svgOf. -> { ...layoutCurves, svg, elements, bytes } */
export function panelCurves(curves, rule, opts = {}) {
  const L = layoutCurves(curves, rule, opts);
  const { svg, elements } = svgOf(L.layout, { id: opts.id || 'curves', label: opts.label || '' });
  return { ...L, svg, elements, bytes: bytesOf(svg) };
}
