// How far do the copies of the cone points near the view move under one slider step, against their spacing?
// For each signature and state, copies of each feature within 2.2 of points of the tile D (where the view's middle is
// kept), under Twist steps and Length steps of several sizes: the largest displacement and the least spacing.
import { buildPatternModel } from '../../../two-features-two-handles/src/handles.js';
import { stateFor, withNumbers } from '../../../pqrs-pillows/src/state.js';
import { featureClasses, copiesNear, nearestCopy, dist } from '../../src/pattern/copies.js';
const t0 = performance.now(); let nb = 0;
const model = (st) => { nb++; return buildPatternModel(st); };
const out = [];
for (const sig of (process.argv[2] || '3333,2345,2222,2223,4444,2229,9999').split(',')) {
  for (const tw0 of [0.13, -0.31, 0.45]) {
    const st0 = withNumbers(stateFor(sig), { tw: tw0 }), m0 = model(st0), C0 = featureClasses(st0, m0), kind = m0.D.G.kind;
    // sample points: the tile's corners and middle; copies of each feature within reach of them
    const samples = [m0.D.at, ...m0.D.verts];
    for (const [what, step] of [['tw', 0.01], ['tw', 0.05], ['tw', 0.1], ['L', 0.02], ['L', 0.08]]) {
      const st1 = what === 'tw' ? withNumbers(st0, { tw: tw0 + step > 0.5 ? tw0 - step : tw0 + step }) : withNumbers(st0, { L: st0.L * (1 + step) });
      const m1 = model(st1), C1 = featureClasses(st1, m1);
      let worstMove = 0, leastSpace = Infinity;
      for (let f = 0; f < 4; f++) for (const p of samples) {
        const near = copiesNear(m0, C0.classOf[f], p, 1);
        if (near.length > 1) leastSpace = Math.min(leastSpace, dist(kind, near[0].q, near[1].q));
        for (const c of near.slice(0, 3)) { const q = nearestCopy(m1, C1.classOf[f], c.q); if (q) worstMove = Math.max(worstMove, q.d); }
      }
      out.push({ sig, tw0, what, step, worstMove: +worstMove.toFixed(4), leastSpace: +leastSpace.toFixed(3), ratio: +(worstMove / leastSpace).toFixed(3) });
    }
  }
}
console.table(out);
console.log('models built', nb, 'ms per model+checks', ((performance.now() - t0) / nb).toFixed(2));
const t1 = performance.now(); for (let i = 0; i < 50; i++) buildPatternModel(withNumbers(stateFor('2345'), { tw: 0.1 + i * 0.001 })); console.log('buildPatternModel 2345 ms', ((performance.now() - t1) / 50).toFixed(3));
