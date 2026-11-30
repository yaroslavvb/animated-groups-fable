// bench-tracks.mjs — what opening a signature costs the page here: pillows' stateFor (its family made the first time),
// then region.js's three tracks (memoised after the first time).
import { stateFor } from '../../../pqrs-pillows/src/state.js';
import * as RG from '../../src/region.js';
const I = RG._internals;
RG.tracksOf(stateFor('2345'));            // warm the code once
for (const k of ['2222', '3333', '2223', '4444', '2299', '9999', '7777', '2229', '5678']) {
  const t0 = performance.now(); const st = stateFor(k); const t1 = performance.now(); RG.tracksOf(st); const t2 = performance.now();
  console.log(k, 'stateFor', (t1 - t0).toFixed(1), 'ms; tracksOf first', (t2 - t1).toFixed(1), 'ms');
}
