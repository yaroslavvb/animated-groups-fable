// node dev/solid/probe-play.mjs [k ...] : a Twist played round (state.js turnTwist) as the Surface pane is handed it
// (surface-model update with the cut's first pair held): how far the four cone points are from where they started
// after each whole turn, and the largest move of a cone point in one step (a frame at 60 a second).
// --fit: posed by the step-by-step fit of a slider's drag instead (it drifts: that is why a play has its own pose).
import * as S from '../../src/state.js';
import { createSurfaceModel } from '../../src/surface-model.js';

const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const STEPS = 375;                       // a whole turn at 0.16 turns a second, 60 frames a second
const sigs = process.argv.slice(2).filter((a) => /^[2-9]{4}$/.test(a));
for (const k of sigs.length ? sigs : ['3333', '2345', '2222']) for (const start of [0.1, 0]) {
  let st = S.withNumbers(S.stateFor(k), { tw: start });
  const sm = createSurfaceModel({ levels: 2 }).set(st), first = sm.shown, size = Math.max(...first.map((p) => Math.hypot(...p)));
  const out = [];
  let worst = 0, worstAt = 0;
  for (let turn = 1; turn <= 3; turn++) {
    for (let i = 0; i < STEPS; i++) {
      const before = sm.shown;
      st = S.turnTwist(st, 1 / STEPS);
      sm.update(st, { hold: [st.perm[0], st.perm[1]], steady: !process.argv.includes('--fit') });
      const now = sm.shown, move = Math.max(...now.map((p, f) => dist3(p, before[f])));
      if (move > worst) { worst = move; worstAt = st.tw; }
    }
    out.push((Math.max(...sm.shown.map((p, f) => dist3(p, first[f]))) / size).toFixed(4));
  }
  console.log(`${k} from Twist ${start}: after 1, 2, 3 turns the cone points are off by ${out.join(', ')} of the solid's size; largest step ${(worst / size).toFixed(4)} of its size, at Twist ${worstAt.toFixed(4)}`);
}
