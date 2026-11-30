// pattern-pane.test.js — the generated pane's hooks, on a canvas that records (no browser): onFrame once in every
// draw with exactly the numbers that draw uses; afterFrame at every exit; onRight for EVERY multiplication of the
// view on the right (a point carried by it keeps its place on the screen through slides, recentrings and a slider
// step's folding of the outlined tile); onReset when the view starts over; no paper on canvas 2D when the model
// says paper: false. The sibling's own tests of the pane run on the same file (pattern-sibling-*.test.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPatternModel, psuToSO21, psuInv } from '../../two-features-two-handles/src/handles.js';
import { stateFor, withNumbers } from '../../pqrs-pillows/src/state.js';
import { apply, mul, inv } from '../../classification-of-surfaces/src/sym/geom.js';
import { createPattern } from '../src/pattern/pane.gen.js';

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

for (const sig of ['3333', '2345', '2222']) {
  test(`${sig}: onFrame, afterFrame, onReset once a draw; the frame is the draw's own camera`, () => {
    const env = stubEnv();
    try {
      const st = withNumbers(stateFor(sig), { tw: 0.13 }), model = { ...buildPatternModel(st), design: () => [] };
      const seen = { frames: [], after: 0, resets: 0 };
      const P = createPattern(env.canvas, { onFrame: (f) => seen.frames.push({ ...f, V: f.V.slice() }), afterFrame: () => { seen.after++; }, onReset: () => { seen.resets++; } });
      P.set(model);
      assert.equal(seen.frames.length, 1); assert.equal(seen.after, 1); assert.equal(seen.resets, 1);
      P.draw();
      assert.equal(seen.frames.length, 2); assert.equal(seen.after, 2);
      const v = P.getView();
      P.setView(v, { sync: true });
      assert.equal(seen.frames.length, 3); assert.equal(seen.after, 3);
      const f = seen.frames[2];
      assert.equal(f.W, 500); assert.equal(f.H, 500); assert.equal(f.dpr, 1);
      assert.equal(f.kind, model.D.G.kind);
      assert.deepEqual(f.V, P.getView().V);
      // projectTile (a point of the outlined tile, base = I here) is the frame's own projection
      for (const p of model.home) {
        const a = P.projectTile(p), b = screen(f, f.V, p);
        assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9, `${sig}: frame projects as the pane does`);
      }
      P.resetView(); env.flush();
      assert.equal(seen.resets, 2, 'resetView starts the view over');
    } finally { env.restore(); }
  });

  test(`${sig}: every right-multiplication is reported: carried points keep their screen place`, () => {
    const env = stubEnv();
    try {
      const st = withNumbers(stateFor(sig), { tw: 0.13 }), model = { ...buildPatternModel(st), design: () => [] };
      let carried = model.home.map((p) => p.slice()), frame = null, rights = 0;
      const P = createPattern(env.canvas, {
        onFrame: (f) => { frame = { ...f, V: f.V.slice() }; },
        onRight: (g, k) => { rights++; const Gi = k === 'H' ? psuToSO21(psuInv(g)) : inv(g); carried = carried.map((m) => apply(Gi, m)); },
      });
      P.set(model);
      // The reference: V . base . (the points as they were), since V . base is what recentring keeps. settle() (the
      // outlined tile went out of sight) sets base to I without moving the view: there the reference starts afresh.
      const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], isI = (b) => b.every((x, j) => x === I[j]);
      let home = model.home.map((p) => p.slice()), worst = 0, settles = 0, lastBase = P.getView().base;
      const check = () => {
        const v = P.getView();
        if (isI(v.base) && !isI(lastBase)) { settles++; home = carried.map((m) => m.slice()); }
        lastBase = v.base;
        const M = mul(v.V, v.base);
        carried.forEach((m, i) => {
          const a = screen(frame, v.V, m), b = screen(frame, M, home[i]);
          worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1]));
        });
      };
      // slides by the eased wheel: a frame that crosses into another tile recentres (the view is multiplied on the
      // right by a symmetry of the pattern, and the pane reports it)
      for (let i = 0; i < 60; i++) { if (i % 3 === 0 && i < 45) env.wheel(i % 6 ? 11 : -4, 14); env.flush(); check(); }
      for (let i = 0; i < 120; i++) { env.flush(); check(); }          // the glide ends (and may settle)
      assert.ok(rights > 0, `${sig}: the slide crossed tiles (${rights} right-multiplications)`);
      assert.ok(worst < 1e-7, `${sig}: carried points keep their screen place (worst ${worst} px; ${settles} settles)`);
      // a slider step with the same numbers: the pane folds the outlined tile into the view (set(keepView))
      const before = carried.map((m) => screen(frame, P.getView().V, m));
      P.set(model, { keepView: true });
      const after = carried.map((m) => screen(frame, P.getView().V, m));
      before.forEach((b, i) => assert.ok(Math.hypot(b[0] - after[i][0], b[1] - after[i][1]) < 1e-7, `${sig}: keepView folds without moving a carried point`));
    } finally { env.restore(); }
  });

  test(`${sig}: set(m, { keepView, exact }) (the lines box) keeps the view bit for bit, after slides and mid-glide`, () => {
    const env = stubEnv();
    try {
      const st = withNumbers(stateFor(sig), { tw: 0.13 }), model = { ...buildPatternModel(st), design: () => [] };
      let rights = 0, frame = null;
      const P = createPattern(env.canvas, { onFrame: (f) => { frame = { ...f, V: f.V.slice() }; }, onRight: () => { rights++; } });
      P.set(model); env.flush(); env.flush();
      // (the opening view: there a plain keepView re-folds V to another copy, by 2 to 3.4 on these signatures; mid-glide
      // it commits the glide at once: dev/integrate/keepview-check.mjs)
      for (const phase of ['opening', 'mid-glide', 'at rest']) {
        if (phase === 'mid-glide') for (let i = 0; i < 60; i++) { if (i % 3 === 0 && i < 45) env.wheel(i % 6 ? 11 : -4, 14); env.flush(); }
        if (phase === 'at rest') for (let i = 0; i < 160; i++) env.flush();
        const v0 = P.getView(), r0 = rights, withLines = { ...model, lines: model.lines && model.lines.length ? model.lines : [] };
        P.set(withLines, { keepView: true, exact: true });
        assert.deepEqual(P.getView(), v0, `${sig} ${phase}: ticked, the view is the same, bit for bit`);
        assert.deepEqual(frame.V, v0.V, `${sig} ${phase}: and that is the view drawn`);
        P.set(model, { keepView: true, exact: true });
        assert.deepEqual(P.getView(), v0, `${sig} ${phase}: unticked, the view is the same, bit for bit`);
        assert.equal(rights, r0, `${sig} ${phase}: no right-multiplication`);
      }
    } finally { env.restore(); }
  });

  test(`${sig}: paper: false draws no paper on canvas 2D (marks and lines only)`, () => {
    const env = stubEnv();
    try {
      const st = stateFor(sig), base = { ...buildPatternModel(st), design: () => [] };
      const P = createPattern(env.canvas, { webgl: false });
      P.set(base);
      const withPaper = { ...env.calls };
      env.calls.fillRect = 0; env.calls.fill = 0; env.calls.stroke = 0;
      P.set({ ...base, paper: false });
      const kindH = base.D.G.kind === 'H';
      if (kindH) { assert.equal(withPaper.fillRect, 1, 'the disc\'s ground'); assert.equal(env.calls.fillRect, 0, 'no ground'); }
      else assert.equal(env.calls.fill, withPaper.fill - 1, 'no fill of the tiles');
      assert.equal(env.calls.stroke, withPaper.stroke, 'the same strokes');
    } finally { env.restore(); }
  });
}
