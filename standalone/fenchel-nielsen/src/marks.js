// marks.js — the crystallographers' marks for the points of a pattern.
//
// His note, Thu 3 Dec 2026: "The labels of features like T3, P3, they should appear only when I'm in the decompose
// tab. Also, use crystallographic symbols like in https://spacesheep.dev/@yaroslavvb/classification-of-surfaces to
// mark the location of those features".
//
// The pattern of Classification of Surfaces marks a point of order n as crystallographers draw it: a lens for
// order 2, then a triangle, a square, a pentagon ... (its src/sym/pattern.js, markShape: the shape here is that
// one, measure for measure). A point of no finite order (a cusp, an end of a handle) has no such mark: a dot.
//
// Which way a mark is turned: with the point's own frame (commas.js, framesOf: the frame its comma is printed in).
// That frame is carried along by every Length and Twist without a jump, and a Cut leaves it where it is (retie), so
// a mark never turns at a stroke. Every copy of the point is turned as the pattern's own motions turn it: the marks
// have the pattern's symmetry, and no more (an n-gon at a point of order n).

const TAU = 2 * Math.PI;
/** A mark's radius on the screen is at most this (px), as in the pattern of Classification of Surfaces. */
export const MARK_MAX = 6.5;
/**
 * A mark's radius (px) where the picture shows `k` px to a unit of length (disc.js, scaleAt): a tenth of a unit, and
 * no more than MARK_MAX. So the copies about the middle of a picture are all of one size, as on that page, and the
 * ones towards the rim shrink with everything else there.
 */
export const markRadius = (k) => Math.max(0.7, Math.min(MARK_MAX, 0.1 * k));
/** Is it an order a mark is drawn for? (2, 3, 4, ...; not a cusp's, not an end of a handle) */
export const marked = (n) => Number.isFinite(n) && n >= 2;
/** A triangle is drawn a little larger than the other polygons, a lens longer than it is wide (see markShape). */
export const cornerRadius = (n, r) => r * (n === 3 ? 1.25 : 1.08);
export const LENS_LONG = 1.25, LENS_WIDE = 0.95;

/**
 * A marked point's shape, added to a path (a Path2D or a canvas's context): a lens for order 2 (its long axis along
 * `ang`), else a regular n-gon with a corner along `ang`. r: the mark's radius, px; ang: on the screen (y down).
 */
export function markShape(path, n, x, y, r, ang) {
  if (n === 2) {
    const ux = Math.cos(ang), uy = Math.sin(ang), a1 = LENS_LONG * r, w = LENS_WIDE * r;
    path.moveTo(x + a1 * ux, y + a1 * uy);
    path.quadraticCurveTo(x - w * uy, y + w * ux, x - a1 * ux, y - a1 * uy);
    path.quadraticCurveTo(x + w * uy, y - w * ux, x + a1 * ux, y + a1 * uy);
  } else {
    const rr = cornerRadius(n, r);
    for (let k = 0; k < n; k++) { const a = ang + (TAU * k) / n, qx = x + rr * Math.cos(a), qy = y + rr * Math.sin(a); if (k) path.lineTo(qx, qy); else path.moveTo(qx, qy); }
  }
  path.closePath();
}

/**
 * Which way the mark at one copy of a point is turned on the screen (radians, y down).
 *   hyp   the Poincare disc (true) or the plane
 *   T     the copy's frame (pattern.js scene: it carries the point's own pair of pants there)
 *   C     the point's own frame in that pair of pants (framesOf), or null: T's own heading
 *   p     where the copy is (a point of the hyperboloid, or of the plane)
 * The heading is the first column of T C, a tangent vector at p. The disc keeps angles, so its picture there is
 * that vector pushed through the disc's map (x, y) = (p0, p1) / (1 + p2).
 */
export function markAngle(hyp, T, C, p) {
  const c0 = C ? C[0] : 1, c3 = C ? C[3] : 0, c6 = C ? C[6] : 0;
  const v0 = T[0] * c0 + T[1] * c3 + T[2] * c6, v1 = T[3] * c0 + T[4] * c3 + T[5] * c6;
  if (!hyp) return Math.atan2(-v1, v0);
  const v2 = T[6] * c0 + T[7] * c3 + T[8] * c6, w = 1 + p[2];
  return Math.atan2(-(v1 * w - p[1] * v2), v0 * w - p[0] * v2);
}

/**
 * The same shape as an SVG path, about (0, 0), for a mark that stands in a line of text or beside a name (the
 * figure's tips), as it is printed in a table of symbols: a lens lying on its side, a triangle or a pentagon with a
 * corner up, a square or a hexagon standing on a side.
 */
export function markPath(n, r) {
  const f = (v) => String(Math.round(v * 100) / 100);
  if (n === 2) { const a1 = LENS_LONG * r, w = LENS_WIDE * r; return `M${f(a1)} 0Q0 ${f(w)} ${f(-a1)} 0Q0 ${f(-w)} ${f(a1)} 0Z`; }
  const rr = cornerRadius(n, r), pts = [];
  const a0 = -Math.PI / 2 + (n % 2 ? 0 : Math.PI / n);
  for (let k = 0; k < n; k++) { const a = a0 + (TAU * k) / n; pts.push(f(rr * Math.cos(a)) + ' ' + f(rr * Math.sin(a))); }
  return 'M' + pts.join('L') + 'Z';
}
