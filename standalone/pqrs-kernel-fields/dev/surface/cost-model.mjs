// cost-model.mjs — CPU ms of one slider frame of the Surface pane's model (update + frame) and of the field data
// (src/kf/data.js fieldData, memoised by state: every step is a new state), node, one thread, this machine.
import { stateFor, withNumbers } from '../../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../../src/surface/model.js';
import { createSurfaceModel as pillowsModel } from '../../../pqrs-pillows/src/surface-model.js';
import { fieldData } from '../../src/kf/data.js';
import { DEFAULT_LOOK } from '../../src/kf/params.js';
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
for (const sig of ['3333', '2345', '2223', '2222', '4444']) {
  const st0 = stateFor(sig), mine = createSurfaceModel(), theirs = pillowsModel({ levels: 5 });
  mine.set(st0); theirs.set(st0);
  const a = [], b = [], c = [];
  for (let i = 1; i <= 120; i++) {
    const st = withNumbers(st0, { tw: 0.05 + 0.003 * i });
    let t = performance.now(); mine.update(st, { hold: [st.perm[0], st.perm[1]] }); mine.frame(); a.push(performance.now() - t);
    t = performance.now(); theirs.update(st, { hold: [st.perm[0], st.perm[1]] }); theirs.frame(0); b.push(performance.now() - t);
    t = performance.now(); fieldData(st, DEFAULT_LOOK); c.push(performance.now() - t);
  }
  console.log(`${sig}: model (eased) median ${med(a).toFixed(2)} ms, most ${Math.max(...a).toFixed(1)}; pillows' model ${med(b).toFixed(2)} ms; fieldData ${med(c).toFixed(2)} ms, most ${Math.max(...c).toFixed(1)}`);
}
