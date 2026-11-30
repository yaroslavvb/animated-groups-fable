// extremes.mjs — fieldData at the page's hard Length limits and beyond the region: does it end, how long does it take?
import { stateFor, withNumbers } from '../../../pqrs-pillows/src/state.js';
import { fieldData } from '../../src/kf/data.js';
import { DEFAULT_LOOK } from '../../src/kf/params.js';
for (const [sig, L, tw] of [['3333', 0.4, 0], ['3333', 0.2, 0.3], ['3333', 7, 0.1], ['3333', 12, 0.5], ['2223', 0.1, 0.2], ['2223', 6, 0], ['2345', 0.4, 0.3], ['4444', 0.4, 0], ['9999', 0.6, 0], ['9999', 9, 0.2], ['2222', 0.2, 0.3], ['2222', 5, 0]]) {
  const st = withNumbers(stateFor(sig), { L, tw }, { lRange: [0.05, 16] });
  const t0 = performance.now();
  try { const fd = fieldData(st, DEFAULT_LOOK); console.log(sig, 'L', st.L, 'tw', st.tw, 'ms', (performance.now() - t0).toFixed(1), 'atoms', fd.stats.atoms, 'tiles', fd.stats.tiles, 'R', fd.stats.cellRadius.toFixed(2), 'texels', fd.stats.texels, fd.stats.error || ''); }
  catch (err) { console.log(sig, 'L', st.L, 'tw', st.tw, 'ms', (performance.now() - t0).toFixed(1), 'THROWS', err.message); }
}
