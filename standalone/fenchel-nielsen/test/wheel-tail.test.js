// wheel-tail.test.js — the tail of a taken swipe on a trackpad, and the next swipe that begins in it (wheel-tail.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWheelTail, TAIL } from '../src/wheel-tail.js';

/** A stream of events: [deltaX, ms since the one before] each, from time t0. Returns { at: the index at which the tail first said "a new swipe" (-1: never), tail, t }. */
const feed = (tail, t0, events) => {
  let t = t0, at = -1;
  events.forEach(([dx, dt], i) => { t += dt; if (tail.told(dx, t) && at < 0) at = i; });
  return { at, t };
};
/** A flick's momentum: steps that fade by `fade` an event from `px`, `every` ms apart, down to a pixel. */
const momentum = (px, fade = 0.93, every = 16) => { const out = []; for (let d = px; d >= 1; d *= fade) out.push([Math.round(d), every]); return out; };

test('one stroke and its momentum are one hump: nothing of them is a new swipe, however hard the flick and however long the tail', () => {
  for (const [px, fade, every] of [[34, 0.93, 16], [60, 0.96, 16], [90, 0.97, 8], [12, 0.9, 16], [40, 0.985, 8]]) {
    const tail = createWheelTail();
    tail.begin(1, 1000);
    // (the rest of the stroke, still gathering pace, then slowing, and the momentum after it)
    const stroke = [[px * 0.6, 8], [px * 0.8, 8], [px, 8], [px * 1.2, 8], [px, 8], [px * 0.9, 8]];
    const r = feed(tail, 1000, [...stroke, ...momentum(px * 0.8, fade, every)]);
    assert.equal(r.at, -1, `a flick of ${px} px a step, fading by ${fade}`);
    assert.equal(tail.fresh(), false);
    assert.equal(tail.carried(), 0);
  }
});

test('a stroke that is still gathering pace when it is taken is one stroke: a pace that only rises is no new push', () => {
  const tail = createWheelTail();
  tail.begin(1, 0);
  // (taken early: the fingers go on, three and four times as fast, before they slow and leave)
  const r = feed(tail, 0, [[6, 8], [9, 8], [14, 8], [20, 8], [28, 8], [36, 8], [40, 8], [38, 8], [30, 8], ...momentum(26)]);
  assert.equal(r.at, -1);
  // (and one that hesitates on its way up, and then goes on to a pace it had not had: a pace that reaches a new top
  //  is the same stroke, and what came before the top is forgotten)
  const b = createWheelTail();
  b.begin(1, 0);
  assert.equal(feed(b, 0, [[6, 8], [9, 8], [14, 8], [4, 8], [6, 8], [20, 8], [30, 8], [40, 8], [40, 8], [36, 8], [30, 8], ...momentum(26)]).at, -1);
});

test('a swipe the other way shows after 8 px against the one that was taken, and not at a pixel or two', () => {
  const tail = createWheelTail();
  tail.begin(1, 0);
  let r = feed(tail, 0, [[30, 16], [26, 16], [22, 16], [-2, 40], [-3, 8]]);
  assert.equal(r.at, -1, '5 px back is not yet a swipe');
  assert.equal(tail.told(-4, r.t + 8), true, '9 px back is');
  assert.equal(tail.carried(), -9, 'what it has come to, in deltaX\'s sign');
  assert.equal(tail.told(-20, r.t + 16), true);
  assert.equal(tail.carried(), -29, 'and it goes on counting');
  // (the same for a swipe that was taken the other way)
  const other = createWheelTail();
  other.begin(-1, 0);
  r = feed(other, 0, [[-30, 16], [-20, 16], [5, 30], [6, 8]]);
  assert.equal(r.at, 3);
  assert.equal(other.carried(), 11);
});

test('a pixel or two against the tail, and then the tail again, is not a swipe: the count against starts over', () => {
  const tail = createWheelTail();
  tail.begin(1, 0);
  const r = feed(tail, 0, [[30, 16], [-3, 16], [20, 16], [-3, 16], [14, 16], [-3, 16], [9, 16], [-3, 16], [5, 16]]);
  assert.equal(r.at, -1);
});

test('a push the same way shows once the pace has come down and rises again; the fingers that stop the tail and set off anew', () => {
  const tail = createWheelTail();
  tail.begin(1, 0);
  // (the tail, cut at 20 px a step by fingers that come down; 40 ms; a new stroke that sets off slowly)
  const r = feed(tail, 0, [...momentum(34).slice(0, 8), [3, 40], [8, 8], [18, 8], [30, 8], [34, 8]]);
  assert.ok(r.at >= 9 && r.at <= 12, `shown within the stroke's first five events (${r.at})`);
  assert.ok(tail.carried() > 0);
  // (and one that lands at full pace on a tail that has faded: its first event has the wait in it, and reads slow)
  const b = createWheelTail();
  b.begin(1, 0);
  const rb = feed(b, 0, [...momentum(34).slice(0, 20), [20, 45], [30, 8], [34, 8], [34, 8]]);
  assert.ok(rb.at >= 20 && rb.at <= 23, `shown within its first four events (${rb.at})`);
});

