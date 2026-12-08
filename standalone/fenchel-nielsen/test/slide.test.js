import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SLIDE, slideEase, slidePlan, slideBlur, slideFollow, slideGoes, slideSpan, slideThrough, runSlide } from '../src/slide.js';

test('the push eases from 0 to 1, quick at first, and never back', () => {
  assert.equal(slideEase(0), 0); assert.equal(slideEase(1), 1); assert.equal(slideEase(-1), 0); assert.equal(slideEase(2), 1);
  let was = 0; for (let k = 1; k <= 20; k++) { const p = slideEase(k / 20); assert.ok(p > was); was = p; }
  assert.ok(slideEase(0.5) > 0.8, 'most of the way in half the time');
});

test('the two stand a width apart all the way: one leaves from where the finger had it, the next ends in place', () => {
  for (const [x0, dir, w] of [[0, 1, 400], [-90, 1, 400], [0, -1, 400], [120, -1, 500]]) {
    const a = slidePlan(x0, dir, w, 0), b = slidePlan(x0, dir, w, 1), m = slidePlan(x0, dir, w, 0.4);
    assert.equal(a.out, x0); assert.equal(a.in, x0 + dir * w);
    assert.equal(b.out, -dir * w); assert.equal(b.in, 0);
    assert.ok(Math.abs(m.in - m.out - dir * w) < 1e-9);
    assert.ok(dir > 0 ? m.out < x0 || x0 <= -w : m.out > x0 || x0 >= w, 'it goes away from the side the next comes from');
  }
});

test('the blur is the shutter\'s box of the travel, none when slow, and bounded', () => {
  assert.equal(slideBlur(0), 0);
  assert.equal(slideBlur(2), 0, 'under the least it is not blurred at all');
  assert.ok(Math.abs(slideBlur(60) - (0.3 * 60) / Math.sqrt(12)) < 1e-12);
  assert.equal(slideBlur(-60), slideBlur(60));
  assert.equal(slideBlur(1e4), SLIDE.most);
});

test('a board follows the finger whole where there is a next, and a part of the way where there is none', () => {
  assert.equal(slideFollow(-80, true), -80);
  assert.equal(slideFollow(-80, false), -80 * SLIDE.drag);
  assert.ok(Math.abs(slideFollow(80, false)) < 80);
});

test('fingers that let go go on after a sweep, or far enough across, and not short of it', () => {
  assert.equal(slideGoes(60, 400, true), true);
  assert.equal(slideGoes(60, 400, false), false);
  assert.equal(slideGoes(-SLIDE.far * 400, 400, false), true);
  assert.equal(slideGoes(SLIDE.far * 400 - 1, 400, false), false);
});

const fake = () => { let t = 0; const q = []; return { raf: (f) => { q.push(f); return q.length; }, caf: () => { q.length = 0; }, clock: () => t, step: (ms) => { t += ms; const f = q.shift(); if (f) f(); }, left: () => q.length }; };

test('a push is played from 0 to 1, with blur while it is fast and none at its end, and says when it is over', () => {
  const F = fake(), seen = []; let over = 0;
  const r = runSlide({ width: 400, place: (p, s) => seen.push([p, s]), done: () => over++, raf: F.raf, caf: F.caf, clock: F.clock });
  assert.deepEqual(seen[0], [0, 0]);
  for (let k = 0; k < 40 && r.running(); k++) F.step(1000 / 60);
  assert.equal(over, 1); assert.equal(r.running(), false);
  assert.deepEqual(seen[seen.length - 1], [1, 0]);
  for (let k = 1; k < seen.length; k++) assert.ok(seen[k][0] >= seen[k - 1][0], 'never back');
  assert.ok(Math.max(...seen.map((x) => x[1])) > 3, 'blurred while it is fast');
  const n = Math.round(SLIDE.ms / (1000 / 60));
  assert.ok(seen.length >= n - 2 && seen.length <= n + 3, `about ${n} frames: ${seen.length}`);
});

