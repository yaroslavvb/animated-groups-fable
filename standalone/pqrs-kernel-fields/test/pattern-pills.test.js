// pattern-pills.test.js — the label pills (an option of glue.js, off by default: see pills.js for why) stay on ONE copy
// of their cone point through slides of the view (exactly: recentring included), slider sweeps near the opening view
// (through Twist 0 and the whole-turn wrap of Play), and a press (a flip) followed by the next slider move. Run on the generated pane in node, wired exactly as glue.js wires it (onFrame,
// onRight, onReset, the flip's carry), without the field and the DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPatternModel } from '../../two-features-two-handles/src/handles.js';
import { stateFor, withNumbers, activate, turnTwist, keyOf } from '../../pqrs-pillows/src/state.js';
import { createPattern } from '../src/pattern/pane.gen.js';
import { createPillTracker } from '../src/pattern/pills.js';
import { carriedView, layModelFor } from '../src/pattern/carry.js';
import { featureClasses, nearestCopy } from '../src/pattern/copies.js';

const noop = () => {};
function stubEnv(size = 500) {
  const saved = ['window', 'document', 'Path2D', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'].map((k) => [k, globalThis[k]]);
  let now = 1000, nextId = 1;
  const raf = new Map(), listeners = {};
  const ctx = new Proxy({}, { get: (t, k) => (k === 'createRadialGradient' ? () => ({ addColorStop: noop }) : noop), set: () => true });
  const canvas = { width: size, height: size, style: {}, getContext: () => ctx, getBoundingClientRect: () => ({ left: 0, top: 0, width: size, height: size }), addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); } };
  globalThis.window = { matchMedia: () => ({ matches: false }), devicePixelRatio: 1, addEventListener: noop };
  globalThis.document = { addEventListener: noop };
  globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} bezierCurveTo() {} closePath() {} arc() {} };
  globalThis.performance = { now: () => now };
  globalThis.requestAnimationFrame = (cb) => { const id = nextId++; raf.set(id, cb); return id; };
  globalThis.cancelAnimationFrame = (id) => { raf.delete(id); };
  return {
    canvas,
    wheel(dx, dy) { for (const fn of listeners.wheel || []) fn({ deltaX: dx, deltaY: dy, deltaMode: 0, ctrlKey: false, preventDefault: noop }); },
    flush(ms = 1000 / 120) { now += ms; const list = [...raf.values()]; raf.clear(); for (const cb of list) cb(now); },
    restore() { for (const [k, v] of saved) globalThis[k] = v; },
  };
}
const modelOf = (st) => ({ ...buildPatternModel(st), design: () => [], paper: false });

/** The pane and the tracker as glue.js joins them; records the pills of every frame. */
function rig(env, first) {
  const T = createPillTracker();
  let state = first, muted = false, pills = null, frames = 0, kind = null, pending = null, shown = null;
  const P = createPattern(env.canvas, {
    onFrame(f) { if (muted) return; frames++; pills = T.frame({ ...f, V: f.V.slice(), vPsu: f.vPsu && f.vPsu.slice() }, state, f.model); },
    onRight(g, k) { if (!muted) T.right(g, k); },
    onReset() { if (!muted) T.reset(); },
  });
  const show = (st, { keepView = true } = {}) => {
    const next = modelOf(st), nk = next.D.G.kind, before = pending && keepView && nk === kind ? P.getView() : null;
    state = st;
    const prev = shown; shown = st;
    if (before) {
      const lay = layModelFor(prev, st) || next;
      muted = true; try { P.set(next); } finally { muted = false; }
      const V = carriedView(before.V, pending, lay, kind);
      T.carry(before.V, V, nk);
      P.setView({ V, base: [1, 0, 0, 0, 1, 0, 0, 0, 1], turned: false }, { moving: false, sync: true });
    } else P.set(next, { keepView: keepView && nk === kind });
    pending = null; kind = nk;
  };
  const still = (invQ) => { pending = pending ? null : invQ.slice(); };
  return { P, T, show, still, get pills() { return pills; }, get frames() { return frames; }, get state() { return state; } };
}
const moved = (a, b) => Math.max(...a.map((p, i) => (p.alpha > 0 && b[i].alpha > 0 ? Math.hypot(p.x - b[i].x, p.y - b[i].y) : 0)));
const onCopies = (r, st, model) => {
  const C = featureClasses(st, model);
  r.T.copies.forEach((m, f) => { if (m) assert.ok(nearestCopy(model, C.classOf[f], m).d < 1e-9, `label ${f} sits on a copy of its cone point`); });
};