test('fingers that leave the trackpad make a slow event or two before the momentum sets in at the stroke\'s pace: that is no new push', () => {
  for (const dip of [[12], [9], [10, 14], [6, 9]]) {
    const tail = createWheelTail();
    tail.begin(1, 0);
    // (the rest of the stroke at 30 px a step, the fingers' leaving, then the momentum from 28 px a step)
    const r = feed(tail, 0, [[34, 8], [32, 8], [30, 8], ...dip.map((d) => [d, 8]), ...momentum(28, 0.97, 8)]);
    assert.equal(r.at, -1, `a dip of ${dip.join(', ')} px`);
  }
  // (and at a screen's 60 a second)
  const b = createWheelTail();
  b.begin(1, 0);
  assert.equal(feed(b, 0, [[60, 16], [56, 16], [20, 16], ...momentum(52, 0.93, 16)]).at, -1);
});

test('a stream that stopped for a tenth of a second and then pushes is a new swipe within its first four events; crumbs after such a stop are not; and a busy page\'s late event, a tenth of a second\'s tail handed over as one, is the tail still', () => {
  const tail = createWheelTail();
  tail.begin(1, 0);
  const r = feed(tail, 0, [[30, 16], [26, 16], [22, 16], [6, 110], [14, 8], [24, 8], [30, 8]]);
  assert.ok(r.at >= 4 && r.at <= 6, `(${r.at})`);
  const b = createWheelTail();
  b.begin(1, 0);
  assert.equal(feed(b, 0, [[30, 16], [26, 16], [2, 110], [2, 8], [1, 8], [3, 120], [2, 8]]).at, -1);
  const c = createWheelTail();
  c.begin(1, 0);
  // (seven events of the tail in one, 110 ms after the last; then the tail as it was)
  assert.equal(feed(c, 0, [[30, 16], [28, 16], [26, 16], [150, 110], [19, 16], [18, 16], [17, 16], ...momentum(16)]).at, -1);
  // (and at the very start, as a push is laid out: the first event after the swipe was taken comes late and large)
  const d = createWheelTail();
  d.begin(1, 0);
  assert.equal(feed(d, 0, [[240, 140], [30, 8], [29, 8], [28, 8], ...momentum(27, 0.97, 8)]).at, -1);
});

test('two events handed over as one double the step and not the pace, and a stream that stalls raises the pace and not the step: neither is a push', () => {
  const a = createWheelTail();
  a.begin(1, 0);
  // (a fading tail in which the browser hands over two events as one, three times)
  assert.equal(feed(a, 0, [[30, 16], [28, 16], [52, 32], [24, 16], [22, 16], [40, 32], [18, 16], [16, 16], [29, 32], [13, 16]]).at, -1);
  const b = createWheelTail();
  b.begin(1, 0);
  // (the same tail, and its events' times bunch: a wait of 60 ms, then three in 12)
  assert.equal(feed(b, 0, [[30, 16], [28, 16], [26, 60], [24, 4], [22, 4], [20, 4], [18, 16], [16, 70], [14, 4], [13, 4]]).at, -1);
});

test('the crumbs at a tail\'s end are no push: a pixel now and then, however they bunch', () => {
  const tail = createWheelTail();
  tail.begin(1, 0);
  assert.equal(feed(tail, 0, [...momentum(20), [1, 33], [1, 16], [2, 50], [1, 8], [1, 66], [2, 8], [1, 16], [1, 100], [2, 4]]).at, -1);
  // (three that were kept waiting come at once: half a pixel a millisecond between them, and still crumbs)
  const b = createWheelTail();
  b.begin(1, 0);
  assert.equal(feed(b, 0, [...momentum(20), [1, 16], [1, 16], [1, 60], [2, 4], [2, 4], [3, 4], [1, 16], [1, 16], [2, 80], [3, 4], [3, 4], [3, 4]]).at, -1);
  assert.ok(TAIL.step >= 3, 'the least step of a push is over a crumb\'s');
});

test('before a swipe has been taken the tail says nothing; and begin starts it over', () => {
  const tail = createWheelTail();
  assert.equal(tail.told(-40, 10), false);
  assert.equal(tail.told(60, 20), false);
  tail.begin(1, 100);
  feed(tail, 100, [[20, 16], [-10, 16]]);
  assert.equal(tail.fresh(), true);
  tail.begin(-1, 200);
  assert.equal(tail.fresh(), false);
  assert.equal(tail.carried(), 0);
});

