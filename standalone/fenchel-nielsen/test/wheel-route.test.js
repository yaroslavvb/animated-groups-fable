// wheel-route.test.js — a slide does what it began as, and a pinch is told from a slide that carries a Control key
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWheelRoute, wheelIsPinch, createModifierTracker, WHEEL_ROUTE } from '../src/wheel-route.js';

// (two fingers sliding, as Chrome and Safari tell of them: three to the pixel in the old count, the other way)
const slide = (dy, more = {}) => ({ deltaMode: 0, deltaX: 0, deltaY: dy, wheelDeltaX: 0, wheelDeltaY: -3 * dy, ...more });
// (Chrome's pinch: ctrl that nobody pressed, one whole notch in the old count whatever the size)
const pinch = (dy, more = {}) => ({ deltaMode: 0, deltaX: 0, deltaY: dy, wheelDeltaX: 0, wheelDeltaY: dy < 0 ? 120 : -120, ctrlKey: true, ...more });

test('a pinch is told from a slide that carries a Control key: by the event where it tells, by the key where it does not', () => {
  // the event tells: a pinch, whether or not a Control key is down as well
  assert.equal(wheelIsPinch(pinch(-3.2), false), true);
  assert.equal(wheelIsPinch(pinch(5.75), true), true);
  // the event tells: a slide, so its ctrl is a key's, even where the page never saw the key go down
  assert.equal(wheelIsPinch(slide(-30, { ctrlKey: true }), false), false);
  assert.equal(wheelIsPinch(slide(-1, { ctrlKey: true }), false), false);
  assert.equal(wheelIsPinch(slide(-12, { deltaX: 5, wheelDeltaX: -15, ctrlKey: true }), false), false);
  // (a slide that goes straight across: nothing up or down in it at all)
  assert.equal(wheelIsPinch(slide(0, { deltaX: -13, wheelDeltaX: 39, ctrlKey: true }), false), false);
  assert.equal(wheelIsPinch({ deltaMode: 0, deltaX: -13, deltaY: 0, wheelDeltaY: 0, ctrlKey: true }, false), false);   // (a browser with no sideways count)
  // 40 px is the one size at which a slide has a whole notch in the old count: still a slide
  assert.equal(wheelIsPinch(slide(-40, { ctrlKey: true }), false), false);
  assert.equal(wheelIsPinch(slide(40, { ctrlKey: true }), true), false);
  // no ctrl at all: no pinch
  assert.equal(wheelIsPinch(slide(-30), false), false);
  assert.equal(wheelIsPinch({ deltaMode: 0, deltaY: -3, wheelDeltaY: 120 }, false), false);
  // the event does not tell (no old count: an event a script made; a count that is not three to the pixel: a page
  // that is zoomed, Firefox): the key does
  assert.equal(wheelIsPinch({ deltaMode: 0, deltaY: -5, ctrlKey: true }, false), true);
  assert.equal(wheelIsPinch({ deltaMode: 0, deltaY: -5, ctrlKey: true }, true), false);
  assert.equal(wheelIsPinch({ deltaMode: 0, deltaX: 0, deltaY: 27.3, wheelDeltaY: -90, ctrlKey: true }, true), false);
  assert.equal(wheelIsPinch({ deltaMode: 0, deltaX: 0, deltaY: 27.3, wheelDeltaY: -90, ctrlKey: true }, false), true);
  assert.equal(wheelIsPinch({ deltaMode: 0, deltaX: 0, deltaY: -1.5, wheelDeltaY: 4, ctrlKey: true }, false), true);
  // a wheel that counts in lines is no pinch
  assert.equal(wheelIsPinch({ deltaMode: 1, deltaY: -3, ctrlKey: true }, false), false);
  // any sideways motion is a trackpad slide, never a browser pinch (even without wheelDeltaY, e.g. Firefox)
  assert.equal(wheelIsPinch({ deltaMode: 0, deltaX: -12, deltaY: 5, ctrlKey: true }, false), false);
});

