// hyper-move-scale.test.js — the scale the disc's renderer draws a moving frame at (src/sym/gl/gl-move-scale.js, made
// truthful Sat 28 Nov 2026): never below the old rule's scale on the card's timer alone; lower, to 1/2 at most, only
// for frames that actually come late (two of the last ten intervals over 1.5 display intervals); up to full resolution
// when the timer shows clear headroom; inside a gesture only down. Driven with made-up cards and screens: the Intel
// MacBook's UHD 630 (its timer reads two to three times the work of a paced frame), the Apple M4, a card that cannot
// keep up, a screen held at 30 frames a second, a 120 Hz screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMoveScale, MOVE_STEPS, LATE_MIN } from '../src/sym/gl/gl-move-scale.js';

const V60 = 1000 / 60;

/** A screen at rest for n frames (the renderer's ticks after a gesture): the display's interval. */
const idle = (m, n = 12, dt = V60) => { for (let i = 0; i < n; i++) m.gap(dt); };

/**
 * One gesture of `frames` moving frames on a canvas whose old-rule scale is `legacy`. timer(i, scale): the card's
 * reading for frame i drawn at scale (ms), or null; gap(i): the interval before frame i (ms). Ends at rest. Returns the
 * scale of every frame.
 */
function gesture(m, { frames = 60, legacy = 0.75, timer = () => null, gap = () => V60, px = (s) => s * s } = {}) {
  const out = [];
  for (let i = 0; i < frames; i++) {
    if (i > 0) m.gap(gap(i));
    const s = m.frame(legacy);
    out.push(s);
    const t = timer(i, s);
    if (t !== null) m.time(t, px(s), true, s);
  }
  m.rest();
  return out;
}

/** A frame at rest, drawn in full and timed. */
const restFrame = (m, ms) => { m.rest(); m.time(ms, 1, false, 1); };

test('Intel UHD 630: a timer that reads 2-3x the work never takes a moving frame below the old rule (3/4)', () => {
  const m = createMoveScale(true);
  idle(m);
  for (let g = 0; g < 5; g++) {
    for (let i = 0; i < 6; i++) restFrame(m, 9.5);      // full frames at rest read 9-10 ms, paced
    // moving at 3/4 the timer reads 6-7 ms (over the 5 ms budget), the frames themselves come on time
    const s = gesture(m, { timer: (i) => 6 + (i % 3) * 0.5 });
    assert.ok(s.every((x) => x === 0.75), `gesture ${g}: ${[...new Set(s)]}`);
  }
  const info = m.info();
  assert.equal(info.drops.late, 0);
  assert.equal(info.drops.timer, 0);
  assert.deepEqual(Object.keys(info.hist), ['0.75']);
});

test('Apple M4: clear headroom on the timer, so moving frames are drawn in full and stay so', () => {
  const m = createMoveScale(true);
  idle(m);
  for (let i = 0; i < 6; i++) restFrame(m, 1.3);
  for (let g = 0; g < 3; g++) {
    const s = gesture(m, { timer: () => 1.1 });
    assert.ok(s.every((x) => x === 1), `gesture ${g}`);
  }
});

test('late frames: two of the last ten take the scale a step down, to 1/2 at most', () => {
  const m = createMoveScale(true);
  idle(m);
  for (let i = 0; i < 6; i++) restFrame(m, 9.5);
  // a card that cannot keep up: every third interval is a dropped frame (33 ms)
  const s = gesture(m, { frames: 80, gap: (i) => (i % 3 === 0 ? 2 * V60 : V60), timer: () => 6 });
  assert.equal(s[0], 0.75);
  assert.ok(s.includes(0.625), 'steps through 5/8');
  assert.equal(s[s.length - 1], LATE_MIN);
  assert.ok(Math.min(...s) >= LATE_MIN, 'never below 1/2');
  for (let i = 1; i < s.length; i++) assert.ok(s[i] <= s[i - 1], 'only down inside a gesture');
  assert.equal(m.info().drops.late, 2);
  assert.equal(m.info().drops.timer, 0);
});

test('one late frame, or two more than ten frames apart, change nothing', () => {
  const m = createMoveScale(true);
  idle(m);
  for (let i = 0; i < 6; i++) restFrame(m, 9.5);
  let s = gesture(m, { frames: 40, gap: (i) => (i === 7 ? 3 * V60 : V60) });
  assert.ok(s.every((x) => x === 0.75));
  s = gesture(m, { frames: 60, gap: (i) => (i === 5 || i === 17 || i === 29 || i === 41 ? 2 * V60 : V60) });
  assert.ok(s.every((x) => x === 0.75), [...new Set(s)].join());
  assert.equal(m.info().drops.late, 0);
  assert.equal(m.info().late, 5);
});

test('the first interval of a gesture (its first frame setting up) is not counted', () => {
  const m = createMoveScale(true);
  idle(m);
  const s = gesture(m, { frames: 30, gap: (i) => (i === 1 || i === 4 ? 3 * V60 : V60) });
  assert.ok(s.every((x) => x === 0.75), [...new Set(s)].join());
});

