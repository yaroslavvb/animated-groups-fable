// anchor.js — the tile under the middle of the view, found exactly, so that a view of the hyperbolic plane can be
// re-anchored on it after every step and never wander off.
//
// His note, Sat 28 Nov 2026 (week 48), on #sym&k=2323: "I continue scrolling very quickly. It just completely scrolls
// off and runs out of space and starts rendering empty. I used some tricks from [Two features, two handles] to figure
// out how to make sure I can scroll forever."
// The pane kept its list of tiles centred by walking from a tile to the neighbour whose middle is nearer the middle of
// the view. For a tile whose middle is not the same distance from all of its edges (2323's tile has six edges: its
// middle is 0.48 from four of them and 0.88 and 1.44 from the other two) that walk can stand still while the middle of
// the view is units away: after one fast frame (3.3 units) it did in two directions of eight. The view then ran on with
// nothing to anchor it, its matrix grew like e^distance, and within 150 ms of a fast scroll it was 17 units out and soon
// not a number: the graphics card's walk from the tile reached no pixel and the pane was blank. The build of 26 Nov did
// the same, at a moderate speed too.
// Two features, two handles finds the tile under the middle exactly (locateTilePSU: the straight walk across edges in
// the Klein model, the one the graphics card does for every pixel, here once a frame) and re-anchors on it. So does this.

import { psuToSO21, psuInv, locateTilePSU } from './gl/psu.js';

const isIdentity = (g) => !g[4] && Math.abs(g[0] - 1) < 1e-12 && Math.hypot(g[1], g[2], g[3]) < 1e-12;

/** Where a view of the hyperbolic plane puts the middle of the screen, in the pattern: V^-1 (0, 0, 1). V keeps the form
 *  x^2 + y^2 - z^2, so its inverse is J V^T J (J = diag(1, 1, -1)) and that point is (-V[6], -V[7], V[8]). */
export const viewMiddle = (V) => [-V[6], -V[7], V[8]];

/**
 * V: a view of the hyperbolic plane (3x3, pattern to view). Returns the element of the pattern's group that takes the
 * tile D to the tile under the middle of the view: { M, Minv, flip } (flip: it turns the plane over), or null when the
 * middle is in D already (or V is not a number). After V = V M and base = Minv base, the middle of the view lies in
 * V(D), so V moves the pattern no more than a tile's reach from the middle, however far the view has been slid.
 */
export function viewAnchor(V, D, A) {
  if (!D.n || !V.every(Number.isFinite) || !(V[8] >= 1)) return null;
  const p = viewMiddle(V), focus = [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
  const { g } = locateTilePSU(D, A, focus);
  if (isIdentity(g)) return null;
  return { M: psuToSO21(g), Minv: psuToSO21(psuInv(g)), flip: !!g[4] };
}
