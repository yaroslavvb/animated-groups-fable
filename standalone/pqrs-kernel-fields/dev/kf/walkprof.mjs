// walkprof.mjs — where the tile walk's time goes (4444 and 9999, warm).
import { stateFor } from '../../../pqrs-pillows/src/state.js';
import { layout } from '../../../pqrs-pillows/src/flips.js';
import * as G from '../../src/kf/group.js';
import { radiiOf } from '../../src/kf/data.js';
for (const sig of process.argv.slice(2).length ? process.argv.slice(2) : ['4444', '9999']) {
  const st = stateFor(sig), lay = layout(st), slots = [lay.X(0), lay.X(1), lay.Y(0), lay.Y(1)];
  const fold = G.groupH({ slots, orders: st.orders, feats: st.perm });
  const ordersF = [0, 1, 2, 3].map((f) => st.orders[st.perm.indexOf(f)]), r = radiiOf('H', ordersF);
  const D = r.map((rf, f) => Math.min(2 * (rf + (r.reduce((s, x) => s + x, 0) - rf) / 3), 7));
  const reach = Math.max(...r.map((x) => fold.R + 2.5 * x + 0.05));
  const balls = [0, 1, 2, 3].map((f) => ({ p: fold.bases[f], rho: D[f] })).concat([{ p: [0, 0], rho: reach }]);
  let w;
  for (let i = 0; i < 5; i++) w = G.tileWalk(fold, balls);
  const t0 = performance.now(), N = 20;
  for (let i = 0; i < N; i++) w = G.tileWalk(fold, balls);
  const ms = (performance.now() - t0) / N;
  console.log(sig, 'sides', fold.sides.length, 'touch', fold.nTouch, 'tiles', w.n, 'ms', ms.toFixed(2), 'us/tile', (1000 * ms / w.n).toFixed(2), 'us/neighbour', (1000 * ms / w.n / fold.sides.length).toFixed(3), 'R', fold.R.toFixed(3), 'D', D.map((x) => x.toFixed(2)).join(' '), 'reach', reach.toFixed(2));
  // each ball alone
  for (let b = 0; b < balls.length; b++) { const one = G.tileWalk(fold, [balls[b]]); process.stdout.write(` ball${b}:${one.n}`); }
  console.log();
}