test('after a step down, frames drawn at the old scale (three intervals) are not held against the new one', () => {
  const m = createMoveScale(true);
  idle(m);
  // late at 2, 3 (a step down at frame 3), then late at 4, 5, 6 (still queued at the old scale): one step only
  const s = gesture(m, { frames: 30, gap: (i) => ([2, 3, 4, 5, 6].includes(i) ? 2 * V60 : V60) });
  assert.equal(m.info().drops.late, 1);
  assert.equal(s[s.length - 1], 0.625);
});

test('inside a gesture the scale never goes up; the next gesture starts afresh', () => {
  const m = createMoveScale(true);
  idle(m);
  for (let i = 0; i < 6; i++) restFrame(m, 9.5);
  const a = gesture(m, { frames: 40, gap: (i) => (i === 3 || i === 5 ? 2 * V60 : V60), timer: () => 0.5 });
  assert.equal(a[0], 0.75);
  assert.equal(a[a.length - 1], 0.625, 'down for late frames, and not back up for cheap timer readings');
  idle(m);
  const b = gesture(m, { frames: 20, timer: () => 0.5 });
  assert.equal(b[0], 1, 'the next gesture: chosen afresh, here in full on the timer\'s headroom (lateness is not carried over)');
  const c = createMoveScale(true);
  idle(c);
  for (let i = 0; i < 6; i++) restFrame(c, 9.5);
  gesture(c, { frames: 40, gap: (i) => (i === 3 || i === 5 ? 2 * V60 : V60), timer: () => 6 });
  idle(c);
  assert.equal(gesture(c, { frames: 20, timer: () => 6 })[0], 0.75, 'with the inflated readings of the UHD 630: back at the old rule');
});

test('a screen held at 30 frames a second is not late', () => {
  const m = createMoveScale(true);
  idle(m, 12, 2 * V60);
  const s = gesture(m, { frames: 50, gap: () => 2 * V60, timer: () => 6 });
  assert.ok(s.every((x) => x === 0.75));
  assert.equal(m.info().late, 0);
  assert.ok(Math.abs(m.info().vsync - 2 * V60) < 0.1);
  assert.equal(m.info().budget, 5, 'a slow screen does not raise the budget');
});

test('a 120 Hz screen: the budget is 30% of 8.3 ms, and lateness is counted against 8.3 ms', () => {
  const m = createMoveScale(true);
  idle(m, 12, 1000 / 120);
  for (let i = 0; i < 6; i++) restFrame(m, 1.3);
  let s = gesture(m, { frames: 30, gap: () => 1000 / 120, timer: () => 1.1 });
  assert.ok(s.every((x) => x === 1));
  assert.equal(m.info().budget, 2.5);
  // frames every 16.7 ms on a 120 Hz screen are late
  s = gesture(m, { frames: 30, gap: (i) => (i % 2 ? V60 : 1000 / 120), timer: () => 1.1 });
  assert.ok(s[s.length - 1] < 1);
});

test('the timer alone takes a scale chosen too high down to the old rule, and no lower', () => {
  const m = createMoveScale(true);
  idle(m);
  for (let i = 0; i < 6; i++) restFrame(m, 3);      // foreseen: 3 ms in full, within 80% of 5 ms
  const s = gesture(m, { frames: 40, timer: () => 7.5 });
  assert.equal(s[0], 1);
  assert.equal(s[s.length - 1], 0.75);
  assert.ok(m.info().drops.timer >= 1);
});

test('a 1x screen with a small canvas (old rule: full resolution) stays in full unless frames come late', () => {
  const m = createMoveScale(true);
  idle(m);
  for (let i = 0; i < 6; i++) restFrame(m, 12);
  let s = gesture(m, { legacy: 1, timer: () => 9 });
  assert.ok(s.every((x) => x === 1));
  s = gesture(m, { legacy: 1, frames: 60, gap: (i) => (i % 3 === 0 ? 2 * V60 : V60) });
  assert.equal(s[s.length - 1], LATE_MIN);
});

test('a very large canvas whose old rule is below 1/2 keeps it: lateness takes it no lower', () => {
  const m = createMoveScale(true);
  idle(m);
  const s = gesture(m, { legacy: 0.45, frames: 40, gap: (i) => (i % 2 ? 2 * V60 : V60), timer: () => 9 });
  assert.ok(s.every((x) => x === 0.45));
});

test('before any frame is timed a gesture starts at the old rule, off the steps too', () => {
  const m = createMoveScale(true);
  assert.equal(m.preview(0.62), 0.62);
  const s = gesture(m, { legacy: 0.62, frames: 10 });
  assert.equal(s[0], 0.62);
  assert.ok(!MOVE_STEPS.includes(0.62));
});

test('preview() changes nothing; reset() (another pattern) forgets the card times but not the screen', () => {
  const m = createMoveScale(true);
  idle(m, 12, 2 * V60);
  for (let i = 0; i < 6; i++) restFrame(m, 1);
  const before = JSON.stringify(m.info());
  assert.equal(m.preview(0.75), 1);
  assert.equal(JSON.stringify(m.info()), before);
  m.reset();
  assert.equal(m.info().full, null);
  assert.equal(m.preview(0.75), 0.75);
  assert.ok(Math.abs(m.info().vsync - 2 * V60) < 0.1);
});