test('a tail that has stopped is over: the next event after 120 ms by the events\' own times is a new swipe\'s first, whatever it is', () => {
  const run = (events) => { const tail = createWheelTail(); tail.begin(1, 0); return { tail, ...feed(tail, 0, events) }; };
  // (a tail cut by fingers at 22 px a step; 150 ms; a new stroke's first event, small)
  let r = run([[30, 16], [26, 16], [22, 16]]);
  assert.equal(r.tail.paused(3, r.t + 150, 120), true);
  assert.equal(r.tail.paused(-3, r.t + 150, 120), true, 'the other way too');
  assert.equal(r.tail.paused(3, r.t + 100, 120), false, 'under 120 ms the stream has not stopped');
  // (a stroke that lands at speed after the stop: 30 px after 150 ms is a fifth of a pixel a millisecond, well
  //  under what the tail was at)
  assert.equal(r.tail.paused(30, r.t + 150, 120), true);
  // (a tail that ran out to its crumbs; 150 ms; a slow drag of two fingers begins: never swallowed)
  r = run([...momentum(20), [1, 16], [1, 16], [1, 16]]);
  for (const px of [1, 2, 3, 6, 12]) assert.equal(r.tail.paused(px, r.t + 150, 120), true, `${px} px after the crumbs`);
  // (asking changes nothing)
  const before = [r.tail.fresh(), r.tail.carried(), r.tail.pace()];
  r.tail.paused(50, r.t + 500, 120);
  assert.deepEqual([r.tail.fresh(), r.tail.carried(), r.tail.pace()], before);
  // (and with no swipe taken there is no tail to wait out)
  assert.equal(createWheelTail().paused(5, 10, 120), true);
});

test('a busy page is handed the tail\'s events of that time as one, stamped with the last one\'s time: a wait, and no stop', () => {
  // (a tail at 26 px every 16 ms, fading by 5 in a hundred an event; the page is busy for `n` events' time and is
  //  handed their sum, stamped with the last one's time)
  for (const n of [8, 12, 20, 40]) {
    const tail = createWheelTail();
    tail.begin(1, 0);
    const r = feed(tail, 0, [[34, 16], [30, 16], [28, 16], [26, 16]]);
    let sum = 0, d = 26 * 0.95;
    for (let i = 0; i < n; i++) { sum += d; d *= 0.95; }
    assert.equal(tail.paused(Math.round(sum), r.t + 16 * n, 120), false, `${n} events as one (${Math.round(sum)} px after ${16 * n} ms)`);
    assert.equal(tail.told(Math.round(sum), r.t + 16 * n), false, 'and it is no new push');
    // (the tail goes on from there, and none of it is a new swipe)
    const rest = []; for (let x = d; x >= 1; x *= 0.95) rest.push([Math.round(x), 16]);
    assert.equal(feed(tail, r.t + 16 * n, rest).at, -1);
  }
  // (the other way after a wait is never the tail's own)
  const b = createWheelTail();
  b.begin(1, 0);
  const rb = feed(b, 0, [[34, 16], [30, 16], [28, 16]]);
  assert.equal(b.paused(-200, rb.t + 160, 120), true);
});

test('anew: the stream had stopped, and this event is a new swipe\'s first: it counts from there, and goes on counting', () => {
  const tail = createWheelTail();
  tail.begin(1, 0);
  const r = feed(tail, 0, [[30, 16], [26, 16], [22, 16]]);
  assert.equal(tail.paused(4, r.t + 150, 100), true);
  assert.equal(tail.anew(4, r.t + 150), true);
  assert.equal(tail.fresh(), true);
  assert.equal(tail.carried(), 4);
  assert.equal(tail.at(), r.t + 150);
  assert.equal(tail.told(10, r.t + 158), true);
  assert.equal(tail.told(20, r.t + 166), true);
  assert.equal(tail.carried(), 34);
  assert.ok(Math.abs(tail.pace() - 20 / 8) < 1e-9, 'the pace is the last event\'s');
  // (a second stop, and the newest stroke is the one that counts)
  assert.equal(tail.paused(-6, r.t + 400, 100), true);
  tail.anew(-6, r.t + 400);
  assert.equal(tail.carried(), -6);
});

test('two fingers that begin to drag slowly in the last of a tail are a push as well: the steps grow from a pixel to four and more, the pace with them', () => {
  const tail = createWheelTail();
  tail.begin(1, 0);
  // (the tail runs out to a pixel an event; then, with no wait between, the fingers: 2, 3, 4, 5, 6 px an event)
  const tailPart = [...momentum(20), [1, 16], [1, 16], [1, 16]];
  const r = feed(tail, 0, [...tailPart, [2, 16], [3, 16], [4, 16], [5, 16], [6, 16], [6, 16]]);
  assert.ok(r.at >= tailPart.length + 2 && r.at <= tailPart.length + 4, `shown by the fingers' third to fifth event (${r.at - tailPart.length + 1})`);
  // (a tail's own crumbs do no such thing, at any pace: they never come to four pixels)
  const b = createWheelTail();
  b.begin(1, 0);
  assert.equal(feed(b, 0, [...momentum(20), [1, 16], [2, 16], [1, 16], [3, 16], [2, 16], [3, 16], [1, 16], [3, 8], [3, 8]]).at, -1);
});
