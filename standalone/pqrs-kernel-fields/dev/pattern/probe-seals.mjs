import { buildPatternModel } from '../../../two-features-two-handles/src/handles.js';
import { stateFor, withNumbers, cardsOf, turnTwist } from '../../../pqrs-pillows/src/state.js';
import { sealLines } from '../../src/pattern/seals.js';
const sig = process.argv[2] || '2345';
let st = withNumbers(stateFor(sig), { tw: -0.005 });
const show = (st) => { const m = buildPatternModel(st), L = sealLines(st, m); return L.map((l) => `${l.part}:${l.a.slice(0, 2).map((x) => x.toFixed(3))}->${l.b.slice(0, 2).map((x) => x.toFixed(3))}`).join('  '); };
for (const tw of [-0.005, -0.0025, 0, 0.0025, 0.005]) { st = withNumbers(st, { tw }); console.log(tw.toFixed(4), cardsOf(st).map((c) => `${c.key} ${c.id} i${c.index} L${c.L.toFixed(3)} tw${c.tw.toFixed(3)}`).join(' | ')); console.log('   ', show(st)); }
st = withNumbers(stateFor(sig), { tw: 0.49 });
for (let k = 0; k < 4; k++) { st = turnTwist(st, 0.005); console.log('turn', st.tw.toFixed(4), cardsOf(st).map((c) => `${c.key} ${c.id} i${c.index} tw${c.tw.toFixed(3)}`).join(' | ')); console.log('   ', show(st)); }
