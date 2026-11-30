// kf-proto/data.js — DEV ONLY: a stand-in for src/kf/data.js (another builder's) with the fixed names, made from the
// round-1 render prototype (dev/render-proto: kf-group.mjs, kf-cpu.mjs; its stand-in kernel, NOT the page's field).
// It let the Surface pane be built before src/kf/ existed. Not shipped.
//   fieldData(state, look) -> FD = { kind, key, toFold (pair frame -> fold frame, row-major 9), tex: { data, width: 256, height },
//                                    uniforms, stats: { atoms, foldElements, cpuMs }, fold }
//   evalField(fd, p) -> [re, im]   p: a model point of the state's PAIR frame (H [x, y, z]; E [x, y, 1]), float64
//   colourOf(F, look) -> [r, g, b] the GLSL kfColour's map, float64
import { layout } from '../../../../pqrs-pillows/src/flips.js';
import { kindOf } from '../../../../pqrs-pillows/src/state.js';
import { groupH, groupE } from '../../render-proto/kf-group.mjs';
import { buildData, kfField as protoField, mob, DEFAULT_PARAMS } from '../../render-proto/kf-cpu.mjs';
import { normalizeLook, paletteOf } from './params.js';

const RHO = 3.0;
const fromDisc = (w) => { const r2 = w[0] * w[0] + w[1] * w[1], s = 2 / (1 - r2); return [s * w[0], s * w[1], (1 + r2) / (1 - r2)]; };
const toDisc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
function inv3(M) {
  const [a, b, c, d, e, f, g, h, i] = M, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}
const mul3 = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[3 * r + c] = A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c]; return C; };
/** The Lorentz matrix (row-major 9, on hyperboloid columns) of the spinor g acting on the Poincare disc. */
function lorentzOf(g) {
  const s1 = Math.sinh(1), c1 = Math.cosh(1), P = [[0, 0, 1], [s1, 0, c1], [0, s1, c1]];
  const Q = P.map((p) => fromDisc(mob(g, toDisc(p))));
  const Pm = [P[0][0], P[1][0], P[2][0], P[0][1], P[1][1], P[2][1], P[0][2], P[1][2], P[2][2]];
  const Qm = [Q[0][0], Q[1][0], Q[2][0], Q[0][1], Q[1][1], Q[2][1], Q[0][2], Q[1][2], Q[2][2]];
  return mul3(Qm, inv3(Pm));
}
const apply3 = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2], M[3] * p[0] + M[4] * p[1] + M[5] * p[2], M[6] * p[0] + M[7] * p[1] + M[8] * p[2]];

const groupMemo = new WeakMap();
function groupOf(state) {
  let g = groupMemo.get(state);
  if (g) return g;
  const t0 = performance.now(), lay = layout(state), kind = kindOf(state);
  const slots = [lay.X(0), lay.X(1), lay.Y(0), lay.Y(1)];
  let fold, toFold;
  if (kind === 'E') {
    fold = groupE({ cone: [0, 1, 2, 3].map((f) => slots[state.perm.indexOf(f)]), rho: RHO });
    const c = Math.cos(fold.turn), s = Math.sin(fold.turn), [cx, cy] = fold.c;
    toFold = [c, -s, -(c * cx - s * cy), s, c, -(s * cx + c * cy), 0, 0, 1];
  } else {
    fold = groupH({ slots, orders: state.orders.slice(), feats: state.perm.slice(), rho: RHO });
    fold.nScan = fold.nTouch; fold.once2 = fold.onceTouch2;
    toFold = lorentzOf(fold.Cpsu);
  }
  g = { kind, fold, toFold: Float64Array.from(toFold), slots, ms: performance.now() - t0, key: slots.map((p) => p.join(',')).join(';') + '|' + state.perm.join('') + state.orders.join('') };
  groupMemo.set(state, g);
  return g;
}
const paramsOf = (look) => ({ ...DEFAULT_PARAMS, alpha: 0.76 * look.alpha, kappa: 14 * look.omega, rho: RHO });

const fdMemo = new WeakMap();
export function fieldData(state, look) {
  const L = normalizeLook(look), lk = JSON.stringify(L);
  let byLook = fdMemo.get(state);
  if (!byLook) { byLook = new Map(); fdMemo.set(state, byLook); }
  if (byLook.has(lk)) return byLook.get(lk);
  const t0 = performance.now(), g = groupOf(state), f = g.fold, flat = g.kind === 'E', P = paramsOf(L);
  const D = buildData(g.kind, f, { rho: RHO, G: 12, labels: 4 });
  const lab = new Float32Array(24);
  for (let i = 0; i < 4; i++) { lab[3 * i] = P.amp[i]; lab[3 * i + 1] = P.phase[i]; lab[3 * i + 2] = f.orders[i]; }
  const uniforms = {
    flat: flat ? 1 : 0, nFold: flat ? 0 : f.nTouch, foldK: flat ? [0, 0, 0] : [f.in2, f.onceTouch2, f.eps],
    latB: flat ? [f.B[0], f.B[2], f.B[1], f.B[3]] : [1, 0, 0, 1], latBinv: flat ? [f.Binv[0], f.Binv[2], f.Binv[1], f.Binv[3]] : [1, 0, 0, 1],
    grid: D.grid, gridN: [D.G, D.head0], lab, kern: [P.alpha, P.kappa, RHO, D.S2], mix: [P.a0, P.a1],
  };
  const fd = {
    kind: g.kind, key: g.key + '|' + lk, toFold: g.toFold, tex: { data: D.data, width: 256, height: D.rows }, uniforms,
    stats: { atoms: D.nAt, foldElements: flat ? 0 : f.elements.length, cpuMs: g.ms + performance.now() - t0 }, fold: f, params: P, look: L,
  };
  byLook.set(lk, fd);
  return fd;
}

/** The field at a model point of the state's pair frame, float64 (the same sum as the GLSL, through the CPU fold). */
export function evalField(fd, p) {
  const q = apply3(fd.toFold, p);
  const w0 = fd.kind === 'E' ? [q[0] / q[2], q[1] / q[2]] : toDisc(q);
  return protoField(fd.kind, fd.fold, w0, fd.params);
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
/** The colour map of kfColour in float64. */
export function colourOf(F, look) {
  const pal = paletteOf(look), paper = hex(pal.paper), inks = pal.inks.map(hex);
  const m = Math.hypot(F[0], F[1]), p = Math.atan2(F[1], F[0]) / (2 * Math.PI) + 0.5;
  const t = (p * 4) % 4, i0 = Math.floor(t) % 4, i1 = (i0 + 1) % 4, u = t - Math.floor(t), e = u * u * (3 - 2 * u);
  const ink = [0, 1, 2].map((c) => inks[i0][c] + (inks[i1][c] - inks[i0][c]) * e);
  const a = Math.tanh(4 * m);
  return [0, 1, 2].map((c) => paper[c] + (ink[c] - paper[c]) * a);
}
