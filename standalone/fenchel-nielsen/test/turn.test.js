import test from 'node:test';
import assert from 'node:assert/strict';
import { qmul, qconj, qrot, qangle, qpow, axesOf, fromAxes, rollQ, viewOf, azElRollOf, swing, createTurner, flingVelocity, createSpinStepper, SPIN_TAU, SPIN_MIN, SPIN_MAX, SPIN_END, SPIN_TURN, STRAIGHT, LEASH, REST } from '../src/turn.js';
import { rng } from './support.js';

// His note, Thu 3 Dec 2026: "Right now I can't rotate the shape freely, when I scroll vertically it rotates until
// hitting some kind of wall at which point rotation stops". The figure's view is any rotation now, and a stroke turns
// it about the axis of the screen across the stroke. These are the rules that turning keeps.

const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) < eps, `${msg}: ${a} against ${b}`);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
/** The eye's axes as the page worked them out before, from an azimuth and an elevation. */
function oldAxes(az, el) {
  const ce = Math.cos(el), e = [-Math.sin(az) * ce, Math.cos(az) * ce, Math.sin(el)], f = e.map((x) => -x);
  const r = norm(cross(f, [0, 0, 1])), u = cross(r, f);
  return { r, u, e };
}
/** A hand that goes along the points `way` (radians), in steps no longer than `step`, a frame apart. */
function walk(T, way, step = 0.02, t0 = 0) {
  let t = t0, at = way[0];
  for (let i = 1; i < way.length; i++) {
    const d = [way[i][0] - at[0], way[i][1] - at[1]], n = Math.max(1, Math.ceil(Math.hypot(d[0], d[1]) / step));
    for (let k = 0; k < n; k++) { t += 8; T.turn(d[0] / n, d[1] / n, t); }
    at = way[i];
  }
  return t;
}
const circle = (rad, n = 240, from = 0) => { const pts = []; for (let i = 0; i <= n; i++) { const a = from + (2 * Math.PI * i) / n; pts.push([rad * (Math.cos(a) - Math.cos(from)), rad * (Math.sin(a) - Math.sin(from))]); } return pts; };

test('a view from an azimuth and an elevation is the view the page had', () => {
  const R = rng(11);
  for (let k = 0; k < 300; k++) {
    const az = (R() - 0.5) * 12, el = (R() - 0.5) * 2.9, want = oldAxes(az, el), got = axesOf(viewOf(az, el));
    for (const key of ['r', 'u', 'e']) for (let i = 0; i < 3; i++) close(got[key][i], want[key][i], 1e-12, `axis ${key}[${i}] at az ${az.toFixed(3)}, el ${el.toFixed(3)}`);
  }
  // the view the page opens with
  const a = azElRollOf(viewOf(-0.32, 0.2));
  close(a.az, -0.32, 1e-12, 'azimuth'); close(a.el, 0.2, 1e-12, 'elevation'); close(a.roll, 0, 1e-12, 'no roll');
});

test('every view has an azimuth, an elevation and a roll, and is made again from them', () => {
  const R = rng(5);
  for (let k = 0; k < 500; k++) {
    const q = norm([R() - 0.5, R() - 0.5, R() - 0.5, R() - 0.5]), a = azElRollOf(q), back = viewOf(a.az, a.el, a.roll);
    assert.ok(Math.abs(a.el) <= Math.PI / 2 + 1e-12 && Math.abs(a.az) <= Math.PI + 1e-12 && Math.abs(a.roll) <= Math.PI + 1e-12, 'in range');
    assert.ok(qangle(q, back) < 1e-7, `made again: off by ${qangle(q, back)}`);
  }
  // from straight above and straight below too (there the azimuth is 0, and the roll says the rest)
  for (const el of [Math.PI / 2, -Math.PI / 2]) for (const roll of [0, 0.7, -2.1, 3]) {
    const q = viewOf(0.4, el, roll), a = azElRollOf(q);
    assert.ok(qangle(q, viewOf(a.az, a.el, a.roll)) < 1e-7, `from the pole, el ${el}, roll ${roll}`);
  }
  // a roll turns the picture counter-clockwise: what was to the right goes up
  const q = viewOf(0.3, 0.1), turned = qmul(rollQ(0.25), q), p = qrot(qconj(q), [1, 0, 0]), now = qrot(turned, p);
  close(now[0], Math.cos(0.25), 1e-12, 'x'); close(now[1], Math.sin(0.25), 1e-12, 'y');
});

