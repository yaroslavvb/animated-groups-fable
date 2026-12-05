import test from 'node:test';
import assert from 'node:assert/strict';

import {
  I3, dot3, norm3, sdist, apply, mul, transp, det,
  fixSO3, rodrigues, rot3Log, panRotation, unprojectS2,
} from '../src/sph.js';
import {
  M3_X, M3_Y, M3_Z, TRI_UX, TRI_VY, V_P2, V_P3, V_P5, V_INIT, RIB,
  foldToTriangleS2, bakeVoronoiStar532Sdf,
} from '../src/voronoi-star532.js';
import { createPacer } from '../src/pacer.js';
import { createSyncMonitor } from '../src/vsync.js';

test('(*532) canonical triangle has exact spherical angles, side lengths, and mirror normalization', () => {
  assert.ok(Math.abs(M3_X * M3_X + M3_Y * M3_Y + M3_Z * M3_Z - 1) < 1e-14);
  const A = Math.PI / 2, B = Math.PI / 3, C = Math.PI / 5;
  // Spherical law of cosines for angles: cos(c) = (cos(C) + cos(A)cos(B)) / (sin(A)sin(B))
  const d23 = Math.acos((Math.cos(C) + Math.cos(A) * Math.cos(B)) / (Math.sin(A) * Math.sin(B)));
  const d25 = Math.acos((Math.cos(B) + Math.cos(A) * Math.cos(C)) / (Math.sin(A) * Math.sin(C)));
  const d35 = Math.acos((Math.cos(A) + Math.cos(B) * Math.cos(C)) / (Math.sin(B) * Math.sin(C)));
  assert.ok(Math.abs(sdist(V_P2, V_P3) - d23) < 1e-13);
  assert.ok(Math.abs(sdist(V_P2, V_P5) - d25) < 1e-13);
  assert.ok(Math.abs(sdist(V_P3, V_P5) - d35) < 1e-13);
  // Mirror normals: m1=(0,-1,0), m2=(-1,0,0), m3=(M3_X,M3_Y,M3_Z)
  // Angles between mirrors: pi/2, pi/3, pi/5
  assert.ok(Math.abs(-M3_X - (-Math.cos(Math.PI / 5))) < 1e-14);
  assert.ok(Math.abs(-M3_Y - (-Math.cos(Math.PI / 3))) < 1e-14);
  assert.ok(Math.abs(det(V_INIT) - 1) < 1e-6);
});

test('reflection folding converges in <= 5 reflections across all of S^2', () => {
  let maxSteps = 0, totalSteps = 0, count = 0;
  for (let zi = 0; zi < 41; zi++) {
    const z = -0.995 + (zi / 40) * 1.99;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    for (let ai = 0; ai < 36; ai++) {
      const a = (ai / 36) * 2 * Math.PI;
      const p = [r * Math.cos(a), r * Math.sin(a), z];
      const res = foldToTriangleS2(p);
      assert.ok(res.steps <= 5, `expected <= 5 steps, got ${res.steps}`);
      assert.ok(res.p[0] >= -1e-12 && res.p[1] >= -1e-12);
      assert.ok(res.p[0] * M3_X + res.p[1] * M3_Y + res.p[2] * M3_Z <= 1e-10);
      assert.ok(Math.abs(dot3(res.p, res.p) - 1) < 1e-12);
      if (res.steps > maxSteps) maxSteps = res.steps;
      totalSteps += res.steps;
      count++;
    }
  }
  assert.ok(maxSteps <= 5);
  assert.ok(totalSteps / count < 3.1, `average steps ${totalSteps / count} too high`);
});

