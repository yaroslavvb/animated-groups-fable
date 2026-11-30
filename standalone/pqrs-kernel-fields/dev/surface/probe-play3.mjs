// probe-play3.mjs — Play (steady pose) films in the model for many signatures and cards: worst cone-point step / median,
// and where. node probe-play3.mjs [sigs...]
import { stateFor, withNumbers, turnTwist, activate, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../../src/surface/model.js';
const sigs = process.argv.slice(2).length ? process.argv.slice(2) : ['3333', '2345', '2222', '2223', '4444', '2233', '3579'];
for (const sig of sigs) for (const card of [0, 1, 2]) {
  let st = stateFor(sig);
  if (card) st = activate(st, CARD_KEYS[card]).state;
  st = withNumbers(st, { tw: 0.3 });
  const sm = createSurfaceModel(); sm.set(st);
  let prev = sm.frame().marks.map((m) => m.p.slice());
  const mv = [], tw = [];
  for (let i = 0; i < 560; i++) {
    st = turnTwist(st, 0.002); sm.update(st, { steady: true });
    const P = sm.frame().marks.map((m) => m.p.slice());
    mv.push(Math.max(...P.map((p, f) => Math.hypot(p[0] - prev[f][0], p[1] - prev[f][1], p[2] - prev[f][2])))); tw.push(st.tw);
    prev = P;
  }
  const med = mv.slice().sort((x, y) => x - y)[mv.length >> 1];
  let w = 0; mv.forEach((m, i) => { if (m > mv[w]) w = i; });
  console.log(`${sig} card ${card}: worst ${(mv[w] / med).toFixed(2)}x at ${tw[w].toFixed(3)}`);
}