for (const sig of ['3333', '2345', '2222', '2223']) {
  test(`${sig}: the pills ride slides of the view exactly, slider sweeps near the opening view, and a press`, () => {
    const env = stubEnv();
    try {
      let st = withNumbers(stateFor(sig), { tw: 0.13 });
      const r = rig(env, st);
      r.show(st, { keepView: false });
      assert.equal(r.pills.length, 4);
      assert.ok(r.pills.every((p) => Number.isFinite(p.x) && p.alpha > 0), 'four pills at the opening');
      onCopies(r, st, modelOf(st));

      // 1. slider sweeps at the opening view (the copies near the held pair move little a step): Twist through 0,
      //    the whole-turn wrap of Play, a Length sweep. Each visible pill moves continuously, none is lost.
      let prev = r.pills, worst = 0;
      for (let k = 0; k <= 130; k++) { st = withNumbers(st, { tw: 0.13 - 0.002 * k }); r.show(st); worst = Math.max(worst, moved(prev, r.pills)); prev = r.pills; }
      assert.ok(worst < 6, `${sig}: a Twist step of 0.002 moves a pill at most ${worst.toFixed(3)} px`);
      prev = r.pills; worst = 0;
      for (let k = 0; k < 300; k++) { st = turnTwist(st, 0.004); r.show(st); worst = Math.max(worst, moved(prev, r.pills)); prev = r.pills; }
      assert.ok(worst < 6, `${sig}: Play across the wrap moves a pill at most ${worst.toFixed(3)} px a step of 0.004`);
      prev = r.pills; worst = 0;
      const L0 = st.L;
      for (let k = 0; k <= 60; k++) { st = withNumbers(st, { L: L0 * (1 + 0.002 * k) }); r.show(st); worst = Math.max(worst, moved(prev, r.pills)); prev = r.pills; }
      assert.ok(worst < 6, `${sig}: a Length step of 0.2 % moves a pill at most ${worst.toFixed(3)} px`);
      assert.equal(r.T.stats.lost, 0, `${sig}: no pill lost its copy`);
      onCopies(r, st, modelOf(st));

      // 2. slides of the view (wheel bursts, recentring): exact bookkeeping, a few px a frame
      const snapsBefore = r.T.stats.worstSnap;
      prev = r.pills; worst = 0;
      r.T.stats.worstSnap = 0;
      for (let i = 0; i < 150; i++) { if (i % 3 === 0 && i < 90) env.wheel(i % 6 ? 9 : -5, 11); env.flush(); worst = Math.max(worst, moved(prev, r.pills)); prev = r.pills; }
      assert.ok(worst < 24, `${sig}: slides move a pill at most ${worst.toFixed(2)} px a frame`);
      assert.ok(r.T.stats.worstSnap < 1e-7, `${sig}: through slides every copy is kept exactly (${r.T.stats.worstSnap})`);
      void snapsBefore;

      // 3. a press on each other card (a flip: nothing drawn), then the next slider move (here: by nothing): the pills
      //    are where they were, to a millionth of a pixel
      for (const key of ['02|13', '03|12', '01|23']) {
        if (key === keyOf(st)) continue;
        const before = r.pills.map((p) => ({ ...p })), framesBefore = r.frames;
        const a = activate(st, key);
        r.still(a.invQ); st = a.state;
        assert.equal(r.frames, framesBefore, 'a press draws nothing');
        r.show(st);
        const d = moved(before, r.pills);
        assert.ok(d < 1e-6, `${sig}: after a press on ${key} and the next show the pills moved ${d} px`);
        onCopies(r, st, modelOf(st));
      }

      // 4. a press followed at once by a real slider step (the page's case): the first step after the press moves
      //    the pills no more than the next steps do (carry.js: the copy of the new pair frame held still is the near one)
      for (const key of ['02|13', '03|12']) {
        if (key === keyOf(st)) continue;
        const a = activate(st, key);
        r.still(a.invQ); st = a.state;
        const p0 = r.pills.map((p) => ({ ...p }));
        st = withNumbers(st, { tw: Math.max(-0.5, Math.min(0.5, st.tw + 0.0025)) }); r.show(st);
        const p1 = r.pills.map((p) => ({ ...p }));
        st = withNumbers(st, { tw: Math.max(-0.5, Math.min(0.5, st.tw + 0.0025)) }); r.show(st);
        const first = moved(p0, p1), second = moved(p1, r.pills);
        assert.ok(first <= 1.6 * second + 0.05, `${sig}: the first step after a press on ${key} moves a pill ${first.toFixed(3)} px, the next ${second.toFixed(3)} px`);
      }
    } finally { env.restore(); }
  });
}