test('rodrigues, rot3Log, panRotation, and fixSO3 satisfy exact SO(3) invariants', () => {
  const axes = [
    [0.7, -0.4, 0.25],
    [-1.2, 0.9, -0.5],
    [0, -0.001, 0],
    [0.0, 0.0, 2.1],
    [1.4, 1.1, -0.9],
  ];
  for (const [wx, wy, wz] of axes) {
    const R = rodrigues(wx, wy, wz);
    assert.ok(Math.abs(det(R) - 1) < 1e-12);
    const RtR = mul(transp(R), R);
    for (let i = 0; i < 9; i++) assert.ok(Math.abs(RtR[i] - I3[i]) < 1e-12);
    const w2 = rot3Log(R, 0.016);
    const R2 = rodrigues(w2.wx * 0.016, w2.wy * 0.016, w2.wz * 0.016);
    for (let i = 0; i < 9; i++) assert.ok(Math.abs(R[i] - R2[i]) < 1e-11);
  }

  const a = norm3([0.3, -0.4, 0.85]);
  const b = norm3([-0.5, 0.6, 0.62]);
  const P = panRotation(a, b);
  const Pa = apply(P, a);
  assert.ok(sdist(Pa, b) < 1e-12);

  // Repeated multiplication + fixSO3 stays exact across 2000 spins
  let V = V_INIT.slice();
  for (let i = 0; i < 2000; i++) {
    V = fixSO3(mul(V, rodrigues(0.03 * Math.cos(i * 0.07), -0.05, 0.02 * Math.sin(i * 0.05))));
  }
  assert.ok(Math.abs(det(V) - 1) < 1e-13);
  const VtV = mul(transp(V), V);
  for (let i = 0; i < 9; i++) assert.ok(Math.abs(VtV[i] - I3[i]) < 1e-13);
});

test('unprojectS2 maps center to north pole and stays unit length on globe and stereo charts', () => {
  const g0 = unprojectS2('globe', 1000, 800, 500, 400);
  assert.ok(g0 && sdist(g0.p, [0, 0, 1]) < 1e-14);
  assert.equal(unprojectS2('globe', 1000, 800, 5, 5), null);

  const g1 = unprojectS2('globe', 1000, 800, 620, 310);
  assert.ok(g1 && Math.abs(dot3(g1.p, g1.p) - 1) < 1e-13 && g1.p[2] > 0);

  const s0 = unprojectS2('stereo', 1000, 800, 500, 400);
  assert.ok(s0 && sdist(s0.p, [0, 0, 1]) < 1e-14);
  const s1 = unprojectS2('stereo', 1000, 800, 980, 780);
  assert.ok(s1 && Math.abs(dot3(s1.p, s1.p) - 1) < 1e-13 && s1.p[2] < 0);
});

test('baked 192x192 SDF and V_INIT match fenchel-nielsen *532 collars to < 2.5e-5 rad', async () => {
  const S = await import('../../fenchel-nielsen/src/sphere.js');
  const st = S.defaultSphere('*532');
  const sc = S.sceneSphere(st);
  const cols = S.collarsSphere(st);

  // Verify ribbon half-widths match fenchel-nielsen exactly
  for (let f = 0; f < 3; f++) {
    assert.ok(Math.abs(RIB[f] - cols[f].rib) < 1e-12, `f${f} rib mismatch: ${RIB[f]} vs ${cols[f].rib}`);
  }

  const sdf = bakeVoronoiStar532Sdf(192, 0.036);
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
    const cone = sc.cones.find((c) => c.f === f);
    assert.ok(cone, `missing cone for f=${f}`);
    let maxErr = 0;
    for (const pt of cols[f]) {
      const screenPt = apply(cone.T, pt);
      const canPt = apply(V_INIT, screenPt);
      const folded = foldToTriangleS2(canPt).p;
      const u = folded[0] / folded[2], v = folded[1] / folded[2];
      const sd = sample(u, v, f);
      maxErr = Math.max(maxErr, Math.abs(sd));
    }
    assert.ok(maxErr < 2.5e-5, `f${f} SDF error too large: ${maxErr}`);
  }

  // Verify vertex interiors have negative SDF for their own tier and near-zero mark norm
  assert.ok(sample(0, TRI_VY, 0) < -0.25, '*5 vertex should be inside f0');
  assert.ok(sample(TRI_UX, 0, 1) < -0.18, '*3 vertex should be inside f1');
  assert.ok(sample(0, 0, 2) < -0.18, '*2 vertex should be inside f2');
  assert.ok(sample(0, 0, 3) < 0.01);
  assert.ok(sample(TRI_UX, 0, 3) < 0.01);
  assert.ok(sample(0, TRI_VY, 3) < 0.01);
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
  const mon = createSyncMonitor({ android: false });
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

  const tLate = 30 * beat + 25;
  mon.clock(tLate);
  mon.handed(tLate, 6.0);
  mon.frame(tLate, { dueMs: beat, workMs: 1.0, div: 1, hz: 120 });
  assert.equal(mon.get(tLate + 1).skips, 1);
});

