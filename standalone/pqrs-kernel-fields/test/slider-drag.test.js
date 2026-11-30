// slider-drag.test.js — src/slider-drag.js, the sliders that follow the pointer's MOTION (verification round, Sun 29 Nov
// 2026: verify/jumps press-off-thumb-moves and touch-slop-jump, the devices verifier's grab snap). On a stub DOM:
//   · a press anywhere on a slider, without a movement, sends the range its pointerdown and pointerup and nothing else
//     (no 'input', no 'change'): the value does not move, wherever the press was;
//   · a mouse drag moves the value by the travel at the thumb's scale (the rail minus a thumb is the whole range), on the
//     0.001 grid, and ends with ONE 'change' carrying the last value;
//   · a finger's first movement starts the drag and moves nothing (the browser's slop is never a jump);
//   · without the page's options it reads the range's own value (an inherited valueOf was taken for one: it threw at
//     every press on the kernel panel's sliders, the gate's errors check).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relativeSliders } from '../src/slider-drag.js';

if (typeof globalThis.PointerEvent !== 'function') {
  globalThis.PointerEvent = class extends Event {
    constructor(type, init = {}) { super(type, init); Object.assign(this, { pointerId: init.pointerId, pointerType: init.pointerType, clientX: init.clientX, clientY: init.clientY, button: init.button, buttons: init.buttons, isPrimary: init.isPrimary }); }
  };
}

class FakeInput {
  constructor(min, max, value, width = 222) { this.min = String(min); this.max = String(max); this._v = String(value); this.width = width; this.disabled = false; this.log = []; }
  get value() { return this._v; }
  set value(v) { const x = Math.min(Number(this.max), Math.max(Number(this.min), Number(v))); this._v = String(Number(x.toFixed(3))); }
  getBoundingClientRect() { return { left: 100, width: this.width, top: 0, height: 44 }; }
  focus() {}
  dispatchEvent(ev) { this.log.push([ev.type, this._v]); return true; }
}
function rig(opts = {}, value = 0) {
  const input = new FakeInput(-0.5, 0.5, value), listeners = {};
  const wrap = { closest: (sel) => (sel === '.pq-swrap' ? wrap : null), querySelector: () => input, setPointerCapture() {}, hasPointerCapture: () => true, releasePointerCapture() {} };
  const host = { addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); }, removeEventListener() {}, contains: () => true };
  const api = relativeSliders(host, { wraps: '.pq-swrap', thumb: 22, ...opts });
  const fire = (type, x, more = {}) => { const e = { type, pointerId: more.id || 1, pointerType: more.pointerType || 'mouse', button: 0, clientX: x, clientY: 22, isPrimary: true, target: more.target || wrap, cancelable: true, preventDefault() {} }; for (const f of listeners[type] || []) f(e); };
  return { input, fire, api };
}
const types = (input) => input.log.map((x) => x[0]);

test('a press without a movement, anywhere on the slider, changes nothing', () => {
  for (const x of [100, 211, 223, 250, 322]) {           // the rail's left end, the thumb's middle, 12 px off it, far off, the right end
    const { input, fire } = rig({}, 0);
    fire('pointerdown', x); fire('pointerup', x);
    assert.deepEqual(types(input), ['pointerdown', 'pointerup'], `press at ${x}`);
    assert.equal(input.value, '0');
  }
});

test('a mouse drag moves the value by the travel (the rail minus a thumb is the range), then one change', () => {
  const { input, fire } = rig({}, 0);
  fire('pointerdown', 250);                              // 39 px right of the thumb: no snap
  fire('pointermove', 260); fire('pointermove', 270); fire('pointermove', 300);
  fire('pointerup', 300);
  const inputs = input.log.filter((x) => x[0] === 'input').map((x) => Number(x[1]));
  assert.deepEqual(inputs, [0.05, 0.1, 0.25]);           // 1 / (222 - 22) of a turn a px: 10 px = 0.05
  assert.deepEqual(input.log.filter((x) => x[0] === 'change'), [['change', '0.25']]);
  assert.equal(types(input)[0], 'pointerdown');
  assert.ok(types(input).indexOf('pointerup') < types(input).indexOf('change'));
});

test('a finger\'s first movement starts the drag and moves nothing (the slop is never a jump)', () => {
  const { input, fire } = rig({}, 0.1);
  fire('pointerdown', 200, { pointerType: 'touch' });
  fire('pointermove', 215, { pointerType: 'touch' });    // the first move the browser hands over: 15 px held back
  fire('pointermove', 217, { pointerType: 'touch' });
  fire('pointermove', 219, { pointerType: 'touch' });
  fire('pointerup', 219, { pointerType: 'touch' });
  const inputs = input.log.filter((x) => x[0] === 'input').map((x) => Number(x[1]));
  assert.deepEqual(inputs, [0.11, 0.12]);
});

