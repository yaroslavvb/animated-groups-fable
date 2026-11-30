// example-stop.mjs — the README's off-track example on 3333: PQ|RS short, PS|QR carried off its track, pressed, twisted.
import { stateFor, cardsOf, keyOf, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { flip } from '../../../pqrs-pillows/src/flips.js';
import * as RG from '../../src/region.js';
const press = (s, key) => (key === keyOf(s) ? s : flip(s, key).state);
let s = RG.limit(stateFor('3333'), { L: 1.7 }).state;
console.log('cards', cardsOf(s).map((c) => `${c.key} ${c.L.toFixed(3)} ${c.tw.toFixed(3)}`).join(' | '), 'ranges', JSON.stringify(RG.rangesOf(s).map((r) => [r.key, r.off])));
const off = RG.rangesOf(s).filter((r) => r.off).map((r) => r.key);
for (const key of off) {
  const a = press(s, key);
  const ends = [1, -1].map((dir) => { let x = a, n = 0; for (; n < 400; n++) { const r = RG.limit(x, { tw: x.tw + dir * 0.002 }); if (r.state === x) break; x = r.state; } return x.tw; });
  const down = RG.limit(a, { L: 0.1 });
  console.log(key, 'L', a.L.toFixed(3), 'tw', a.tw.toFixed(4), '-> Twist stops at', ends.map((t) => t.toFixed(4)).join(' and '), '; Length down to', down.state.L.toFixed(4), down.stopped);
}
