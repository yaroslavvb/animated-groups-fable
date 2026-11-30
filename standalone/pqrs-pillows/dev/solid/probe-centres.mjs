// node dev/solid/probe-centres.mjs [k ...] : how far the four cone points stand apart on the round sphere, against
// their true distances (each pair's seal, the shortest way between them in the orbifold: surface-model's edges).
import { smoothOf } from '../../src/smooth.js';
import { solidOf } from '../../src/solid.js';
import * as S from '../../src/state.js';
const arc = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
for (const k of process.argv.slice(2).length ? process.argv.slice(2) : ['3333', '2345', '2223', '2222', '4444', '2246']) for (const tw of [0, 0.125, 0.25, 0.5]) {
  const st = S.withNumbers(S.stateFor(k), { tw }), card = S.cardsOf(st).find((c) => c.active), M = smoothOf(st, card, { radius: 1 }), sol = solidOf(st);
  const at = (f) => M.cones.find((c) => c.feature === f).p, out = [];
  let worst = 0;
  for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
    const onSphere = arc(at(a), at(b)) * M.scale, truth = sol.dist[a][b];
    worst = Math.max(worst, Math.abs(onSphere / truth - 1));
    out.push(`${'PQRS'[a]}${'PQRS'[b]} ${onSphere.toFixed(2)}/${truth.toFixed(2)}`);
  }
  console.log(`${k} tw ${tw}: rho ${M.scale.toFixed(3)}, caps ${M.caps.map((c) => (c * 180 / Math.PI).toFixed(0)).join(' ')} deg; sphere/true: ${out.join('  ')}; worst off by ${(100 * worst).toFixed(0)} %`);
}
