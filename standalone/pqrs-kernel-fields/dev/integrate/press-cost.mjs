// press-cost.mjs — integrator's probe: what a press costs (pillows' activate re-ties the comma print this page never
// draws) against flips.js flip, and whether the overlay model builds on a flipped state whose print is left null.
import { stateFor, activate, withNumbers, CARD_KEYS, keyOf } from '../../../pqrs-pillows/src/state.js';
import { flip } from '../../../pqrs-pillows/src/flips.js';
import { overlayModel } from '../../src/pattern/glue.js';
import { performance } from 'node:perf_hooks';
for (const sig of ['3333', '2345', '2223', '2222', '4444']) {
  let st = withNumbers(stateFor(sig), { tw: 0.137 });
  const tA = [], tF = [], tM = [];
  for (let rep = 0; rep < 3; rep++) {
    for (const key of CARD_KEYS) {
      if (key === keyOf(st)) continue;
      let t0 = performance.now(); const a = activate(st, key); tA.push(performance.now() - t0);
      t0 = performance.now(); const f = flip(st, key); tF.push(performance.now() - t0);
      const bare = { ...f.state, print: null };
      t0 = performance.now(); overlayModel(bare); overlayModel(a.state); tM.push(performance.now() - t0);
      const same = ['L', 'tw', 'k'].every((n) => a.state[n] === f.state[n]) && a.state.perm.join() === f.state.perm.join();
      if (!same) console.log(sig, key, 'activate and flip differ');
    }
    st = withNumbers(st, { tw: st.tw - 0.05 });
  }
  const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1].toFixed(1);
  console.log(sig, 'activate median ms', med(tA), 'max', Math.max(...tA).toFixed(1), '| flip median', med(tF), '| two overlay models', med(tM));
}
