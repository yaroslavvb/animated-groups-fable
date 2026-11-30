import { stateFor, withNumbers } from '../../../pqrs-pillows/src/state.js';
import { createSurfaceModel } from '../../../pqrs-pillows/src/surface-model.js';
import { easeFlat } from '../../src/surface/show.js';
const st0 = stateFor('3333');
const sm = createSurfaceModel({ levels: 5 });
const f3 = (p) => p.map((x) => x.toFixed(4)).join(',');
for (const [i, v] of [-0.006, -0.004, -0.002, 0, 0.002, 0.004, 0.006].entries()) {
  const next = withNumbers(st0, { tw: v });
  if (i === 0) sm.set(next); else sm.update(next, { hold: [next.perm[0], next.perm[1]] });
  const raw = sm.frame(0), fr = easeFlat(raw, { k: 0.32, sep: [2, 6] });
  console.log(`tw ${v}: e ${f3(fr.ease.e)} m ${f3(fr.ease.m)} s ${fr.ease.s.toFixed(3)} size ${fr.ease.size.toFixed(3)} sigma ${fr.ease.sigma.toFixed(4)} perm ${next.perm.join('')}`);
  console.log('   exact ' + raw.marks.map((m) => m.id + '[' + f3(m.p) + ']').join(' '));
  console.log('   eased ' + fr.marks.map((m) => m.id + '[' + f3(m.p) + ']').join(' '));
}
