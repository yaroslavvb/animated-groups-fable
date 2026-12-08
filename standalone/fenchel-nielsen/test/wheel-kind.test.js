import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WHEEL, wheelLooks, wheelNotches, wheelZoom, createWheelKind } from '../src/wheel-kind.js';

const ev = (deltaY, wheelDeltaY, more = {}) => ({ deltaX: 0, deltaY, deltaMode: 0, wheelDeltaY, ...more });

test('a mouse\'s notch is a mouse: Chrome on a Mac, Chrome elsewhere, Firefox in lines', () => {
  assert.equal(wheelLooks(ev(4.000244140625, -120)), 'mouse');
  assert.equal(wheelLooks(ev(-4.000244140625, 120)), 'mouse');
  assert.equal(wheelLooks(ev(100, -120)), 'mouse');
  assert.equal(wheelLooks(ev(300, -360)), 'mouse');
  assert.equal(wheelLooks(ev(3, undefined, { deltaMode: 1 })), 'mouse');
  assert.equal(wheelLooks(ev(20.001220703125, -120)), 'mouse', 'a notch sped up fivefold');
  assert.equal(wheelLooks(ev(80, -120)), 'mouse', 'a notch sped up twentyfold: 80 px for one notch');
});

test('two fingers on a trackpad are a trackpad: three to the pixel, sideways, or off a notch', () => {
  assert.equal(wheelLooks(ev(1, -3)), 'pad');
  assert.equal(wheelLooks(ev(7, -21)), 'pad');
  assert.equal(wheelLooks(ev(4, -120, { deltaX: 1 })), 'pad');
  assert.equal(wheelLooks(ev(40, -120, { deltaX: -1 })), 'pad', 'three to the pixel on a notch, and sideways');
  assert.equal(wheelLooks(ev(12, undefined)), 'pad', 'a browser that tells of no notches');
  assert.equal(wheelLooks(ev(0, 0)), 'pad');
  assert.equal(wheelLooks(ev(12, 0)), 'pad', 'an old count of nothing is no notch');
  assert.equal(wheelLooks(ev(10, -50)), 'pad', 'an old count off the notch, whatever its ratio');
  assert.equal(wheelLooks(ev(120, 120)), 'pad', 'two counts that go the same way: an event a script made');
  assert.equal(wheelLooks(ev(-100, -120)), 'pad');
});

test('three to the pixel on a notch, and nothing sideways, could be either: a trackpad\'s 40 px, or a notch sped up tenfold', () => {
  assert.equal(wheelLooks(ev(40, -120)), 'either');
  assert.equal(wheelLooks(ev(-40, 120)), 'either');
  assert.equal(wheelLooks(ev(-80, 240)), 'either');
  assert.equal(wheelLooks(ev(120, -360)), 'either');
  // (a trackpad counts whole pixels: with the system's dust on it, it is a notch)
  assert.equal(wheelLooks(ev(40.00244140625, -120)), 'mouse');
  assert.equal(wheelLooks(ev(-40.00244140625, 120)), 'mouse');
  assert.equal(wheelLooks(ev(80.0048828125, -240)), 'mouse');
});

test('notches: up is positive, and the zoom is bounded', () => {
  assert.equal(wheelNotches(ev(4, -120)), -1);
  assert.equal(wheelNotches(ev(-4, 240)), 2);
  assert.equal(wheelNotches(ev(40, -120)), -1, 'a notch sped up is one notch still');
  assert.equal(wheelNotches(ev(3, undefined, { deltaMode: 1 })), -1);
  assert.equal(wheelNotches(ev(-1, undefined, { deltaMode: 2 })), 1);
  assert.ok(Math.abs(wheelZoom(ev(-4, 120)) - WHEEL.zoom) < 1e-12);
  assert.ok(Math.abs(wheelZoom(ev(-40, 120)) - WHEEL.zoom) < 1e-12, 'and zooms as one notch does');
  assert.ok(wheelZoom(ev(4, -120)) < 0);
  assert.equal(wheelZoom(ev(-400, 12000)), WHEEL.most);
  assert.equal(wheelZoom(ev(400, -12000)), -WHEEL.most);
});

