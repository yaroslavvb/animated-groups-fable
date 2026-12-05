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
/**
 * A mark's radius on the screen is at most this (px). The pattern of Classification of Surfaces has 6.5, and so had
 * this page for an hour; his note the same evening, Thu 3 Dec 2026: "crystallographic generator symbols right now are
 * too prominent, maybe make them a little smaller or faded". Both: a quarter smaller, and at half strength.
 */
export const MARK_MAX = 5;
/** How strong a mark's ink is: the picture is the chainmail's, and the marks say where its points are, quietly. */
export const MARK_FADE = 0.5;
/** A mark's radius on the surface is at most this (0.08 of a unit of length), and at least MARK_UNIT_MIN. */
export const MARK_UNIT = 0.08, MARK_UNIT_MIN = 0.025;
/** Of the way from a point to the nearest wall of its cell, a mark's radius takes this share at most. */
export const MARK_ROOM = 0.25;
/**
 * A mark's radius (px) where the picture shows `k` px to a unit of length (disc.js, scaleAt): `unit` of a unit
 * (MARK_UNIT, or less where the point has little room: markUnits), and no more than MARK_MAX. So the copies about the
 * middle of a picture are all of one size, as on that page, and the ones towards the rim shrink with everything else
 * there.
 */
export const markRadius = (k, unit = MARK_UNIT) => Math.max(0.7, Math.min(MARK_MAX, unit * k));

/**
 * How large each point's mark may be, on the surface: MARK_ROOM of the way to the nearest wall of its cell, taken as
 * half the way to the nearest other marked point of the picture's list (a copy of another cone point or of itself, a
 * mirror's corner), and MARK_UNIT at most. (A cusp and a handle's waist are listed by one place a turn, where their
 * commas stand: places of no meaning to a neighbour, so they are not counted. On 23∞ the cusp's stood 0.15 from the
 * point of order 3 and shrank its triangle to a speck.) On 3333 every point has room and its mark is 0.08 of a
 * unit; on 237, whose points of orders 2 and 3 are 0.28 apart, theirs are 0.036.
 * Read off the copy of each point nearest the picture's middle; every copy has the same answer, and it moves smoothly
 * with every Length and Twist, so no mark changes size at a stroke.
 *   cones   the picture's list [{ f, p, port?, corner? }] (p: a point of the hyperboloid, or of the plane)
 *   count   how many features and corners there are
 *   hyp     the disc (true) or the plane
 * Returns [unit for f = 0 .. count - 1] (MARK_UNIT for one that has no copy in the list).
 */
export function markUnits(cones, count, hyp) {
  const first = new Array(count).fill(null), units = new Array(count).fill(MARK_UNIT);
  const off = hyp ? (p) => p[2] : (p) => p[0] * p[0] + p[1] * p[1];
  for (const c of cones) { if (c.port && !c.corner) continue; const b = first[c.f]; if (!b || off(c.p) < off(b.p)) first[c.f] = c; }
  for (let f = 0; f < count; f++) {
    const c = first[f];
    if (!c) continue;
    const p = c.p;
    let best = Infinity;
    if (hyp) { for (const e of cones) { if (e === c || (e.port && !e.corner)) continue; const q = e.p, B = p[2] * q[2] - p[0] * q[0] - p[1] * q[1]; if (B > 1 + 1e-9 && B < best) best = B; } }
    else for (const e of cones) { if (e === c || (e.port && !e.corner)) continue; const q = e.p, B = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (B > 1e-12 && B < best) best = B; }
    if (best === Infinity) continue;
    const d = hyp ? Math.acosh(best) : Math.sqrt(best);
    units[f] = Math.max(MARK_UNIT_MIN, Math.min(MARK_UNIT, (MARK_ROOM * d) / 2));
  }
  return units;
}
/** Is it an order a mark is drawn for? (2, 3, 4, ...; not a cusp's, not an end of a handle) */
export const marked = (n) => Number.isFinite(n) && n >= 2;
/** Orders at or above this render as a clean ring (plus crisp integer badge when radius >= MARK_BADGE_R). */
export const MARK_RING_MIN = 10;
/** Minimum screen radius (px) at which an integer badge ('13', '30') is drawn inside/over a ring mark. */
export const MARK_BADGE_R = 1.5;
/** Does this order render as a ring (+ optional integer badge) instead of an n-gon? */
export const isRingOrder = (n) => marked(n) && n >= MARK_RING_MIN;
/** A triangle is drawn a little larger than the other polygons, a lens longer than it is wide (see markShape). */
export const cornerRadius = (n, r) => r * (n === 3 ? 1.25 : 1.08);
export const LENS_LONG = 1.25, LENS_WIDE = 0.95;

/**
 * A marked point's shape, added to a path (a Path2D or a canvas's context): a lens for order 2 (its long axis along
 * `ang`), a regular n-gon with a corner along `ang` for 3..9, and a clean hollow ring for n >= 10 (opposite-winding
 * outer and inner circles so nonzero fill draws a crisp ring without overlapping a 30-gon's edges).
 * r: the mark's radius, px; ang: on the screen (y down).
 */
