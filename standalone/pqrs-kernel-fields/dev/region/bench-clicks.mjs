// bench-clicks.mjs — the worst cost of one limit(): clicks on a rail (one big step) and drags at the edge, off the track.
import { stateFor, cardsOf, keyOf, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { flip } from '../../../pqrs-pillows/src/flips.js';
import * as RG from '../../src/region.js';
const I = RG._internals;
const press = (s, key) => (key === keyOf(s) ? s : flip(s, key).state);
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
for (const k of process.argv.slice(2).length ? process.argv.slice(2) : ['3333', '2345', '9999', '2299', '2222']) {
  const open = stateFor(k), tr = RG.tracksOf(open);
  const times = [], boxes = [];
  for (let n = 0; n < 300; n++) {
    // an off-track state: a short cut on one card, then another card pressed
    const i = Math.floor(rnd() * 3), t = tr[i];
    let s = RG.limit(press(open, CARD_KEYS[i]), { tw: rnd() - 0.5 }).state;
    s = RG.limit(s, { L: t.lmin + (t.lmax - t.lmin) * rnd() * 0.3 }).state;
    const j = (i + 1 + Math.floor(rnd() * 2)) % 3;
    s = press(s, CARD_KEYS[j]);
    const want = rnd() < 0.5 ? { tw: rnd() - 0.5 } : { L: tr[j].lmin + (tr[j].lmax * 1.3 - tr[j].lmin) * rnd() };
    const t0 = performance.now(); RG.limit(s, want); const ms = performance.now() - t0;
    times.push(ms); boxes.push(I.STATS.boxes);
  }
  times.sort((a, b) => a - b); boxes.sort((a, b) => a - b);
  const q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
  console.log(k, 'limit ms 50/90/99/max', [0.5, 0.9, 0.99, 1].map((p) => q(times, p).toFixed(2)).join(' '), ' boxes 50/90/99/max', [0.5, 0.9, 0.99, 1].map((p) => q(boxes, p)).join(' '), ' budget hits', boxes.filter((b) => b > 6000).length);
}
