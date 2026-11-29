// node dev/solid/probe-wrap.mjs [k] : what differs between a state at Twist +1/2 and the same state written at -1/2
// (state.js turnTwist): the cards' numbers and seals, the engine's commas (as points of the pair frame).
import * as S from '../../src/state.js';
import { layout } from '../../src/flips.js';
import { centredFor } from '../../../two-features-two-handles/src/handles.js';
import { apply, inv } from '../../../classification-of-surfaces/src/sym/geom.js';

const k = process.argv[2] || '3333';
const st0 = S.withNumbers(S.stateFor(k), { tw: 0.3 });
const plus = S.withNumbers(st0, { tw: 0.5 }), minus = S.turnTwist(plus, 1e-13), after = S.turnTwist(plus, 1e-9);
const show = (name, st) => console.log(name, 'tw', st.tw, 'tri', JSON.stringify(st.tri), 'thetas', JSON.stringify(st.thetas), '\n  ', S.cardsOf(st).map((c) => `${c.key} L ${c.L.toFixed(4)} tw ${c.tw.toFixed(4)} id ${c.id} idx ${c.index}`).join(' | '));
show('plus ', plus); show('minus', minus); show('after', after);
const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const cp = centredFor(plus), cm = centredFor(minus), ca = centredFor(after);
console.log('shapes', cp.shapes.length, cm.shapes.length, ca.shapes.length);
const T = layout(plus).T, Ti = inv(T);
for (let i = 0; i < cp.shapes.length; i++) {
  const a = cp.shapes[i].pts, b = cm.shapes[i].pts, c = ca.shapes[i].pts;
  const same = Math.max(...a.map((p, n) => d(p, b[n])));
  const viaT = Math.max(...a.map((p, n) => d(apply(Ti, p), b[n]))), viaT2 = Math.max(...a.map((p, n) => d(apply(T, p), b[n])));
  const sameA = Math.max(...a.map((p, n) => d(p, c[n])));
  console.log(` comma ${i}: plus vs minus: as it is ${same.toExponential(2)}, moved by T^-1 ${viaT.toExponential(2)}, by T ${viaT2.toExponential(2)};  plus vs after ${sameA.toExponential(2)}`);
}
console.log('home plus ', cp.home.map((p) => p.map((x) => x.toFixed(3)).join(',')).join('  '));
console.log('home minus', cm.home.map((p) => p.map((x) => x.toFixed(3)).join(',')).join('  '));
