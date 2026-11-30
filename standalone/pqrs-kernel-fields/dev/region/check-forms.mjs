// check-forms.mjs — region.js's closed forms against pillows' engine; the tracks of a few signatures; the openings.
import { stateFor, cardsOf, withNumbers, activate, keyOf, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { triangle } from '../../../pqrs-pillows/src/flips.js';
import * as RG from '../../src/region.js';

const sigs = process.argv.slice(2).length ? process.argv.slice(2) : ['2222', '3333', '2223', '2345', '4444', '2229', '2299', '9999', '2233'];
let worst = 0;
for (const k of sigs) {
  const t0 = performance.now();
  const tracks = RG.tracksOf(stateFor(k)), ms = performance.now() - t0, b = RG.boundsOf(stateFor(k));
  const open = stateFor(k), m = RG.margins(open), sh = RG.shortest(open), cards = cardsOf(open);
  const i = CARD_KEYS.indexOf(keyOf(open)), t = tracks[i];
  console.log(`${k}  ${ms.toFixed(1)} ms  scale ${b.scale}  len0 ${b.len0.toFixed(4)}  bounds(L) ${CARD_KEYS.map((key) => `${key}:${b.lengths[key].toFixed(3)}(${b.why[key]})`).join(' ')}`);
  console.log(`   tracks ${tracks.map((tr) => `${tr.key} [${tr.lmin.toFixed(4)}, ${tr.lmax.toFixed(4)}] end=${tr.end} R-top=${tr.lmaxR.toFixed(4)}`).join('  ')}`);
  console.log(`   opening: cut ${keyOf(open)} L ${open.L.toFixed(4)} on track: ${open.L >= t.lmin && open.L <= t.lmax}; allowed ${RG.allowed(open)} least ${m.least.toExponential(3)} tie ${m.clauses.tie.toFixed(4)} reduced ${m.reduced}`);
  console.log(`   cards L ${cards.map((c) => c.L.toFixed(4)).join(' ')}  shortest ${sh.map((s) => s.L.toFixed(4)).join(' ')}`);
  // closed forms against the engine at random states
  for (let n = 0; n < 200; n++) {
    let st = open;
    const key = CARD_KEYS[n % 3];
    st = activate(st, key).state;
    st = withNumbers(st, { L: 0.5 + Math.random() * 5, tw: Math.random() - 0.5 }, { lRange: [0.05, 16] });
    const cs = cardsOf(st), tr = triangle(st), shs = RG.shortest(st);
    // when the engine's triangle is reduced, its three loops ARE the shortest
    if (tr.reduced) for (let j = 0; j < 3; j++) worst = Math.max(worst, Math.abs(cs[j].L - shs[j].L) / cs[j].L);
  }
}
console.log('worst relative difference shortest() vs the engine\'s reduced cards:', worst.toExponential(3));
