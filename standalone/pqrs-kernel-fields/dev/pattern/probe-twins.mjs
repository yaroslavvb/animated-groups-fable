import { stateFor, withNumbers, cardsOf } from '../../../pqrs-pillows/src/state.js';
import { swap } from '../../../pqrs-pillows/src/flips.js';
const t0 = performance.now(); let n = 0;
for (const sig of ['2222', '3333', '2223', '2345', '4444', '9999']) {
  const rows = [];
  for (const tw of [0.0025, 0.01, 0.05, 0.1, 0.2, 0.45, 0.4975]) {
    const st = withNumbers(stateFor(sig), { tw });
    const cs = cardsOf(st), out = [];
    for (const c of cs) {
      if (c.active) continue;
      const tw2 = swap(st, c.id); n++;
      const twin = cardsOf(tw2.state).find((x) => x.key === c.key);
      out.push(`${c.key}:${c.id} ${((twin.length - c.length) / c.length).toFixed(4)}`);
    }
    rows.push(`tw ${tw}: ${out.join('  ')}`);
  }
  console.log(sig, '\n  ' + rows.join('\n  '));
}
console.log('ms per swap+cardsOf', ((performance.now() - t0) / n).toFixed(3));
