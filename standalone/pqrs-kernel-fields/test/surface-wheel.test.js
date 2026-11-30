// surface-wheel.test.js — the Surface pane's wheel (src/surface/pane.js) eases the turn it asks for, as the Pattern pane
// eases its own (verification round 2, Sun 29 Nov 2026: one mouse notch, deltaY 100, turned the solid 24 degrees in one
// frame, verify/rejumps-1 F). On a spy renderer (createRenderer's shape) and a 120 Hz clock: the wheel event itself
// turns nothing; no frame carries more than a quarter of the notch; the whole notch arrives; a press stops the glide
// where it is; reduced motion turns at once.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const raf = [];
let now = 1000;
const saved = { requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame, window: globalThis.window, document: globalThis.document, performance: globalThis.performance };
globalThis.requestAnimationFrame = (cb) => { raf.push(cb); return raf.length; };
globalThis.cancelAnimationFrame = (id) => { if (id > 0 && id <= raf.length) raf[id - 1] = null; };
globalThis.window = { addEventListener: () => {}, removeEventListener: () => {} };
globalThis.document = { addEventListener: () => {}, removeEventListener: () => {} };
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true, writable: true });
const { createSurfacePane } = await import('../src/surface/pane.js');

function rigPane({ reduced = false } = {}) {
  const view = { az: 55, el: 16, zoom: 1 }, L = {}, cl = {};
  const factory = (canvas) => ({
    ok: true, canvas, gl: null, stats: { frames: 0 },
    setSurface() {}, updatePositions() {}, setLines() {}, setMarkers() {}, setFrame() {}, setStyle() {},
    render() {}, onChange: () => () => {}, project: () => [0, 0, true], getView: () => ({ ...view }),
    setView: (v) => { if (Number.isFinite(v.az)) view.az = v.az; if (Number.isFinite(v.el)) view.el = v.el; if (Number.isFinite(v.zoom)) view.zoom = v.zoom; },
    resetView() {}, resize() {}, dispose() {}, reducedMotion: reduced, lost: false,
  });
  const host = { addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); }, removeEventListener() {} };
  const canvas = { width: 1000, height: 800, clientWidth: 500, clientHeight: 400, parentElement: host, addEventListener: (t, f) => { (cl[t] = cl[t] || []).push(f); }, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 400 }), style: {} };
  const pane = createSurfacePane(canvas, { renderer: factory });
  const wheel = (dy) => { for (const f of L.wheel || []) f({ target: canvas, ctrlKey: false, cancelable: true, deltaX: 0, deltaY: dy, deltaMode: 0, preventDefault() {}, stopPropagation() {} }); };
  const frames = (n) => { const out = []; for (let i = 0; i < n; i++) { const e0 = view.el; now += 1000 / 120; for (const cb of raf.splice(0)) if (cb) cb(now); out.push(view.el - e0); } return out; };
  const press = () => { for (const f of cl.pointerdown || []) f({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: 10, clientY: 10 }); };
  return { pane, view, wheel, frames, press };
}
// the pane's own scale (pane.js onWheel): degrees a css px for a 500 x 400 canvas
const K = (Math.min(0.011, Math.max(0.0045, Math.PI / (0.85 * 400))) * 180) / Math.PI;

test('one notch (deltaY 100) turns nothing at the event and arrives eased over the next frames, all of it', () => {
  const r = rigPane(), el0 = r.view.el;
  r.wheel(100);
  assert.equal(r.view.el, el0, 'nothing at the event itself (round 1: the whole turn there)');
  const steps = r.frames(80), total = steps.reduce((s, x) => s + x, 0);
  assert.ok(Math.abs(total - -100 * K) < 1e-6, `the whole notch: ${total.toFixed(3)} of ${(-100 * K).toFixed(3)} degrees`);
  const big = Math.max(...steps.map(Math.abs));
  assert.ok(big < 0.25 * 100 * K, `one frame carried ${(100 * big / (100 * K)).toFixed(0)} % of the notch`);
  assert.ok(steps.filter((s) => Math.abs(s) > 1e-9).length >= 8, 'over several frames');
});

test('a press on the solid stops the glide where it is; reduced motion turns at once', () => {
  const r = rigPane(), el0 = r.view.el;
  r.wheel(100);
  r.frames(3);
  const at = r.view.el;
  r.press();
  r.frames(20);
  assert.equal(r.view.el, at, 'stopped where it was');
  const q = rigPane({ reduced: true }), q0 = q.view.el;
  q.wheel(100);
  assert.ok(Math.abs(q.view.el - Math.max(-90, q0 - 100 * K)) < 1e-9, `reduced motion: at once (${q0} -> ${q.view.el})`);
});

test.after(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete globalThis[k]; else Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); } });
