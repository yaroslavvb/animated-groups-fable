// hyp.js — the hyperbolic plane on the hyperboloid, and its motions as 3 x 3 matrices (flat, row-major).
//
//   <u, v> = u0 v0 + u1 v1 - u2 v2
//   point  p   <p, p> = -1, p[2] > 0
//   line   n   <n, n> = +1: the line { x : <x, n> = 0 }, walked so that n points to its LEFT
//   frame  F   a motion written as where it takes the standard frame (the origin (0, 0, 1) heading along +x):
//              its columns are (heading, left normal, position)
//
// Everything here is pure and has no state.

export const TAU = 2 * Math.PI;
export const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const ORIGIN = [0, 0, 1];

export const mdot = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2];
/** The vector orthogonal (for < , >) to both u and v. */
export const mcross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], -(u[0] * v[1] - u[1] * v[0])];

export function unitPt(u) {
  const q = -mdot(u, u), k = (u[2] < 0 ? -1 : 1) / Math.sqrt(q > 1e-300 ? q : 1e-300);
  return [u[0] * k, u[1] * k, u[2] * k];
}
export function unitLn(u) {
  const q = mdot(u, u), k = 1 / Math.sqrt(q > 1e-300 ? q : 1e-300);
  return [u[0] * k, u[1] * k, u[2] * k];
}
export const neg = (u) => [-u[0], -u[1], -u[2]];

// ---- matrices
export function mul(A, B) {
  return [
    A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
    A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
    A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
  ];
}
export const mulAll = (...Ms) => Ms.reduce((a, b) => mul(a, b));
export const apply = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
/** The inverse of a motion of the hyperboloid: J M^T J. */
export const inv = (M) => [M[0], M[3], -M[6], M[1], M[4], -M[7], -M[2], -M[5], M[8]];
export const det = (M) => M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);

export const rot = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
export const ROT_PI = [-1, 0, 0, 0, -1, 0, 0, 0, 1];
/** The slide by d along the x axis. */
export const tx = (d) => { const c = Math.cosh(d), s = Math.sinh(d); return [c, 0, s, 0, 1, 0, s, 0, c]; };
/**
 * The slide by the arc length u along the HOROCYCLE through the origin that is tangent to the x axis there and has
 * its centre at the ideal point below, (0, -1, 1): the parabolic motion that keeps that ideal point. What tx is to a
 * line, this is to a horocycle. In these coordinates a point p has the level p[1] + p[2] (1 on the horocycle, more
 * outside it, e^h at the distance h outside) and stands at p[0] / (p[1] + p[2]) along it.
 */
export const horo = (u) => { const h = (u * u) / 2; return [1, u, u, -u, 1 - h, -h, u, h, 1 + h]; };
/** The slide by h along the y axis (up, for h > 0). */
export const ty = (h) => { const c = Math.cosh(h), s = Math.sinh(h); return [1, 0, 0, 0, c, s, 0, s, c]; };
/** The mirror in the line with unit normal n. */
export function reflect(n) {
  const a = n[0], b = n[1], c = n[2];
  return [1 - 2 * a * a, -2 * a * b, 2 * a * c, -2 * b * a, 1 - 2 * b * b, 2 * b * c, -2 * c * a, -2 * c * b, 1 + 2 * c * c];
}

// ---- frames
export const posOf = (F) => [F[2], F[5], F[8]];
export const headOf = (F) => [F[0], F[3], F[6]];
export const leftOf = (F) => [F[1], F[4], F[7]];
/** The frame at the point p heading along the unit tangent t. */
export function frameAt(p, t) { const n = mcross(p, t); return [t[0], n[0], p[0], t[1], n[1], p[1], t[2], n[2], p[2]]; }
/** The unit tangent at p toward q (q another point, not p). */
export function tangentToward(p, q) {
  const c = mdot(p, q), v = [q[0] + c * p[0], q[1] + c * p[1], q[2] + c * p[2]];
  return unitLn(v);
}
export const frameToward = (p, q) => frameAt(p, tangentToward(p, q));
/** The turn by the angle a about the point p (counter-clockwise). */
export function turnAbout(p, a) {
  // any frame at p will do
  const t = Math.abs(p[0]) + Math.abs(p[1]) < 1e-14 ? [1, 0, 0] : unitLn([p[2] * p[0], p[2] * p[1], p[0] * p[0] + p[1] * p[1]]);
  const F = frameAt(p, t);
  return mul(mul(F, rot(a)), inv(F));
}

// ---- measuring
/** The distance between two points (from the difference of the two, so that it is exact for near points too). */
export function dist(p, q) { const a = p[0] - q[0], b = p[1] - q[1], c = p[2] - q[2], m = a * a + b * b - c * c; return 2 * Math.asinh(Math.sqrt(m > 0 ? m : 0) / 2); }
/** The signed distance of the point p from the line n (positive on the side n points to). */
export const side = (p, n) => Math.asinh(mdot(p, n));
/** The foot of the perpendicular from p on the line n. */
export function footOn(p, n) { const s = mdot(p, n); return unitPt([p[0] - s * n[0], p[1] - s * n[1], p[2] - s * n[2]]); }
/**
 * The area of the triangle a b c, with its sign: positive when a, b, c come counter-clockwise.
 * tan(area / 2) = det[a b c] / (1 + cosh ab + cosh bc + cosh ca).
 */
