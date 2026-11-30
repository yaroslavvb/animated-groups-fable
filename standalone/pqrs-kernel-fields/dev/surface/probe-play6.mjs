// probe-play6.mjs — the steady pose's ingredients around 2229 PR|QS Twist -1/4: the own frame's cone points, the easing
// (e, s), and the level pose of the eased points.
import { stateFor, withNumbers, activate, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { solidOf } from '../../../pqrs-pillows/src/solid.js';
import { levelPose } from '../../../pqrs-pillows/src/surface-model.js';
import { flatEasing, FLAT } from '../../src/surface/show.js';
const st0 = activate(stateFor('2229'), CARD_KEYS[1]).state;
const f3 = (v) => v.map((x) => x.toFixed(3)).join(',');
for (const tw of [-0.252, -0.2502, -0.25, -0.2498, -0.248]) {
  const st = withNumbers(st0, { tw }), S = solidOf(st); S.setRotation([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const V = S.vertex0, E = flatEasing(V, FLAT);
  const k = 1 - E.s, e = E.e;
  const Ve = V.map((x) => { const d = k * (x[0] * e[0] + x[1] * e[1] + x[2] * e[2]); return [x[0] - d * e[0], x[1] - d * e[1], x[2] - d * e[2]]; });
  const [a, b, c, d] = st.perm, L = levelPose(Ve, a, b, c, d);
  console.log(`tw ${tw}: s ${E.s.toFixed(4)} sigma ${E.sigma.toExponential(2)} e [${f3(e)}] swaps ${S.swaps} V0 ${V.map(f3).join(' | ')}`);
  console.log(`   level pose rows x [${f3(L.slice(0, 3))}] y [${f3(L.slice(3, 6))}] z [${f3(L.slice(6, 9))}]`);
}