test('a stroke to the right or down moves a level view as it did: the azimuth falls, the elevation rises', () => {
  const R = rng(2);
  for (let k = 0; k < 100; k++) {
    const az = (R() - 0.5) * 6, h = (R() - 0.5) * 2;
    // (level, from the side: a stroke to the right is a turn about the figure's own upright axis)
    const a = azElRollOf(qmul(swing(h, 0), viewOf(az, 0)));
    close(Math.cos(a.az), Math.cos(az - h), 1e-9, 'azimuth (cos)'); close(Math.sin(a.az), Math.sin(az - h), 1e-9, 'azimuth (sin)');
    close(a.el, 0, 1e-9, 'elevation'); close(a.roll, 0, 1e-9, 'roll');
    // (a stroke down tips it toward the eye: the eye rises, from any azimuth and elevation, short of the pole)
    const el = (R() - 0.5) * 1.2, v = (R() - 0.5) * 0.6, b = azElRollOf(qmul(swing(0, v), viewOf(az, el)));
    close(b.el, el + v, 1e-9, 'elevation after a stroke down'); close(b.roll, 0, 1e-9, 'no roll');
    close(Math.cos(b.az - az), 1, 1e-9, 'the azimuth stays');
  }
  // what faces the eye goes the hand's way: to the right, and down
  const q = viewOf(-0.32, 0.2), front = axesOf(q).e;
  const right = qrot(qmul(swing(0.3, 0), q), front), down = qrot(qmul(swing(0, 0.3), q), front);
  assert.ok(right[0] > 0.29 && Math.abs(right[1]) < 1e-12, 'a stroke to the right takes the front to the right');
  assert.ok(down[1] < -0.29 && Math.abs(down[0]) < 1e-12, 'a stroke down takes the front down');
});

test('there is no wall: a stroke straight down goes over the top and all the way round, and comes back', () => {
  const T = createTurner(viewOf(-0.32, 0.2)), q0 = T.q;
  let t = 0, most = -Infinity, least = Infinity, turned = 0, before = T.q;
  const seen = [];
  for (let i = 0; i < 800; i++) {
    t += 8; T.turn(0, (2 * Math.PI) / 800, t);
    const a = azElRollOf(T.q); most = Math.max(most, a.el); least = Math.min(least, a.el);
    turned += qangle(before, T.q); before = T.q;
    if (i % 100 === 99) seen.push(qangle(q0, T.q));
  }
  assert.ok(most > 1.56 && least < -1.56, `it passes over both poles (elevation from ${least.toFixed(3)} to ${most.toFixed(3)})`);
  close(turned, 2 * Math.PI, 1e-6, 'every step of the hand turns it by as much');
  // an eighth of the way: 45 degrees; half way: upside down; at the end: as it began
  close(seen[0], Math.PI / 4, 1e-6, 'an eighth of a turn'); close(seen[3], Math.PI, 1e-6, 'half a turn');
  assert.ok(qangle(q0, T.q) < 1e-6, `a whole turn comes back (off by ${qangle(q0, T.q)})`);
  // half way round, the figure is seen from the far side and stands on its head: the roll is a half turn
  const half = createTurner(viewOf(0, 0)); walk(half, [[0, 0], [0, Math.PI]]);
  const a = azElRollOf(half.q);
  close(Math.abs(a.roll), Math.PI, 1e-6, 'upside down'); close(Math.cos(a.az), -1, 1e-6, 'from the far side');
});

