// probe-lift-time.mjs — where a held chain's frame goes (node, no browser): the sphere of the present state, its mesh,
// the walk's neighbours, the four paths.
//   node dev/solid/probe-lift-time.mjs [3333|2345|2223|2222] [--linked]
import { stateFor, turnTwist, cardsOf } from '../../src/state.js';
import { smoothOf } from '../../src/smooth.js';
import { createLift } from '../../src/spherelift.js';
import { fixedChain, liftChain } from '../../src/fixed.js';
const sig = process.argv[2] && /^\d{4}$/.test(process.argv[2]) ? process.argv[2] : '3333', link = process.argv.includes('--linked');
const now = () => Number(process.hrtime.bigint()) / 1e6;
let st = turnTwist(stateFor(sig), 0.05);
const card0 = cardsOf(st).find((c) => c.active);
const t0 = now(), held = fixedChain(st, card0, { link });
console.log(sig, 'fixedChain', (now() - t0).toFixed(1), 'ms;', held.curves.length, 'curves,', held.curves.reduce((n, c) => n + c.pts.length / 3 + (c.edge ? c.edge.length / 3 : 0), 0), 'points');
const memo = {}, sums = { smooth: 0, mesh: 0, lift: 0, paths: 0, whole: 0 };
const N = 40;
for (let i = 0; i < N; i++) {
  st = turnTwist(st, 0.006);
  const card = cardsOf(st).find((c) => c.active);
  let a = now();
  const M = smoothOf(st, card, { radius: 1, memo });
  let b = now(); sums.smooth += b - a; a = b;
  const mesh = M.mesh();
  b = now(); sums.mesh += b - a; a = b;
  const L = createLift(mesh, M.kind, M.jumps);
  b = now(); sums.lift += b - a; a = b;
  for (const c of held.curves) { L.path(c.pts); if (c.edge) L.path(c.edge); }
  b = now(); sums.paths += b - a;
  if (i === N - 1) console.log('  last frame: triangles', L.triangles, 'stats', JSON.stringify(L.stats), 'sweeps', M.sweeps);
}
for (const k of Object.keys(sums)) if (k !== 'whole') console.log('  ' + k.padEnd(7), (sums[k] / N).toFixed(2), 'ms a frame');
const memo2 = {};
let st2 = turnTwist(stateFor(sig), 0.05), t = now();
for (let i = 0; i < N; i++) { st2 = turnTwist(st2, 0.006); liftChain(held, st2, cardsOf(st2).find((c) => c.active), memo2); }
console.log('  liftChain, whole:', ((now() - t) / N).toFixed(2), 'ms a frame');
