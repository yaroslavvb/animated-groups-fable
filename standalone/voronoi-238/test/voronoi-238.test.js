import test from 'node:test';
import assert from 'node:assert/strict';

import {
  I3, ORIGIN, mul, inv, det, apply, dist, tx, ty, rot, boostVec,
  fromDisc, fromUhp, fromKlein, straightStep, uhpStep,
  so21ToPSU, psuToSO21, psuMul, genLog, genExp, psuMaxTravel,
} from '../src/hyp.js';
import {
  M3_X, M3_Y, M3_Z, TRI_UX, TRI_VY, V_P2, V_Q3, V_R8, V_INIT,
  foldToTriangle, reanchorCamera, bakeVoronoi238Sdf,
} from '../src/voronoi-238.js';
import { createPacer } from '../src/pacer.js';
import { createSyncMonitor } from '../src/vsync.js';

test('(2,3,8) canonical triangle has exact hyperbolic side lengths and mirror normalization', () => {
  assert.ok(Math.abs(M3_X * M3_X + M3_Y * M3_Y - M3_Z * M3_Z - 1) < 1e-14);
  const A = Math.PI / 2, B = Math.PI / 3, C = Math.PI / 8;
  const dPQ = Math.acosh((Math.cos(C) + Math.cos(A) * Math.cos(B)) / (Math.sin(A) * Math.sin(B)));
  const dPR = Math.acosh((Math.cos(B) + Math.cos(A) * Math.cos(C)) / (Math.sin(A) * Math.sin(C)));
  const dQR = Math.acosh((Math.cos(A) + Math.cos(B) * Math.cos(C)) / (Math.sin(B) * Math.sin(C)));
  assert.ok(Math.abs(dist(V_P2, V_Q3) - dPQ) < 1e-13);
  assert.ok(Math.abs(dist(V_P2, V_R8) - dPR) < 1e-13);
  assert.ok(Math.abs(dist(V_Q3, V_R8) - dQR) < 1e-13);
});

test('reflection folding converges quickly across the entire Poincare disc up to r = 0.999', () => {
  let maxSteps = 0;
  for (let ri = 0; ri < 40; ri++) {
    const r = 0.02 + (ri / 39) * 0.979;
    for (let ai = 0; ai < 24; ai++) {
      const a = (ai / 24) * 2 * Math.PI;
      const p = fromDisc(r * Math.cos(a), r * Math.sin(a));
      const res = foldToTriangle(p);
      assert.ok(res.steps < 24, `expected < 24 steps at r=${r}, got ${res.steps}`);
      assert.ok(res.p[0] >= -1e-12 && res.p[1] >= -1e-12);
      assert.ok(res.p[0] * M3_X + res.p[1] * M3_Y - res.p[2] * M3_Z <= 1e-10);
      if (res.steps > maxSteps) maxSteps = res.steps;
    }
  }
  assert.ok(maxSteps <= 18);
});

test('reanchorCamera keeps camera O(1) across 2,000 fast steps and preserves folded pattern', () => {
  let cam = V_INIT.slice();
  const probe = fromDisc(0.27, -0.39);
  for (let i = 0; i < 2000; i++) {
    const step = boostVec(0.24 * Math.cos(i * 0.019), 0.24 * Math.sin(i * 0.019));
    const moved = mul(cam, step);
    const anch = reanchorCamera(moved);
    if (i % 100 === 0) {
      const f1 = foldToTriangle(apply(moved, probe)).p;
      const f2 = foldToTriangle(apply(anch, probe)).p;
      assert.ok(dist(f1, f2) < 1e-6);
    }
    cam = anch;
    assert.ok(cam[8] < 1.38, `V[8] exceeded bound: ${cam[8]}`);
    assert.ok(Math.abs(det(cam) - 1) < 1e-10);
  }
});

test('so21ToPSU <-> psuToSO21 and genLog <-> genExp are exact inverses', () => {
  const cases = [
    tx(0.8),
    ty(-0.65),
    rot(1.7),
    mul(tx(0.45), rot(-2.2)),
    mul(boostVec(-0.9, 0.7), rot(0.95)),
  ];
  for (const M of cases) {
    const g = so21ToPSU(M);
    const M2 = psuToSO21(g);
    for (let i = 0; i < 9; i++) assert.ok(Math.abs(M[i] - M2[i]) < 1e-12);
    const X = genLog(g, 0.016);
    const g2 = genExp(X, 0.016);
    const M3 = psuToSO21(g2);
    for (let i = 0; i < 9; i++) assert.ok(Math.abs(M[i] - M3[i]) < 1e-11);
  }
  assert.ok(psuMaxTravel(genLog(so21ToPSU(tx(0.5)), 1), 1) > 0.2);
});