test('where no motion is wanted it is over at once; a push cancelled ends in place, once', () => {
  let over = 0; const seen = [];
  const r = runSlide({ width: 400, place: (p, s) => seen.push([p, s]), done: () => over++, still: true, raf: () => { throw new Error('no frame'); } });
  assert.equal(over, 1); assert.deepEqual(seen, [[1, 0]]); assert.equal(r.running(), false);
  const F = fake(); let over2 = 0; const seen2 = [];
  const r2 = runSlide({ width: 400, place: (p, s) => seen2.push([p, s]), done: () => over2++, raf: F.raf, caf: F.caf, clock: F.clock });
  F.step(16); F.step(16); r2.cancel(); r2.cancel(); F.step(16);
  assert.equal(over2, 1); assert.deepEqual(seen2[seen2.length - 1], [1, 0]);
});

test('the blur does not depend on the screen\'s rate: a frame twice as long, twice the step, the same blur', () => {
  const run = (ms) => { const F = fake(), seen = []; const r = runSlide({ width: 400, place: (p, s) => seen.push([p, s]), raf: F.raf, caf: F.caf, clock: F.clock }); for (let k = 0; k < 200 && r.running(); k++) F.step(ms); return Math.max(...seen.map((x) => x[1])); };
  const a = run(1000 / 120), b = run(1000 / 60);
  assert.ok(Math.abs(a - b) < 0.25 * b, `${a} and ${b}`);
});

test('through: it goes out away from the next\'s side, is the next from the middle on, and comes in from that side to its place', () => {
  for (const dir of [1, -1]) {
    assert.deepEqual(slideThrough(dir, 400, 0), { x: 0, next: false });
    assert.equal(slideThrough(dir, 400, 1).x, 0); assert.equal(slideThrough(dir, 400, 1).next, true);
    assert.ok(Math.abs(slideThrough(dir, 400, 0.4999999).x + dir * 400) < 1e-3, 'a whole width out at the middle');
    assert.ok(Math.abs(slideThrough(dir, 400, 0.5).x - dir * 400) < 1e-9, 'and a whole width out on the other side');
    assert.equal(slideThrough(dir, 400, 0.49).next, false); assert.equal(slideThrough(dir, 400, 0.5).next, true);
    let was = 0; for (let k = 1; k < 50; k++) { const x = slideThrough(dir, 400, k / 100).x * -dir; assert.ok(x > was, 'out, never back'); was = x; }
    was = 400; for (let k = 51; k <= 100; k++) { const x = slideThrough(dir, 400, k / 100).x * dir; assert.ok(x < was, 'in, never back'); was = x; }
  }
  const a = slideThrough(1, 400, 0.5 - 1e-4).x - slideThrough(1, 400, 0.5 - 2e-4).x, b = slideThrough(1, 400, 0.5 + 2e-4).x - slideThrough(1, 400, 0.5 + 1e-4).x;
  assert.ok(Math.abs(a - b) < 0.01 * Math.abs(a), 'as fast on both sides of the middle');
  assert.equal(slideThrough(1, 400, -1).x, 0); assert.equal(slideThrough(1, 400, 2).x, 0);
});

test('a push with its own ease and its own way is blurred by that way', () => {
  const F = fake(), seen = [];
  // (the way jumps by a width at the middle: that jump is no speed, the caller leaves it out)
  const way = (p) => (p < 0.5 ? 400 * 4 * p * p : 400 + 400 * (1 - (2 - 2 * p) * (2 - 2 * p)));
  const r = runSlide({ width: 400, ms: SLIDE.through, ease: (u) => Math.max(0, Math.min(1, u)), way, place: (p, s) => seen.push([p, s]), raf: F.raf, caf: F.caf, clock: F.clock });
  for (let k = 0; k < 60 && r.running(); k++) F.step(1000 / 60);
  const mid = seen.filter((x) => x[0] > 0.4 && x[0] < 0.6), ends = seen.filter((x) => x[0] < 0.06 || x[0] > 0.97);
  assert.ok(Math.min(...mid.map((x) => x[1])) > 4, 'fast in the middle');
  assert.ok(Math.max(...ends.map((x) => x[1])) < 2, 'slow at both ends');
  for (let k = 1; k < seen.length; k++) assert.ok(Math.abs(seen[k][0] - seen[k - 1][0]) < 0.06 || k === seen.length - 1, 'the time goes evenly');
});

