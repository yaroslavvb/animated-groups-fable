// probe-swap2.mjs — the eased model (and the exact one) through the swap of 2345 PQ|RS at Twist 0.31, L ~ 3.8197,
// steps of h: per step the largest cone-point move, and the move of the solid's SHAPE alone (the six distances).
import { stateFor, withNumbers } from '../../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../../src/surface/model.js';
const [from = 3.8195, to = 3.8199, n = 40, ease = 1] = process.argv.slice(2).map(Number);
const st0 = withNumbers(stateFor('2345'), { tw: 0.31 });
const sm = createSurfaceModel({ ease: !!ease });
let prev = null, prevD = null;
sm.set(withNumbers(st0, { L: from - 0.01 }));
for (let L = from - 0.01; L < from; L += 0.0005) sm.update(withNumbers(st0, { L }), { hold: [st0.perm[0], st0.perm[1]] });
for (let i = 0; i <= n; i++) {
  const L = from + ((to - from) * i) / n, st = withNumbers(st0, { L });
  sm.update(st, { hold: [st.perm[0], st.perm[1]] });
  const fr = sm.frame(), P = fr.marks.map((m) => m.p.slice());
  const D = []; for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) D.push(Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1], P[a][2] - P[b][2]));
  if (prev) {
    const mv = Math.max(...P.map((p, f) => Math.hypot(p[0] - prev[f][0], p[1] - prev[f][1], p[2] - prev[f][2])));
    const dD = Math.max(...D.map((d, k) => Math.abs(d - prevD[k])));
    console.log(`L ${L.toFixed(6)} swaps ${fr.swaps} s ${fr.ease ? fr.ease.s.toExponential(2) : '-'} sigma ${fr.ease ? fr.ease.sigma.toExponential(2) : '-'} move ${mv.toExponential(2)} shape ${dD.toExponential(2)}`);
  }
  prev = P; prevD = D;
}