test('a straight stroke is one plain turn about one axis, however long and whichever way', () => {
  const R = rng(8);
  for (let k = 0; k < 60; k++) {
    const q0 = norm([R() - 0.5, R() - 0.5, R() - 0.5, R() - 0.5]), ang = 2 * Math.PI * R(), len = 0.2 + 9 * R(), T = createTurner(q0);
    walk(T, [[0, 0], [len * Math.cos(ang), len * Math.sin(ang)]], 0.013 + 0.03 * R());
    const want = qmul(swing(len * Math.cos(ang), len * Math.sin(ang)), q0);
    assert.ok(qangle(T.q, want) < 1e-6, `length ${len.toFixed(2)}: off by ${qangle(T.q, want)}`);
    assert.ok(len < STRAIGHT || T.lag() < 0.2, 'the anchor has come with the hand');
  }
});

test('a hand that goes round a loop brings the figure home: no drift', () => {
  const R = rng(4);
  // circles as wide as the leash and less, any number of times round, from any view
  for (const rad of [0.1, 0.25, 0.4, 0.6, 0.79]) for (let k = 0; k < 6; k++) {
    const q0 = norm([R() - 0.5, R() - 0.5, R() - 0.5, R() - 0.5]), T = createTurner(q0), from = 2 * Math.PI * R();
    let t = 0, far = 0;
    for (let lap = 0; lap < 3; lap++) {
      const way = circle(rad, 240, from);
      for (let i = 1; i < way.length; i++) { t += 8; T.turn(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1], t); far = Math.max(far, qangle(q0, T.q)); }
      assert.ok(qangle(q0, T.q) < 1e-9, `radius ${rad}, lap ${lap + 1}: off by ${qangle(q0, T.q)}`);
    }
    assert.ok(far > 1.9 * rad, 'and on the way it did turn');
  }
  // what a ball rolled under the hand would have done: twisted, by about the loop's area (28 degrees for a circle
  // 50 px across the radius, 101 degrees for one of 100 px)
  for (const [rad, least] of [[0.25, 0.18], [0.4, 0.46], [0.8, 1.7]]) {
    let q = viewOf(0.2, 0.3);
    const q0 = q, way = circle(rad, 720);
    for (let i = 1; i < way.length; i++) q = qmul(swing(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]), q);
    const drift = qangle(q0, q), area = Math.PI * rad * rad;
    assert.ok(drift > least && drift < area, `a rolled ball drifts by ${drift.toFixed(3)} on a circle of ${rad} (its area: ${area.toFixed(3)})`);
  }
  // any wandering way that stays near (so near that no part of it can be a straight stroke): back where it began, as it began
  for (let k = 0; k < 40; k++) {
    const q0 = norm([R() - 0.5, R() - 0.5, R() - 0.5, R() - 0.5]), T = createTurner(q0), a = 0.06 + 0.12 * R(), b = 0.06 + 0.12 * R(), ph = 2 * Math.PI * R(), way = [];
    for (let i = 0; i <= 400; i++) { const s = (2 * Math.PI * i) / 400; way.push([a * Math.sin(2 * s + ph) - a * Math.sin(ph), b * (1 - Math.cos(3 * s))]); }
    walk(T, way, 0.01);
    assert.ok(qangle(q0, T.q) < 1e-9, `a figure of loops: off by ${qangle(q0, T.q)}`);
  }
});

