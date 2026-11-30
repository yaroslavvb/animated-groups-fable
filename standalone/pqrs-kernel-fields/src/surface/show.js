// show.js — what the page does to put a state on the Surface pane: pqrs-pillows' page.js showSurface (Sun 29 Nov
// 2026, main 53a75d1c) without the comma bake, with the field of the state the mesh was made for, and with the solid
// eased where it is FLAT (below). Pure of the DOM: it drives a pane (pane.js) and a surface model (model.js: pillows'
// surface-model.js at j = 0 with the easing; pillows' own model also works, but then the solid pops where it is flat).
//
//   showSurface(pane, sm, state, fdOf, look, { flip, dragging, cold, moved, steady, lookOnly, ease }) -> { drawn, frame, fd, ease }
//     flip      an activation (another card made the cut): NOTHING is drawn, the model is not called. The picture
//               stays as it is, pixel for pixel; the model keeps the state it was made for (pillows' rule P3).
//     cold      a new orbifold, a link (or after a failure): the solid in its level pose (P1).
//     moved     the key of the card whose slider moved: its first pair is held still (P2, the pair the Pattern pane
//               keeps in place); steady: a Twist is playing, the pose is the state's own (pillows' surface-model).
//     lookOnly  only the kernel panel changed: the model is not called; the field of sm.state with the new look.
//     pose      with cold: { R, radius } of a link (the solid's rotation and the camera's radius it was shown with)
//     ease      (default true) the flat states' easing below; false: the exact solid as pillows draws it.
//   fdOf(state, look) -> FD (src/kf/data.js fieldData). It is always asked for sm.state, the state the mesh was
//   made for, never for the page's state: after a press the two differ by a cut, and the picture must not change.
//   resetSurface(pane, sm, fdOf, look, { reducedMotion }) the reset button's half: the solid laid level again (P6),
//               shown turned back to where it was and eased to the new pose over 0.5 s (at once under reduced motion).
//
// THE FLAT STATES (measured: dev/surface/probe-cusp.mjs, probe-model.mjs; S/build/surface/NOTES.md). Wherever the
// solid is flat — Twist 0 and +-1/2 of every card, and every change of the solid's triangulation (a twin move) — the
// exact solid opens like the square root of the distance to that state: on 3333 at its opening Length one slider
// step of 0.002 beside Twist 0 moves a cone point 15 times as far as the median step of a whole sweep (0.096 against
// 0.0065), and the multiple grows as the step gets finer. In pixels (tools/jumpscan.mjs, the exact solid): 10 jumps
// of 5 to 9 times the median at Twist 0 and +-1/2. So the solid is EASED near a flat state (model.js does it, in the
// solid's own frame, before the pose): of the four cone points' principal spreads size >= wide >= sigma, the thin one
// is shown as sigma s(sigma / (k wide)) with s = flatShare (s(u) = u up to 0.75, 1 from 1.25 on, k = FLAT.k). Since
// sigma ~ sqrt|t - t*| near a flat state, the shown thickness is ~ |t - t*|: the solid passes through a flat state
// at a steady pace. Flat means thin beside the OTHER TWO spreads (a needle is not flat and stays exact). Only
// positions change: the field is evaluated at the vertices' points of the orbifold, which no easing touches, so the
// print stays exact on every face and across every seal.

import { keyOf } from '../../../pqrs-pillows/src/state.js';

export const FLAT = Object.freeze({ k: 0.55 });

/**
 * The easing's profile: the shown share s(u) of the thickness, u = sigma / sigma0 (sigma0 = FLAT.k x the middle spread).
 * s(u) = u up to 1 - d, then a
 * quadratic that meets 1 with slope 0 at 1 + d (d = 0.25), then 1: continuous with its slope. The shown thickness
 * sigma s(u) is sigma^2 / sigma0 near a flat state, so ~ |t - t*|, and it changes at most twice as fast as the exact
 * thickness does at sigma = sigma0 (its rate, in units of the exact rate at sigma0, is s / u + s' <= 2); the kink of
 * min(u, 1) would do the same with the least window for that peak (2 is the least possible for a window ending at
 * sigma0), the quadratic only takes its corner off.
 */
export const FLAT_D = 0.25;
export function flatShare(u) {
  if (!(u > 0)) return 0;
  const d = FLAT_D;
  if (u <= 1 - d) return u;
  if (u >= 1 + d) return 1;
  const x = u - 1 + d;
  return u - (x * x) / (4 * d);
}

/** The eigen-decomposition of a symmetric 3 x 3 (row-major 9) by Jacobi rotations: { values (descending), vectors (rows) }. */
export function eigenSym3(S) {
  const a = S.slice(), v = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let sweep = 0; sweep < 50; sweep++) {
    const off = a[1] * a[1] + a[2] * a[2] + a[5] * a[5];
    if (off <= 1e-30 * (a[0] * a[0] + a[4] * a[4] + a[8] * a[8] + 1e-300)) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      const apq = a[3 * p + q];
      if (apq === 0) continue;
      const th = (a[4 * q] - a[4 * p]) / (2 * apq), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) { const x = a[3 * k + p], y = a[3 * k + q]; a[3 * k + p] = c * x - s * y; a[3 * k + q] = s * x + c * y; }
      for (let k = 0; k < 3; k++) { const x = a[3 * p + k], y = a[3 * q + k]; a[3 * p + k] = c * x - s * y; a[3 * q + k] = s * x + c * y; }
      for (let k = 0; k < 3; k++) { const x = v[3 * k + p], y = v[3 * k + q]; v[3 * k + p] = c * x - s * y; v[3 * k + q] = s * x + c * y; }
    }
  }
  const ord = [0, 1, 2].sort((i, j) => a[4 * j] - a[4 * i]);
  return { values: ord.map((i) => a[4 * i]), vectors: ord.map((i) => [v[i], v[3 + i], v[6 + i]]) };
}

