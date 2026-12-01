import test from 'node:test';
import assert from 'node:assert/strict';
import { fromDisc, slide, dragStep, triArea, turnAbout, tangentToward, mul, inv, apply, dist, mdot, matDiff, I3 } from '../src/hyp.js';
import { makeModel, parseSignature, shift, settle } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { rng } from './support.js';

// His note, Tue 1 Dec 2026: "There is some rotation drift in the visualizer where, if I draw circles and drag it in
// circles, the image is rotated. Is it possible to change it so that it doesn't get rotated?"
// Every step of a drag was a slide along its own line, and slides round a loop add up to a turn by the area the loop
// goes round. Now a drag is, all the way, one slide from where the finger went down.

const pt = (R, r = 0.85) => { const t = 2 * Math.PI * R(), q = r * Math.sqrt(R()); return fromDisc(q * Math.cos(t), q * Math.sin(t)); };

test('the area of a triangle is what its angles leave of a half turn, with a sign for the way it is walked', () => {
  const R = rng(3);
  for (let k = 0; k < 200; k++) {
    const a = pt(R), b = pt(R), c = pt(R);
    const ang = (p, q, s) => Math.acos(Math.max(-1, Math.min(1, mdot(tangentToward(p, q), tangentToward(p, s)))));
    const want = Math.PI - ang(a, b, c) - ang(b, c, a) - ang(c, a, b), got = triArea(a, b, c);
    assert.ok(Math.abs(Math.abs(got) - want) < 1e-9, `area ${want.toFixed(6)}, told as ${got.toFixed(6)}`);
    assert.ok(Math.abs(triArea(a, c, b) + got) < 1e-12, 'walked the other way: the same with the other sign');
    // counter-clockwise is positive: the turn from a's way to b round to a's way to c is to the left
    const u = tangentToward(a, b), v = tangentToward(a, c), left = a[0] * (u[1] * v[2] - u[2] * v[1]) - a[1] * (u[0] * v[2] - u[2] * v[0]) + a[2] * (u[0] * v[1] - u[1] * v[0]);
    assert.ok(Math.sign(left) === Math.sign(got) || Math.abs(got) < 1e-9, 'its sign');
  }
});

test('one step of a drag is the change from one slide out of the anchor to the next', () => {
  const R = rng(5);
  for (let k = 0; k < 300; k++) {
    const o = pt(R), a = pt(R), b = pt(R), want = mul(slide(o, b), inv(slide(o, a))), got = dragStep(o, a, b);
    assert.ok(matDiff(got, want) < 1e-9 * (1 + Math.abs(want[8])), `differs by ${matDiff(got, want).toExponential(2)}`);
    assert.ok(dist(apply(got, a), b) < 1e-9, 'what is under the finger stays under it');
  }
  // (without an anchor: the plain slide)
  const a = fromDisc(0.2, 0.1), b = fromDisc(-0.3, 0.4);
  assert.ok(matDiff(dragStep(null, a, b), slide(a, b)) < 1e-15);
});

test('a finger that goes round a circle and comes back leaves the picture as it was; slides alone left it turned by the circle\'s area', () => {
  // the disc is 470 px in radius on his screen; circles of 50, 100 and 200 px in radius, at the middle and off it
  for (const [rpx, cx, cy] of [[50, 0, 0], [100, 0, 0], [200, 0, 0], [100, 0.3, -0.2], [60, -0.5, 0.4]]) {
    const r = rpx / 470, N = 360, at = (i) => fromDisc(cx + r * Math.cos((2 * Math.PI * i) / N) - r, cy + r * Math.sin((2 * Math.PI * i) / N));
    let held = I3.slice(), loose = I3.slice();
    for (let i = 1; i <= N; i++) { held = mul(dragStep(at(0), at(i - 1), at(i)), held); loose = mul(slide(at(i - 1), at(i)), loose); }
    assert.ok(matDiff(held, I3) < 1e-8, `a circle of ${rpx} px: the picture is back (off by ${matDiff(held, I3).toExponential(2)})`);
    // what the old way did: a turn about the finger's place, by the area the finger went round
    const turned = mul(inv(turnAbout(at(0), 0)), loose), angle = Math.atan2(apply(loose, [1e-6, 0, Math.sqrt(1 + 1e-12)])[1] - apply(loose, [0, 0, 1])[1], apply(loose, [1e-6, 0, Math.sqrt(1 + 1e-12)])[0] - apply(loose, [0, 0, 1])[0]);
    void turned;
    assert.ok(dist(apply(loose, at(0)), at(0)) < 1e-9 && Math.abs(angle) > 0.1 * r * r, `a circle of ${rpx} px: slides alone turn the picture (${((angle * 180) / Math.PI).toFixed(1)} degrees)`);
  }
});

test('on a surface: a drag in a loop, with the page standing anew on the way, brings the pattern back', () => {
  const m = makeModel(parseSignature('oo33')), before = scene(m, 3.2);
  const N = 200, r = 0.32, at = (i) => fromDisc(0.1 + r * Math.cos((2 * Math.PI * i) / N) - r, r * Math.sin((2 * Math.PI * i) / N));
  // (the picture's own motion since the start, kept beside the model: the model itself may stand on other pants)
  let moved = I3.slice();
  for (let i = 1; i <= N; i++) { const S = dragStep(at(0), at(i - 1), at(i)); shift(m, S); moved = mul(S, moved); if (i % 40 === 0) settle(m); }
  assert.ok(matDiff(moved, I3) < 1e-8, 'the picture has not moved');
  settle(m);
  // (the page may stand on another pair of pants now: what counts is where the pattern is)
  const after = scene(m, 3.4);
  assert.ok(before.cones.length >= 4 && before.rows.length >= 4);
  for (const c of before.cones) assert.ok(after.cones.some((q) => q.f === c.f && dist(q.p, c.p) < 1e-6), 'every cone point is where it was');
  for (const r of before.rows) assert.ok(after.rows.some((q) => String(q.c) === String(r.c) && q.s === r.s && dist(q.p, r.p) < 1e-6), 'and every turn of every waist');
});
