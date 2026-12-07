// A sheet pulled down by a finger (his notes of Sun 6 Dec 2026, 15:59 and 16:10).
import test from 'node:test';
import assert from 'node:assert/strict';
import { PULL, pullFar, pullMove, pullEnd, pullPace } from '../src/sheet-pull.js';

const s = { x: 200, y: 300, t: 0 };

test('a finger that has not left its place is no pull yet, and a tap stays a tap', () => {
  assert.deepEqual(pullMove(s, { x: 203, y: 306, t: 30 }, null, true), { state: null, dy: 0 });
  assert.equal(pullEnd(s, { x: 203, y: 306, t: 60 }, null, 600), 'none');
});

test('a pull begins downward, steeper than it is wide, where the sheet is free; the sheet then follows the finger', () => {
  const a = pullMove(s, { x: 204, y: 330, t: 40 }, null, true);
  assert.equal(a.state, 'pull');
  assert.equal(a.dy, 30 - PULL.slop);
  // (once it is a pull it stays one, across or back up: the sheet goes no higher than its place)
  assert.deepEqual(pullMove(s, { x: 260, y: 360, t: 80 }, 'pull', true), { state: 'pull', dy: 60 - PULL.slop });
  assert.deepEqual(pullMove(s, { x: 260, y: 280, t: 120 }, 'pull', true), { state: 'pull', dy: 0 });
});

test('a sweep across, a move upward, and a board that is not at its top are no pull, and stay none for that touch', () => {
  assert.equal(pullMove(s, { x: 240, y: 320, t: 40 }, null, true).state, 'no', 'more across than down');
  assert.equal(pullMove(s, { x: 201, y: 270, t: 40 }, null, true).state, 'no', 'upward');
  assert.equal(pullMove(s, { x: 201, y: 340, t: 40 }, null, false).state, 'no', 'the board has been scrolled: the finger scrolls it back');
  assert.deepEqual(pullMove(s, { x: 201, y: 400, t: 80 }, 'no', true), { state: 'no', dy: 0 });
  assert.equal(pullEnd(s, { x: 201, y: 400, t: 90 }, 'no', 600), 'none');
});

test('let go far enough down, the sheet goes; short of it, it comes back', () => {
  assert.equal(pullFar(600), 132);
  assert.equal(pullFar(200), PULL.farMin, 'a low sheet asks for no less than 64 px');
  assert.equal(pullFar(2000), PULL.farMax, 'a tall one for no more than 180');
  assert.equal(pullFar(0), PULL.farMin);
  assert.equal(pullEnd(s, { x: 200, y: 300 + PULL.slop + 132, t: 400 }, 'pull', 600), 'go');
  assert.equal(pullEnd(s, { x: 200, y: 300 + PULL.slop + 131, t: 400 }, 'pull', 600), 'back');
  assert.equal(pullEnd(s, { x: 200, y: 290, t: 400 }, 'pull', 600), 'back', 'pushed back up');
});

test('a flick downward sends it off after a short way, and a slow short pull does not', () => {
  assert.equal(pullEnd(s, { x: 200, y: 300 + PULL.slop + 30, t: 90 }, 'pull', 600, 0.8), 'go');
  assert.equal(pullEnd(s, { x: 200, y: 300 + PULL.slop + 30, t: 400 }, 'pull', 600, 0.1), 'back');
  assert.equal(pullEnd(s, { x: 200, y: 300 + PULL.slop + 10, t: 40 }, 'pull', 600, 2), 'back', 'a flick of 10 px is a twitch');
  assert.equal(pullEnd(s, { x: 200, y: 300 + PULL.slop + 30, t: 90 }, 'pull', 600, -0.9), 'back', 'flicked back up');
});

test('the pace is taken from the finger\'s last tenth of a second', () => {
  assert.equal(pullPace([]), 0);
  assert.equal(pullPace([{ y: 0, t: 0 }]), 0);
  assert.equal(pullPace([{ y: 0, t: 0 }, { y: 50, t: 100 }]), 0.5);
  // (a slow start does not hide a fast end, nor a fast start a finger that came to rest)
  assert.equal(pullPace([{ y: 0, t: 0 }, { y: 5, t: 300 }, { y: 45, t: 350 }, { y: 85, t: 400 }]), 0.8);
  assert.equal(pullPace([{ y: 0, t: 0 }, { y: 200, t: 100 }, { y: 200, t: 250 }, { y: 200, t: 330 }]), 0);
  assert.equal(pullPace([{ y: 10, t: 5 }, { y: 10, t: 5 }]), 0, 'no time between them');
});

test('a finger that ends by going up has no pace downward, and a short pull let go that way comes back', () => {
  const pts = [{ y: 100, t: 0 }, { y: 180, t: 100 }, { y: 170, t: 160 }, { y: 150, t: 200 }, { y: 140, t: 220 }];
  const v = pullPace(pts);
  assert.ok(v < 0, `the pace is ${v}`);
  assert.equal(pullEnd({ x: 0, y: 100, t: 0 }, { x: 0, y: 140, t: 220 }, 'pull', 600, v), 'back');
});

test('where the last step alone took longer than a tenth of a second, the pace is that step\'s', () => {
  assert.equal(pullPace([{ y: 0, t: 0 }, { y: 30, t: 50 }, { y: 150, t: 250 }]), 120 / 200);
  assert.equal(pullPace([{ y: 0, t: 0 }, { y: 150, t: 400 }]), 150 / 400);
});