test('a stream that has once looked like a trackpad stays one to its end', () => {
  const k = createWheelKind();
  assert.equal(k.kind(ev(2, -6), 0), 'pad');
  assert.equal(k.kind(ev(100, -360), 16), 'pad', 'a fast swipe on a notch by chance does not start to zoom');
  assert.equal(k.kind(ev(40, -120), 32), 'pad', 'nor do its 40 px, three to the pixel');
  assert.equal(k.told(), 'pad', 'and what looked like a notch in it told nothing');
  assert.equal(k.kind(ev(100, -360), 32 + WHEEL.gap), 'pad', 'at the gap exactly it is the same stream');
  assert.equal(k.kind(ev(100, -360), 33 + 2 * WHEEL.gap), 'mouse', 'after a rest it is read afresh');
  assert.equal(k.kind(ev(4, -120), 46 + 2 * WHEEL.gap), 'mouse');
  assert.equal(k.kind(ev(4, -120, { deltaX: 2 }), 56 + 2 * WHEEL.gap), 'pad');
});

test('his spin of Mon 7 Dec 2026, 21:28: a slow notch, then notches sped up tenfold, are a mouse all through', () => {
  const k = createWheelKind();
  assert.equal(k.told(), '');
  // (the page's record: 44 px in 16 ms, a notch of 4 px and one of 40)
  assert.equal(k.kind(ev(-4.000244140625, 120), 1000), 'mouse');
  assert.equal(k.kind(ev(-40, 120), 1016), 'mouse', 'the second notch, sped up tenfold: it was taken for a trackpad');
  assert.equal(k.kind(ev(-40, 120), 1040), 'mouse');
  assert.equal(k.kind(ev(-80, 240), 1060), 'mouse', 'two notches in one event');
  assert.equal(k.kind(ev(-20.001220703125, 120), 1200), 'mouse');
  assert.equal(k.told(), 'mouse');
  // a spin that goes on after a rest, already fast: no slow notch leads it
  assert.equal(k.kind(ev(40, -120), 1200 + WHEEL.gap + 1), 'mouse', 'the wheel is what told last');
  assert.equal(k.kind(ev(40, -120), 1200 + 2 * WHEEL.gap + 2), 'mouse');
  // and with the system's dust on the fast notch, it tells by itself
  const d = createWheelKind();
  assert.equal(d.kind(ev(2, -6), 0), 'pad');
  assert.equal(d.kind(ev(40.00244140625, -120), 1000), 'mouse');
  assert.equal(d.told(), 'mouse');
});

test('what could be either is what told last, and a mouse where nothing has told', () => {
  const none = createWheelKind();
  assert.equal(none.kind(ev(40, -120), 0), 'mouse', 'nothing has told yet');
  assert.equal(none.told(), '', 'and this told nothing either');
  assert.equal(none.kind(ev(3, -9), 10), 'pad', 'two fingers that began at 40 px are two fingers from their next event on');
  assert.equal(none.kind(ev(40, -120), 20), 'pad');
  const pad = createWheelKind();
  assert.equal(pad.kind(ev(5, -15), 0), 'pad');
  assert.equal(pad.kind(ev(40, -120), 2000), 'pad', 'after two fingers, 40 px after a rest are two fingers');
  assert.equal(pad.kind(ev(80, -240), 4000), 'pad');
  assert.equal(pad.kind(ev(4.000244140625, -120), 6000), 'mouse', 'until a notch tells');
  assert.equal(pad.kind(ev(40, -120), 8000), 'mouse');
  assert.equal(pad.kind(ev(1, -3), 10000), 'pad', 'and two fingers tell again');
  assert.equal(pad.kind(ev(-40, 120), 12000), 'pad');
});

test('the time is the event\'s own when none is given', () => {
  const k = createWheelKind();
  assert.equal(k.kind(ev(2, -6, { timeStamp: 1000 })), 'pad');
  assert.equal(k.kind(ev(4, -120, { timeStamp: 1100 })), 'pad');
  assert.equal(k.kind(ev(4, -120, { timeStamp: 1400 })), 'mouse');
});