test('a loop wider than the leash: nothing jumps, the first lap leaves a little, the laps after it nothing', () => {
  // [the circle's radius, the most the first lap may leave]: 113 px across the radius, 125, 150, 175 (a rolled ball
  // would be 124, 149, 158 and 101 degrees off). From 200 px on a circle is as good as straight, and the ball is rolled.
  for (const [rad, most1] of [[0.9, 0.01], [1.0, 0.02], [1.2, 0.13], [1.4, 0.66], [2.2, 4]]) {
    const T = createTurner(viewOf(-0.32, 0.2)), q0 = T.q, way = circle(rad, 1200);
    let t = 0, worst = 0, least = 9, most = 0;
    const ends = [];
    for (let lap = 0; lap < 3; lap++) {
      for (let i = 1; i < way.length; i++) {
        const before = T.q, h = way[i][0] - way[i - 1][0], v = way[i][1] - way[i - 1][1];
        t += 8; T.turn(h, v, t);
        const gain = qangle(before, T.q) / Math.hypot(h, v);
        worst = Math.max(worst, gain); least = Math.min(least, gain); most = Math.max(most, T.lag());
      }
      ends.push(T.q);
    }
    assert.ok(most <= LEASH + 1e-9, `the anchor is never more than the leash behind (${most})`);
    assert.ok(worst <= 1 + 1e-6, `no step turns the figure by more than the hand went (${worst})`);
    assert.ok(least >= (2 * Math.sin(LEASH / 2)) / LEASH - 1e-6, `nor by less than nine tenths of it (${least})`);
    const drift = qangle(q0, ends[0]);
    assert.ok(drift <= most1, `radius ${rad}: the first lap leaves ${drift.toFixed(3)}`);
    // (the anchor is drawn in during the first lap and then stays: every later lap comes home exactly)
    if (rad < 1.45) assert.ok(qangle(ends[0], ends[1]) < 1e-9 && qangle(ends[1], ends[2]) < 1e-9, `radius ${rad}: the laps after the first come home`);
  }
});

test('the anchor: where it stands, and when the stroke begins anew', () => {
  // along a straight stroke it follows the hand once the stroke is STRAIGHT long; a corner holds it for as long again
  const T = createTurner();
  let t = walk(T, [[0, 0], [0.5, 0]], 0.01);
  close(T.lag(), 0.5, 1e-9, 'not yet');
  t = walk(T, [[0, 0], [0.5, 0]], 0.01, t);
  assert.ok(T.lag() < 0.02, 'it has come along');
  t = walk(T, [[0, 0], [0, 0.4]], 0.01, t);
  assert.ok(T.lag() > 0.35 && T.lag() < 0.45, `round a corner it waits (${T.lag()})`);
  t = walk(T, [[0, 0], [0, 0.4]], 0.01, t);
  assert.ok(T.lag() < 0.02, 'and comes along again');
  // a way that goes out and straight back the same way is not a straight stroke: it comes home
  const B = createTurner(viewOf(1, 0.5)), q0 = B.q;
  walk(B, [[0, 0], [0.5, 0.1], [0, 0]], 0.01);
  assert.ok(qangle(q0, B.q) < 1e-9, 'out and back');
  // a rest, a new touch, another view: each begins the stroke anew
  const C = createTurner(), s = walk(C, [[0, 0], [0.3, 0.1]], 0.01);
  assert.ok(C.lag() > 0.3);
  C.turn(0.01, 0, s + REST + 1); close(C.lag(), 0.01, 1e-12, 'after a rest');
  walk(C, [[0, 0], [0.2, 0.2]], 0.01, s + REST + 1); C.rest(); close(C.lag(), 0, 1e-12, 'a hand that comes down anew');
  walk(C, [[0, 0], [0.2, 0.2]], 0.01, 1e6); C.roll(0.1); close(C.lag(), 0, 1e-12, 'after a roll');
  walk(C, [[0, 0], [0.2, 0.2]], 0.01, 2e6); C.set(viewOf(0, 0)); close(C.lag(), 0, 1e-12, 'after another view is set');
  // nothing in, nothing out
  const D = createTurner(viewOf(0.1, 0.2)), d0 = D.q;
  D.turn(0, 0, 5); D.turn(NaN, 1, 6); D.roll(0); D.roll(NaN);
  assert.equal(D.q, d0, 'no move, no change');
});

