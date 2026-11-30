// bench.mjs — the cost of limit() and playStep() on the Intel: on the track, off it, at the edge.
import { stateFor, cardsOf, keyOf, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { flip } from '../../../pqrs-pillows/src/flips.js';
import * as RG from '../../src/region.js';
const press = (s, key) => (key === keyOf(s) ? s : flip(s, key).state);
const time = (label, f, n = 200) => { f(); const t0 = performance.now(); for (let i = 0; i < n; i++) f(i); const ms = (performance.now() - t0) / n; console.log(label.padEnd(44), ms.toFixed(3), 'ms'); };
for (const k of ['3333', '2345', '9999', '2222']) {
  const open = stateFor(k), tr = RG.tracksOf(open), i = CARD_KEYS.indexOf(keyOf(open)), t = tr[i];
  let s = RG.limit(open, { L: t.lmax }).state;
  time(`${k} on track, Twist step at the top`, (j) => { s = RG.limit(s, { tw: ((s.tw + 0.5 + 0.007) % 1) - 0.5 }).state; });
  let s2 = RG.limit(open, { L: t.lmin }).state;
  const off = RG.rangesOf(s2).find((x) => x.off);
  if (off) {
    let s3 = press(s2, off.key);
    time(`${k} off track (${off.key}), Twist step`, () => { const r = RG.limit(s3, { tw: Math.max(-0.5, Math.min(0.5, s3.tw + 0.004)) }); s3 = r.stopped === 'region' ? press(s2, off.key) : r.state; });
    let s4 = press(s2, off.key);
    time(`${k} off track, Length step down`, () => { const r = RG.limit(s4, { L: s4.L - 0.002 }); s4 = r.state.L <= tr[CARD_KEYS.indexOf(off.key)].lmax ? press(s2, off.key) : r.state; });
  }
  let p = null, s5 = s;
  time(`${k} playStep`, () => { const r = RG.playStep(s5, p, 1 / 60); s5 = r.state; p = r.play; });
  time(`${k} rangesOf`, () => RG.rangesOf(s5));
  time(`${k} allowed`, () => RG.allowed(s5));
  time(`${k} cardsOf (pillows)`, () => cardsOf(s5));
}