test('createModifierTracker ignores stuck OS modifier bits on trusted wheel events while honoring live keydown/keyup/blur', () => {
  const winListeners = new Map(), docListeners = new Map();
  const makeBus = (map) => ({
    addEventListener(type, fn) { if (!map.has(type)) map.set(type, []); map.get(type).push(fn); },
    emit(type, ev) { for (const fn of map.get(type) || []) fn(ev); },
  });
  const win = makeBus(winListeners);
  const doc = { ...makeBus(docListeners), hidden: false };
  const tr = createModifierTracker(win, doc);
  tr.watch();

  // Stuck OS altKey / metaKey / ctrlKey / shiftKey on a trusted wheel with no keydown on the page -> ignored
  for (const [mod, flag] of [['alt', 'altKey'], ['meta', 'metaKey'], ['ctrl', 'ctrlKey'], ['shift', 'shiftKey']]) {
    assert.equal(tr.wheelMod({ isTrusted: true, [flag]: true }, mod), false, `stuck ${mod} ignored on trusted wheel`);
    assert.equal(tr.wheelMod({ isTrusted: false, [flag]: true }, mod), true, `synthetic ${mod} still honored`);
    assert.equal(tr.wheelMod({ [flag]: true }, mod), true, `unit-test mock ${mod} still honored`);
  }

  // Unrelated keydown carrying a stuck OS altKey bit must not poison alt tracking
  win.emit('keydown', { key: 'g', altKey: true, ctrlKey: true, metaKey: true, shiftKey: true });
  assert.equal(tr.held('alt'), false);
  assert.equal(tr.held('ctrl'), false);
  assert.equal(tr.held('meta'), false);
  assert.equal(tr.held('shift'), false);
  assert.equal(tr.wheelMod({ isTrusted: true, altKey: true }, 'alt'), false);

  // Genuine keydown('Alt') activates alt zoom until keyup('Alt') or blur/visibilitychange
  win.emit('keydown', { key: 'Alt', altKey: true });
  assert.equal(tr.held('alt'), true);
  assert.equal(tr.wheelMod({ isTrusted: true, altKey: true }, 'alt'), true);
  win.emit('keyup', { key: 'Alt', altKey: false });
  assert.equal(tr.held('alt'), false);
  assert.equal(tr.wheelMod({ isTrusted: true, altKey: true }, 'alt'), false);

  // Blur clears modifiers (e.g. Option+Tab / Cmd+Option+Arrow switching away before keyup)
  win.emit('keydown', { key: 'Alt', altKey: true });
  win.emit('keydown', { key: 'Meta', metaKey: true });
  assert.equal(tr.held('alt'), true);
  assert.equal(tr.held('meta'), true);
  win.emit('blur', {});
  assert.equal(tr.held('alt'), false);
  assert.equal(tr.held('meta'), false);

  // visibilitychange(hidden) also clears modifiers
  win.emit('keydown', { key: 'Control', ctrlKey: true });
  assert.equal(tr.held('ctrl'), true);
  doc.hidden = true;
  doc.emit('visibilitychange', {});
  assert.equal(tr.held('ctrl'), false);

  // Self-heal if a keyup was dropped while focused and a trusted wheel/pointerdown arrives without the modifier
  win.emit('keydown', { key: 'Alt', altKey: true });
  assert.equal(tr.held('alt'), true);
  assert.equal(tr.wheelMod({ isTrusted: true, altKey: false }, 'alt'), false);
  assert.equal(tr.held('alt'), false);
  win.emit('keydown', { key: 'Alt', altKey: true });
  win.emit('pointerdown', { isTrusted: true, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false });
  assert.equal(tr.held('alt'), false);
});

test('a slide goes on as a slide under a key that comes down part-way, to the end of its coast; after a rest the key counts', () => {
  const r = createWheelRoute();
  let t = 1000;
  for (let i = 0; i < 12; i++, t += 16) assert.equal(r.of('slide', t), 'slide');
  // (the fingers have left; Control comes down; the coast goes on for a second)
  for (let i = 0; i < 60; i++, t += 16) assert.equal(r.of('zoom', t), 'slide', `event ${i} of the coast`);
  // (Shift instead, on the pattern)
  assert.equal(r.of('turn', t), 'slide');
  // (the key up again: a slide as before)
  assert.equal(r.of('slide', t += 16), 'slide');
  assert.equal(r.began(t + 100), 'slide');
  // (events as far apart as a stream's may be: still the one stream)
  assert.equal(r.of('zoom', t += WHEEL_ROUTE.gap), 'slide');
  // (a rest: the next slide is a new one, and the key held as it begins counts)
  assert.equal(r.began(t + WHEEL_ROUTE.gap + 1), '');
  assert.equal(r.of('zoom', t += WHEEL_ROUTE.gap + 1), 'zoom');
  assert.equal(r.of('zoom', t += 16), 'zoom');
});

test('a key let go part-way ends the zoom or the turn it began: what is left of the stream moves nothing', () => {
  const r = createWheelRoute();
  let t = 500;
  for (let i = 0; i < 8; i++, t += 16) assert.equal(r.of('zoom', t), 'zoom');
  for (let i = 0; i < 30; i++, t += 16) assert.equal(r.of('slide', t), 'none');     // (the key up: no slide at a zoom's speed)
  assert.equal(r.of('turn', t += 16), 'none');                                        // (nor a turn, with another key)
  assert.equal(r.of('zoom', t += 16), 'zoom');                                        // (the key down again: the zoom it was)
  assert.equal(r.of('slide', t += 300), 'slide');                                     // (after a rest, a slide)
  const q = createWheelRoute();
  assert.equal(q.of('turn', 0), 'turn');
  assert.equal(q.of('turn', 16), 'turn');
  assert.equal(q.of('slide', 32), 'none');
  assert.equal(q.of('zoom', 48), 'none');
  q.stop();
  assert.equal(q.of('zoom', 64), 'zoom');                                             // (the page showed another picture: nothing is under way)
  const own = createWheelRoute({ gap: 50 });
  assert.equal(own.of('slide', 0), 'slide');
  assert.equal(own.of('zoom', 50), 'slide');
  assert.equal(own.of('zoom', 101), 'zoom');
});
