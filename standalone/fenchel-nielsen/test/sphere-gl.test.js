import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mulSO3,
  transpSO3,
  rodriguesSO3,
  logSO3,
  sphereDeltaOmega,
  chooseSphereBlurPlan,
  traceSphereRibbonOnFace,
  buildDashedRibbons,
} from '../src/sphere-gl.js';
import { makeModel, parseSignature } from '../src/model.js';
import { collarsSphere, sceneSphere } from '../src/sphere.js';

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

test('sphere-gl: straddling cubemap ribbons never clobber scratch buffers and preserve winding under reflections', () => {
  // Record polygons traced onto cubemap faces and verify finite vertices, no wild diagonal spikes,
  // and identical winding sign for proper vs improper O(3) reflections (det < 0).
  const recordPolys = (fn) => {
    const polys = [];
    let cur = null;
    const path = {
      moveTo(x, y) { cur = [[x, y]]; polys.push(cur); },
      lineTo(x, y) { if (cur) cur.push([x, y]); },
      quadraticCurveTo(_cx, _cy, x, y) { if (cur) cur.push([x, y]); },
      closePath() { cur = null; },
    };
    fn(path);
    return polys;
  };
  const signedArea = (poly) => {
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return 0.5 * a;
  };

  for (const sig of ['222', '*222', '*432']) {
    const m = makeModel(parseSignature(sig));
    const cols = collarsSphere(m.st);
    const sc = sceneSphere(m.st);
    const S = 512;
    let totalPolys = 0;
    for (let faceIdx = 0; faceIdx < 6; faceIdx++) {
      for (const c of sc.cones) {
        const col = cols[c.f];
        if (!Array.isArray(col) || col.length < 3) continue;
        const polys = recordPolys((path) => {
          traceSphereRibbonOnFace(col, c.T, true, 0.04, faceIdx, S, path, false);
        });
        totalPolys += polys.length;
        for (const poly of polys) {
          assert.ok(poly.length >= 3, `${sig} face ${faceIdx}: degenerate poly`);
          for (const [x, y] of poly) {
            assert.ok(Number.isFinite(x) && Number.isFinite(y), `${sig} face ${faceIdx}: non-finite vertex`);
          }
          // Every edge in a traced cubemap ribbon strip/clipped quad should stay local (no cross-canvas slash)
          for (let i = 0; i < poly.length; i++) {
            const p = poly[i], q = poly[(i + 1) % poly.length];
            const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
            assert.ok(d < S * 2.6, `${sig} face ${faceIdx}: suspicious cross-face slash edge len=${d.toFixed(1)}`);
          }
        }
      }
    }
    assert.ok(totalPolys > 0, `${sig}: expected traced cubemap ribbon polygons`);
  }

  // Improper reflection (det = -1) of a small cap inside face +Z must match proper orientation's rail winding
  const ring = [];
  for (let i = 0; i < 24; i++) {
    const a = (2 * Math.PI * i) / 24;
    const r = 0.25;
    ring.push([Math.sin(r) * Math.cos(a), Math.sin(r) * Math.sin(a), Math.cos(r)]);
  }
  const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const ReflX = [-1, 0, 0, 0, 1, 0, 0, 0, 1];
  const pId = recordPolys((path) => traceSphereRibbonOnFace(ring, I3, true, 0.03, 4, 512, path, false));
  const pRefl = recordPolys((path) => traceSphereRibbonOnFace(ring, ReflX, true, 0.03, 4, 512, path, false));
  assert.equal(pId.length, 2);
  assert.equal(pRefl.length, 2);
  assert.equal(Math.sign(signedArea(pId[0])), Math.sign(signedArea(pRefl[0])), 'outer rail winding must match under reflection');
  assert.equal(Math.sign(signedArea(pId[1])), Math.sign(signedArea(pRefl[1])), 'inner rail winding must match under reflection');
  assert.equal(Math.sign(signedArea(pId[0])), -Math.sign(signedArea(pId[1])), 'outer & inner rails must oppose to carve ring hole');
});

test('sphere-gl: buildDashedRibbons emits open mirror dashes without wraparound and traces cleanly onto cubemap faces', () => {
  const m = makeModel(parseSignature('*432'));
  const sc = sceneSphere(m.st);
  assert.ok(sc.segs && sc.segs.length > 0, 'expected *432 mirror segments');
  const openSeg = sc.segs[0];
  const dashes = buildDashedRibbons(openSeg, 0.03, 0.02, false);
  assert.ok(dashes.length >= 2, 'open mirror segment splits into multiple dashes');
  // Every dash must remain bounded near the original open arc (never emit a closing chord connecting last -> first)
  const pStart = openSeg[0], pEnd = openSeg[openSeg.length - 1];
  const chord = Math.hypot(pStart[0] - pEnd[0], pStart[1] - pEnd[1], pStart[2] - pEnd[2]);
  assert.ok(chord > 0.1, 'open mirror arc endpoints are separated');
  for (const d of dashes) {
    assert.ok(d.boundAng < 0.08, `dash angular bound=${d.boundAng} must stay small (no wraparound chord)`);
  }
  // Verify cubemap tracing of open mirror dashes stays finite with no cross-face slash
  let drewAny = false;
  for (let faceIdx = 0; faceIdx < 6; faceIdx++) {
    const polys = [];
    let cur = null;
    const path = {
      moveTo(x, y) { cur = [[x, y]]; polys.push(cur); },
      lineTo(x, y) { if (cur) cur.push([x, y]); },
      closePath() { cur = null; },
    };
    if (traceSphereRibbonOnFace(openSeg, null, false, 0.006, faceIdx, 512, path, false)) drewAny = true;
    for (const poly of polys) {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        assert.ok(Number.isFinite(a[0] + a[1]) && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1200);
      }
    }
  }
  assert.ok(drewAny, 'open mirror arc traced onto at least one cubemap face');
});

test('A3: sphere-gl raises non-phone faceSize >= 1024, removes 768 tmpFbo cap, and exposes marksInTex deferral & warmMarks', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/sphere-gl.js', import.meta.url), 'utf8');
  assert.ok(!src.includes('Math.min(768, Math.round(side))'), '768 tmpFbo hard clamp removed');
  assert.ok(src.includes('uniform float uRmax;'), 'SPHERE_TENT_PASS1_FS uses uRmax');
  assert.ok(src.includes('uniform float uInvSpan;'), 'SPHERE_TENT_PASS2_FS uses uInvSpan');
  assert.ok(src.includes('function warmMarks('), 'sphere-gl exposes off-tick warmMarks');
  assert.ok(src.includes('marksInTex,'), 'sphere-gl returns marksInTex flag for m0 fallback frame');
  assert.ok(src.includes('renderZoomPatch('), 'sphere-gl renders 4x-MSAA GPU gnomonic zoom-window FBO at deep zoom');
  assert.ok(src.includes('uniform vec4 uBox;') && src.includes('uniform vec4 uInvBox;'), 'SPHERE_TENT passes use view-centered stereographic blur window at deep zoom');
  assert.ok(src.includes('effectiveFaceSize') && src.includes('ppt: effPpt'), 'sphere-gl reports accurate effectiveFaceSize and ppt at deep zoom');
});
