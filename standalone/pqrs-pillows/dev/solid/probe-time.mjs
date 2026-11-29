// node dev/solid/probe-time.mjs : how long the chainmail of a state takes, plain and interlinked (a fresh state each time)
import { chainmailOf } from '../../src/chainmail.js';
import * as S from '../../src/state.js';
for (const [k, L, perm] of [['2223', 1.925, '0132'], ['2223', 0, null], ['3333', 0, null], ['2345', 0, null], ['2222', 0, null], ['4444', 0, null], ['2399', 0, null]]) {
  const times = { plain: [], linked: [] };
  for (let r = 0; r < 6; r++) for (const link of [false, true]) {
    let st = S.stateFor(k);
    if (perm) st = { ...st, perm: perm.split('').map(Number) };
    st = S.withNumbers(st, { ...(L ? { L } : {}), tw: 0.05 + 0.07 * r });
    const t0 = performance.now();
    chainmailOf(st, { link });
    times[link ? 'linked' : 'plain'].push(performance.now() - t0);
  }
  const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)].toFixed(1);
  console.log(`${k}${L ? ' L ' + L : ''}: plain ${med(times.plain)} ms (first ${times.plain[0].toFixed(0)}), linked ${med(times.linked)} ms (first ${times.linked[0].toFixed(0)})`);
}
