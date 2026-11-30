// opening-lobe.mjs — at each opening, the depth of the tie lobe (the cut longer than its twin) at each card's Length.
import { stateFor, cardsOf } from '../../../pqrs-pillows/src/state.js';
import * as RG from '../../src/region.js';
const I = RG._internals;
const sigs = process.argv.slice(2).length ? process.argv.slice(2) : ['2222', '3333', '2223', '2345', '4444', '2299', '9999', '2233', '3456', '2357', '2468', '3399', '2399'];
for (const k of sigs) {
  const open = stateFor(k), R = RG.regionOf(k), cs = cardsOf(open), tr = RG.tracksOf(open);
  const rows = cs.map((c, i) => {
    const F = I.cardFrame(R, c.key), m = I.circleMargins(F, c.L, c.L, {});
    return `${c.key} L=${c.L.toFixed(5)} tieMin=${m.tie.toExponential(2)} ${tr[i].end}`;
  });
  console.log(k.padEnd(5), rows.join(' | '));
}