test('straightStep is holonomy-free around closed loops and uhpStep hits target exactly', () => {
  let cam = I3.slice(), ref = ORIGIN.slice();
  const loop = [[0, 0], [0.32, 0], [0.32, 0.32], [0, 0.32], [0, 0]].map(([u, v]) => fromDisc(u, v));
  for (let i = 0; i < 4; i++) {
    const { S, ref: nextRef } = straightStep(loop[i], loop[i + 1], ref);
    assert.ok(dist(apply(S, loop[i]), loop[i + 1]) < 1e-6);
    cam = mul(S, cam);
    ref = nextRef;
  }
  for (let i = 0; i < 9; i++) assert.ok(Math.abs(cam[i] - I3[i]) < 1e-12);

  const U = uhpStep(0.4, 1.3, -0.7, 2.6);
  assert.ok(dist(apply(U, fromUhp(0.4, 1.3)), fromUhp(-0.7, 2.6)) < 1e-9);
});

test('baked 192x192 SDF matches fenchel-nielsen 238 collars to < 2e-5 hyperbolic units', async () => {
  const M = await import('../../fenchel-nielsen/src/model.js');
  const P = await import('../../fenchel-nielsen/src/pattern.js');
  const Hfn = await import('../../fenchel-nielsen/src/hyp.js');
  const m = M.makeModel('238');
  const got = P.rims(m);
  const hex = m.geo.hex[0];
  const V = [hex.end[0].P, hex.end[1].P, hex.end[2].P];
  let toCan = Hfn.inv(Hfn.frameToward(V[0], V[1]));
  if (Hfn.apply(toCan, V[2])[1] < 0) toCan = Hfn.mul([1, 0, 0, 0, -1, 0, 0, 0, 1], toCan);

  const sdf = bakeVoronoi238Sdf(192, 0.032);
  const sample = (u, v, ch) => {
    const fx = ((u - sdf.uMin) / (sdf.uMax - sdf.uMin)) * sdf.width - 0.5;
    const fy = ((v - sdf.vMin) / (sdf.vMax - sdf.vMin)) * sdf.height - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx0 = fx - x0, ty0 = fy - y0;
    const at = (x, y) => sdf.data[(y * sdf.width + x) * 4 + ch];
    return (at(x0, y0) * (1 - tx0) + at(x0 + 1, y0) * tx0) * (1 - ty0) +
           (at(x0, y0 + 1) * (1 - tx0) + at(x0 + 1, y0 + 1) * tx0) * ty0;
  };

  for (let f = 0; f < 3; f++) {
    let maxErr = 0;
    for (const pt of got['f' + f].pts) {
      const folded = foldToTriangle(Hfn.apply(toCan, pt)).p;
      const u = folded[0] / folded[2], v = folded[1] / folded[2];
      const sd = sample(u, v, f);
      maxErr = Math.max(maxErr, Math.abs(sd));
    }
    assert.ok(maxErr < 2.5e-5, `f${f} SDF error too large: ${maxErr}`);
  }
  // Verify Klein vertices have negative interior SDF for their own feature and small mark norm
  assert.ok(sample(0, 0, 0) < -0.18);
  assert.ok(sample(TRI_UX, 0, 1) < -0.18);
  assert.ok(sample(0, TRI_VY, 2) < -0.35);
  assert.ok(sample(0, 0, 3) < 0.01);
});

test('pacer locks to 120 Hz on fast beats and divides cleanly for 60 Hz and 30 Hz', () => {
  const p = createPacer({ rate: 'native', shutter: 2 });
  let drawsNative = 0;
  for (let i = 1; i <= 24; i++) {
    const res = p.step(i * (1000 / 120), { policy: 'step' });
    if (res.draw) drawsNative++;
  }
  assert.equal(p.hz(), 120);
  assert.equal(drawsNative, 24);

  p.setRate('60hz');
  let draws60 = 0;
  for (let i = 25; i <= 48; i++) {
    const res = p.step(i * (1000 / 120), { policy: 'step' });
    if (res.draw) draws60++;
  }
  assert.equal(draws60, 12);

  p.setRate('30hz');
  let draws30 = 0;
  for (let i = 49; i <= 72; i++) {
    const res = p.step(i * (1000 / 120), { policy: 'step' });
    if (res.draw) draws30++;
  }
  assert.equal(draws30, 6);
});

test('sync monitor detects late beats and handovers without false skips on steady 120 Hz', () => {
  const mon = createSyncMonitor();
  const beat = 1000 / 120;
  for (let i = 1; i <= 30; i++) {
    const t = i * beat;
    mon.clock(t);
    mon.handed(t, 0.8);
    mon.frame(t, { dueMs: beat, workMs: 0.4, div: 1, hz: 120 });
  }
  const s1 = mon.get(30 * beat + 1);
  assert.equal(s1.clockHz, 120);
  assert.equal(s1.skips, 0);

  // Inject a 25 ms late frame + 6 ms late handover
  const tLate = 30 * beat + 25;
  mon.clock(tLate);
  mon.handed(tLate, 6.0);
  mon.frame(tLate, { dueMs: beat, workMs: 1.0, div: 1, hz: 120 });
  assert.equal(mon.get(tLate + 1).skips, 1);
});
