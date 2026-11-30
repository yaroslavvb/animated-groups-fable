// model.js — the orbifold PQRS in space for the Surface pane: pqrs-pillows' surface-model.js (Sun 29 Nov 2026, main
// 53a75d1c) at j = 0 only, with three changes, each for continuity (no jump under a drag or Play): the solid is EASED
// where it is flat, before it is posed (below); Play's steady pose takes the nearer of the level pose and its half turn
// (build); the camera's radius is clamped to pillows' band continuously instead of re-taken in a step (fitView).
//
//   const sm = createSurfaceModel({ levels: 5, ease: true });
//   sm.set(state, { pose?, radius? })     a new orbifold, a link: the level pose (pillows' P1); a link that names a pose
//                                         (a rotation, 9 numbers row-major) and the camera's radius takes them instead
//                                         (verification round, Sun 29 Nov 2026: a reload gives back the same picture)
//   sm.update(state, { hold, steady })    new numbers: turned as little as can be from the last picture, the moved
//                                         card's first pair held 30 to 1 (P2); steady: a Twist plays, the pose is the
//                                         state's own level pose turned once by what the picture was turned by
//   sm.frame() -> the frame of pillows' baseFrame: { version, cornersVersion, nVertices, positions, triangles, pillow,
//                corners (each corner's point of the PAIR FRAME of sm.state), curves, marks, frame, kind, exact, flat,
//                thick, swaps, edges, ease: { s, sigma, size } }
//   sm.relevel() -> turn | null           the reset: back to the level pose; `turn` carries the new pose onto the old
//   sm.state, sm.solid, sm.shown          as pillows'
// A press (another card made the cut) is not an event here, as on pillows: the page does not call the model then.
// Not kept from pillows: the journey (frame(j > 0)) and the Voronoi chainmail (frame(…, { chain })).
//
// THE EASING. The exact solid opens like the square root of the distance to a flat state (Twist 0 and +-1/2 of every
// card, and every change of the solid's triangulation): on 3333 at its opening Length one slider step of 0.002 next
// to Twist 0 moves a cone point 15 times as far as the median step of a sweep, and the multiple grows as the step is
// made finer (dev/surface/probe-cusp.mjs; S/build/surface/NOTES.md). The eased solid keeps the exact solid's shape
// along the plane that fits its four cone points best, and shows its thickness across that plane on another scale
// (squashed toward the parallel plane through the solid's own middle, see build):
// of the principal spreads size >= wide >= sigma of the four cone points, sigma is shown as sigma s(sigma / (k wide))
// (show.js flatEasing, flatShare, FLAT.k). Since sigma ~ sqrt|t - t*| near a flat state, the shown thickness is
// ~ |t - t*|. The easing is a linear squash in the SOLID'S OWN FRAME, made before the pose is fitted (squashing after
// the pose would drag the held pair across the fitting plane, which itself turns like a square root): the pose rules
// then hold the eased solid exactly as they hold the exact one. A solid that is not thin beside its two larger spreads
// is the exact solid. Only positions change: the field is evaluated at each vertex's point of the orbifold
// (frame.corners), which the easing does not touch. sm.frame().ease = { s, sigma, size } says how much was squashed.

import { solidOf } from '../../../pqrs-pillows/src/solid.js';
import { cardsOf, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { fitRigid, levelPose } from '../../../pqrs-pillows/src/surface-model.js';
import { flatEasing, FLAT } from './show.js';

const I3 = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** Nine finite numbers that make a rotation (orthonormal to 1e-6, determinant +1). */
const isRotation = (M) => {
  if (!Array.isArray(M) || M.length !== 9 || !M.every(Number.isFinite)) return false;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const d = M[3 * i] * M[3 * j] + M[3 * i + 1] * M[3 * j + 1] + M[3 * i + 2] * M[3 * j + 2];
    if (Math.abs(d - (i === j ? 1 : 0)) > 1e-6) return false;
  }
  const det = M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);
  return det > 0;
};
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const mul9 = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[3 * r + c] = A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c]; return C; };
const transpose = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
/** The most a steady (Play) frame may turn from the one before before the drag's pose is taken for it instead. */
const ANGLE_STEP = (20 * Math.PI) / 180;

/** The map x -> R (x - (1 - s)((x - m) . e) e), applied to 3 numbers a point of A (in place into out). */
function placeAll(A, out, R, E) {
  const k = E ? 1 - E.s : 0, e = E ? E.e : [0, 0, 1], m = E ? E.m : [0, 0, 0];
  for (let i = 0; i + 2 < A.length; i += 3) {
    let x = A[i], y = A[i + 1], z = A[i + 2];
    if (k > 0) { const d = k * ((x - m[0]) * e[0] + (y - m[1]) * e[1] + (z - m[2]) * e[2]); x -= d * e[0]; y -= d * e[1]; z -= d * e[2]; }
    out[i] = R[0] * x + R[1] * y + R[2] * z; out[i + 1] = R[3] * x + R[4] * y + R[5] * z; out[i + 2] = R[6] * x + R[7] * y + R[8] * z;
  }
  return out;
}

