// node: the 2345 sequence on the stub pane; where the four home cone points are on the screen (via the tracker's copies
// would be the pills; here simply the pane's projection of each state's home points, nearest copies).
import { buildPatternModel } from '../../../two-features-two-handles/src/handles.js';
import { stateFor, withNumbers, activate, keyOf } from '../../../pqrs-pillows/src/state.js';
import { createPattern } from '../../src/pattern/pane.gen.js';
import { createPillTracker } from '../../src/pattern/pills.js';
import { carriedView, layModelFor } from '../../src/pattern/carry.js';
const noop = () => {};
let now = 1000, nextId = 1; const raf = new Map(), listeners = {};
const ctx = new Proxy({}, { get: (t, k) => (k === 'createRadialGradient' ? () => ({ addColorStop: noop }) : noop), set: () => true });
const canvas = { width: 444, height: 444, style: {}, getContext: () => ctx, getBoundingClientRect: () => ({ left: 0, top: 0, width: 444, height: 444 }), addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); } };
globalThis.window = { matchMedia: () => ({ matches: false }), devicePixelRatio: 1, addEventListener: noop };
globalThis.document = { addEventListener: noop };
globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} bezierCurveTo() {} closePath() {} arc() {} };
globalThis.performance = { now: () => now };
globalThis.requestAnimationFrame = (cb) => { const id = nextId++; raf.set(id, cb); return id; };
globalThis.cancelAnimationFrame = (id) => { raf.delete(id); };
const T = createPillTracker();
let state = null, muted = false, pills = null, kind = null, pending = null, shown = null;
const modelOf = (st) => ({ ...buildPatternModel(st), design: () => [], paper: false });
const P = createPattern(canvas, { onFrame(f) { if (muted) return; pills = T.frame({ ...f, V: f.V.slice(), vPsu: f.vPsu && f.vPsu.slice() }, state, f.model); }, onRight(g, k) { if (!muted) T.right(g, k); }, onReset() { if (!muted) T.reset(); } });
const show = (st, keepView = true) => {
  const next = modelOf(st), nk = next.D.G.kind, before = pending && keepView && nk === kind ? P.getView() : null;
  state = st;
  const prev = shown; shown = st;
  if (before) { const lay = process.env.OLD ? next : (layModelFor(prev, st) || next); muted = true; P.set(next); muted = false; const V = carriedView(before.V, pending, lay, kind); T.carry(before.V, V, nk); P.setView({ V, base: [1, 0, 0, 0, 1, 0, 0, 0, 1], turned: false }, { sync: true }); }
  else P.set(next, { keepView: keepView && nk === kind });
  pending = null; kind = nk;
};
const pr = (label) => console.log(label.padEnd(22), pills.map((p) => `${'PQRS'[p.f]} ${p.x.toFixed(2)},${p.y.toFixed(2)}`).join('  '));
let st = withNumbers(stateFor('2345'), { tw: -0.01 });
show(st, false);
for (let k = 1; k <= 8; k++) { st = withNumbers(st, { tw: -0.01 + 0.0025 * k }); show(st); }
let a = activate(st, '02|13'); pending = a.invQ; st = a.state; const tw2 = st.tw;
for (let k = 1; k <= 6; k++) { st = withNumbers(st, { tw: tw2 + 0.0025 * k }); show(st); }
pr('before press 03|12');
a = activate(st, '03|12'); pending = a.invQ; st = a.state;
console.log('flipped: perm', st.perm, 'tw', st.tw);
show(st); pr('show flipped (no step)');
// back to before the press for the stepped case
// a second rig: the same, then a real step after the press
{
  state = null; kind = null; pending = null; shown = null; T.reset();
  let s2 = withNumbers(stateFor('2345'), { tw: -0.01 });
  show(s2, false);
  for (let k = 1; k <= 8; k++) { s2 = withNumbers(s2, { tw: -0.01 + 0.0025 * k }); show(s2); }
  let b = activate(s2, '02|13'); pending = b.invQ; s2 = b.state; const t2 = s2.tw;
  for (let k = 1; k <= 6; k++) { s2 = withNumbers(s2, { tw: t2 + 0.0025 * k }); show(s2); }
  pr('B before press 03|12');
  b = activate(s2, '03|12'); pending = b.invQ; s2 = b.state;
  const s3 = withNumbers(s2, { tw: -0.0095 });
  show(s3); pr('B first step');
  const s4 = withNumbers(s3, { tw: -0.007 });
  show(s4); pr('B second step');
}
// C: the browser's exact numbers (the slider's rounded values)
{
  state = null; kind = null; pending = null; shown = null; T.reset();
  let s = withNumbers(stateFor('2345'), { tw: -0.01 });
  show(s, false);
  for (let k = 1; k <= 8; k++) { s = withNumbers(s, { tw: -0.01 + 0.0025 * k }); show(s); }
  console.log('C V after cut steps', P.getView().V.map((x) => +x.toFixed(5)).join(','), 'firstV?', !!modelOf(stateFor('2345')).firstV);
  let b = activate(s, '02|13'); pending = b.invQ; s = b.state;
  console.log('C 02|13 tw after press', s.tw);
  for (let k = 1; k <= 6; k++) { s = withNumbers(s, { tw: 0.248 + 0.0025 * k }); show(s); }
  pr('C before press 03|12'); console.log('C V before', P.getView().V.map((x) => +x.toFixed(5)).join(','));
  b = activate(s, '03|12'); pending = b.invQ; s = b.state;
  console.log('C 03|12 tw after press', s.tw);
  const s3 = withNumbers(s, { tw: -0.0095 });
  show(s3); pr('C first step');
  console.log('C V', P.getView().V.map((x) => +x.toFixed(5)).join(','));
}
// D: exactly the browser's sequence (open at the default Twist, then the steps)
{
  state = null; kind = null; pending = null; shown = null; T.reset();
  let s = stateFor('2345');
  show(s, false);
  console.log('D opening V', P.getView().V.map((x) => +x.toFixed(5)).join(','));
  s = withNumbers(s, { tw: -0.01 }); show(s);
  for (let k = 1; k <= 8; k++) { s = withNumbers(s, { tw: -0.01 + 0.0025 * k }); show(s); }
  let b = activate(s, '02|13'); pending = b.invQ; s = b.state;
  for (let k = 1; k <= 6; k++) { s = withNumbers(s, { tw: 0.248 + 0.0025 * k }); show(s); }
  console.log('D V before press', P.getView().V.map((x) => +x.toFixed(5)).join(','));
  pr('D before press 03|12');
  b = activate(s, '03|12'); pending = b.invQ; s = b.state;
  const s3 = withNumbers(s, { tw: -0.0095 });
  show(s3); pr('D first step');
  console.log('D V first step', P.getView().V.map((x) => +x.toFixed(5)).join(','));
  let s4 = s3;
  for (const t of [-0.007, -0.0045, -0.002]) { s4 = withNumbers(s4, { tw: t }); show(s4); pr('D step to ' + t); }
  // the same steps WITHOUT the press: stay on 02|13 and redo from the shown state: what does a step of 03|12 do if
  // the view is laid fresh (pending applied at the very state, no step)?
}
{
  state = null; kind = null; pending = null; shown = null; T.reset();
  let s = stateFor('2345');
  show(s, false);
  s = withNumbers(s, { tw: -0.01 }); show(s);
  for (let k = 1; k <= 8; k++) { s = withNumbers(s, { tw: -0.01 + 0.0025 * k }); show(s); }
  let b = activate(s, '02|13'); pending = b.invQ; s = b.state;
  for (let k = 1; k <= 6; k++) { s = withNumbers(s, { tw: 0.248 + 0.0025 * k }); show(s); }
  b = activate(s, '03|12'); pending = b.invQ; s = b.state;
  show(s); pr('E press, show by nothing');
  for (const t of [-0.0095, -0.007, -0.0045]) { s = withNumbers(s, { tw: t }); show(s); pr('E step to ' + t); }
}
