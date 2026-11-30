// smoke.mjs — a first look at the field core: data for the presets, F at a few points, invariance under the four turns.
import { stateFor } from '../../../pqrs-pillows/src/state.js';
import { layout } from '../../../pqrs-pillows/src/flips.js';
import { fieldData, evalField, toFoldPoint } from '../../src/kf/data.js';
import { DEFAULT_LOOK } from '../../src/kf/params.js';

const turnAbout = (kind, P, n) => {          // the Lorentz (or Euclidean) turn by 2 pi / n about P, as a function
  const th = 2 * Math.PI / n;
  if (kind === 'E') return (q) => { const dx = q[0] - P[0], dy = q[1] - P[1]; return [P[0] + Math.cos(th) * dx - Math.sin(th) * dy, P[1] + Math.sin(th) * dx + Math.cos(th) * dy, 1]; };
  // boost P to the origin, turn, boost back
  const b = (p, s) => { const [x, y, z] = p, k = 1 / (1 + z); return [[1 + x * x * k, x * y * k, s * x], [x * y * k, 1 + y * y * k, s * y], [s * x, s * y, z]]; };
  const mv = (M, v) => M.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  const to0 = b(P, -1), from0 = b(P, 1), c = Math.cos(th), s = Math.sin(th);
  return (q) => { const u = mv(to0, q); return mv(from0, [c * u[0] - s * u[1], s * u[0] + c * u[1], u[2]]); };
};
for (const sig of ['2222', '3333', '2223', '2345', '4444', '2229', '9999']) {
  const st = stateFor(sig), t0 = performance.now();
  const fd = fieldData(st, DEFAULT_LOOK);
  const ms = performance.now() - t0;
  const lay = layout(st), slots = [lay.X(0), lay.X(1), lay.Y(0), lay.Y(1)], kind = fd.kind;
  const pts = [];
  for (let i = 0; i < 40; i++) {
    const r = 1.5 * Math.sqrt((i + 0.5) / 40), a = 2.4 * i;
    pts.push(kind === 'E' ? [r * Math.cos(a), r * Math.sin(a), 1] : (() => { const x = Math.sinh(r) * Math.cos(a), y = Math.sinh(r) * Math.sin(a); return [x, y, Math.cosh(r)]; })());
  }
  let worst = 0, scale = 0;
  for (let s = 0; s < 4; s++) {
    const T = turnAbout(kind, slots[s], st.orders[s]);
    for (const p of pts) { const a = evalField(fd, p), b = evalField(fd, T(p)); worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1])); scale = Math.max(scale, Math.hypot(a[0], a[1])); }
  }
  const s = fd.stats;
  console.log(sig, 'ms', ms.toFixed(1), JSON.stringify(s.ms, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v), 'atoms', s.atoms, s.atomsByLabel.join('/'), 'R', s.cellRadius.toFixed(3), 'fold', s.foldElements,
    '|V|', s.V.map((v) => v.toFixed(3)).join(' '), 'tiles', s.tiles, 'imgs', JSON.stringify(s.refCounts), 'texels', s.texels, 'cell', s.meanList.toFixed(1), s.longestList,
    'inv', worst.toExponential(2), 'max|F|', scale.toFixed(3));
}
