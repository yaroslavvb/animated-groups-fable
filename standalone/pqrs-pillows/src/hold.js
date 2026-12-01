// hold.js — what a moving slider leaves where it is in the Pattern pane: the pillow under the middle of the view.
// Pure: no DOM.
//
// His ask (Mon 30 Nov 2026, with a picture of a Twist playing on 3333 after the pattern had been slid): "The
// animation, as I'm twisting, sometimes becomes unreasonably fast at the edges, but then I jiggle it around, and the
// position and speed become normal. Improve the consistency of the animation. I think it has to do with how I'm doing
// the centering, so improve the centering so that maybe the thing in the center moves the least."
//
// WHAT A TWIST DOES TO THE PATTERN. The lifts of the cut's loop part the plane. Each part is the pattern of ONE
// pillow: a copy of its seal, and every turn of it about the pillow's two cone points. A Twist changes nothing
// inside a part: the parts slide along the loops between them, each as a whole. So one part can stay exactly where
// it is on the screen, and then the part across one loop goes by at the Twist's own pace, the part across two loops
// faster, and so on outward (and what is far in the disc is small, and looks faster still).
//
// WHICH PART STAYED, till now: the one the pane's outline was on, which is the tile that was under the middle of the
// view when the pattern was last slid a long way; the outline only follows the view once it is nearly out of sight
// (0.77 of the disc's radius from the middle). Slide the pattern a little and the part that stayed was out by the
// rim, with the middle of the picture several loops away from it: that was the "unreasonably fast". A longer slide
// moved the outline, and the speed was "normal" again.
//
// NOW: at every step of a slider the part under THE MIDDLE OF THE VIEW stays. It is found from the tile under the
// middle (the engine's tile holds the loop once, as one chord: the chord parts the tile into the stretch of the first
// pair's pillow and the stretch of the second pair's), and it is held by its SEAL: the seal's middle and its
// direction stay where they are on the screen. For a Twist that is the whole part, exactly (it is rigid). For a
// Length it is the natural thing to hold of a pillow that changes shape. Where the middle of the view is on the loop
// itself, the first pair's side stays (as on the Surface pane, where the first pair's cap stays and the other turns).
//
// Each choice is one-sided on purpose: a whole turn of the Twist then brings the picture back (the part that stayed
// is the same part, and the others have gone on by whole turns of the loop). Sharing the slide between the two
// sides of a loop under the middle would halve the speed there, and after a whole turn the picture would be the same
// pattern half a loop along: it was not done.
//
//   holdFor(from, to, focus) -> { K, part, tile, slot }
//     from, to   the models of the two states (handles.js buildPatternModel, or pattern-glue.js pairModel): the same
//                cut, the slider's numbers before and after; from: { D, A, home, activeCut }, to: { home }
//                (home: the four cone points' homes in the engine's frame, the cut's first pair first; activeCut:
//                the two ends of the loop's chord in the tile)
//     focus      the point of from's frame at the middle of the view (the view's V carries it to the origin)
//     K          the motion (row-major 9, of from's plane) by which the view goes on: V' = V . K shows the new
//                pattern with the part under the middle where it was
//     part       'first' | 'second': whose pillow that part is (the cut's first pair's, or the second's)
//     tile       the motion of from's pattern that carries the engine's tile onto the tile under the middle
//     slot       0 | 2: where that pair's two homes are in `home` (slot and slot + 1)
//   Returns null where the two models are not of one kind, or have no loop.

import { locateTilePSU } from '../../two-features-two-handles/src/pattern-ext.js';
import { psuToSO21, invH } from '../../two-features-two-handles/src/handles.js';
import { mul, apply, inv, I3 } from '../../classification-of-surfaces/src/sym/geom.js';

// On the loop to within this (a distance of the pattern), the middle of the view counts as on the loop: the first
// pair's side stays. (Rounding is 1e-12; a view is never nearer than that by intent.)
const ON_THE_LOOP = 1e-7;

/** Which side of the line from a to b the point p is on, and how far: positive on the left (H: the sinh of the distance). */
function sideOf(G, p, a, b) {
  const F = G.frame(a, b);
  return G.kind === 'H' ? p[0] * F[1] + p[1] * F[4] - p[2] * F[7] : (p[0] - a[0]) * F[1] + (p[1] - a[1]) * F[4];
}

/**
 * The motion of the pattern that carries the engine's tile onto the tile the point lies in. (A point on the border
 * of the engine's own tile is in that tile: the view opens on the middle of a seal, which is one of its sides.)
 */
function tileAt(model, p) {
  const { D, A } = model, G = D.G;
  if (!D.n) return I3.slice();
  if (G.kind === 'H') return psuToSO21(locateTilePSU(D, A, [p[0] / (1 + p[2]), p[1] / (1 + p[2])]).g);
  // the plane: from tile to tile, over the side the point lies farthest beyond (the tile is convex, its corners
  // go round counter-clockwise, and A.maps[i] carries it onto its neighbour over side i)
  let M = I3.slice();
  for (let guard = 0; guard < 400; guard++) {
    const q = apply(inv(M), p);
    let over = -1, worst = -1e-9;
    for (let i = 0; i < D.n; i++) { const s = sideOf(G, q, D.verts[i], D.verts[(i + 1) % D.n]); if (s < worst) { worst = s; over = i; } }
    if (over < 0) break;
    M = mul(M, A.maps[over]);
  }
  return M;
}

export function holdFor(from, to, focus) {
  if (!from || !to || !from.D || !to.D || !from.home || !to.home || from.home.length < 4 || to.home.length < 4) return null;
  const G = from.D.G, kind = G.kind;
  if (kind !== to.D.G.kind || (kind !== 'H' && kind !== 'E') || !from.activeCut) return null;
  const back = kind === 'H' ? invH : inv, [a, b] = from.activeCut;
  const tile = tileAt(from, focus), c0 = apply(back(tile), focus);
  // the two seals' middles, the chord between them, and where the middle of the view is
  const mid = (h, i) => G.mix(h[i], h[i + 1], 0.5);
  const sFirst = sideOf(G, mid(from.home, 0), a, b), sSecond = sideOf(G, mid(from.home, 2), a, b), s0 = sideOf(G, c0, a, b);
  // (a pair of 2s lies ON the loop, which is then its own seal gone over twice: the tile lies all on the other
  // pair's side, and that pair's pillow is the part)
  let part = 'first';
  if (Math.abs(sFirst) < ON_THE_LOOP && Math.abs(sSecond) >= ON_THE_LOOP) part = 'second';
  else if (Math.abs(sSecond) >= ON_THE_LOOP && s0 * Math.sign(sSecond) > ON_THE_LOOP) part = 'second';
  // the seal of that pair, before and after: its middle and the way it points
  const i = part === 'first' ? 0 : 2;
  const beta = G.fit(mid(from.home, i), from.home[i + 1], mid(to.home, i), to.home[i + 1]);
  return { K: mul(tile, back(beta)), part, tile, slot: i };
}
