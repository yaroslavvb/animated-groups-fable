// sym-lobes.mjs — at mirror-symmetric states (the cut's Twist 0 or 1/2, its Length across its track), the depth of the
// tie lobe of each card at its own Length (how far the cut would be longer than its twin if that card were pressed and
// its Twist turned the wrong way). node sym-lobes.mjs [sigs...]
import { stateFor, cardsOf, activate, withNumbers, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import * as RG from '../../src/region.js';
const I = RG._internals;
const sigs = process.argv.slice(2).length ? process.argv.slice(2) : ['2345', '2233', '2357', '2399', '3456', '2468', '2229', '2299', '2223'];
for (const k of sigs) {
  const open = stateFor(k), R = RG.regionOf(k), tr = RG.tracksOf(open);
  let worst = 0, where = '';
  for (let ci = 0; ci < 3; ci++) {
    const key = CARD_KEYS[ci], base = activate(open, key).state, t = tr[ci];
    for (const tw0 of [0, 0.5]) for (let n = 0; n <= 40; n++) {
      const L = t.lmin + ((t.lmax - t.lmin) * n) / 40;
      const st = withNumbers(base, { L, tw: tw0 }, { lRange: [0.05, 16] });
      for (const c of cardsOf(st)) {
        if (c.key === key) continue;
        const F = I.cardFrame(R, c.key), m = I.circleMargins(F, c.L, c.L, {}), a = Math.min(0.5, Math.abs(c.tw)), own = I.boxMargins(F, c.L, c.L, a, a, {});
        if (Math.abs(own.tie) > 1e-6) continue;          // only a card that sits AT a tie (the third card of a mirror-symmetric state)
        if (-m.tie > worst) { worst = -m.tie; where = `cut ${key} L ${L.toFixed(3)} tw ${tw0}: card ${c.key} L ${c.L.toFixed(3)} tw ${c.tw.toFixed(4)}`; }
      }
    }
  }
  console.log(k, 'deepest lobe at a symmetric state:', worst.toExponential(2), where);
}