test('the page\'s exact value is where a drag starts; less than half a step sends nothing', () => {
  const { input, fire } = rig({ valueAt: () => 0.24758 }, 0.248);
  fire('pointerdown', 200); fire('pointermove', 200.05); fire('pointerup', 200.05);
  assert.deepEqual(types(input), ['pointerdown', 'pointerup']);
  const r = rig({ valueAt: () => 0.24758 }, 0.248);
  r.fire('pointerdown', 200); r.fire('pointermove', 202); r.fire('pointerup', 202);
  assert.deepEqual(r.input.log.filter((x) => x[0] === 'input').map((x) => Number(x[1])), [0.258]);
});

test('with no options it reads the range\'s own value and never throws (an inherited valueOf is not an option)', () => {
  const { input, fire } = rig({}, -0.2);
  assert.doesNotThrow(() => { fire('pointerdown', 150); fire('pointermove', 170); fire('pointerup', 170); });
  assert.deepEqual(input.log.filter((x) => x[0] === 'input').map((x) => Number(x[1])), [-0.1]);
});

test('two pointers drive two drags at once', () => {
  const a = rig({}, 0);
  a.fire('pointerdown', 200, { id: 1 }); a.fire('pointerdown', 210, { id: 2 });
  assert.equal(a.api.held(), true);
  a.fire('pointerup', 200, { id: 1 });
  assert.equal(a.api.held(), true);
  a.fire('pointercancel', 210, { id: 2 });
  assert.equal(a.api.held(), false);
});

// ---- round 2 (Sun 29 Nov 2026): a value moved on under a held pointer; the let-go; the focus ring --------------------
/** A rig whose page holds the value (as page.js does): an 'input' is taken at once, and `page.v` can be moved by others. */
function pageRig(v0 = 0) {
  const page = { v: v0 };
  const r = rig({ valueAt: () => page.v }, v0);
  const orig = r.input.dispatchEvent.bind(r.input);
  r.input.dispatchEvent = (ev) => { orig(ev); if (ev.type === 'input' || ev.type === 'change') page.v = Number(r.input.value); return true; };
  return { ...r, page };
}

test('a value moved on under a resting finger: its next moves go on from there, never from its press (two fingers)', () => {
  const { input, fire, page } = pageRig(0);
  fire('pointerdown', 200, { pointerType: 'touch', id: 2 });        // finger B rests on the thumb
  page.v = -0.2424;                                                  // finger A's drag of another card moved this one
  fire('pointermove', 215, { pointerType: 'touch', id: 2 });        // B's first move: the slop, nothing
  fire('pointermove', 217, { pointerType: 'touch', id: 2 });        // re-based on -0.2424 here
  fire('pointermove', 219, { pointerType: 'touch', id: 2 });
  fire('pointermove', 221, { pointerType: 'touch', id: 2 });
  const inputs = input.log.filter((x) => x[0] === 'input').map((x) => Number(x[1]));
  // 2 px a move = 0.01: from -0.2424 (where A left it), not from B's press value 0 (round 1: 0 + 0.010, a leap)
  assert.deepEqual(inputs, [-0.232, -0.222, -0.212], `from where the value is: ${inputs.join(', ')}`);
  page.v = -0.1;                                                     // moved on again by A
  fire('pointermove', 223, { pointerType: 'touch', id: 2 });
  fire('pointermove', 225, { pointerType: 'touch', id: 2 });
  const after = input.log.filter((x) => x[0] === 'input').map((x) => Number(x[1])).slice(inputs.length);
  assert.deepEqual(after, [-0.09], `again from where it is: ${after.join(', ')}`);
});

test('the let-go sends the value the page holds (rounded onto the grid), never one asked for before another moved it', () => {
  const { input, fire, page } = pageRig(0);
  fire('pointerdown', 200); fire('pointermove', 210); fire('pointermove', 220);      // asks 0.05, 0.1
  page.v = 0.2639;                                                                   // another pointer moved it on
  fire('pointerup', 220);
  assert.deepEqual(input.log.filter((x) => x[0] === 'change'), [['change', '0.264']]);
  // and the page's own stop: the page held it short of the pointer; the let-go asks for what the page holds
  const r2 = rig({ valueAt: () => 0.433 }, 0.43);
  r2.fire('pointerdown', 200); r2.fire('pointermove', 260); r2.fire('pointerup', 260);
  assert.deepEqual(r2.input.log.filter((x) => x[0] === 'change'), [['change', '0.433']]);
});

test('a mouse press focuses the range without the keyboard\'s ring; the first key gives it back', () => {
  const { input, fire } = rig({}, 0);
  const seen = [];
  input.dataset = {};
  input.focus = (o) => seen.push(o);
  fire('pointerdown', 211); fire('pointerup', 211);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].preventScroll, true);
  assert.equal(seen[0].focusVisible, false);
  assert.equal(input.dataset.pfocus, '1', 'page.css draws no ring under data-pfocus');
  fire('keydown', 0, { target: input });
  assert.equal(input.dataset.pfocus, undefined, 'a key: the ring is the keyboard\'s');
  const t = rig({}, 0); t.input.dataset = {}; let focused = 0; t.input.focus = () => { focused++; };
  t.fire('pointerdown', 211, { pointerType: 'touch' });
  assert.equal(focused, 0, 'a finger gives no focus');
});
