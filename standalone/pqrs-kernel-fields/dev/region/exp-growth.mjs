// exp-growth.mjs — does a card that carries a loop longer than its twin grow without bound under Play of another card?
// Pillows' own rules (state.js), no region. node exp-growth.mjs [sig] [L] [tw] [pressKey]
import { stateFor, withNumbers, activate, turnTwist, cardsOf, keyOf } from '../../../pqrs-pillows/src/state.js';
import { triangle } from '../../../pqrs-pillows/src/flips.js';

const [sig = '2222', Ls = '1.55', tws = '0.25', press = '02|13', dir = '1'] = process.argv.slice(2);
let st = stateFor(sig);
st = withNumbers(st, { tw: Number(tws) });
st = withNumbers(st, { L: Number(Ls) }, { lRange: [0.05, 16] });
const show = (label, s) => {
  const tr = triangle(s);
  console.log(label.padEnd(18), 'cut', keyOf(s), 'k', tr.k, 'nat', tr.natural, 'reduced', tr.reduced, '|', cardsOf(s).map((c) => `${c.key} L=${c.L.toFixed(4)} tw=${c.tw.toFixed(4)}${c.minimal ? '' : ' NONMIN'}`).join('  '));
};
show('start', st);
const r = activate(st, press);
st = r.state;
show('after press', st);
const step = Number(dir) * 0.01;
for (let i = 1; i <= 400; i++) {
  st = turnTwist(st, step);
  if (i % 25 === 0) show(`turn ${(i * Math.abs(step)).toFixed(2)}`, st);
}