test('a view taken a fraction of the way, or back beyond where it came from', () => {
  const R = rng(9);
  for (let k = 0; k < 100; k++) {
    const h = (R() - 0.5) * 3, v = (R() - 0.5) * 3, q = swing(h, v), t = (R() - 0.5) * 4;
    assert.ok(qangle(qpow(q, t), swing(h * t, v * t)) < 1e-9, 'a swing, t times over, is the swing t times as long');
    assert.ok(qangle(qpow(q.map((x) => -x), t), swing(h * t, v * t)) < 1e-9, 'whichever sign the quaternion has');
  }
  assert.deepEqual(qpow([0, 0, 0, 1], 3), [0, 0, 0, 1]);
  // axes: right-handed, and the view made from them is the view
  const q = norm([0.3, -0.5, 0.2, 0.7]), a = axesOf(q);
  for (let i = 0; i < 3; i++) close(cross(a.r, a.u)[i], a.e[i], 1e-12, 'r x u = e');
  assert.ok(qangle(fromAxes(a.r, a.u, a.e), q) < 1e-9);
  close(dot(a.r, a.u), 0, 1e-12, 'square');
});

test('shared spin inertia (flingVelocity + createSpinStepper): decays with SPIN_TAU = 500 ms and stops cleanly', () => {
  assert.equal(SPIN_TAU, 500);
  // Fast horizontal flick: 5 samples spaced 16 ms apart moving 20 px each -> 1.25 px/ms
  const fastTrail = Array.from({ length: 6 }, (_, i) => ({ x: 100 + i * 20, y: 200, s: i * 16 }));
  const fv = flingVelocity(fastTrail, 80);
  assert.ok(fv && Math.abs(fv.vx - 1.25) < 1e-6 && Math.abs(fv.vy) < 1e-9, `expected ~1.25 px/ms, got ${JSON.stringify(fv)}`);
  // Resting > 60 ms before pointerup suppresses flick
  assert.equal(flingVelocity(fastTrail, 160), null, 'rested pointer does not fling');
  // Very slow drift below SPIN_MIN suppresses flick
  const slowTrail = Array.from({ length: 5 }, (_, i) => ({ x: 100 + i * 0.5, y: 200, s: i * 16 }));
  assert.equal(flingVelocity(slowTrail, 64), null, 'slow drift below SPIN_MIN does not fling');
  // Excess velocity clamps to SPIN_MAX
  const hyperTrail = Array.from({ length: 4 }, (_, i) => ({ x: 100 + i * 200, y: 0, s: i * 16 }));
  const hv = flingVelocity(hyperTrail, 48);
  assert.ok(hv && Math.abs(hv.speed - SPIN_MAX) < 1e-9, `clamped to SPIN_MAX (${hv && hv.speed})`);

  // Damped quaternion coast stepper: exact exponential decay with tau = 500 ms
  const sp = createSpinStepper({ tau: SPIN_TAU, end: SPIN_END, turn: SPIN_TURN });
  let q = viewOf(-0.32, 0.2), totalAngle = 0;
  assert.equal(sp.start(fv.vx, fv.vy, SPIN_TURN), true);
  assert.equal(sp.active(), true);
  let t = 100, frames = 0;
  while (sp.active() && frames < 400) {
    t += 16.6667;
    const prevQ = q;
    const res = sp.applyTo(q, t, 16.6667);
    assert.ok(res && res.q && res.q.every(Number.isFinite));
    totalAngle += qangle(prevQ, res.q);
    q = res.q;
    frames++;
  }
  assert.equal(sp.active(), false, 'coasts smoothly to rest');
  assert.ok(frames > 60 && frames < 200, `coast lasted ${frames} frames (~2 s at tau=500ms)`);
  // Analytic total angle for v0 * tau * (1 - v_end / v0) * SPIN_TURN
  const wantAngle = (fv.vx - SPIN_END) * SPIN_TAU * SPIN_TURN;
  assert.ok(Math.abs(totalAngle - wantAngle) < 0.08, `total rotated ${totalAngle.toFixed(3)} rad vs analytic ${wantAngle.toFixed(3)} rad`);

  // Immediate stop on catch
  assert.equal(sp.start(1.5, -0.5, SPIN_TURN), true);
  sp.stop();
  assert.equal(sp.active(), false);
  assert.equal(sp.speed(), 0);
  assert.equal(sp.step(200, 16.6667), null);
});
