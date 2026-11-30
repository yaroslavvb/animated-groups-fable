// seq-stop.mjs — integrator's probe: the screenshot sequence of dev/integrate (3333: card 1 Twist 0.23, card 2 Twist
// 0.18, card 3 Twist -0.31, each as ONE input) through the page's own doors (flip on a press, region.js limit).
import { stateFor, keyOf, cardsOf, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { flip } from '../../../pqrs-pillows/src/flips.js';
import { limit, rangesOf, allowed, margins } from '../../src/region.js';
let st = stateFor(process.argv[2] || '3333');
const show = (what) => console.log(what.padEnd(28), cardsOf(st).map((c, i) => `${c.key}${c.key === keyOf(st) ? '*' : ' '} L ${c.L.toFixed(3)} tw ${c.tw.toFixed(3)}${rangesOf(st)[i].off ? ' OFF' : ''}`).join(' | '), 'allowed', allowed(st));
show('opening');
for (const [i, tw] of [[0, 0.23], [1, 0.18], [2, -0.31]]) {
  const key = CARD_KEYS[i];
  if (key !== keyOf(st)) st = { ...flip(st, key).state, print: null };
  const r = limit(st, { tw });
  st = r.state;
  show(`card ${i + 1} tw -> ${tw}: ${r.stopped || 'free'}`);
  if (r.stopped) { const m = margins(st); console.log('   margins', JSON.stringify(m.clauses), 'least', m.least); }
}
