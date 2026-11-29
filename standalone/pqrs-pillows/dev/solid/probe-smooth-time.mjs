// node dev/solid/probe-smooth-time.mjs : how long the round sphere takes, frame by frame, as a slider would move it:
// a Twist (the pillows' discs are kept) and a Length (they are made again, each from the one before).
import { createSurfaceModel } from '../../src/surface-model.js';
import * as S from '../../src/state.js';
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)], max = (a) => Math.max(...a);
for (const k of ['3333', '2345', '2222', '2223', '4444']) {
  const st0 = S.withNumbers(S.stateFor(k), { tw: 0.1 }), sm = createSurfaceModel({ levels: 5 }).set(st0);
  let t0 = performance.now();
  sm.frame(0, 0, { smooth: true, chain: true, link: true });
  const first = performance.now() - t0, tw = [], len = [], plain = [];
  let st = st0;
  for (let i = 1; i <= 40; i++) { st = S.turnTwist(st, 0.004); sm.update(st, { steady: true }); t0 = performance.now(); sm.frame(0, 0, { smooth: true, chain: true, link: true }); tw.push(performance.now() - t0); }
  for (let i = 1; i <= 40; i++) { st = S.turnTwist(st, 0.004); sm.update(st, { steady: true }); t0 = performance.now(); sm.frame(0, 0, { smooth: true }); plain.push(performance.now() - t0); }
  for (let i = 1; i <= 40; i++) { st = S.withNumbers(st, { L: st.L * 1.004 }); sm.update(st); t0 = performance.now(); sm.frame(0, 0, { smooth: true, chain: true, link: true }); len.push(performance.now() - t0); }
  console.log(`${k}: first ${first.toFixed(0)} ms; a Twist step: ${med(tw).toFixed(1)} ms (worst ${max(tw).toFixed(1)}) with the linked rings, ${med(plain).toFixed(1)} ms (worst ${max(plain).toFixed(1)}) with the partitions' lines; a Length step: ${med(len).toFixed(1)} ms (worst ${max(len).toFixed(1)})`);
}
