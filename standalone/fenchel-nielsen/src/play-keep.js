// play-keep.js — the line a slide is on, under a hand (the hyperbolic plane in the disc and in Klein's disc). Pure.
//
// His note of Mon 7 Dec 2026, 19:46, at ∗237 in the disc with Play on: "the thing was rotating, but I just zoomed
// in, zoomed out, and then changed directions. That was unexpected."
//
// A zoom alone left the slide on its line. But two fingers that begin a pinch slide a little first (the page's
// record of that minute has one such slide, of 17 px, 150 ms before the pinch), and a slide of the picture by a hand
// made Play choose its line anew, from nothing: the shortest closed line nearest the middle, going leftward. That
// is another line than the one it was on, pointing another way; at ∗237 two such touches took the slide from going
// up, to going left, to going down.
//
// So under a hand the slide stays on its line:
//   - the line rides along with the picture while the hand moves it (the controller's `ride`), named at each step
//     from the foot of the middle on it (refoot);
//   - when the hand has let go, the slide goes on along that line: along the pattern's own closed line where the
//     carried one lies (snapTo). A carried line is known less and less well the further the picture slid along it:
//     two lines that part by 1e-12 are 0.04 apart 25 further on, and a flick of two fingers goes that far;
//   - only when the hand has carried the line far from the middle (tooFar: KEEP.far, or KEEP.more further than it
//     was) is a line chosen anew, and then in the sense the picture was going (inSenseOf). From where the line would
//     be that far, it rides no further: it stays where it is on the screen while the hand goes on, so that the
//     picture does not whirl about a line far away (the middle goes cosh of the distance as fast as the line's own
//     points: 27 times at 4).
// The half-plane is not touched: there the slide is the chart's own zoom, along a line upright through the middle,
// and a line is brought there anew each time, as before.
//
// A line is a frame F (hyp.js, frameAt): its columns are the line's direction, its normal, and a point of it. A step
// of the slide is F tx(by) F⁻¹.

import { ORIGIN, inv, mul, tx, tidy, footOn, mcross, frameAt } from './hyp.js';

/**
 * far:  the slide stays on a line that is no further than this from the middle of the picture (hyperbolic length).
 *       At 1 the middle goes cosh 1 = 1.54 times as fast as the line's own points, on a curve.
 * more: or on one that the hand has carried no more than this much further from the middle than it was.
 * snap: a carried line is held to a line of the pattern that is no further than this from it (the two unit normals
 *       apart, in the picture's own numbers).
 */
export const KEEP = Object.freeze({ far: 1, more: 0.25, snap: 0.02 });

const fin = (M) => !!M && M.length === 9 && M.every(Number.isFinite);

/** Is a line that is d from the middle, and was `was` from it before the hand, too far for the slide to stay on? */
export const tooFar = (d, was = 0, K = KEEP) => !(Number.isFinite(d) && d <= Math.max(K.far, (Number.isFinite(was) ? was : 0) + K.more));

/**
 * Where the middle of the picture stands by the line of F: s, how far along the line the foot of the middle is from
 * the frame's own point; d, how far the middle is from the line.
 */
export function lineAt(F, Fi = inv(F)) {
  // (the middle in the frame's own coordinates is the third column of F⁻¹; the line is y = 0 there)
  const x = Fi[2], y = Fi[5], w = Fi[8];
  return { s: Math.atanh(x / w), d: Math.asinh(Math.abs(y)) };
}

/**
 * The same line in the same sense, from the foot of the middle on it: { F, Fi, d }, d how far the middle is from the
 * line. Null if F is no frame, or if its own point is so far along the line that its numbers no longer tell the foot.
 */
export function refoot(F) {
  if (!fin(F)) return null;
  const at = lineAt(F), G = tidy(mul(F, tx(at.s)));
  return fin(G) ? { F: G, Fi: inv(G), d: at.d } : null;
}

/**
 * Which way the middle of the picture goes as the picture slides on along the line of F: [x, y] on the screen. Its
 * length is how many times as fast as the line's own points the middle goes (cosh of its distance from the line).
 */
export function flowAt(F, Fi = inv(F)) {
  // (d/dt of F tx(t) F⁻¹ at t = 0, applied to the middle: F (w, 0, x), where (x, y, w) is the middle in the frame)
  const x = Fi[2], w = Fi[8];
  return [F[0] * w + F[2] * x, F[3] * w + F[5] * x];
}

/** The other way along the same line: the frame turned by a half turn about its own point (as play-path.js). */
export function reversed(F, Fi = inv(F)) {
  const G = F.slice(), Gi = Fi.slice();
  for (let i = 0; i < 3; i++) { G[i * 3] = -G[i * 3] + 0; G[i * 3 + 1] = -G[i * 3 + 1] + 0; }
  for (let j = 0; j < 3; j++) { Gi[j] = -Gi[j] + 0; Gi[3 + j] = -Gi[3 + j] + 0; }
  return { F: G, Fi: Gi };
}

/**
 * The line of the pattern that the frame F lies along, to the last digit, in F's sense, from the foot of the middle
 * on it: { F, Fi, d, off }, d how far the middle is from it, off how far apart the two were.
 * lines: [{ n }], each n a line's unit normal in the picture (weave.js, linesOf). Null if none is nearer than K.snap.
 */
export function snapTo(F, lines, K = KEEP) {
  if (!fin(F) || !lines) return null;
  const n = [F[1], F[4], F[7]];
  let best = null;
  for (const l of lines) {
    // (a line's normal points either way)
    const a = l.n, off = Math.min(Math.hypot(a[0] - n[0], a[1] - n[1], a[2] - n[2]), Math.hypot(a[0] + n[0], a[1] + n[1], a[2] + n[2]));
    if (off < K.snap && (!best || off < best.off)) best = { off, n: a };
  }
  if (!best) return null;
  const foot = footOn(ORIGIN, best.n);
  let G = frameAt(foot, mcross(foot, best.n));
  if (!fin(G)) return null;
  let Gi = inv(G);
  const a = flowAt(F), b = flowAt(G, Gi);
  if (a[0] * b[0] + a[1] * b[1] < 0) { const r = reversed(G, Gi); G = r.F; Gi = r.Fi; }
  return { F: G, Fi: Gi, d: Math.asinh(Math.abs(best.n[2])), off: best.off };
}

/**
 * A line chosen anew ({ F, Fi, ... }), in the sense the picture was going along `Fold`: turned about if it would
 * send the middle of the picture the other way. The line given is not changed.
 */
export function inSenseOf(line, Fold) {
  if (!line || !fin(line.F) || !fin(Fold)) return line;
  const Fi = line.Fi || inv(line.F);
  const a = flowAt(Fold), b = flowAt(line.F, Fi);
  if (!a.every(Number.isFinite) || !b.every(Number.isFinite)) return line;
  if (a[0] * b[0] + a[1] * b[1] >= 0) return line;
  const r = reversed(line.F, Fi);
  return { ...line, F: r.F, Fi: r.Fi };
}
