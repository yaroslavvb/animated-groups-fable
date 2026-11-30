import { stateFor, withNumbers, cardsOf, activate, keyOf } from '../../../pqrs-pillows/src/state.js';
import { swap, triangle } from '../../../pqrs-pillows/src/flips.js';
import { apply } from '../../../classification-of-surfaces/src/sym/geom.js';
const lenX = (kind, X) => (kind === 'E' ? X : 2 * Math.acosh(Math.max(1, X)));
for (const sig of ['3333', '2345', '2222', '2223']) {
  for (const tw of [0, 0.1, 0.3]) {
    let st = withNumbers(stateFor(sig), { tw });
    const tr = triangle(st);
    const gaps = tr.loops.map((lp) => `${lp.id}:${(Math.abs(lenX(tr.kind, lp.partner) - lenX(tr.kind, lp.X)) / lenX(tr.kind, lp.X)).toFixed(3)}`);
    // press each inactive card: the new cut's twin gap
    const after = [];
    for (const key of ['02|13', '03|12', '01|23']) {
      if (key === keyOf(st)) continue;
      const s2 = activate(st, key).state, t2 = triangle(s2), c = t2.loops[0];
      after.push(`${key}->cut gap ${(Math.abs(lenX(t2.kind, c.partner) - lenX(t2.kind, c.X)) / lenX(t2.kind, c.X)).toFixed(3)}`);
    }
    console.log(sig, 'tw', tw, gaps.join(' '), '|', after.join(' '));
  }
}
let st = withNumbers(stateFor('3333'), { tw: 0.001 });
let t0 = performance.now(); for (let i = 0; i < 20; i++) swap(st, 'cut'); console.log('swap cut ms', ((performance.now() - t0) / 20).toFixed(2));
t0 = performance.now(); for (let i = 0; i < 20; i++) swap(st, 'lo'); console.log('swap lo ms', ((performance.now() - t0) / 20).toFixed(2));
t0 = performance.now(); for (let i = 0; i < 20; i++) cardsOf(st); console.log('cardsOf ms', ((performance.now() - t0) / 20).toFixed(2));
t0 = performance.now(); for (let i = 0; i < 20; i++) triangle(st); console.log('triangle ms', ((performance.now() - t0) / 20).toFixed(2));
const r = swap(st, 'cut'); const c2 = cardsOf(r.state).find((c) => c.key === keyOf(st));
console.log('cut twin seals (back in the old frame):', c2.seals.map((s) => s.map((p) => apply(r.invQ, p).map((x) => x.toFixed(3)).join(',')).join(' -> ')).join(' | '));
console.log('cut seals:', cardsOf(st).find((c) => c.active).seals.map((s) => s.map((p) => p.map((x) => x.toFixed(3)).join(',')).join(' -> ')).join(' | '));
