// The guard on late frames of the 3D figure's shutter (src/blur3.js): frames first, moments second.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGuard, MOST } from '../src/blur3.js';

test('the guard: nothing is taken away while frames come on time, or late only now and then', () => {
  const G = createGuard();
  assert.equal(G.most, MOST); assert.equal(G.fine, true);
  for (let i = 0; i < 600; i++) G.heed({ K: MOST, small: true }, false);
  // (one late frame in fifteen, for a long while: the machine was busy, the card is not too slow)
  for (let i = 0; i < 1500; i++) { G.heed({ K: MOST, small: true }, i % 15 === 0); G.heed({ K: 1, small: false }, i % 15 === 7); }
  assert.equal(G.most, MOST); assert.equal(G.fine, true);
});

test('the guard: a card that cannot keep up loses a moment at a time, down to one, and never the frame', () => {
  const G = createGuard();
  // (every frame of MOST moments late: one fewer after five frames, and so on for as long as they stay late)
  const seen = [];
  let frames = 0;
  for (let i = 0; i < 200 && G.most > 1; i++) { if (seen[seen.length - 1] !== G.most) seen.push(G.most); G.heed({ K: G.most, small: true }, true); frames++; }
  assert.deepEqual(seen, [MOST, MOST - 1, MOST - 2, MOST - 3, MOST - 4].filter((k) => k > 1));
  assert.equal(frames, 5 * (MOST - 1), 'five late frames for each moment given up');
  for (let i = 0; i < 50; i++) G.heed({ K: 1, small: true }, true);
  assert.equal(G.most, 1);
  assert.equal(G.fine, true, 'a fast turn that is late says nothing of a slow one');
});

test('the guard: a steady one late frame in ten is too many (five of sixty)', () => {
  const G = createGuard();
  for (let i = 0; i < 60 && G.most === MOST; i++) G.heed({ K: MOST, small: true }, i % 10 === 0);
  assert.equal(G.most, MOST - 1);
});

test('the guard: it stops where the frames are on time again', () => {
  const G = createGuard();
  // (a card that makes four moments in a frame and no more)
  for (let i = 0; i < 200; i++) G.heed({ K: G.most, small: true }, G.most > 4);
  assert.equal(G.most, 4);
  // (late frames of three moments while six are allowed: at most two from then on)
  const H = createGuard();
  for (let i = 0; i < 5; i++) H.heed({ K: 3, small: true }, true);
  assert.equal(H.most, 2);
});

test('the guard: what was taken away is tried again, and ever more rarely on a card that cannot keep up', () => {
  // (a card that makes four moments in a frame and no more, turned fast for half an hour: 108000 frames)
  const G = createGuard();
  let late = 0, was = G.most;
  const tries = [];
  for (let i = 0; i < 108000; i++) {
    const K = G.most, isLate = K > 4;
    if (isLate) late++;
    G.heed({ K, small: true }, isLate);
    assert.ok(G.most >= 4 && G.most <= MOST);
    if (G.most > was) tries.push(i);                                       // (a fifth moment is tried)
    was = G.most;
  }
  // (the first ten late frames take it from six to four. The first try comes 600 frames on, and each one after it
  // twice as far off as the one before, 19200 at the most; a try costs five late frames)
  assert.equal(tries[0], 609);
  assert.deepEqual(tries.slice(1).map((t, i) => t - tries[i] - 5), [1200, 2400, 4800, 9600, 19200, 19200, 19200, 19200]);
  assert.equal(late, 10 + 5 * tries.length);
  assert.ok(late / 108000 < 0.001, 'one frame in a thousand at the most');
});

test('the guard: a card that was only busy for a while gets all of it back', () => {
  const G = createGuard();
  for (let i = 0; i < 5; i++) G.heed({ K: MOST, small: true }, true);
  assert.equal(G.most, MOST - 1);
  // (slow turns in between say nothing of what a fast one costs)
  for (let i = 0; i < 5000; i++) G.heed({ K: 2, small: true }, false);
  assert.equal(G.most, MOST - 1);
  for (let i = 0; i < 299; i++) G.heed({ K: MOST - 1, small: true }, false);
  assert.equal(G.most, MOST - 1);
  G.heed({ K: MOST - 1, small: true }, false);
  assert.equal(G.most, MOST, 'after 300 frames on time with all the moments allowed');
  for (let i = 0; i < 5000; i++) G.heed({ K: MOST, small: true }, i % 40 === 0);
  assert.equal(G.most, MOST);
});

test('the guard: a slow turn that is late is drawn small from then on, and fine again after a calm while; reset gives all of it back', () => {
  const G = createGuard();
  for (let i = 0; i < 4; i++) G.heed({ K: 1, small: false }, true);
  assert.equal(G.fine, true);
  G.heed({ K: 1, small: false }, true);
  assert.equal(G.fine, false); assert.equal(G.most, MOST);
  // (slow turns are drawn small now; 300 of them on time, and the fine drawing is tried again)
  for (let i = 0; i < 299; i++) G.heed({ K: 1, small: true }, false);
  assert.equal(G.fine, false);
  G.heed({ K: 1, small: true }, false);
  assert.equal(G.fine, true);
  // (late again: small again, and twice as long until the next try)
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: false }, true);
  assert.equal(G.fine, false);
  for (let i = 0; i < 599; i++) G.heed({ K: 1, small: true }, false);
  assert.equal(G.fine, false);
  G.heed({ K: 1, small: true }, false);
  assert.equal(G.fine, true);
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: false }, true);
  assert.equal(G.fine, false);
  G.reset();
  assert.equal(G.fine, true);
  G.reset(3);
  assert.equal(G.most, 3); assert.equal(G.cap, 3);
  for (let i = 0; i < 5; i++) G.heed({ K: 3, small: true }, true);
  assert.equal(G.most, 2);
  G.reset();
  assert.equal(G.most, 3, 'what the page set stays set');
  G.reset(99); assert.equal(G.most, MOST);
  G.reset(0); assert.equal(G.most, 1);
});
