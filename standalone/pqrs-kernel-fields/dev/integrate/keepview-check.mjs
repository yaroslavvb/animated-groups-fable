// pattern-pane.test.js — the generated pane's hooks, on a canvas that records (no browser): onFrame once in every
// draw with exactly the numbers that draw uses; afterFrame at every exit; onRight for EVERY multiplication of the
// view on the right (a point carried by it keeps its place on the screen through slides, recentrings and a slider
// step's folding of the outlined tile); onReset when the view starts over; no paper on canvas 2D when the model
// says paper: false. The sibling's own tests of the pane run on the same file (pattern-sibling-*.test.js).


import { buildPatternModel, psuToSO21, psuInv } from '/Users/yaroslavvb/git/agf-pqrs-kernel/standalone/two-features-two-handles/src/handles.js';
import { stateFor, withNumbers } from '/Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-pillows/src/state.js';
import { apply, mul, inv } from '/Users/yaroslavvb/git/agf-pqrs-kernel/standalone/classification-of-surfaces/src/sym/geom.js';
import { createPattern } from '/Users/yaroslavvb/git/agf-pqrs-kernel/standalone/pqrs-kernel-fields/src/pattern/pane.gen.js';

const noop = () => {};
/** A canvas, a window and a clock that the pane can run on in node; rAF callbacks run when flush() says. */
function stubEnv(size = 500) {
  const saved = ['window', 'document', 'Path2D', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'].map((k) => [k, globalThis[k]]);
  let now = 1000, nextId = 1;
  const raf = new Map(), listeners = {}, calls = { fillRect: 0, fill: 0, stroke: 0 };
  const ctx = {
    setTransform: noop, clearRect: noop, save: noop, restore: noop, beginPath: noop, arc: noop, clip: noop,
    fillRect: () => { calls.fillRect++; }, fill: () => { calls.fill++; }, stroke: () => { calls.stroke++; },
    setLineDash: noop, moveTo: noop, lineTo: noop, quadraticCurveTo: noop, bezierCurveTo: noop, closePath: noop,
    createRadialGradient: () => ({ addColorStop: noop }),
  };
  const canvas = {
    width: size, height: size, style: {}, getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: size, height: size }),
    addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); },
  };
  globalThis.window = { matchMedia: () => ({ matches: false }), devicePixelRatio: 1, addEventListener: noop };
  globalThis.document = { addEventListener: noop };
  globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} bezierCurveTo() {} closePath() {} arc() {} };
  globalThis.performance = { now: () => now };
  globalThis.requestAnimationFrame = (cb) => { const id = nextId++; raf.set(id, cb); return id; };
  globalThis.cancelAnimationFrame = (id) => { raf.delete(id); };
  return {
    canvas, calls,
    wheel(dx, dy) { for (const fn of listeners.wheel || []) fn({ deltaX: dx, deltaY: dy, deltaMode: 0, ctrlKey: false, preventDefault: noop }); },
    flush(ms = 1000 / 120) { now += ms; const list = [...raf.values()]; raf.clear(); for (const cb of list) cb(now); },
    restore() { for (const [k, v] of saved) globalThis[k] = v; },
  };
}
const screen = (f, V, p) => {
  const v = apply(V, p);
  return f.kind === 'H' ? [f.cx + (f.R * v[0]) / (1 + v[2]), f.cy - (f.R * v[1]) / (1 + v[2])] : [f.cx + f.R * v[0], f.cy - f.R * v[1]];
};

// integrator: does the plain keepView fold the view in the scenario of the exact test? (then that test means something)
for (const sig of ['3333', '2345', '2222']) {
  for (const phase of ['mid-glide', 'at rest']) {
    const env = stubEnv();
    try {
      const st = withNumbers(stateFor(sig), { tw: 0.13 }), model = { ...buildPatternModel(st), design: () => [] };
      const P = createPattern(env.canvas, {});
      P.set(model);
      for (let i = 0; i < 60; i++) { if (i % 3 === 0 && i < 45) env.wheel(i % 6 ? 11 : -4, 14); env.flush(); }
      if (phase === 'at rest') for (let i = 0; i < 160; i++) env.flush();
      const v0 = P.getView();
      P.set(model, { keepView: true });
      const v1 = P.getView();
      const d = Math.max(...v0.V.map((x, i) => Math.abs(x - v1.V[i])), ...v0.base.map((x, i) => Math.abs(x - v1.base[i])));
      console.log(sig, phase, 'plain keepView changes V/base by', d.toExponential(2));
    } finally { env.restore(); }
  }
}
for (const sig of ['3333', '2345', '2223', '4444', '2222']) {
  const env = stubEnv();
  try {
    const st = stateFor(sig), model = { ...buildPatternModel(st), design: () => [] };
    const P = createPattern(env.canvas, {});
    P.set(model); env.flush(); env.flush();
    const v0 = P.getView();
    P.set(model, { keepView: true });
    const v1 = P.getView();
    const d = Math.max(...v0.V.map((x, i) => Math.abs(x - v1.V[i])), ...v0.base.map((x, i) => Math.abs(x - v1.base[i])));
    console.log(sig, 'opening: plain keepView changes V/base by', d.toExponential(2), 'base was I:', v0.base.every((x, i) => x === [1,0,0,0,1,0,0,0,1][i]));
  } finally { env.restore(); }
}
