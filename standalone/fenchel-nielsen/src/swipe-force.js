// swipe-force.js: how hard the pencil pushes the fluid, by the speed of the hand.
//
// His note of Mon 7 Dec 2026, 14:15, in the Jets print of ∗× with the pencil on: "When I do fast swipes ... it
// should ... incorporate the speed of my swipe, not just the amount. Right now, swiping slowly and swiping quickly
// gets the same reaction, so I need something if I do a fast swipe, it actually respects the force with which I
// swipe things."
//
// Why the two got the same reaction. A stroke is laid as splats a fixed part of the brush's radius apart, and each
// splat pushes the fluid by its own step along the stroke. A point of the path is pushed by the few splats within
// reach of it, whose steps add up to about the brush's radius whatever the hand did: a stroke a second long and a
// flick pushed alike. Here the push is in proportion to the hand's speed. The speed is counted in widths of the
// picture a second, so that a phone and a wide screen feel alike, and the push is held between two bounds.

export const SWIPE = {
  ref: 1,       // the speed, in widths of the picture a second, at which a stroke pushes as it did before speed counted
  least: 0.4,   // the least a stroke pushes, of that
  most: 4,      // and the most
  tau: 30,      // ms: the speed is an average that forgets with this time, so one late or early event does not swing it
};

const known = (v) => v !== null && v !== undefined && Number.isFinite(v) && v >= 0;

/**
 * The hand's speed (pixels a second) after one more move, `dist` pixels made `dt` ms after the move before: an
 * average that forgets with SWIPE.tau. `was` null: no speed is known yet, and this move's own is taken. A move that
 * took no time tells nothing: the speed stays.
 */
export function speedAfter(was, dist, dt, T = SWIPE) {
  if (!(dt > 0) || !Number.isFinite(dist)) return known(was) ? was : null;
  const now = (1000 * Math.abs(dist)) / dt;
  if (!known(was)) return now;
  return was + (1 - Math.exp(-dt / T.tau)) * (now - was);
}

/**
 * How many times the push a stroke gave before speed counted: in proportion to the hand's speed, `speed` pixels a
 * second on a picture `size` pixels across, between SWIPE.least and SWIPE.most. With no speed known: 1.
 */
export function swipeGain(speed, size, T = SWIPE) {
  if (!known(speed) || !(size > 0)) return 1;
  return Math.max(T.least, Math.min(T.most, speed / size / T.ref));
}
