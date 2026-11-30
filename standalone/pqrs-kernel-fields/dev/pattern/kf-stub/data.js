// STAND-IN for src/kf/data.js (dev/pattern only), on the render prototype (dev/render-proto): the SAME interface as
// the fixed one (fieldData, evalField, colourOf), a stand-in kernel (the prototype's: rings and n arms round every
// image of P, Q, R, S). Built from the state's own numbers: flips.js layout -> the four home points by slot ->
// kf-group groupH / groupE. Only for developing the Pattern pane before the core's field exists.
import { layout } from '../../../../pqrs-pillows/src/flips.js';
import { psuToSO21 } from '../../../../two-features-two-handles/src/handles.js';
import { groupH, groupE } from '../../render-proto/kf-group.mjs';
import * as K from '../../render-proto/kf-cpu.mjs';
import { normalizeLook, PALETTES } from './params.js';

const RHO = 3.0;
const kindOf = (state) => (state.orders.every((n) => n === 2) ? 'E' : 'H');
const memo = new WeakMap();
let serial = 0;

function foldOf(state) {
  const kind = kindOf(state), lay = layout(state), slots = [lay.X(0), lay.X(1), lay.Y(0), lay.Y(1)];
  if (kind === 'E') return { kind, fold: groupE({ cone: [0, 1, 2, 3].map((f) => slots[state.perm.indexOf(f)]), rho: RHO }) };
  return { kind, fold: groupH({ slots, orders: state.orders, feats: state.perm, rho: RHO }) };
}
const paramsOf = (look) => ({ ...K.DEFAULT_PARAMS, alpha: 1.6 * look.alpha / 2.1, kappa: 1.5 + 9 * look.omega, a1: 0.78 * look.mu, phase: K.DEFAULT_PARAMS.phase.map((p) => p * look.beta) });

/** The field of a state in a look: memoised by the state (an object never changed in place) and the look. */
export function fieldData(state, look) {
  const L = normalizeLook(look);
  let m = memo.get(state);
  if (!m) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const { kind, fold } = foldOf(state);
    const D = K.buildData(kind, fold, { rho: RHO, G: 12, labels: 4 });
    let toFold;
    if (kind === 'H') toFold = Float64Array.from(psuToSO21([...fold.Cpsu, 0]));
    else {
      const c = Math.cos(fold.turn), s = Math.sin(fold.turn), [x, y] = fold.c;
      toFold = Float64Array.from([c, -s, -(c * x - s * y), s, c, -(s * x + c * y), 0, 0, 1]);
    }
    m = { kind, fold, D, toFold, id: ++serial, cpuMs: (typeof performance !== 'undefined' ? performance.now() : 0) - t0, byLook: new Map() };
    memo.set(state, m);
  }
  const lk = JSON.stringify(L);
  let fd = m.byLook.get(lk);
  if (!fd) {
    const P = paramsOf(L), f = m.fold, flat = m.kind === 'E';
    const lab = new Float32Array(24);
    for (let i = 0; i < 4; i++) { lab[3 * i] = P.amp[i]; lab[3 * i + 1] = P.phase[i]; lab[3 * i + 2] = f.orders[i]; }
    fd = {
      kind: m.kind, key: `stub:${m.id}|${lk}`, toFold: m.toFold,
      tex: { data: m.D.data, width: 256, height: m.D.rows },
      uniforms: {
        flat, nFold: flat ? 0 : f.nTouch, foldK: flat ? [0, 0, 0] : [f.in2, f.onceTouch2, f.eps],
        latB: flat ? f.B : [1, 0, 0, 1], latBinv: flat ? f.Binv : [1, 0, 0, 1],
        grid: m.D.grid, gridN: [m.D.G, m.D.head0], lab, kern: [P.alpha, P.kappa, RHO, m.D.S2], mix: [P.a0, P.a1],
      },
      stats: { atoms: m.D.nAt, foldElements: flat ? 0 : f.elements.length, cpuMs: m.cpuMs },
      _fold: f, _params: P, _look: L,
    };
    m.byLook.set(lk, fd);
  }
  return fd;
}

/** The field at a model point p of the state's PAIR frame (H [x, y, z], E [x, y, 1]): [re, im], float64. */
export function evalField(fd, p) {
  const T = fd.toFold, q = [T[0] * p[0] + T[1] * p[1] + T[2] * p[2], T[3] * p[0] + T[4] * p[1] + T[5] * p[2], T[6] * p[0] + T[7] * p[1] + T[8] * p[2]];
  const w = fd.kind === 'H' ? [q[0] / (1 + q[2]), q[1] / (1 + q[2])] : [q[0] / q[2], q[1] / q[2]];
  return K.kfField(fd.kind, fd._fold, w, fd._params);
}

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The look's map in float64, exactly as the stand-in layer's shader has it. */
export function colourOf(F, look) {
  const L = normalizeLook(look), pal = PALETTES[L.style].find((p) => p.key === L.palette);
  const paper = rgbOf(pal.paper), inks = pal.inks.map(rgbOf);
  const m = Math.hypot(F[0], F[1]), p = Math.atan2(F[1], F[0]) / (2 * Math.PI) + 0.5;
  const t = (((p % 1) + 1) % 1) * 4, i = Math.floor(t) % 4, f = smooth(0, 1, t - Math.floor(t)), a = inks[i], b = inks[(i + 1) % 4];
  const ink = [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * f);
  const w = (0.10 + 0.86 * smooth(0.06, 0.34, m)) * Math.tanh(4 * m);
  return [0, 1, 2].map((c) => paper[c] + (ink[c] - paper[c]) * w);
}
