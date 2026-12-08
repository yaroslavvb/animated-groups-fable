// The pencil's push by the hand's speed (his note of Mon 7 Dec 2026, 14:15).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SWIPE, speedAfter, swipeGain } from '../src/swipe-force.js';
import { buildFluidDomain, strokeSplats } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { fromDisc } from '../src/hyp.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test('a stroke at the reference speed pushes as it did; half as fast half as hard, twice as fast twice', () => {
  const size = 400;
  assert.equal(swipeGain(SWIPE.ref * size, size), 1);
  assert.ok(near(swipeGain(0.5 * SWIPE.ref * size, size), 0.5));
  assert.ok(near(swipeGain(2 * SWIPE.ref * size, size), 2));
  // (the speed is counted in widths of the picture: the same sweep across a picture twice as wide is as hard)
  assert.ok(near(swipeGain(2 * SWIPE.ref * 800, 800), 2));
  assert.ok(near(swipeGain(600, 400), swipeGain(1200, 800)));
});

test('the push is held between its two bounds, and the bounds are far apart', () => {
  assert.equal(swipeGain(0, 400), SWIPE.least);
  assert.equal(swipeGain(1, 400), SWIPE.least);
  assert.equal(swipeGain(1e6, 400), SWIPE.most);
  assert.ok(SWIPE.least > 0 && SWIPE.least < 1 && SWIPE.most > 1);
  assert.ok(SWIPE.most / SWIPE.least >= 8, 'a flick pushes at least eight times as hard as a slow stroke');
  // (and it never falls as the hand goes faster)
  let was = 0;
  for (let v = 0; v <= 4000; v += 50) { const g = swipeGain(v, 400); assert.ok(g >= was); was = g; }
});

test('with no speed known, or no picture to measure it by, a stroke pushes as it did', () => {
  for (const v of [null, undefined, NaN, -1, Infinity]) assert.equal(swipeGain(v, 400), 1);
  for (const s of [0, -5, NaN, undefined]) assert.equal(swipeGain(900, s), 1);
});

test('the first move gives the speed; a move that took no time leaves it', () => {
  assert.equal(speedAfter(null, 10, 20), 500);
  assert.equal(speedAfter(undefined, 10, 20), 500);
  assert.equal(speedAfter(null, 10, 0), null);
  assert.equal(speedAfter(300, 10, 0), 300);
  assert.equal(speedAfter(300, 10, -4), 300);
  assert.equal(speedAfter(300, NaN, 16), 300);
  // (a move back is a move: its length counts)
  assert.equal(speedAfter(null, -10, 20), 500);
});

test('the speed is an average that forgets with tau: it nears a steady hand, and a pause forgets what was', () => {
  // a steady 600 px/s, a sample every 8 ms, from a hand that was at 100: after tau it has gone 63% of the way
  let v = 100, t = 0;
  while (t < SWIPE.tau) { v = speedAfter(v, 4.8, 8); t += 8; }
  const part = (v - 100) / 500;
  assert.ok(part > 0.55 && part < 0.72, `after about tau the average has gone ${part.toFixed(2)} of the way`);
  for (let i = 0; i < 40; i++) v = speedAfter(v, 4.8, 8);
  assert.ok(Math.abs(v - 600) < 1, 'and it settles on the hand\'s speed');
  // one event that comes late with a long step does not swing it: the step is long because the time was
  const late = speedAfter(600, 19.2, 32);
  assert.ok(Math.abs(late - 600) < 1e-9);
  // one event with a wild step moves the average by a part only
  const wild = speedAfter(600, 48, 8);
  assert.ok(wild > 600 && wild < 600 + 0.3 * (6000 - 600), `a wild sample moved it to ${wild.toFixed(0)}`);
  // after a pause of ten tau the old speed is forgotten
  const after = speedAfter(3000, 3, 10 * SWIPE.tau);
  assert.ok(Math.abs(after - 10) < 0.2, `after a pause it reads ${after.toFixed(2)}`);
});

test('the push reaches the fluid: a stroke\'s splats carry the gain, on a wallpaper, a hyperbolic surface and a sphere', () => {
  const speedOf = (pk) => {
    if (pk.kind === 'E') return Math.hypot(pk.v[0], pk.v[1]);
    const c = (pk.copies || pk.splats || [])[0];
    const v = c && (c.v || c.vel);
    return v ? Math.hypot(...v) : NaN;
  };
  for (const sig of ['632', '237', '532']) {
    const m = makeModel(parseSignature(sig));
    const dom = buildFluidDomain(m);
    const at = (x, y) => (m.kind === 'E' ? { z: [x, y], p: [x, y, 1] } : m.kind === 'H' ? { z: [x, y], p: fromDisc(x, y) } : { z: [x, y] });
    const a = at(0.02, 0.01), b = at(0.05, 0.03);
    const one = strokeSplats(m, dom, a, b, [1, 0.5, 0.1], { forceScale: 1 });
    const slow = strokeSplats(m, dom, a, b, [1, 0.5, 0.1], { forceScale: SWIPE.least });
    const fast = strokeSplats(m, dom, a, b, [1, 0.5, 0.1], { forceScale: SWIPE.most });
    assert.ok(one.length > 0 && slow.length === one.length && fast.length === one.length, `${sig}: as many splats at any speed`);
    const v1 = speedOf(one[0]), vs = speedOf(slow[0]), vf = speedOf(fast[0]);
    assert.ok(v1 > 0, `${sig}: a splat pushes (${v1})`);
    assert.ok(near(vs / v1, SWIPE.least, 1e-6) && near(vf / v1, SWIPE.most, 1e-6), `${sig}: the splats push ${(vs / v1).toFixed(3)} and ${(vf / v1).toFixed(3)} times as hard`);
    // (the ink is the same: where it is laid and how wide)
    assert.deepEqual(slow.map((p) => p.radius), fast.map((p) => p.radius));
  }
});