test('with a stall set, a frame that came late counts for no more than that: nothing of the way is jumped over', () => {
  const run = (stall) => { const F = fake(), seen = []; let over = 0; const r = runSlide({ width: 400, ms: 400, stall, ease: (u) => Math.max(0, Math.min(1, u)), place: (p) => seen.push(p), done: () => over++, raf: F.raf, caf: F.caf, clock: F.clock }); F.step(0); F.step(16); F.step(16); F.step(300); F.step(16); return { seen, over: () => over, r, F }; };
  const a = run(0), b = run(50);
  // (no stall: the late frame lands at 332 of 400 ms; with one of 50 ms: at 82)
  assert.ok(Math.abs(a.seen[a.seen.length - 2] - 332 / 400) < 1e-9 && Math.abs(a.seen[a.seen.length - 1] - 348 / 400) < 1e-9);
  assert.ok(Math.abs(b.seen[b.seen.length - 2] - 82 / 400) < 1e-9 && Math.abs(b.seen[b.seen.length - 1] - 98 / 400) < 1e-9);
  assert.equal(b.over(), 0);
  for (let i = 0; i < 40 && b.r.running(); i++) b.F.step(16);
  assert.ok(!b.r.running() && b.over() === 1 && b.seen[b.seen.length - 1] === 1);
  assert.equal(SLIDE.stall, 50);
});

// His note of Mon 7 Dec 2026, 14:29: "an animation where I swipe ... down to return to the top card". The step up to
// the kinds is a push down a room: the bag's board goes down and out, the kinds come in from above.
test('a push up or down: the two stand a room apart, and further where one of them is taller than the room or was scrolled', () => {
  assert.equal(slideSpan(500), 500);
  assert.equal(slideSpan(500, 120, 400), 500, 'two boards that fit: a room, as two pages one over the other');
  assert.equal(slideSpan(500, 12, 500), 500);
  assert.equal(slideSpan(500, -288, 400), 788, 'the one that leaves was scrolled 288 px past the room\'s top: that much further');
  assert.equal(slideSpan(500, 12, 640), 640, 'the one that comes is taller than the room: its whole height');
  assert.equal(slideSpan(500, -288, 900), 900);
  assert.equal(slideSpan(500, -500, 700), 1000);
});

test('with that span the board that leaves is out of the room at the end, and the one that comes is not in it at the start', () => {
  for (const [room, outTop, outH, inTop, inH] of [[500, 150, 200, 100, 300], [500, -288, 900, 12, 320], [460, 12, 300, 12, 700], [460, -120, 800, 12, 700], [844, 40, 760, 30, 780]]) {
    const span = slideSpan(room, outTop, inTop + inH);
    // (down a room is the push "from above": dir -1, the one that comes stands a span over the one that leaves)
    const a = slidePlan(0, -1, span, 0), b = slidePlan(0, -1, span, 1);
    assert.equal(a.out, 0); assert.equal(b.in, 0);
    assert.ok(outTop + b.out >= room, `the board that leaves ends at or under the room's foot (${outTop + b.out} of ${room})`);
    assert.ok(inTop + inH + a.in <= 0, `the board that comes begins over the room's top (${inTop + inH + a.in})`);
    for (const pp of [0.2, 0.5, 0.9]) { const m = slidePlan(0, -1, span, pp); assert.ok(Math.abs(m.out - m.in - span) < 1e-9, 'a span apart all the way'); assert.ok(m.out > 0 && m.in < 0); }
  }
  // (from under a finger: the board that leaves begins where the finger has it, and never comes back up)
  const span = slideSpan(500, 60, 400), y0 = 140;
  let was = y0;
  for (let k = 0; k <= 10; k++) { const m = slidePlan(y0, -1, span, k / 10); assert.ok(m.out >= was - 1e-9); was = m.out; }
  assert.equal(slidePlan(y0, -1, span, 0).out, y0); assert.equal(slidePlan(y0, -1, span, 1).out, span);
});
