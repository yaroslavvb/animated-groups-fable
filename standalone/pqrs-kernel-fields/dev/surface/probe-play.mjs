// probe-play.mjs — Play in the model: the cut's Twist turned round and round (pillows' turnTwist, steady pose), the
// largest cone-point step against the median, through Twist 0 and the wrap at +1/2. node probe-play.mjs [sig] [card]
import { stateFor, withNumbers, turnTwist, activate, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../../src/surface/model.js';
import { createSurfaceModel as pillowsModel } from '../../../pqrs-pillows/src/surface-model.js';
const [sig = '3333', card = '0'] = process.argv.slice(2);
for (const [name, make] of [['eased', () => createSurfaceModel()], ['exact', () => pillowsModel({ levels: 5 })]]) {
  let st = withNumbers(stateFor(sig), { tw: 0.3 });
  if (card !== '0') st = withNumbers(activate(st, CARD_KEYS[Number(card)]).state, { tw: 0.3 });
  const sm = make(); sm.set(st);
  sm.update(withNumbers(st, { tw: 0.301 }), { hold: [st.perm[0], st.perm[1]] }); st = sm.state;
  let prev = sm.frame(0).marks.map((m) => m.p.slice());
  const moves = [], tws = [];
  let wraps = 0;
  for (let i = 0; i < 560; i++) {
    const before = st.tw; st = turnTwist(st, 0.002); if (st.tw < before) wraps++;
    sm.update(st, { steady: true });
    const P = sm.frame(0).marks.map((m) => m.p.slice());
    moves.push(Math.max(...P.map((p, f) => Math.hypot(p[0] - prev[f][0], p[1] - prev[f][1], p[2] - prev[f][2])))); tws.push(st.tw);
    prev = P;
  }
  const med = moves.slice().sort((a, b) => a - b)[moves.length >> 1];
  let w = 0; moves.forEach((m, i) => { if (m > moves[w]) w = i; });
  console.log(`${sig} card ${card} ${name}: median ${med.toExponential(2)}, largest ${(moves[w] / med).toFixed(2)}x at tw ${tws[w].toFixed(3)}; wraps ${wraps}`);
}
