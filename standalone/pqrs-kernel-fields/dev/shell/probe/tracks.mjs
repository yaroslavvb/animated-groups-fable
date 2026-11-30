// tracks.mjs — the region's tracks and ranges at each preset's opening, as the cards will show them (a probe)
import { stateFor, cardsOf } from '../../../../pqrs-pillows/src/state.js';
import { tracksOf, rangesOf, allowed } from '../../../src/region.js';
for (const sig of ['2222', '3333', '2223', '2345', '4444', '2346', '2229', '9999']) {
  const st = stateFor(sig), t0 = Date.now(), tr = tracksOf(st), ms = Date.now() - t0, r = rangesOf(st), c = cardsOf(st);
  console.log(sig, `allowed ${allowed(st)}`, `${ms} ms`, c.map((x, i) => `${x.key} L ${x.L.toFixed(3)} track [${tr[i].lmin.toFixed(3)}, ${tr[i].lmax.toFixed(3)}] slider [${r[i].L.map((v) => v.toFixed(3)).join(', ')}]${r[i].off ? ' OFF' : ''}`).join(' | '));
}
