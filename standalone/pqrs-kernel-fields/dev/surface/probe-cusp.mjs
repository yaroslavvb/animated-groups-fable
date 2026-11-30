// probe-cusp.mjs — how the exact solid moves per slider step through Twist 0 (and a Length sweep): world-space
// displacement of the mesh's vertices between consecutive steps, with the pillows pose rules (hold the moved pair).
// node probe-cusp.mjs [sig] [from] [to] [steps] [L|tw]
import { stateFor, withNumbers, keyOf, cardsOf } from '../../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../../../pqrs-pillows/src/surface-model.js';

const [sig = '3333', from = '-0.05', to = '0.05', steps = '100', what = 'tw', fixed = ''] = process.argv.slice(2);
let st = stateFor(sig);
if (fixed) st = withNumbers(st, what === 'tw' ? { L: Number(fixed) } : { tw: Number(fixed) });
const sm = createSurfaceModel({ levels: 5 });
const t0 = performance.now();
let prev = null, prevMarks = null;
const rows = [];
for (let i = 0; i <= Number(steps); i++) {
  const v = Number(from) + (Number(to) - Number(from)) * i / Number(steps);
  const next = withNumbers(st, what === 'tw' ? { tw: v } : { L: v });
  if (i === 0) sm.set(next); else sm.update(next, { hold: [next.perm[0], next.perm[1]] });
  const fr = sm.frame(0);
  const P = fr.positions;
  if (prev) {
    let mx = 0, s2 = 0;
    for (let k = 0; k < P.length; k += 3) { const d = Math.hypot(P[k] - prev[k], P[k + 1] - prev[k + 1], P[k + 2] - prev[k + 2]); mx = Math.max(mx, d); s2 += d * d; }
    let mk = 0;
    for (let f = 0; f < 4; f++) mk = Math.max(mk, Math.hypot(...[0, 1, 2].map((x) => fr.marks[f].p[x] - prevMarks[f][x])));
    rows.push({ i, v, max: mx, rms: Math.sqrt(s2 / (P.length / 3)), marks: mk, thick: fr.thick, swaps: fr.swaps, radius: fr.frame.radius });
  }
  prev = Float32Array.from(P); prevMarks = fr.marks.map((m) => m.p.slice());
}
const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
const mR = med(rows.map((r) => r.rms)), mM = med(rows.map((r) => r.max));
console.log(`${sig} ${what} ${from}..${to} in ${steps} steps; median rms ${mR.toExponential(2)}, median max ${mM.toExponential(2)}; ${(performance.now() - t0).toFixed(0)} ms`);
for (const r of rows) if (r.rms > 2 * mR || r.max > 2 * mM || Math.abs(r.v) < 2.5 * Math.abs((Number(to) - Number(from)) / Number(steps))) console.log(`  i ${r.i} v ${r.v.toFixed(4)} rms ${r.rms.toExponential(2)} (${(r.rms / mR).toFixed(1)}x) max ${r.max.toExponential(2)} (${(r.max / mM).toFixed(1)}x) marks ${r.marks.toExponential(2)} thick ${r.thick.toExponential(2)} swaps ${JSON.stringify(r.swaps)} R ${r.radius.toFixed(3)}`);
