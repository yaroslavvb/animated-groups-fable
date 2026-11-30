// probe-play4.mjs — Play with the DRAG pose (fit to the picture before, the cut's first pair held 30:1) instead of the
// steady level pose: worst step / median over 3 whole turns, and the drift: the rotation between the poses after each
// whole turn and at the start. node probe-play4.mjs [sig card ...]
import { stateFor, withNumbers, turnTwist, activate, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../../src/surface/model.js';
const args = process.argv.slice(2);
const specs = args.length ? args.map((a) => a.split(':')) : [['3333', '0'], ['3333', '1'], ['3333', '2'], ['2345', '1'], ['2222', '2'], ['4444', '1']];
const angle = (R1, R2) => { let tr = 0; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) tr += R1[3 * r + c] * R2[3 * r + c]; return (Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) * 180) / Math.PI; };
for (const [sig, card] of specs) {
  let st = stateFor(sig);
  if (card !== '0') st = activate(st, CARD_KEYS[Number(card)]).state;
  st = withNumbers(st, { tw: 0.3 });
  const sm = createSurfaceModel(); sm.set(st);
  const R0 = sm.rotation;
  let prev = sm.frame().marks.map((m) => m.p.slice());
  const mv = [], drift = [];
  for (let i = 1; i <= 1500; i++) {
    st = turnTwist(st, 0.002); sm.update(st, { hold: [st.perm[0], st.perm[1]] });
    const P = sm.frame().marks.map((m) => m.p.slice());
    mv.push(Math.max(...P.map((p, f) => Math.hypot(p[0] - prev[f][0], p[1] - prev[f][1], p[2] - prev[f][2]))));
    prev = P;
    if (i % 500 === 0) drift.push(angle(R0, sm.rotation).toFixed(1));
  }
  const med = mv.slice().sort((x, y) => x - y)[mv.length >> 1];
  console.log(`${sig} card ${card}: worst ${(Math.max(...mv) / med).toFixed(2)}x; pose after 1, 2, 3 turns differs from the start by ${drift.join(', ')} degrees`);
}
