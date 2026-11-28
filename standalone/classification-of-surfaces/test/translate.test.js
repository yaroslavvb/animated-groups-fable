// translate.test.js — geom.js translate() between two opposite points of the sphere (Sat 28 Nov 2026, the review: a drag
// on the ball from just outside its rim to just outside the other side made the view not a number, and the ball blank).
import test from 'node:test';
import assert from 'node:assert/strict';
import { geometry, apply, det, mul } from '../src/sym/geom.js';

const G = geometry('S');
const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const near = (a, b, tol) => a.every((x, i) => Math.abs(x - b[i]) <= tol);
const T = (M) => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];

test('sphere: translate(a, -a) is a turn that takes a to -a, for points on the rim, at the poles and anywhere', () => {
  const pts = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [0.6, -0.8, 0], [0, 0, 1], [0, 0, -1], unit([0.3, -0.5, 0.81]), unit([-2, 1, -0.4])];
  for (const a of pts) {
    const b = a.map((x) => -x), M = G.translate(a, b);
    assert.ok(M.every(Number.isFinite), 'a number: ' + a);
    assert.ok(Math.abs(det(M) - 1) < 1e-12, 'a turn, not a reflection');
    assert.ok(near(mul(M, T(M)), [1, 0, 0, 0, 1, 0, 0, 0, 1], 1e-12), 'orthogonal');
    assert.ok(near(apply(M, a), b, 1e-12), 'takes a to -a');
  }
});

test('sphere: at the rim it is the limit of a slide over the front, as a drag through the middle of the ball makes it', () => {
  for (const th of [0, 0.4, Math.PI / 2, 2.5, -1.1]) {
    const a = [Math.cos(th), Math.sin(th), 0], M = G.translate(a, a.map((x) => -x));
    for (const eps of [1e-3, 1e-5]) {
      // the point eps short of -a on the great circle through a and the front (0, 0, 1)
      const b = [-Math.cos(th) * Math.cos(eps), -Math.sin(th) * Math.cos(eps), Math.sin(eps)];
      assert.ok(near(G.translate(a, b), M, 3 * eps), `th ${th}, eps ${eps}`);
    }
  }
});

test('sphere: points not quite opposite keep the slide along their own great circle', () => {
  const a = [0, 1, 0], b = unit([1e-6, -1, 0]), M = G.translate(a, b);
  assert.ok(near(apply(M, a), b, 1e-9));
  assert.ok(near(apply(M, [0, 0, 1]), [0, 0, 1], 1e-6), 'a turn about the axis through the front, as before');
});