export function createSurfaceModel(opts = {}) {
  const levels = opts.levels ?? 5, ease = opts.ease !== false, easeOpts = opts.flat || FLAT;
  const loopSteps = opts.loopSteps ?? 72, sealSteps = opts.sealSteps ?? 28;
  let st = null, S = null, mesh = null, R = I3(), E = null;
  let version = 1, cornersVersion = 0;
  let shown = null;                                  // the four cone points as last shown (eased, posed), by feature
  let curves = null, marks = null, positions32 = null;
  let steadyBase = null, steadyKey = '';
  const view = { center: [0, 0, 0], radius: 1 };

  const sameOrders = (a, b) => a && b && a.k === b.k && a.orders.length === b.orders.length && [0, 1, 2, 3].every((f) => a.orders[a.perm.indexOf(f)] === b.orders[b.perm.indexOf(f)]);

  /**
   * The camera's frame (pillows' P4, made continuous). Pillows keeps the radius while the solid's extent stays within
   * [0.52, 0.96] of it and takes 1.16 x the extent anew when it leaves: a step, eased by the renderer over 0.16 s, seen
   * in Play (2222 PS|QR at Twist +-1/2: the radius went 0.821 -> 0.917, 4 frames at 3.4-4.2 x the median in the film).
   * Here the same band is kept by the least change: the radius is clamped to [1.04, 1 / 0.52] x the extent, so it
   * follows the extent continuously when the solid outgrows it (or shrinks far inside), and stays still otherwise.
   * A new orbifold (fresh) takes 1.16 x the extent, as pillows.
   */
  function fitView(fresh) {
    let extent = 0;
    for (const p of shown) extent = Math.max(extent, len(p));
    if (fresh || !(view.radius > 0)) view.radius = 1.16 * extent;
    else view.radius = Math.min(Math.max(view.radius, 1.04 * extent), extent / 0.52);
  }

  function build(fresh, hold = null, steady = false, pose = null) {
    const was = S && shown ? { R, V0: S.__V0e } : null;
    S = solidOf(st);
    S.setRotation(I3());
    const raw = S.vertex0;                           // the exact solid's cone points in its own frame, by feature
    E = ease ? flatEasing(raw, easeOpts) : null;
    if (E && !(E.s < 1 - 1e-12)) E = { ...E, s: 1 };
    // The squash is about the plane through the solid's own middle (the origin, where the camera looks), parallel to the
    // plane that fits the cone points best: about the cone points' centroid instead, the middle would sit off that plane
    // by an amount that itself opens like a square root (an asymmetric solid near a change of its triangulation: 2345
    // PQ|RS at Twist .31, L 3.8197), and the whole eased solid would slide by it (measured: 29x the median step at a step
    // of 1e-5, the shape itself unmoved).
    if (E) E = { ...E, m: [0, 0, 0] };
    const V0 = raw.map((p) => Array.from(placeAll(p, [0, 0, 0], I3(), E && E.s < 1 ? E : null)));
    S.__V0e = V0;
    const [a, b, c, d] = st.perm;
    if (pose) { R = pose.slice(); steadyBase = null; }
    else if (fresh || !shown) { R = levelPose(V0, a, b, c, d); steadyBase = null; }
    else if (steady && was) {
      const key = st.perm.join('');
      if (!steadyBase || steadyKey !== key) { steadyBase = mul9(was.R, transpose(levelPose(was.V0, a, b, c, d))); steadyKey = key; }
      // The level pose loses an axis in two kinds of shape, and turns there in one step (pillows' Play does the same):
      // where the cut's two seals cross at their middles (a flat rhombus whose diagonals are the seals: 3333 PS|QR, 2222
      // PS|QR, 4444 PR|QS at Twist -1/4; half a turn about its y, 178-188 times the median step), and where the first
      // seal runs along the axis through the two middles (2229 PR|QS at Twist -1/4: half a turn about its z, by way of
      // a frame 88 degrees off at the flat state itself; 77 times). So: of the level pose and the same turned half a turn
      // about each of its axes, the one nearest the picture before; and if even that is more than ANGLE_STEP away (the
      // frame in between), the pose of a drag for this one frame (the best turn onto the picture before). The level
      // pose is a function of the state and such turns come in pairs round a loop, so a whole turn still ends where it
      // began (surface-model.test.js).
      const L = levelPose(V0, a, b, c, d);
      const flips = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
      const near = (M) => M[0] * was.R[0] + M[1] * was.R[1] + M[2] * was.R[2] + M[3] * was.R[3] + M[4] * was.R[4] + M[5] * was.R[5] + M[6] * was.R[6] + M[7] * was.R[7] + M[8] * was.R[8];
      let best = null, bestTr = -Infinity;
      for (const [fx, fy, fz] of flips) {
        const M = mul9(steadyBase, [fx * L[0], fx * L[1], fx * L[2], fy * L[3], fy * L[4], fy * L[5], fz * L[6], fz * L[7], fz * L[8]]);
        const tr = near(M);
        if (tr > bestTr) { bestTr = tr; best = M; }
      }
      R = best;
      if ((bestTr - 1) / 2 < Math.cos(ANGLE_STEP)) {
        const A = new Float64Array(12), B = new Float64Array(12);
        for (let f = 0; f < 4; f++) { A.set(V0[f], 3 * f); B.set(shown[f], 3 * f); }
        R = fitRigid(4, A, B, null, true).R;
      }
      if (!R.every(Number.isFinite)) { R = was.R; steadyBase = null; }
    } else {
      steadyBase = null;
      const A = new Float64Array(12), B = new Float64Array(12), W = new Float64Array(4).fill(1);
      for (let f = 0; f < 4; f++) { A.set(V0[f], 3 * f); B.set(shown[f], 3 * f); }
      if (hold && hold.length === 2) { W.fill(1 / 30); W[hold[0]] = 1; W[hold[1]] = 1; }
      R = fitRigid(4, A, B, W, true).R;
      if (!R.every(Number.isFinite)) R = levelPose(V0, a, b, c, d);
    }
    const Ee = E && E.s < 1 ? E : null;
    shown = V0.map((p) => Array.from(placeAll(p, [0, 0, 0], R, null)));
    mesh = S.mesh(levels);                           // (rotation I: the solid's own frame)
    if (!positions32 || positions32.length !== mesh.positions.length) { positions32 = new Float32Array(mesh.positions.length); version++; }
    placeAll(mesh.positions, positions32, R, Ee);
    cornersVersion++;
    curves = [];
    let cards = [];
    try { cards = cardsOf(st); } catch (err) { cards = []; }
    const laid = (pts) => placeAll(pts, new Float32Array(pts.length), R, Ee);
    for (const card of cards) {
      const part = CARD_KEYS.indexOf(card.key);
      for (const seal of card.seals || []) {
        if (!seal || !seal[0] || !seal[1]) continue;
        try { curves.push({ id: 'seal', part, key: card.key, points: laid(S.trace(seal[0], seal[1], sealSteps)), closed: false }); } catch (err) { /* left out */ }
      }
      if (!card.onTree && card.seg) {
        try { curves.push({ id: 'loop', part, key: card.key, points: laid(S.trace(card.seg[0], card.seg[1], loopSteps)), closed: true }); } catch (err) { /* left out */ }
      }
    }
    marks = [0, 1, 2, 3].map((f) => ({ id: 'PQRS'[f], feature: f, order: S.orders[f], label: `${'PQRS'[f]}${S.orders[f]}`, p: shown[f].slice() }));
    fitView(fresh);
  }

  function set(state, o = {}) {
    st = state;
    const pose = isRotation(o.pose) ? o.pose : null;
    build(true, null, false, pose);
    if (pose && o.radius > 0 && Number.isFinite(o.radius)) view.radius = o.radius;
    return api;
  }
  function update(state, { hold = null, steady = false } = {}) {
    const fresh = !st || !sameOrders(state, st);
    st = state;
    build(fresh, hold, !!steady);
    return api;
  }
  function relevel() {
    if (!st || !S) return null;
    const before = R.slice();
    build(true);
    const turn = mul9(before, transpose(R));
    const moved = Math.abs(turn[0] - 1) + Math.abs(turn[4] - 1) + Math.abs(turn[8] - 1) > 1e-9;
    return moved ? turn : null;
  }
  function frame() {
    if (!st) throw new Error('model: frame() before set()');
    const nT = mesh.triangles.length / 3, edges = {};
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) edges[`${a}${b}`] = S.dist[a][b];
    return {
      version, cornersVersion, nVertices: positions32.length / 3, positions: positions32,
      triangles: mesh.triangles, pillow: new Uint8Array(nT), corners: mesh.corners,
      curves, marks, chain: false, linked: null,
      frame: { center: view.center.slice(), radius: view.radius },
      kind: S.kind, exact: !(E && E.s < 1), flat: S.thick < 1e-4, thick: S.thick, swaps: S.swaps, edges,
      ease: E ? { s: E.s, sigma: E.sigma, size: E.size } : null,
      stats: { strainMean: 0, strainMax: 0, exact: !(E && E.s < 1) },
    };
  }
  const api = {
    set, update, frame, relevel,
    get state() { return st; },
    get solid() { return S; },
    get shown() { return shown ? shown.map((p) => p.slice()) : null; },
    get rotation() { return R.slice(); },
    get radius() { return view.radius; },
  };
  return api;
}
