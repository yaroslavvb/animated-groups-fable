import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mulSO3,
  transpSO3,
  rodriguesSO3,
  logSO3,
  sphereDeltaOmega,
  chooseSphereBlurPlan,
} from '../src/sphere-gl.js';

function gcd(a, b) {
  let x = Math.abs(a), y = Math.abs(b);
  while (y) { const t = x % y; x = y; y = t; }
  return x;
}

test('sphere-gl: rodriguesSO3 / logSO3 round-trip across axes and angles', () => {
  const vectors = [
    [0, 0, 0],
    [0.3, 0, 0],
    [0, -0.75, 0],
    [0, 0, 1.1],
    [0.4, -0.6, 0.25],
    [-1.2, 0.8, -0.5],
  ];
  for (const w of vectors) {
    const R = rodriguesSO3(w[0], w[1], w[2]);
    // Verify R^T R = I
    const I = mulSO3(transpSO3(R), R);
    for (let i = 0; i < 9; i++) {
      const want = (i === 0 || i === 4 || i === 8) ? 1 : 0;
      assert.ok(Math.abs(I[i] - want) < 1e-12, `orthogonality failed at ${i}`);
    }
    const back = logSO3(R);
    for (let k = 0; k < 3; k++) {
      assert.ok(Math.abs(back[k] - w[k]) < 1e-10, `logSO3 mismatch on axis ${k}: got ${back[k]} want ${w[k]}`);
    }
  }
});

test('sphere-gl: sphereDeltaOmega recovers exact screen-space angular velocity and shutter direction', () => {
  const prev = rodriguesSO3(0.2, -0.3, 0.1);
  const dt = 1 / 60;
  const omegaTrue = [0.5, 2.4, -0.8];
  const Rstep = rodriguesSO3(omegaTrue[0] * dt, omegaTrue[1] * dt, omegaTrue[2] * dt);
  const cur = mulSO3(Rstep, prev);

  const est = sphereDeltaOmega(prev, cur, dt);
  assert.ok(est);
  assert.ok(Math.abs(est.wx - omegaTrue[0]) < 1e-8);
  assert.ok(Math.abs(est.wy - omegaTrue[1]) < 1e-8);
  assert.ok(Math.abs(est.wz - omegaTrue[2]) < 1e-8);
  assert.ok(Math.abs(est.radPerSec - Math.hypot(...omegaTrue)) < 1e-8);

  // Zero motion returns null
  assert.equal(sphereDeltaOmega(prev, prev, dt), null);
});

test('sphere-gl: chooseSphereBlurPlan always produces coprime 2-pass tent tap pairs with 30..132 effective moments', () => {
  assert.equal(chooseSphereBlurPlan(0).passes, 0);
  assert.equal(chooseSphereBlurPlan(0.2).passes, 0);
  for (const lowTier of [false, true]) {
    for (const travel of [1, 5, 12, 25, 60]) {
      const p = chooseSphereBlurPlan(travel, { lowTier });
      assert.equal(p.passes, 2);
      assert.equal(gcd(p.n1, p.n2), 1, `n1=${p.n1}, n2=${p.n2} must be coprime`);
      assert.equal(p.effective, p.n1 * p.n2);
      assert.ok(p.effective >= 30);
      assert.ok(p.n1 <= 12 && p.n2 <= 12);
    }
  }
  assert.equal(chooseSphereBlurPlan(30, { lowTier: false }).effective, 132);
  assert.equal(chooseSphereBlurPlan(30, { lowTier: true }).effective, 56);
});
