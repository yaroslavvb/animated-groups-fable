// sheet.js — the arithmetic of the plane's sheet (pattern.js draws a pattern on the plane once, on a canvas wider than
// its pane, and lays that sheet down where the pattern is): the pattern's periods, and where a sheet that was drawn
// for one view lies for another. Nothing here touches a canvas, so it can be tested as it is (test/smooth.test.js).
//
// A view is a 3x3 of the plane, [a b x; c d y; 0 0 1] row by row: what it does to the tile's own coordinates before
// they are put on the screen (x to the right, y up, R px to a unit). A pattern's picture under a view V is the same
// as under V g for any g of its group. So if V g = T Vc for a slide T, the picture of V is the picture of Vc slid by T.

import { mul } from './geom.js';

/** A name for how a 3x3 turns the plane (its 2x2), good to four places. */
export const linKey = (a, b, c, d) => [a, b, c, d].map((x) => Math.round(x * 1e4) + 0).join(',');

/**
 * From the tiles round the middle (orbifold.js tiles(): [{ M }]): the pattern's two shortest slides onto itself that
 * are not along one line (v1, v2: [x, y, length]: they span all of its slides), and for every way the pattern can be
 * turned or turned over onto itself, one element of the group that does it (reps: linKey -> M).
 * null: no two such slides among these tiles.
 */
export function periods(tiles) {
  const reps = new Map(), slides = [];
  for (const t of tiles) {
    const M = t.M, k = linKey(M[0], M[1], M[3], M[4]);
    if (!reps.has(k)) reps.set(k, M);
    if (Math.abs(M[0] - 1) + Math.abs(M[1]) + Math.abs(M[3]) + Math.abs(M[4] - 1) < 1e-6) { const l = Math.hypot(M[2], M[5]); if (l > 1e-6) slides.push([M[2], M[5], l]); }
  }
  slides.sort((a, b) => a[2] - b[2]);
  const v1 = slides[0], v2 = v1 && slides.find((v) => Math.abs(v1[0] * v[1] - v1[1] * v[0]) > 1e-6 * v1[2] * v[2]);
  return v2 ? { v1, v2, reps } : null;
}

/** The two periods on the screen under the view V, in px with y down: [[x, y], [x, y]]. */
export const periodsOnScreen = (per, V, R) => [per.v1, per.v2].map((v) => [R * (V[0] * v[0] + V[1] * v[1]), -R * (V[3] * v[0] + V[4] * v[1])]);

/**
 * Where the picture of the view V lies from the picture of the view Vc: [dx, dy] in px (y down), less whole periods,
 * so each way it is within half a period. s: periodsOnScreen(per, Vc, R). null if V is not Vc slid, and turned by the
 * group (then the sheet has to be drawn again).
 */
export function sheetOffset(V, Vc, s, reps, R) {
  // the view may have been turned by the group since the sheet was drawn: the element g for which V g is turned as Vc is
  const g = reps.get(linKey(V[0] * Vc[0] + V[3] * Vc[3], V[0] * Vc[1] + V[3] * Vc[4], V[1] * Vc[0] + V[4] * Vc[3], V[1] * Vc[1] + V[4] * Vc[4]));
  if (!g) return null;
  const U = mul(V, g);
  if (Math.abs(U[0] - Vc[0]) + Math.abs(U[1] - Vc[1]) + Math.abs(U[3] - Vc[3]) + Math.abs(U[4] - Vc[4]) > 1e-6) return null;
  let dx = R * (U[2] - Vc[2]), dy = -R * (U[5] - Vc[5]);
  const [s1, s2] = s, d = s1[0] * s2[1] - s1[1] * s2[0];
  if (!(Math.abs(d) > 1e-9)) return null;
  const a = Math.round((dx * s2[1] - dy * s2[0]) / d), b = Math.round((s1[0] * dy - s1[1] * dx) / d);
  dx -= a * s1[0] + b * s2[0]; dy -= a * s1[1] + b * s2[1];
  return Number.isFinite(dx) && Number.isFinite(dy) ? [dx + 0, dy + 0] : null;      // + 0: no minus zero
}

/** How far the sheet must reach beyond the pane each way, in px, for any offset sheetOffset() can give: [mx, my]. */
export const sheetMargin = (s) => [0.5 * (Math.abs(s[0][0]) + Math.abs(s[1][0])) + 2, 0.5 * (Math.abs(s[0][1]) + Math.abs(s[1][1])) + 2];

/**
 * The tile of a list whose middle a view puts nearest the middle of the screen, if that is nearer than the view's own
 * tile: its M; else null. at: the tile's middle in its own coordinates. (The pane walks from tile to tile across
 * edges to keep its list centred, and that walk can stand still on the plane: this is where it goes then.)
 */
export function nearerTile(V, tiles, at) {
  const far = (M) => { const x = M[0] * at[0] + M[1] * at[1] + M[2] * at[2], y = M[3] * at[0] + M[4] * at[1] + M[5] * at[2]; return x * x + y * y; };
  let near = null, bd = far(V) - 1e-9;
  for (const t of tiles) { const d = far(mul(V, t.M)); if (d < bd) { bd = d; near = t.M; } }
  return near;
}
