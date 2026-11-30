// probe-lift-steps.mjs — the long steps of a lifted curve's pieces: where in the piece (an end is a seam), and where
// on the sphere.   node dev/solid/probe-lift-steps.mjs <sig> <L> <held at> <turned> <f>
import { stateFor, turnTwist, withNumbers, cardsOf } from '../../src/state.js';
import { fixedChain } from '../../src/fixed.js';
import { smoothOf } from '../../src/smooth.js';
import { createLift } from '../../src/spherelift.js';
const [sig, L, tw0, by, f] = [process.argv[2] || '2223', Number(process.argv[3] || 6), Number(process.argv[4] || 0.1), Number(process.argv[5] || 0), Number(process.argv[6] || 2)];
const dH = (a, b) => 2 * Math.asinh(Math.sqrt(Math.max(0, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 - (a[2] - b[2]) ** 2) / 4));
let st0 = turnTwist(withNumbers(stateFor(sig), { L }), tw0);
const held = fixedChain(st0, cardsOf(st0).find((c) => c.active), {});
const st = turnTwist(st0, by), card = cardsOf(st).find((c) => c.active), M = smoothOf(st, card, { radius: 1 });
console.log('state', sig, 'L', st.L, 'tw', st.tw, 'perm', st.perm, 'orders', st.orders, 'degenerate', M.degenerate, 'jumps', M.jumps.length, 'cuff', M.cuff, 'caps', M.caps.map((x) => +x.toFixed(3)));
const c = held.curves.find((x) => x.f === f && x.kind === 'ring'), Lf = createLift(M.mesh(), M.kind, M.jumps), runs = Lf.pieces(c.pts);
const app = (A, v) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]];
const fermi = (y) => { const q = app(M.chart.toChart, y), off = Math.asinh(q[1]); return [Math.asinh(q[0] / Math.cosh(off)), off].map((x) => +x.toFixed(3)); };
let k = 0;
for (const run of runs) {
  const steps = [];
  for (let i = 1; i < run.length; i++) steps.push(dH(run[i], run[i - 1]));
  const long = steps.map((s, i) => [s, i]).filter(([s]) => s > 0.25);
  console.log('piece', runs.indexOf(run), 'points', run.length, 'sphere points', k, '…', '| from', fermi(run[0]), 'to', fermi(run[run.length - 1]), '| long steps', long.map(([s, i]) => `${i + 1}/${run.length - 1}: ${s.toFixed(3)} ${JSON.stringify(fermi(run[i]))}->${JSON.stringify(fermi(run[i + 1]))}`).join('  ') || 'none');
  k += run.length - 2;
}
// the same curve on the sphere: where its points are
const n = c.pts.length / 3, zs = [];
for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 24))) zs.push(`${i}:(${[0, 1, 2].map((j) => c.pts[3 * i + j].toFixed(2))})`);
console.log('sphere:', zs.join(' '));
console.log('cones', M.cones.map((q) => `${'PQRS'[q.feature]}(${q.p.map((x) => x.toFixed(2))})`).join(' '));
