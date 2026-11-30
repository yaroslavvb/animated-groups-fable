// probe-play5.mjs — around a Play event: per step the eased solid's shape (6 distances, signed volume of P, Q, R, S as
// shown), the cone points' move, the rotation's change, s and the triangulation (swaps). node probe-play5.mjs sig card at
import { stateFor, withNumbers, turnTwist, activate, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../../src/surface/model.js';
const [sig = '2229', card = '1', at = '-0.25', steady = '1'] = process.argv.slice(2);
let st = withNumbers(activate(stateFor(sig), CARD_KEYS[Number(card)]).state, { tw: Number(at) - 0.03 });
const sm = createSurfaceModel(); sm.set(st);
const vol = (P) => { const [a, b, c, d] = P, u = [0, 1, 2].map((x) => b[x] - a[x]), v = [0, 1, 2].map((x) => c[x] - a[x]), w = [0, 1, 2].map((x) => d[x] - a[x]); return u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0]); };
const ang = (A, B) => { let t = 0; for (let i = 0; i < 9; i++) t += A[i] * B[i]; return (Math.acos(Math.max(-1, Math.min(1, (t - 1) / 2))) * 180) / Math.PI; };
let prev = sm.frame().marks.map((m) => m.p.slice()), prevR = sm.rotation;
for (let i = 0; i < 30; i++) {
  st = turnTwist(st, 0.002);
  sm.update(st, steady === '1' ? { steady: true } : { hold: [st.perm[0], st.perm[1]] });
  const fr = sm.frame(), P = fr.marks.map((m) => m.p.slice()), R = sm.rotation;
  const mv = Math.max(...P.map((p, f) => Math.hypot(p[0] - prev[f][0], p[1] - prev[f][1], p[2] - prev[f][2])));
  if (Math.abs(st.tw - Number(at)) < 0.012) console.log(`tw ${st.tw.toFixed(3)} perm ${st.perm.join('')} swaps ${fr.swaps} s ${fr.ease.s.toFixed(3)} vol ${vol(P).toExponential(2)} move ${mv.toExponential(2)} dR ${ang(R, prevR).toFixed(2)} deg`);
  prev = P; prevR = R;
}