/**
 * The easing of a solid (see the head of the file), from its four cone points: their principal spreads
 * size >= wide >= sigma (square roots of the covariance's eigenvalues), u = sigma / (k wide), s = flatShare(u).
 * Returns { s, m, e, sigma, size, wide }: shown = x - (1 - s) ((x - m) . e) e. s = 1: the exact solid.
 */
export function flatEasing(points, opts = FLAT) {
  const n = points.length, m = [0, 0, 0];
  for (const p of points) for (let x = 0; x < 3; x++) m[x] += p[x] / n;
  const C = new Array(9).fill(0);
  for (const p of points) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[3 * r + c] += ((p[r] - m[r]) * (p[c] - m[c])) / n;
  const { values, vectors } = eigenSym3(C);
  const l1 = Math.max(values[0], 0), l2 = Math.max(values[1], 0), l3 = Math.max(values[2], 0);
  const size = Math.sqrt(l1), wide = Math.sqrt(l2), sigma = Math.sqrt(l3);
  // FLAT means one spread small beside the OTHER TWO: sigma against the middle spread (a needle, whose two smaller
  // spreads are alike, is not flat, and is left exact; so is any shape whose thin direction is not well defined)
  if (!(wide > 1e-12 * (size + 1e-300))) return { s: 1, m, e: vectors[2], sigma, size, wide };
  const u = sigma / (opts.k * wide);
  return { s: flatShare(u), m, e: vectors[2], sigma, size, wide };
}

/** The frame with its solid eased (a new object; the model's arrays are not touched). */
export function easeFlat(fr, opts = FLAT) {
  if (!fr || !fr.marks || fr.marks.length < 4) return fr;
  const E = flatEasing(fr.marks.map((k) => k.p), opts);
  if (!(E.s < 1 - 1e-12)) return { ...fr, ease: E };
  const k = 1 - E.s, [ex, ey, ez] = E.e, [mx, my, mz] = E.m;
  const squash = (A) => {
    const out = new Float32Array(A.length);
    for (let i = 0; i + 2 < A.length; i += 3) {
      const x = A[i], y = A[i + 1], z = A[i + 2], d = k * ((x - mx) * ex + (y - my) * ey + (z - mz) * ez);
      out[i] = x - d * ex; out[i + 1] = y - d * ey; out[i + 2] = z - d * ez;
    }
    return out;
  };
  return {
    ...fr,
    positions: squash(fr.positions),
    curves: (fr.curves || []).map((c) => (c && c.points ? { ...c, points: squash(c.points) } : c)),
    marks: fr.marks.map((mk) => ({ ...mk, p: Array.from(squash(mk.p)) })),
    ease: E,
  };
}

export function showSurface(pane, sm, state, fdOf, look, opts = {}) {
  const { flip = null, cold = false, moved = null, steady = false, lookOnly = false, ease = true } = opts;
  const started = !!sm.state;
  if (flip && started && !cold) return { drawn: false, frame: null, fd: null, ease: null };
  if (cold || !started) sm.set(state, opts.pose ? { pose: opts.pose.R, radius: opts.pose.radius } : {});
  else if (!lookOnly) sm.update(state, { hold: moved && moved === keyOf(state) ? [state.perm[0], state.perm[1]] : null, steady });
  const fr = sm.frame(0), fd = typeof fdOf === 'function' ? fdOf(sm.state, look) : null;
  pane.setField(fd, look);
  // ONE easing: this page's model eases the solid in its own frame, before the pose, and says so (fr.ease, also when it
  // left the solid exact). easeFlat here is for a model that does not (pillows' own): applied again after the pose and
  // about the marks' centroid it squashed the eased solid a second time (3333 at Twist 0.02: 0.06 of the exact
  // thickness instead of the model's 0.39; verify/code F1, Sun 29 Nov 2026).
  const shown = ease && !fr.ease ? easeFlat(fr) : fr;
  // a new orbifold (cold) takes its camera frame at once, in the same frame as its solid: pillows' eased zoom showed the
  // new solid 2 frames late as a double step and then eased for over 0.6 s (verify/jumps new-orbifold-camera-ease)
  pane.showFrame(shown, { y: fr.corners, render: false, ...(cold || !started ? { immediate: true } : {}) });
  pane.render();
  return { drawn: true, frame: shown, fd, ease: shown.ease || null };
}

export function resetSurface(pane, sm, fdOf, look, { reducedMotion = false, ease = true } = {}) {
  if (!sm.state) return false;
  const turn = sm.relevel();
  if (!turn) return false;
  showSurface(pane, sm, sm.state, fdOf, look, { lookOnly: true, ease });
  pane.turn(turn, reducedMotion ? 0 : 0.5);
  return true;
}
