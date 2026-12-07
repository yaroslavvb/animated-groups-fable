import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SLIDE, slideEase, slidePlan, slideBlur, slideFollow, slideGoes, runSlide } from '../src/slide.js';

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
