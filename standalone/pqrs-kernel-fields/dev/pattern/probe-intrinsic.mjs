// Is the core's field a function of the orbifold alone? F of a state at p against F of a flipped state at Q p.
import { stateFor, withNumbers, activate, keyOf } from '../../../pqrs-pillows/src/state.js';
import { fieldData, evalField } from '../../src/kf/data.js';
import { apply } from '../../../classification-of-surfaces/src/sym/geom.js';
const look = { style: 'print', palette: 'mint', alpha: 2.1, omega: 0.5, beta: 1, mu: 1 };
const pts = [];
for (let i = 0; i < 40; i++) { const r = 0.9 * Math.sqrt((i + 0.5) / 40), t = i * 2.39996; const w = [r * Math.cos(t), r * Math.sin(t)], r2 = w[0] ** 2 + w[1] ** 2; pts.push([2 * w[0] / (1 - r2), 2 * w[1] / (1 - r2), (1 + r2) / (1 - r2)]); }
for (const sig of ['2345', '3333', '2223']) {
  for (const tw of [-0.0123, 0.11, 0.2655]) {
    const st = withNumbers(stateFor(sig), { tw }), fd0 = fieldData(st, look);
    const out = [];
    for (const key of ['02|13', '03|12']) {
      if (key === keyOf(st)) continue;
      const a = activate(st, key), fd1 = fieldData(a.state, look);
      let worst = 0, rms = 0;
      for (const p of pts) {
        const q = apply(a.Q, p), F0 = evalField(fd0, p), F1 = evalField(fd1, q);
        const d = Math.hypot(F0[0] - F1[0], F0[1] - F1[1]); worst = Math.max(worst, d); rms += Math.hypot(...F0) ** 2;
      }
      out.push(`${key}: worst |F - F'| ${worst.toExponential(2)} (field rms ${Math.sqrt(rms / pts.length).toFixed(3)})`);
    }
    console.log(sig, 'tw', tw, out.join('   '));
  }
}
