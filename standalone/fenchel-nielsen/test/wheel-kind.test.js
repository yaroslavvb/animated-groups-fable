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
});

test('two fingers on a trackpad are a trackpad: three to the pixel, sideways, or off a notch', () => {
  assert.equal(wheelLooks(ev(1, -3)), 'pad');
  assert.equal(wheelLooks(ev(7, -21)), 'pad');
  assert.equal(wheelLooks(ev(40, -120)), 'pad', '40 px make 120 by chance');
  assert.equal(wheelLooks(ev(-80, 240)), 'pad');
  assert.equal(wheelLooks(ev(4, -120, { deltaX: 1 })), 'pad');
  assert.equal(wheelLooks(ev(12, undefined)), 'pad', 'a browser that tells of no notches');
  assert.equal(wheelLooks(ev(0, 0)), 'pad');
  assert.equal(wheelLooks(ev(12, 0)), 'pad', 'an old count of nothing is no notch');
  assert.equal(wheelLooks(ev(10, -50)), 'pad', 'an old count off the notch, whatever its ratio');
  assert.equal(wheelLooks(ev(120, 120)), 'pad', 'two counts that go the same way: an event a script made');
  assert.equal(wheelLooks(ev(-100, -120)), 'pad');
});

test('notches: up is positive, and the zoom is bounded', () => {
  assert.equal(wheelNotches(ev(4, -120)), -1);
  assert.equal(wheelNotches(ev(-4, 240)), 2);
  assert.equal(wheelNotches(ev(3, undefined, { deltaMode: 1 })), -1);
  assert.equal(wheelNotches(ev(-1, undefined, { deltaMode: 2 })), 1);
  assert.ok(Math.abs(wheelZoom(ev(-4, 120)) - WHEEL.zoom) < 1e-12);
  assert.ok(wheelZoom(ev(4, -120)) < 0);
  assert.equal(wheelZoom(ev(-400, 12000)), WHEEL.most);
  assert.equal(wheelZoom(ev(400, -12000)), -WHEEL.most);
});

test('a stream that has once looked like a trackpad stays one to its end', () => {
  const k = createWheelKind();
  assert.equal(k.kind(ev(2, -6), 0), 'pad');
  assert.equal(k.kind(ev(100, -360), 16), 'pad', 'a fast swipe on a notch by chance does not start to zoom');
  assert.equal(k.kind(ev(100, -360), 16 + WHEEL.gap), 'pad', 'at the gap exactly it is the same stream');
  assert.equal(k.kind(ev(100, -360), 17 + 2 * WHEEL.gap), 'mouse', 'after a rest it is read afresh');
  assert.equal(k.kind(ev(4, -120), 30 + 2 * WHEEL.gap), 'mouse');
  assert.equal(k.kind(ev(4, -120, { deltaX: 2 }), 40 + 2 * WHEEL.gap), 'pad');
});

test('the time is the event\'s own when none is given', () => {
  const k = createWheelKind();
  assert.equal(k.kind(ev(2, -6, { timeStamp: 1000 })), 'pad');
  assert.equal(k.kind(ev(4, -120, { timeStamp: 1100 })), 'pad');
  assert.equal(k.kind(ev(4, -120, { timeStamp: 1400 })), 'mouse');
});