export function triArea(a, b, c) {
  const d = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  return 2 * Math.atan2(d, 1 - mdot(a, b) - mdot(b, c) - mdot(c, a));
}
/** The slide along the line from a to b that carries a to b (the identity if they are one point). */
export function slide(a, b) {
  const d = dist(a, b);
  if (!(d > 1e-12)) return I3.slice();
  const F = frameToward(a, b);
  return mul(mul(F, tx(d)), inv(F));
}
/**
 * One step of a drag that turns nothing. The finger went down at `anchor` and has come from a to b (points of the
 * picture). A drag is to be, all the way, ONE slide: the one that carries what was under the finger at the anchor to
 * where the finger is now. This step is the motion from the slide anchor -> a to the slide anchor -> b: the slide
 * a -> b, after a turn about a by the area of the triangle anchor, a, b. Slides alone, step after step, add up to a
 * turn by the area the finger goes round (a circle 100 px across near the middle of a disc 940 px wide: 34 degrees);
 * with the turns, a finger that comes back to where it was leaves the picture as it was.
 */
export function dragStep(anchor, a, b) {
  const T = slide(a, b), area = anchor ? triArea(anchor, a, b) : 0;
  return Math.abs(area) > 1e-15 ? mul(T, turnAbout(a, area)) : T;
}
/** The line through two points, walked from a to b. */
export const lineThrough = (a, b) => leftOf(frameToward(a, b));
/** Where two crossing lines meet. */
export const meet = (n1, n2) => unitPt(mcross(n1, n2));
/** The distance between two lines that do not meet (0 if they do). */
export const lineGap = (n1, n2) => Math.acosh(Math.max(1, Math.abs(mdot(n1, n2))));
/** The common perpendicular of two lines that do not meet, as a unit normal (its sign is arbitrary). */
export const commonPerp = (n1, n2) => unitLn(mcross(n1, n2));
/** The coordinate along a frame's own line of the point x on it. */
export function coordOn(F, x) { const Fi = inv(F), y = apply(Fi, x); return Math.atanh(Math.max(-1 + 1e-16, Math.min(1 - 1e-16, y[0] / y[2]))); }
/** The point at the coordinate s on a frame's own line. */
export const pointOn = (F, s) => apply(F, [Math.sinh(s), 0, Math.cosh(s)]);

// ---- horocycles: a null vector X (X[2] > 0) is an ideal point AND one horocycle round it, { x : -<x, X> = 1 }
/** How far the point p is outside the horocycle of X (negative inside). */
export const horoDist = (p, X) => Math.log(Math.max(1e-300, -mdot(p, X)));
/** Where the line from the point q to the ideal point of X meets the horocycle of X. */
export function horoFoot(q, X) { const Q = -mdot(q, X), k = 1 / Q, b = (1 - k * k) / 2; return [q[0] * k + b * X[0], q[1] * k + b * X[1], q[2] * k + b * X[2]]; }
/** Where the line between the ideal points of X and Y meets the horocycle of X. */
export function horoFootTo(X, Y) { const k = -1 / mdot(X, Y); return [X[0] / 2 + k * Y[0], X[1] / 2 + k * Y[1], X[2] / 2 + k * Y[2]]; }
/** The point of the line n nearest to the horocycle of X (the foot on n of the perpendicular from X's ideal point). */
export function horoNearOn(n, X) { const s = mdot(X, n), k = 1 / Math.abs(s); return [(X[0] - s * n[0]) * k, (X[1] - s * n[1]) * k, (X[2] - s * n[2]) * k]; }
/**
 * A point of the plane that tells the horocycle of X from every other (X -> that point is one to one, and near
 * horocycles give near points): for lists that must hold each horocycle once. (Not the horocycle's point nearest
 * the origin: two horocycles that touch at the origin share that one.)
 */
export const horoMark = (X) => unitPt([X[0], X[1], X[2] + 1]);
/** The frame at the point a of X's horocycle that heads along the horocycle with the horoball on its right. */
export function horoFrame(a, X) { return frameAt(a, mcross(a, X)); }

// ---- the Poincare disc
export const toDisc = (p) => { const k = 1 / (1 + p[2]); return [p[0] * k, p[1] * k]; };
export function fromDisc(x, y) { const r2 = x * x + y * y, k = 1 / (1 - r2); return [2 * x * k, 2 * y * k, (1 + r2) * k]; }
/** The motion that carries the point p to the origin, sliding along the line that joins them. */
export function toOrigin(p) {
  const x = p[0], y = p[1], z = p[2], k = 1 / (z + 1);
  return [1 + x * x * k, x * y * k, -x, x * y * k, 1 + y * y * k, -y, -x, -y, z];
}
export const fromOrigin = (p) => inv(toOrigin(p));

export function matDiff(A, B) { let d = 0; for (let i = 0; i < 9; i++) d = Math.max(d, Math.abs(A[i] - B[i])); return d; }
/**
 * Bring a matrix that has drifted back onto the group: its columns (heading, left normal, position) are made
 * orthonormal for < , > again, the position first. An orientation-reversing motion stays one.
 */
export function tidy(M) {
  const p = unitPt([M[2], M[5], M[8]]);
  let t = [M[0], M[3], M[6]];
  const c = mdot(t, p);
  t = unitLn([t[0] + c * p[0], t[1] + c * p[1], t[2] + c * p[2]]);
  let n = mcross(p, t);
  if (det(M) < 0) n = neg(n);
  return [t[0], n[0], p[0], t[1], n[1], p[1], t[2], n[2], p[2]];
}