test('Android sync monitor counts real shown/held skips while tolerating 120->60 Hz lift-off', () => {
  const mon = createSyncMonitor({ trust: true, android: true });
  const b120 = 1000 / 120;
  const b60 = 1000 / 60;
  let t = 100;
  // 10 healthy 120 Hz frames while finger is down (handover 3.2 ms is normal on Android)
  for (let i = 0; i < 10; i++) {
    t += b120;
    const s = mon.frame(t, { dueMs: b120, workMs: 0.2, div: 1, hz: 120, hasHand: true });
    mon.handed(t, 3.2);
    mon.presented(s, t + 18);
  }
  assert.equal(mon.get(t + 1).skips, 0);
  assert.equal(mon.get(t + 1).by, 'shown');

  // Finger lifts: Chrome switches cleanly from 120 -> 60 Hz (16.7 ms steady beats)
  const sLift1 = mon.frame(t + b60, { dueMs: b120, workMs: 0.2, div: 1, hz: 120, hasHand: false });
  const sLift2 = mon.frame(t + 2 * b60, { dueMs: b60, workMs: 0.2, div: 1, hz: 60, hasHand: false });
  mon.presented(sLift1, t + b60 + 18);
  mon.presented(sLift2, t + 2 * b60 + 18);
  assert.equal(mon.get(t + 2 * b60 + 1).skips, 0, 'clean 120->60 lift-off should not count as a skip');

  // Real 24 ms held frame during 60 Hz Play MUST be counted
  const tDrop = t + 3 * b60;
  const sDrop = mon.frame(tDrop, { dueMs: b60, workMs: 0.3, div: 1, hz: 60, hasHand: false });
  mon.presented(sDrop, t + 2 * b60 + 18 + 25.0);
  assert.equal(mon.get(tDrop + 1).skips, 1, 'real 25 ms held frame must count as 1 skip');
});

test('vsync idleTick avoids false clock skips during mid-drag hand pauses while catching real drops', () => {
  const mon = createSyncMonitor({ trust: false, android: false });
  const dt = 1000 / 120;
  let t = 100;
  for (let i = 0; i < 15; i++) {
    t += dt;
    mon.clock(t);
    mon.frame(t, { dueMs: dt, workMs: 0.5, div: 1, hz: 120, hasHand: true });
  }
  assert.equal(mon.get(t + 1).skips, 0);

  // User pauses finger still for 5 frames (~42 ms) while rAF stays on-time via idleTick
  for (let i = 0; i < 5; i++) {
    t += dt;
    mon.clock(t);
    mon.idleTick(t);
  }
  // Finger resumes moving on the next on-time beat: must NOT count as a clock skip
  t += dt;
  mon.clock(t);
  mon.frame(t, { dueMs: dt, workMs: 0.5, div: 1, hz: 120, hasHand: true });
  assert.equal(mon.get(t + 1).skips, 0, 'mid-drag hand pause with on-time idleTick must not count as a skip');

  // Genuine missed beat (25 ms gap with no idleTick) MUST count
  t += 3 * dt;
  mon.clock(t);
  mon.frame(t, { dueMs: dt, workMs: 0.5, div: 1, hz: 120, hasHand: true });
  assert.equal(mon.get(t + 1).skips, 1, 'real 25 ms gap must count as 1 skip');
});

