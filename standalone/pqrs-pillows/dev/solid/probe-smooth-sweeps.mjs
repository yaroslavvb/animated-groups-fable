// node dev/solid/probe-smooth-sweeps.mjs : how many rounds the two discs of the sphere take: cold, and from the disc
// before as a Length moves in small steps; and how long one call takes
import { smoothOf } from '../../src/smooth.js';
import * as S from '../../src/state.js';
for (const k of ['3333', '2345', '2222', '4444']) {
  const memo = {};
  let st = S.withNumbers(S.stateFor(k), { tw: 0.1 }), t0 = performance.now(), M = smoothOf(st, S.cardsOf(st).find((c) => c.active), { memo });
  const cold = `${M.sweeps} rounds, ${(performance.now() - t0).toFixed(0)} ms`, warm = [], ms = [];
  for (let i = 0; i < 30; i++) {
    st = S.withNumbers(st, { L: st.L * 1.004 });
    t0 = performance.now();
    M = smoothOf(st, S.cardsOf(st).find((c) => c.active), { memo });
    ms.push(performance.now() - t0); warm.push(Math.max(...M.sweeps));
  }
  console.log(`${k}: cold ${cold}; a Length step of 0.4 %: ${Math.min(...warm)} to ${Math.max(...warm)} rounds, ${(ms.reduce((a, b) => a + b) / ms.length).toFixed(1)} ms a call`);
}
