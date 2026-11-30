// table-presets.mjs — the numbers the README section quotes: tracks of the presets and of a few typed signatures.
import { stateFor, cardsOf, keyOf, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import * as RG from '../../src/region.js';
for (const k of ['2222', '3333', '2223', '2345', '4444', '2229', '2233', '2299', '9999']) {
  const o = stateFor(k), tr = RG.tracksOf(o), b = RG.boundsOf(o), cs = cardsOf(o);
  console.log(`| ${k} | ${b.scale === 1 ? '' : b.scale} | ${tr.map((t) => `${t.lmin.toFixed(3)} … ${t.lmax.toFixed(3)} (${t.end}${t.end === 'tie' ? `; R ${t.lmaxR.toFixed(3)}` : ''})`).join(' | ')} | ${cs.map((c) => c.L.toFixed(3)).join(', ')} (cut ${keyOf(o)}) |`);
}