test('vsync Android direct clock excuses 60<->120 touch ramps but catches mid-120Hz drops', () => {
  const mon = createSyncMonitor({ trust: false, android: true });
  const b120 = 1000 / 120;
  const b60 = 1000 / 60;
  let t = 100;
  // Seed 120 Hz active drag
  for (let i = 0; i < 10; i++) {
    t += b120;
    mon.clock(t);
    mon.frame(t, { dueMs: b120, workMs: 0.4, div: 1, hz: 120, hasHand: true });
  }
  // Finger lifts: Chrome steps to 60 Hz coast
  t += b60; mon.clock(t); mon.frame(t, { dueMs: b120, workMs: 0.4, div: 1, hz: 120, hasHand: false });
  t += b60; mon.clock(t); mon.frame(t, { dueMs: b60, workMs: 0.4, div: 1, hz: 60, hasHand: false });
  // Finger touches down to catch while Chrome is still on its 60 Hz beat before ramping to 120 Hz
  t += b60; mon.clock(t); mon.frame(t, { dueMs: b120, workMs: 0.4, div: 1, hz: 120, hasHand: true });
  t += b60; mon.clock(t); mon.frame(t, { dueMs: b120, workMs: 0.4, div: 1, hz: 120, hasHand: true });
  assert.equal(mon.get(t + 1).skips, 0, '60<->120 touch ramp beats should not count as skips');

  // Chrome ramps back to 120 Hz during drag
  for (let i = 0; i < 5; i++) {
    t += b120;
    mon.clock(t);
    mon.frame(t, { dueMs: b120, workMs: 0.4, div: 1, hz: 120, hasHand: true });
  }
  assert.equal(mon.get(t + 1).skips, 0);

  // Genuine single dropped frame mid-120 Hz drag MUST count
  t += b60;
  mon.clock(t);
  mon.frame(t, { dueMs: b120, workMs: 0.4, div: 1, hz: 120, hasHand: true });
  assert.equal(mon.get(t + 1).skips, 1, 'real mid-120 Hz drop while dragging must count as 1 skip');
});

test('pacer 60hz lift-off alignment avoids 8.3 + 16.7 = 25 ms skip on Android 120->60 step-down', () => {
  const p = createPacer({ rate: '60hz', shutter: 1 });
  const b120 = 1000 / 120;
  const b60 = 1000 / 60;
  let t = 100;
  let lastDrawT = 0;
  // Active touch at 120 Hz -> div=2
  for (let i = 0; i < 10; i++) {
    t += b120;
    const r = p.step(t, { hasHand: true });
    if (r.draw) lastDrawT = t;
  }
  assert.equal(p.hz(), 120);
  assert.equal(p.div(), 2);
  // Ensure we just drew on the latest beat, then finger lifts before next 8.33 ms tail beat
  if (lastDrawT !== t) {
    t += b120;
    const r = p.step(t, { hasHand: true });
    assert.equal(r.draw, true);
    lastDrawT = t;
  }
  // Tail 8.33 ms beat after lift-off draws to align phase
  t += b120;
  const rTail = p.step(t, { hasHand: false });
  assert.equal(rTail.draw, true, 'lift-off tail beat should draw to prevent 25 ms gap');
  lastDrawT = t;
  // Chrome now drops to 60 Hz (+16.67 ms): gap from lastDrawT is 16.67 ms, NOT 25.0 ms!
  t += b60;
  const r60 = p.step(t, { hasHand: false });
  assert.equal(r60.draw, true);
  assert.equal(p.hz(), 60);
  assert.ok(t - lastDrawT < 18, `expected ~16.7 ms gap after lift, got ${(t - lastDrawT).toFixed(1)} ms`);
});
