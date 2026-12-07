// His note of Sun 6 Dec 2026, 16:00: "The rosette, uh, navigation improved, but I still want to keep the center in the
// center. So navigation gestures should work, but, uh, still have a rigid locking in the center, but we can rotate
// around that point still". A rosette is kept by its point: the point stands in the middle of the picture, and what
// the hand does is made into a turn about it and a zoom about it. These are the rules of that, apart from the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rosetteLocked, rosetteTurn, rosetteShare, rosetteHold, fenceEuclid, ROSETTE_REACH, ROSETTE_CELL } from '../src/euclidean.js';
import { parseSignature } from '../src/signature.js';
import { makeModel } from '../src/model.js';

const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} for ${b}`);
/** Where a view puts a rosette's point. */
const pointOf = (V) => { const c = 0.5 * ROSETTE_CELL; return [V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5]]; };
const modelOf = (text) => { const r = parseSignature(text); assert.ok(r && !r.error, `${text} is read`); return makeModel(r); };

test('every rosette is kept by its point, but the plain plane', () => {
  for (const key of ['2.', '3.', '5.', '12.', '*.', '*2.', '*3.', '*6.']) assert.equal(rosetteLocked(key), true, key);
  assert.equal(rosetteLocked('.'), false, 'the plain plane has no point of its own');
  for (const key of ['', '2222', '*632', 'ii', null, undefined, '5', '*']) assert.equal(rosetteLocked(key), false, String(key));
});

test('one finger: the picture turns by the angle the finger goes round the point, to the hair', () => {
  // (a finger that goes round the point at any distance, in steps of any size up to a quarter turn: the turns add
  // up to the angle it went round)
  for (const R of [0.3, 1, 2.7]) for (const step of [0.01, 0.2, 0.9, Math.PI / 2]) for (const sign of [1, -1]) {
    let a = 0.4, turned = 0;
    for (let k = 0; k < 7; k++) {
      const b = a + sign * step, hx = R * Math.cos(b), hy = R * Math.sin(b);
      turned += rosetteTurn(hx, hy, hx - R * Math.cos(a), hy - R * Math.sin(a));
      a = b;
    }
    near(turned, sign * 7 * step, 1e-12, `R ${R}, steps of ${step}`);
  }
  // (and a finger that goes any way at all, out and in as it goes round, in steps of any size: the turns add up to
  // the angle it is seen to have gone round, from the point; back where it began, to nothing)
  {
    const at = (k) => { const a = 0.3 + 0.37 * k, R = 1 + 0.6 * Math.sin(1.7 * k); return [R * Math.cos(a), R * Math.sin(a)]; };
    let turned = 0, was = at(0);
    for (let k = 1; k <= 9; k++) { const p = at(k); turned += rosetteTurn(p[0], p[1], p[0] - was[0], p[1] - was[1]); was = p; }
    near(turned, 0.37 * 9, 1e-12, 'out and in as it goes round');
    // (a loop that does not go round the point: out, across, in and back)
    const loop = [[1, 0], [2.2, 0.3], [1.9, 1.4], [0.8, 1.1], [1.3, 0.5], [1, 0]];
    let sum = 0;
    for (let k = 1; k < loop.length; k++) sum += rosetteTurn(loop[k][0], loop[k][1], loop[k][0] - loop[k - 1][0], loop[k][1] - loop[k - 1][1]);
    near(sum, 0, 1e-12, 'a loop beside the point');
  }
  // (counter-clockwise where y is up: a hand on the right going up, one on the top going left)
  assert.ok(rosetteTurn(1, 0.05, 0, 0.1) > 0, 'right side, going up');
  assert.ok(rosetteTurn(-0.05, 1, -0.1, 0) > 0, 'top, going left');
  assert.ok(rosetteTurn(1, -0.05, 0, -0.1) < 0, 'right side, going down');
});

test('a finger that goes straight out from the point, in towards it, or through it, turns nothing', () => {
  near(rosetteTurn(2, 0, 1, 0), 0, 1e-15, 'out along a ray');
  near(rosetteTurn(0.6, 0.8, -0.3, -0.4), 0, 1e-15, 'in along a ray');
  // (through the point, in steps: in on one side and out on the other)
  let turned = 0;
  for (let x = -0.9; x < 1; x += 0.1) turned += rosetteTurn(x + 0.1, 0, 0.1, 0, 0, 0.2);
  near(turned, 0, 1e-12, 'through the point');
  // (and a straight line that passes the point at a distance turns the picture by the angle it is seen under from
  // the point: here from 45 degrees before to 45 degrees after)
  let seen = 0;
  for (let k = 0; k < 200; k++) { const x = -1 + (k + 1) / 100; seen += rosetteTurn(x, -1, 0.01, 0); }
  near(seen, Math.PI / 2, 1e-12, 'a line passing at a distance');
  // (the same line in four strokes)
  near(rosetteTurn(-0.5, -1, 0.5, 0) + rosetteTurn(0, -1, 0.5, 0) + rosetteTurn(0.5, -1, 0.5, 0) + rosetteTurn(1, -1, 0.5, 0), Math.PI / 2, 1e-12, 'the line in four strokes');
});

test('the grip: nearer the point than a fingertip the hand turns the picture as if it were that far out', () => {
  // (out of the grip it changes nothing)
  assert.equal(rosetteTurn(1, 0.02, 0, 0.04, 0, 0.3), rosetteTurn(1, 0.02, 0, 0.04, 0, 0));
  // (inside: a move of 0.01 across, a hair from the point, turns by about 0.01 over the grip squared times the arm,
  // and never spins the picture; with no grip it would be a quarter turn and more)
  const held = rosetteTurn(0.005, 0.005, 0, 0.01, 0, 0.3), bare = rosetteTurn(0.005, 0.005, 0, 0.01, 0, 0);
  assert.ok(Math.abs(held) < 0.001 && Math.abs(bare) > 1.5, `${held} held, ${bare} bare`);
  // (how much it takes off: at half the grip's width from the point the picture turns a quarter as far as the hand
  // goes round the point, and at a quarter of it a sixteenth: the hand's arm is counted as the grip's)
  near(rosetteTurn(0.1, 0, 0, 0.01, 0, 0.2), 0.1 * 0.25, 1e-4, 'at half the grip');
  near(rosetteTurn(0, -0.05, 0.004, 0, 0, 0.2), 0.08 / 16, 1e-4, 'at a quarter of the grip');
  // (and at the grip's edge the two rules meet: nothing jumps as the hand comes in)
  near(rosetteTurn(0.2 - 1e-9, 0, 0, 0.01, 0, 0.2), rosetteTurn(0.2 + 1e-9, 0, 0, 0.01, 0, 0.2), 1e-7, 'at the edge of the grip');
  // (the hand on the point itself, with no grip: no turn, and no number that is not one)
  assert.equal(rosetteTurn(0, 0, 0, 0), 0);
  assert.equal(rosetteTurn(NaN, 0, 1, 0), 0);
  // (no move of the hand, however wild, turns the picture half-way round at one stroke)
  for (const [hx, hy, dx, dy] of [[1e-9, 0, 0, 5], [0.001, 0.001, -3, 3], [5, 5, -10, -10.001]]) assert.ok(Math.abs(rosetteTurn(hx, hy, dx, dy)) < Math.PI, 'bounded');
});

test('two fingers: the slide of the place between them and their turn about each other make up the best turn about the point', () => {
  // The fit, done here the long way: the turn about the point that is nearest (least squares) to what the two
  // fingers did, each finger's move taken across its own arm.
  const fit = (f1, f2, d1, d2) => (f1[0] * d1[1] - f1[1] * d1[0] + f2[0] * d2[1] - f2[1] * d2[0]) / (f1[0] ** 2 + f1[1] ** 2 + f2[0] ** 2 + f2[1] ** 2);
  const cases = [
    // [the place between the fingers, half of the line between them (a vector), the slide of that place, the turn of the line]
    [[1.2, 0.3], [0.25, 0.1], [0.004, -0.007], 0.006],
    [[0, 0], [0.4, 0], [0, 0], 0.01],                  // (about the point: a pure turn)
    [[2, 0], [0.3, 0], [0, 0.01], 0],                  // (side by side: a pure slide)
    [[0.5, 0.5], [0.5, 0.5], [-0.002, 0.002], 0.004],  // (one finger on the point, the other going round it)
    [[-0.7, 1.1], [0.1, -0.3], [0.003, 0.003], -0.008],
  ];
  for (const [mid, u, dm, da] of cases) {
    const r = Math.hypot(u[0], u[1]);
    // (the fingers before and after: the line between them turned by da about its middle, which slid by dm)
    const c = Math.cos(da), s = Math.sin(da), v = [c * u[0] - s * u[1], s * u[0] + c * u[1]];
    const before = [[mid[0] - dm[0] + u[0], mid[1] - dm[1] + u[1]], [mid[0] - dm[0] - u[0], mid[1] - dm[1] - u[1]]];
    const after = [[mid[0] + v[0], mid[1] + v[1]], [mid[0] - v[0], mid[1] - v[1]]];
    const half = (i) => [(before[i][0] + after[i][0]) / 2, (before[i][1] + after[i][1]) / 2], gone = (i) => [after[i][0] - before[i][0], after[i][1] - before[i][1]];
    const want = fit(half(0), half(1), gone(0), gone(1));
    const got = rosetteTurn(mid[0], mid[1], dm[0], dm[1], r) + da * rosetteShare(mid[0] - dm[0] / 2, mid[1] - dm[1] / 2, r);
    near(got, want, 2e-5, `between ${mid}, apart ${2 * r}`);
  }
});

test('the share of two fingers\' turn about each other', () => {
  assert.equal(rosetteShare(0, 0, 0.3), 1, 'about the point: all of it');
  assert.equal(rosetteShare(0.7, -0.2, 0), 1, 'one finger, a trackpad\'s twist, a key: all of it');
  near(rosetteShare(0.3, 0, 0.3), 0.5, 1e-15, 'one finger on the point: the place between them is as far from it as either finger from that place');
  near(rosetteShare(1.5, 0, 0.5), 0.1, 1e-15, 'far off the point: a tenth');
  assert.ok(rosetteShare(3, 4, 0.1) < 0.001, 'very far: next to none');
  assert.equal(rosetteShare(NaN, 0, 0.3), 1);
});

test('the fence holds a kept rosette\'s point in the middle of the picture, and the plain plane on its leash', () => {
  const view = (a, x, y) => { const c = Math.cos(a), s = Math.sin(a), h = 0.5 * ROSETTE_CELL; return [c, -s, x - (c * h - s * h), s, c, y - (s * h + c * h), 0, 0, 1]; };
  for (const sig of ['5.', '*3.', '2.', '*.']) {
    const m = modelOf(sig);
    assert.ok(m && m.st.rosette, sig);
    // (as it opens, the point is in the middle, and the fence has nothing to do)
    const p0 = pointOf(m.st.view);
    assert.ok(Math.hypot(p0[0], p0[1]) < 1e-12, `${sig} opens with its point in the middle`);
    assert.equal(fenceEuclid(m.st), null, `${sig}: nothing to hold`);
    // (wherever a view would put the point, a hair off or far, it is brought to the middle; the turn is kept)
    for (const [a, x, y] of [[0.3, 0.001, 0], [1.1, 0.4, -0.7], [-2, 5, 9], [0, ROSETTE_REACH * 0.5, 0]]) {
      m.st.view = view(a, x, y);
      const held = fenceEuclid(m.st);
      assert.ok(held, `${sig}: held from ${x}, ${y}`);
      const p = pointOf(m.st.view);
      assert.ok(Math.hypot(p[0], p[1]) < 1e-12, `${sig}: the point is in the middle, ${p}`);
      near(Math.atan2(m.st.view[3], m.st.view[0]), Math.atan2(Math.sin(a), Math.cos(a)), 1e-12, `${sig}: the turn stays`);
    }
  }
  // (the plain plane: free inside its leash, held at its end)
  const m = modelOf('.');
  m.st.view = view(0.2, 0.5 * ROSETTE_REACH, 0);
  assert.equal(fenceEuclid(m.st), null, 'the plain plane inside its leash is left where it is');
  m.st.view = view(0.2, 3 * ROSETTE_REACH, 4 * ROSETTE_REACH);
  assert.ok(fenceEuclid(m.st));
  const p = pointOf(m.st.view);
  near(Math.hypot(p[0], p[1]), ROSETTE_REACH, 1e-9, 'the plain plane at the end of its leash');
  near(p[1] / p[0], 4 / 3, 1e-9, 'on the line it was pulled along');
  // (rosetteHold itself, with no leash at all: the middle)
  assert.deepEqual(rosetteHold(0.4, -0.2, 0).map((v) => Math.abs(v)), [0, 0]);
});
