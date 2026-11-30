// How many line and mark instances the GL overlay needs (its limit: 128 of each), with the six seals.
import { stateFor, withNumbers } from '../../../pqrs-pillows/src/state.js';
import { overlayModelNode } from './overlay-model-node.mjs';
import { collectFeatureTiles } from '../../src/pattern/overlay-gl.gen.js';
import { locateTilePSU } from '../../src/pattern/pane.gen.js';
const rows = [];
for (const sig of (process.argv[2] || '3333,2345,4444,6666,7777,8888,9999,2229,3999,2223').split(',')) {
  let worst = { seg: 0, mark: 0 };
  for (const tw of [0, 0.13, 0.25, 0.4, -0.31]) for (const Lf of [0.7, 1, 1.4]) {
    const st0 = withNumbers(stateFor(sig), { tw }), st = withNumbers(st0, { L: st0.L * Lf });
    const m = overlayModelNode(st, true);
    if (m.D.G.kind !== 'H') continue;
    const { D, A } = m, area = Math.abs(D.G.area(D.verts));
    const repSegs = m.lines.map((ln, k) => ({ a: ln.a, b: ln.b, kind: 1, grpIdx: k }));
    const marked = A.classes.filter((c) => c.n > 1).map((c) => ({ c, v: c.verts[0] }));
    const r = collectFeatureTiles(D, A, { commaSamples: [], repSegs, marked, area, locateTile: locateTilePSU });
    const seg = r.segTiles.reduce((s, x) => s + x.length, 0), mark = r.markTiles.reduce((s, x) => s + x.length, 0);
    if (seg > worst.seg) worst.seg = seg;
    if (mark > worst.mark) worst.mark = mark;
    if (r.truncated) worst.truncated = true;
  }
  rows.push({ sig, ...worst });
}
console.table(rows);
