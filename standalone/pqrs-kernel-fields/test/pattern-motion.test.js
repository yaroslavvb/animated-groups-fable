// pattern-motion.test.js — the Pattern pane's own motion (the eased wheel, a coast) survives the page's per-frame
// set(model, { keepView }) (verification round, Sun 29 Nov 2026: the code verifier's F2). glue.show calls set on every
// slider frame and every Play frame; set() began with stopMotion(true), which landed the wheel's whole remaining glide
// in one frame and cancelled a coast. Now set(m, { keepView, keepMotion }) keeps it, and glue.show passes keepMotion.
// The generated pane runs here on a stub canvas with a 120 Hz clock (the verifier's harness).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const raf = [];
let now = 1000;
const saved = { performance: globalThis.performance, requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame, window: globalThis.window, document: globalThis.document, Path2D: globalThis.Path2D };
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true, writable: true });
globalThis.requestAnimationFrame = (cb) => { raf.push(cb); return raf.length; };
globalThis.cancelAnimationFrame = (id) => { if (id > 0 && id <= raf.length) raf[id - 1] = null; };
globalThis.window = { matchMedia: () => ({ matches: false }), devicePixelRatio: 1, addEventListener: () => {} };
globalThis.document = { addEventListener: () => {} };
globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} bezierCurveTo() {} closePath() {} arc() {} };
const { createPattern } = await import('../src/pattern/pane.gen.js');
const { overlayModel } = await import('../src/pattern/glue.js');
const { stateFor } = await import('../../pqrs-pillows/src/state.js');
const { invH, psuToSO21 } = await import('../../two-features-two-handles/src/handles.js');
const { mul } = await import('../../classification-of-surfaces/src/sym/geom.js');

/** One wheel notch on a 500 px pane of 3333, then 30 frames at 120 Hz with set(model, opts) each frame: the steps.
 *  carry (round 2): at frame 2 the first slider step after a press, as glue.show lays it: set(model, carry.set), then
 *  setView(the same view, carry.view) (the carried view is the same picture). */
function notch(opts, carry = null) {
  const noop = () => {}, L = {};
  const ctx = new Proxy({}, { get: (t, k) => (k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop: noop }) : k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true });
  const canvas = { width: 500, height: 500, style: {}, getContext: () => ctx, getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 500 }), addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); } };
  let Gacc = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const pane = createPattern(canvas, { webgl: false, onRight: (g, kind) => { Gacc = mul(Gacc, kind === 'H' ? psuToSO21(g) : g); }, onReset: () => { Gacc = [1, 0, 0, 0, 1, 0, 0, 0, 1]; } });
  const model = overlayModel(stateFor('3333'));
  pane.set(model);
  const mid = () => { const Ui = invH(mul(pane.getView().V, invH(Gacc))); return [Ui[2], Ui[5], Ui[8]]; };
  const dist = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
  for (const f of L.wheel) f({ deltaX: 0, deltaY: 100, deltaMode: 0, ctrlKey: false, preventDefault: noop, stopPropagation: noop, target: canvas, clientX: 250, clientY: 250 });
  let prev = mid();
  const steps = [];
  for (let frame = 0; frame < 30; frame++) {
    now += 1000 / 120;
    for (const cb of raf.splice(0)) if (cb) cb(now);
    if (opts) pane.set(model, opts);
    if (carry && frame === 2) {
      const v = pane.getView(), G0 = Gacc.slice();
      pane.set(model, carry.set);
      pane.setView(v, { moving: false, sync: true, ...carry.view });
      Gacc = G0;                                         // (the reset inside set() is undone by the view put back)
    }
    const m = mid(); steps.push(dist(prev, m)); prev = m;
  }
  const total = steps.reduce((s, x) => s + x, 0);
  return { total, big: Math.max(...steps) };
}

test('a wheel notch glides on its own (the reference)', () => {
  const r = notch(null);
  assert.ok(r.total > 0.3 && r.big < 0.25 * r.total, `alone: ${r.big.toFixed(3)} of ${r.total.toFixed(3)}`);
});

test('a wheel notch still glides while set(model, { keepView, keepMotion }) is called every frame (as Play does)', () => {
  const alone = notch(null), r = notch({ keepView: true, keepMotion: true });
  assert.ok(r.big < 0.25 * r.total, `one frame carried ${(100 * r.big / r.total).toFixed(0)} % of the notch (${r.big.toFixed(3)} of ${r.total.toFixed(3)} units)`);
  assert.ok(Math.abs(r.total - alone.total) < 0.02 * alone.total, `the same notch: ${r.total.toFixed(4)} against ${alone.total.toFixed(4)} alone`);
});

test('a wheel notch goes on through the first slider step after a press (set carryMotion + setView keepMotion)', () => {
  const alone = notch(null), cut = notch(null, { set: {}, view: {} }), r = notch(null, { set: { carryMotion: true }, view: { keepMotion: true } });
  assert.ok(cut.total < 0.6 * alone.total, `without the options the glide stops there (${cut.total.toFixed(3)} of ${alone.total.toFixed(3)}): the round-1 behaviour`);
  assert.ok(Math.abs(r.total - alone.total) < 0.02 * alone.total, `with them, the same notch: ${r.total.toFixed(4)} against ${alone.total.toFixed(4)}`);
  assert.ok(r.big < 0.25 * r.total, 'and still eased');
});

test('glue.show lays the carry with the motion kept', () => {
  const text = fs.readFileSync(fileURLToPath(new URL('../src/pattern/glue.js', import.meta.url)), 'utf8');
  assert.match(text, /pattern\.set\(next, \{ carryMotion: true \}\)/);
  assert.match(text, /pattern\.setView\(\{ V, base: I3\.slice\(\), turned: false \}, \{ moving: false, sync: true, keepMotion: true \}\)/);
});

test('glue.show hands keepMotion to the pane on a slider\'s frame', () => {
  const text = fs.readFileSync(fileURLToPath(new URL('../src/pattern/glue.js', import.meta.url)), 'utf8');
  assert.match(text, /pattern\.set\(next, \{ keepView: !!keepView && nextKind === kind, keepMotion: true \}\)/);
});

test.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete globalThis[k]; else Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); } });
