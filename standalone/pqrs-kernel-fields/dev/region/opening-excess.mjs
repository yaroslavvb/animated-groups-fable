// opening-excess.mjs — at the signature's opening (Twist 0: mirror symmetric), how far above its track's top is each card?
import { stateFor, cardsOf, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import * as RG from '../../src/region.js';
const sigs = process.argv.slice(2).length ? process.argv.slice(2) : ['2222', '3333', '2223', '2345', '4444', '2229', '2299', '9999', '2233', '2234', '3456', '2357', '5432', '2468', '3399', '2399'];
for (const k of sigs) {
  const open = stateFor(k), tr = RG.tracksOf(open), cs = cardsOf(open);
  const rows = cs.map((c, i) => `${c.key} L=${c.L.toFixed(6)} tw=${c.tw.toFixed(4)} top=${tr[i].lmax.toFixed(6)} (${tr[i].end}) excess=${((c.L - tr[i].lmax) / tr[i].lmax).toExponential(2)}`);
  console.log(k.padEnd(5), rows.join(' | '));
}