export function markShape(path, n, x, y, r, ang) {
  if (n === 2) {
    const ux = Math.cos(ang), uy = Math.sin(ang), a1 = LENS_LONG * r, w = LENS_WIDE * r;
    path.moveTo(x + a1 * ux, y + a1 * uy);
    path.quadraticCurveTo(x - w * uy, y + w * ux, x - a1 * ux, y - a1 * uy);
    path.quadraticCurveTo(x + w * uy, y - w * ux, x + a1 * ux, y + a1 * uy);
    path.closePath();
  } else if (n >= MARK_RING_MIN) {
    const ro = cornerRadius(n, r), ri = ro * 0.56;
    if (typeof path.arc === 'function') {
      path.moveTo(x + ro, y);
      path.arc(x, y, ro, 0, TAU, false);
      path.closePath();
      path.moveTo(x + ri, y);
      path.arc(x, y, ri, 0, TAU, true);
      path.closePath();
    } else {
      const segs = 24;
      for (let k = 0; k < segs; k++) { const a = (TAU * k) / segs, qx = x + ro * Math.cos(a), qy = y + ro * Math.sin(a); if (k) path.lineTo(qx, qy); else path.moveTo(qx, qy); }
      path.closePath();
      for (let k = segs - 1; k >= 0; k--) { const a = (TAU * k) / segs, qx = x + ri * Math.cos(a), qy = y + ri * Math.sin(a); if (k === segs - 1) path.moveTo(qx, qy); else path.lineTo(qx, qy); }
      path.closePath();
    }
  } else {
    const rr = cornerRadius(n, r);
    for (let k = 0; k < n; k++) { const a = ang + (TAU * k) / n, qx = x + rr * Math.cos(a), qy = y + rr * Math.sin(a); if (k) path.lineTo(qx, qy); else path.moveTo(qx, qy); }
    path.closePath();
  }
}

/**
 * Draw a clean ring + crisp integer badge ('13', '30', ...) for orders n >= MARK_RING_MIN at readable radius
 * (r >= MARK_BADGE_R). Returns true if the badge was drawn, or false when n < 10 or r < MARK_BADGE_R (the caller
 * draws the plain ring via markShape when small).
 */
export function markBadge(ctx, n, x, y, r, ink, bg = null) {
  if (!isRingOrder(n) || !(r >= MARK_BADGE_R)) return false;
  const label = String(Math.round(n));
  const br = Math.max(r * 1.85, label.length >= 2 ? 7.8 : 6.4);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, br, 0, TAU);
  if (bg) { ctx.fillStyle = bg; ctx.fill(); }
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.15, Math.min(1.55, r * 0.28));
  ctx.stroke();
  ctx.fillStyle = ink;
  const fontPx = Math.max(7.2, Math.min(10.5, br * (label.length >= 2 ? 0.92 : 1.15)));
  ctx.font = `600 ${fontPx.toFixed(1)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 0.45);
  ctx.restore();
  return true;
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
 * corner up, a square or a hexagon standing on a side, or a crisp ring for orders >= 10.
 */
export function markPath(n, r) {
  const f = (v) => String(Math.round(v * 100) / 100);
  if (n === 2) { const a1 = LENS_LONG * r, w = LENS_WIDE * r; return `M${f(a1)} 0Q0 ${f(w)} ${f(-a1)} 0Q0 ${f(-w)} ${f(a1)} 0Z`; }
  if (n >= MARK_RING_MIN) {
    const ro = cornerRadius(n, r), ri = ro * 0.56;
    const roS = f(ro), riS = f(ri), nroS = f(-ro), nriS = f(-ri);
    return `M${roS} 0A${roS} ${roS} 0 1 0 ${nroS} 0A${roS} ${roS} 0 1 0 ${roS} 0ZM${riS} 0A${riS} ${riS} 0 1 1 ${nriS} 0A${riS} ${riS} 0 1 1 ${riS} 0Z`;
  }
  const rr = cornerRadius(n, r), pts = [];
  const a0 = -Math.PI / 2 + (n % 2 ? 0 : Math.PI / n);
  for (let k = 0; k < n; k++) { const a = a0 + (TAU * k) / n; pts.push(f(rr * Math.cos(a)) + ' ' + f(rr * Math.sin(a))); }
  return 'M' + pts.join('L') + 'Z';
}

// The ink of the mirrors' lines: one place for the three renderers that draw them (disc.js on the 2D canvas, chain-gl.js
// and sphere-gl.js in WebGL), so that a line at rest and the same line in motion are one colour.
// By night it was near white, rgba(210,222,232,0.8), until his note of Sat 5 Dec 2026, 12:12, of ∗642 in the half-plane
// on his phone: "The white lines that are drawn in the Voronoi visualization, they're a little too bright. I think both
// the regular and the motion blurred one should be more subdued gray type". Toward the rim the lines of a kaleidoscope
// crowd, and where they crowd the picture takes the ink's own colour: that was a white band along the foot of the
// half-plane. It is a gray now, and the band a gray one. By day the ink is as it was, a slate on a light ground; over
// the Fluid and the Jets the lines were at half strength already, and are as they were.
export const MIRROR_INK = {
  night: [150, 160, 168, 0.62],
  day: [70, 84, 104, 0.75],
  nightFluid: [210, 222, 232, 0.44],
  dayFluid: [50, 64, 82, 0.4],
};
/** The ink as CSS. fluid: over the Fluid or the Jets. */
export const mirrorInk = (dark, fluid = false) => { const c = MIRROR_INK[(dark ? 'night' : 'day') + (fluid ? 'Fluid' : '')]; return `rgba(${c[0]},${c[1]},${c[2]},${c[3]})`; };
/** The ink as four numbers from 0 to 1, as the WebGL renderer takes a colour. */
export const mirrorInk4 = (dark) => { const c = MIRROR_INK[dark ? 'night' : 'day']; return [c[0] / 255, c[1] / 255, c[2] / 255, c[3]]; };
