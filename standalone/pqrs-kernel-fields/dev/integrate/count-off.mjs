// count-off.mjs — integrator: over all 4096 typed signatures (orders 2..9 in four slots), how many open with a card
// off its track (region.js rangesOf, beyond half a slider step as the page shows it), by the number of 2s, and the
// largest excess. Run on the mini: bash tools/remote-node.sh dev/integrate/count-off.mjs
import { stateFor, cardsOf } from '../../../pqrs-pillows/src/state.js';
import { tracksOf, rangesOf } from '../../src/region.js';
const by = {}, worst = [];
let n = 0, off = 0;
const t0 = Date.now();
for (let a = 2; a <= 9; a++) for (let b = 2; b <= 9; b++) for (let c = 2; c <= 9; c++) for (let d = 2; d <= 9; d++) {
  const k = `${a}${b}${c}${d}`, st = stateFor(k);
  if (!st) continue;
  n++;
  const twos = [a, b, c, d].filter((x) => x === 2).length, cards = cardsOf(st), rg = rangesOf(st, cards);
  let any = false;
  cards.forEach((cd, i) => {
    const t = rg[i].track;
    if (!rg[i].off || !t) return;
    const ex = cd.L > t[1] + 5e-4 ? cd.L / t[1] - 1 : cd.L < t[0] - 5e-4 ? cd.L / t[0] - 1 : 0;
    if (ex === 0) return;
    any = true;
    worst.push({ k, card: cd.key, L: +cd.L.toFixed(4), track: t.map((x) => +x.toFixed(4)), excess: +(100 * ex).toFixed(2) });
  });
  if (any) { off++; by[twos] = (by[twos] || 0) + 1; }
}
worst.sort((x, y) => Math.abs(y.excess) - Math.abs(x.excess));
console.log(JSON.stringify({ signatures: n, openWithACardOff: off, byNumberOfTwos: by, largest: worst.slice(0, 6), seconds: (Date.now() - t0) / 1000 }, null, 1));
