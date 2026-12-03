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
  // (a card on which every moment costs: six of them take three frames of the grid, one takes a frame and a third.
  // Every frame late: one moment fewer after five frames, and so on for as long as they stay late)
  const apart = (K) => 1 + K / 3;
  const seen = [];
  let frames = 0;
  for (let i = 0; i < 200 && G.most > 1; i++) { if (seen[seen.length - 1] !== G.most) seen.push(G.most); G.heed({ K: G.most, small: true }, true, apart(G.most)); frames++; }
  assert.deepEqual(seen, [MOST, MOST - 1, MOST - 2, MOST - 3, MOST - 4].filter((k) => k > 1));
  assert.equal(frames, 5 * (MOST - 1), 'five late frames for each moment given up');
  // (with one moment the frames are late still, but less than half as far apart as with six: the moments were what
  // made them late, and it stays at one)
  for (let i = 0; i < 500; i++) G.heed({ K: 1, small: true }, true, apart(1));
  assert.equal(G.most, 1);
  assert.equal(G.away, 0);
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
  // (the first ten late frames take it from six to four. The first try comes 300 frames on. It fails, as every one
  // after it does, and each failure puts the next try twice as far off, 19200 frames at the most; a try costs five
  // late frames)
  assert.equal(tries[0], 309);
  assert.deepEqual(tries.slice(1).map((t, i) => t - tries[i] - 5), [600, 1200, 2400, 4800, 9600, 19200, 19200, 19200, 19200]);
  assert.equal(late, 10 + 5 * tries.length);
  assert.ok(late / 108000 < 0.001, 'one frame in a thousand at the most');
});

test('the guard: a card that was only busy for a while gets all of it back, a step every 300 frames', () => {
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
  // (a longer busy spell, fifteen frames in a row: three moments gone. No try has failed, so each comes back after
  // 300 frames on time, not after 300, 600 and 1200)
  const H = createGuard();
  for (let i = 0; i < 15; i++) H.heed({ K: H.most, small: true }, true, 2 + H.most / 6);
  assert.equal(H.most, MOST - 3);
  let n = 0;
  while (H.most < MOST && n < 5000) { H.heed({ K: H.most, small: true }, false); n++; }
  assert.equal(n, 900);
});

test('the guard: frames that come late whatever is drawn are not blamed on the moments', () => {
  // (a page held to half its rate: every frame comes a frame late, with six moments or with one)
  const G = createGuard();
  let frames = 0;
  while (G.most > 1) { G.heed({ K: G.most, small: true }, true, 2); frames++; }
  assert.equal(frames, 5 * (MOST - 1));
  for (let i = 0; i < 4; i++) G.heed({ K: 1, small: true }, true, 2);
  assert.equal(G.most, 1);
  G.heed({ K: 1, small: true }, true, 2);
  assert.equal(G.most, MOST, 'one moment came no nearer to its time than six had: all of them are back');
  assert.equal(G.away, 300, 'and the guard looks away');
  // (late frames change nothing while it looks away)
  for (let i = 0; i < 299; i++) G.heed({ K: MOST, small: true }, true, 2);
  assert.equal(G.most, MOST); assert.equal(G.away, 1);
  G.heed({ K: MOST, small: true }, true, 2);
  assert.equal(G.away, 0);
  // (it looks again, finds the same in thirty frames, and looks away for twice as long)
  for (let i = 0; i < 5 * MOST; i++) G.heed({ K: G.most, small: true }, true, 2);
  assert.equal(G.most, MOST); assert.equal(G.away, 600);
  // (the page is tapped and the frames come on time: after sixty of them the guard looks again, and a card that is
  // too slow for six moments is found as before)
  for (let i = 0; i < 59; i++) G.heed({ K: MOST, small: true }, false, 1);
  assert.equal(G.away, 600 - 59);
  G.heed({ K: MOST, small: true }, false, 1);
  assert.equal(G.away, 0);
  for (let i = 0; i < 200; i++) G.heed({ K: G.most, small: true }, G.most > 4, G.most > 4 ? 2 : 1);
  assert.equal(G.most, 4);
});

test('the guard: so with a slow turn: fine frames late whatever is drawn are given back fine', () => {
  const G = createGuard();
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: false }, true, 2);
  assert.equal(G.fine, false); assert.equal(G.most, MOST);
  // (drawn small now, and late all the same)
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: true }, true, 2);
  assert.equal(G.most, 1, 'one small moment late: no more than one from then on');
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: true }, true, 2);
  assert.equal(G.fine, true); assert.equal(G.most, MOST); assert.equal(G.away, 300);
  // (but a card on which the fine drawing is what costs: drawn small the frames come on time, and it stays small)
  const H = createGuard();
  for (let i = 0; i < 5; i++) H.heed({ K: 1, small: false }, true, 2);
  for (let i = 0; i < 200; i++) H.heed({ K: 1, small: true }, false, 1);
  assert.equal(H.fine, false); assert.equal(H.most, MOST); assert.equal(H.away, 0);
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
  // (late again: the try has failed. Small again, and twice as long until the next try)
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
