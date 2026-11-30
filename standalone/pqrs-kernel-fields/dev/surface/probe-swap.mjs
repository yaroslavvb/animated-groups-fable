// probe-swap.mjs — at a change of the solid's triangulation (2345 PQ|RS, Twist 0.31, L ~ 3.8197): the EXACT solid's
// cone points in its own frame (no pose), per step: in-plane / out-of-plane motion relative to the best-fit plane,
// and sigma (thickness). Is the in-plane shape smooth here, or does it have its own square root?
import { stateFor, withNumbers } from '../../../pqrs-pillows/src/state.js';
import { solidOf } from '../../../pqrs-pillows/src/solid.js';
import { flatEasing } from '../../src/surface/show.js';
const st0 = withNumbers(stateFor('2345'), { tw: 0.31 });
const [from = 3.8190, to = 3.8205, n = 30] = process.argv.slice(2).map(Number);
let prevD = null;
for (let i = 0; i <= n; i++) {
  const L = from + ((to - from) * i) / n, st = withNumbers(st0, { L });
  const S = solidOf(st), V = S.vertex0, E = flatEasing(V, { k: 1 });
  // the six distances between the cone points (rotation-free shape description)
  const D = []; for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) D.push(Math.hypot(V[a][0] - V[b][0], V[a][1] - V[b][1], V[a][2] - V[b][2]));
  const dD = prevD ? Math.max(...D.map((d, k) => Math.abs(d - prevD[k]))) : 0;
  console.log(`L ${L.toFixed(5)} swaps ${S.swaps} sigma ${E.sigma.toExponential(3)} wide ${E.wide.toFixed(4)} max |d distances| ${dD.toExponential(2)} dists ${D.map((d) => d.toFixed(5)).join(' ')}`);
  prevD = D;
}
