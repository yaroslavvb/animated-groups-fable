// tracks-table.mjs — integrator: the tracks and the openings of the presets and a few typed signatures, as the page
// has them (region.js tracksOf, rangesOf; pillows' stateFor), for the README's table.
import { stateFor, cardsOf, keyOf } from '../../../pqrs-pillows/src/state.js';
import { tracksOf, rangesOf, allowed, LOWERED } from '../../src/region.js';
const NAME = { '01|23': 'PQ|RS', '02|13': 'PR|QS', '03|12': 'PS|QR' };
for (const k of ['2222', '3333', '2223', '2345', '4444', '2229', '2233', '2299', '9999']) {
  const st = stateFor(k), tr = tracksOf(st), rg = rangesOf(st), cards = cardsOf(st);
  const cells = tr.map((t, i) => `${t.lmin.toFixed(3)} … ${t.lmax.toFixed(3)} (${t.end}${t.end === 'tie' ? `; R ${t.lmaxR.toFixed(3)}` : ''})`);
  const open = cards.map((c, i) => `${c.L.toFixed(3)}${rg[i].off ? ' off' : ''}`).join(', ');
  console.log(`| ${k} | ${LOWERED[k] ? '×' + LOWERED[k] : ''} | ${cells.join(' | ')} | ${open} (${NAME[keyOf(st)]}) | ${allowed(st)} |`);
}
