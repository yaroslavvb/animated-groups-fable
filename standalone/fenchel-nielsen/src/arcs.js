// arcs.js — a line of the hyperbolic plane, laid into a canvas path as the arc of a circle it is.
//
// His note of Thu 3 Dec 2026, late: "when scrolling, my lines are kind of broken ... Find a way to keep lines looking
// smooth and round without sacrificing speed performance". A line of the pattern (a mirror, a stretch of a crown's
// mirror from corner to corner, the cut that would be made) is an arc of a circle in the Poincaré disc and in the
// half-plane. Until then disc.js laid it into its path as straight pieces: 40 of them for a mirror at rest and, since
// the motion's level of detail of that evening, 6 while the picture moved, which showed as a line with corners in it
// and a short arc near the rim as half a hexagon. Laid as the arc itself it is one piece: less to build and to stroke
// than the six were, and round at any speed, so nothing about a line changes when the picture starts or stops.
//
// Screen coordinates throughout: x to the right, y DOWN, in px. The disc has its middle at (cx, cy) and radius Rpx; a
// point (p0, p1, p2) of the hyperboloid stands at (cx + Rpx p0 / (1 + p2), cy − Rpx p1 / (1 + p2)).

/** Below this much of its circle's diameter a chord's arc is laid as a parabola (see arcOn). */
export const FLAT = 0.06;

/**
 * From where the path stands, (ax, ay), on to (bx, by) along the circle about (Cx, Cy) with radius R, the short way
 * round (a stretch of a line is never half of its circle).
 *
 * A circle too large to hand to the canvas as it is, its centre millions of pixels away where a canvas has no
 * fractions of a pixel left, is laid as the parabola through the same two points with the same tangents there: for
 * a chord under FLAT of the diameter that is within chord · FLAT³ / 16 of the circle, a fortieth of a pixel for a
 * chord of 2000 px. One with no bend to speak of, or with numbers that are none, is laid as the straight line.
 * Returns what it laid: 'line', 'quad' or 'arc' (for the tests).
 */
export function arcOn(path, ax, ay, bx, by, Cx, Cy, R) {
  const chord = Math.hypot(bx - ax, by - ay), q = chord / (2 * R);
  if (!(q > 1e-9) || !(q <= 1.0001)) { path.lineTo(bx, by); return 'line'; }
  if (q < FLAT) {
    const mx = (ax + bx) / 2, my = (ay + by) / 2, t = (q * q) / (1 - q * q);
    path.quadraticCurveTo(mx + (mx - Cx) * t, my + (my - Cy) * t, bx, by);
    return 'quad';
  }
  // (the canvas turns clockwise on the screen as its angle grows, y being down: the short way from a to b is that
  // way round when b lies clockwise of a as seen from the middle, and the other way round when it does not)
  path.arc(Cx, Cy, R, Math.atan2(ay - Cy, ax - Cx), Math.atan2(by - Cy, bx - Cx), (ax - Cx) * (by - Cy) - (ay - Cy) * (bx - Cx) < 0);
  return 'arc';
}

/**
 * The whole line with the normal n (n0² + n1² − n2² = 1; any positive multiple will do) in the disc, from rim to
 * rim: { ax, ay, bx, by, Cx, Cy, R }, or null if n is the normal of no line.
 *
 * It lies on the circle about (n0, n1) / n2 with radius 1 / |n2|, which meets the rim at right angles, and its two
 * ends on the rim are (n0 n2 ∓ n1, n1 n2 ± n0) / (1 + n2²): no angle is worked out. A line through the middle
 * (n2 = 0) has no circle; its R is then infinite and arcOn lays it straight.
 */
export function discLine(n, cx, cy, Rpx) {
  let n0 = n[0], n1 = n[1], n2 = n[2];
  const nn = n0 * n0 + n1 * n1 - n2 * n2;
  if (!(nn > 1e-12)) return null;
  if (Math.abs(nn - 1) > 1e-9) { const k = 1 / Math.sqrt(nn); n0 *= k; n1 *= k; n2 *= k; }
  const h2 = 1 + n2 * n2;
  return {
    ax: cx + (Rpx * (n0 * n2 - n1)) / h2, ay: cy - (Rpx * (n1 * n2 + n0)) / h2,
    bx: cx + (Rpx * (n0 * n2 + n1)) / h2, by: cy - (Rpx * (n1 * n2 - n0)) / h2,
    Cx: cx + (Rpx * n0) / n2, Cy: cy - (Rpx * n1) / n2, R: Rpx / Math.abs(n2),
  };
}

/** The whole line with the normal n, laid into the path of the disc: a move to one end on the rim, and the arc. */
export function traceDiscLine(path, n, cx, cy, Rpx) {
  const L = discLine(n, cx, cy, Rpx);
  if (!L) return null;
  path.moveTo(L.ax, L.ay);
  return arcOn(path, L.ax, L.ay, L.bx, L.by, L.Cx, L.Cy, L.R);
}
