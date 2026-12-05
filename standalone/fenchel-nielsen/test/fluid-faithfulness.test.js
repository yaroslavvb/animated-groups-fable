import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THRESHOLDS,
  gradeMetric,
  combineGrades,
  octDecode,
  octEncode,
  octBasisGLSL,
  cubeDir,
  dirToCube,
  octTexelArea,
  cubeTexelArea,
  computeDivergenceMetrics,
  computeTemporalMetrics,
  computeCheckerboard,
  computeSpatialMetrics,
  computeSymmetryMetrics,
  computeConservationIntegrals,
  computeScreenSharpness,
  evaluateLiveRun,
  extractSphereStabilizers,
  pushforwardHypVel,
} from '../tools/fluid-faithfulness-metrics.mjs';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';

const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test('octahedral and cubemap solid-angle texel areas sum to exact 4π', () => {
  const N = 32;
  let octSum = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) octSum += octTexelArea(i, j, N);
  assert.ok(Math.abs(octSum - 4 * Math.PI) < 1e-10, `oct area sum ${octSum} != 4π`);

  let cubeSum = 0;
  for (let f = 0; f < 6; f++) {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) cubeSum += cubeTexelArea(f, i, j, N);
  }
  assert.ok(Math.abs(cubeSum - 4 * Math.PI) < 1e-10, `cube area sum ${cubeSum} != 4π`);
});

test('GLES 3.0 cubeDir <-> dirToCube round-trip matches to < 1e-12 across all 6 faces', () => {
  for (let f = 0; f < 6; f++) {
    for (const u of [0.05, 0.25, 0.5, 0.75, 0.95]) {
      for (const v of [0.05, 0.25, 0.5, 0.75, 0.95]) {
        const p = cubeDir(f, u, v);
        const c = dirToCube(p);
        assert.equal(c.face, f, `face mismatch for (${f}, ${u}, ${v})`);
        assert.ok(Math.abs(c.u - u) < 1e-12 && Math.abs(c.v - v) < 1e-12, `uv mismatch (${c.u},${c.v}) vs (${u},${v})`);
      }
    }
  }
});

test('T1: solid-body rotation on S² cubemap has ~0 covariant divergence, gradient flow ∇pz has div ≈ -2pz', () => {
  const N = 32;
  const omega = [0.6, 1.0, 1.6];
  const facesRot = Array.from({ length: 6 }, (_, f) => {
    const buf = new Float32Array(N * N * 4);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const p = cubeDir(f, (i + 0.5) / N, (j + 0.5) / N);
        const v = cross3(omega, p);
        const k = (j * N + i) * 4;
        buf[k] = v[0]; buf[k + 1] = v[1]; buf[k + 2] = v[2]; buf[k + 3] = 1;
      }
    }
    return buf;
  });
  const mRot = computeDivergenceMetrics({ kind: 'S', vel: { isCubemap: true, w: N, h: N, faces: facesRot } });
  assert.ok(mRot.divNormRms < 0.02, `expected solid-body divNormRms < 0.02, got ${mRot.divNormRms}`);
  assert.ok(mRot.tangencyErr < 1e-6, `expected tangencyErr < 1e-6, got ${mRot.tangencyErr}`);

  // Pure gradient field v = ∇_{S²} pz = e_z - pz * p => exact div = -2 pz, RMS(div) = 2 / sqrt(3) ≈ 1.1547
  const facesGrad = Array.from({ length: 6 }, (_, f) => {
    const buf = new Float32Array(N * N * 4);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const p = cubeDir(f, (i + 0.5) / N, (j + 0.5) / N);
        const k = (j * N + i) * 4;
        buf[k] = -p[2] * p[0]; buf[k + 1] = -p[2] * p[1]; buf[k + 2] = 1 - p[2] * p[2]; buf[k + 3] = 1;
      }
    }
    return buf;
  });
  const mGrad = computeDivergenceMetrics({ kind: 'S', vel: { isCubemap: true, w: N, h: N, faces: facesGrad } });
  assert.ok(mGrad.divNormRms > 0.95, `gradient field should have high divNormRms ≈ √2, got ${mGrad.divNormRms}`);
  assert.ok(Math.abs(mGrad.divMax - 2.0) < 0.1, `gradient field max|div| should be ≈ 2.0, got ${mGrad.divMax}`);
});

test('T1: exact Taylor–Green vortex on E² (including skewed hex lattice) and ψ-vortex on H² have ~0 divergence', () => {
  // E² skewed lattice (333 hexagonal torus)
  const domE = buildFluidDomain(makeModel(parseSignature('333')));
  const N = 64;
  const bufE = new Float32Array(N * N * 4);
  const [e1, e2] = [domE.e1, domE.e2];
  const detE = e1[0] * e2[1] - e1[1] * e2[0];
  // Streamfunction ψ(u,v) = cos(2πu) + cos(2πv) + cos(2π(u+v)) -> world velocity v = (∂ψ/∂y, -∂ψ/∂x)
  // Using ∂/∂x = a ∂/∂u + c ∂/∂v, ∂/∂y = b ∂/∂u + d ∂/∂v:
  const [a, b, c, d] = domE.inv;
  for (let j = 0; j < N; j++) {
    const v = (j + 0.5) / N;
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N;
      const dpu = -2 * Math.PI * (Math.sin(2 * Math.PI * u) + Math.sin(2 * Math.PI * (u + v)));
      const dpv = -2 * Math.PI * (Math.sin(2 * Math.PI * v) + Math.sin(2 * Math.PI * (u + v)));
      const vx = b * dpu + d * dpv;
      const vy = -(a * dpu + c * dpv);
      const k = (j * N + i) * 4;
      bufE[k] = vx; bufE[k + 1] = vy;
    }
  }
  const mE = computeDivergenceMetrics({ kind: 'E', vel: { isCubemap: false, w: N, h: N, data: bufE }, geom: { inv: domE.inv, frieze: false } });
  assert.ok(mE.divNormRms < 0.01, `expected hex E² divNormRms < 0.01, got ${mE.divNormRms}`);
  const intE = computeConservationIntegrals({ kind: 'E', vel: { isCubemap: false, w: N, h: N, data: bufE }, geom: { e1, e2 } });
  assert.ok(Math.abs(intE.area - Math.abs(detE)) < 1e-6);

  // H² streamfunction ψ(x,y) = exp(-((x-0.1)^2 + (y+0.05)^2) / (2*0.2^2)) -> vx = (1/λ) ∂y ψ, vy = -(1/λ) ∂x ψ
  const bufH = new Float32Array(N * N * 4);
  const domCenter = [0, 0], domHalf = [0.75, 0.75];
  const sig2 = 0.2 * 0.2;
  for (let j = 0; j < N; j++) {
    const y = domCenter[1] + (((j + 0.5) / N) * 2 - 1) * domHalf[1];
    for (let i = 0; i < N; i++) {
      const x = domCenter[0] + (((i + 0.5) / N) * 2 - 1) * domHalf[0];
      const rx = x - 0.1, ry = y + 0.05;
      const psi = Math.exp(-(rx * rx + ry * ry) / (2 * sig2));
      const dpx = -(rx / sig2) * psi;
      const dpy = -(ry / sig2) * psi;
      const lam = 2 / (1 - Math.min(0.985, x * x + y * y));
      const k = (j * N + i) * 4;
      bufH[k] = dpy / lam;
      bufH[k + 1] = -dpx / lam;
    }
  }
  const mH = computeDivergenceMetrics({ kind: 'H', vel: { isCubemap: false, w: N, h: N, data: bufH }, geom: { domCenter, domHalf } });
  assert.ok(mH.divNormRms < 0.01, `expected H² ψ-vortex divNormRms < 0.01, got ${mH.divNormRms}`);
});

test('T2: temporal metrics distinguish smooth drift, period-2 Nyquist oscillation, and period-4 pulsing', () => {
  const N = 64, K = 8;
  // 1. Smooth linear advection: f(t) = 1 + 0.1 * t => d1/d2 = 0.5, nyquist = 0, p2Frac = 0
  const smooth = Array.from({ length: K }, (_, t) => {
    const a = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) { a[i * 4] = 1 + 0.1 * t; a[i * 4 + 1] = -0.5 + 0.05 * t; }
    return a;
  });
  const mSmooth = computeTemporalMetrics(smooth, { channels: 2 });
  assert.ok(Math.abs(mSmooth.d1OverD2 - 0.5) < 1e-5, `smooth d1/d2=${mSmooth.d1OverD2}`);
  assert.ok(mSmooth.nyquistPower < 1e-6);
  assert.equal(mSmooth.p2Frac, 0);

  // 2. Pure period-2 oscillation: f(t) = (-1)^t => nyquist = 1.0, p2Frac = 1.0, d1/d2 >> 1
  const p2 = Array.from({ length: K }, (_, t) => {
    const a = new Float32Array(N * 4);
    const s = t % 2 === 0 ? 1 : -1;
    for (let i = 0; i < N; i++) { a[i * 4] = s; a[i * 4 + 1] = -0.5 * s; }
    return a;
  });
  const mP2 = computeTemporalMetrics(p2, { channels: 2 });
  assert.ok(mP2.d1OverD2 > 1e5);
  assert.ok(Math.abs(mP2.nyquistPower - 1.0) < 1e-6);
  assert.equal(mP2.p2Frac, 1.0);
  assert.equal(mP2.reversalRate, 1.0);
  assert.ok(Math.abs(mP2.dftP2Power - 1.0) < 1e-6);

  // 3. Period-4 pulsing (like TUNE.every = 4 well): f(t) = cos(π t / 2) => p4Power = 1.0, dftP2Power = 0
  const p4 = Array.from({ length: K }, (_, t) => {
    const a = new Float32Array(N * 4);
    const s = Math.cos((Math.PI * t) / 2);
    for (let i = 0; i < N; i++) a[i * 4] = s;
    return a;
  });
  const mP4 = computeTemporalMetrics(p4, { channels: 1 });
  assert.ok(Math.abs(mP4.p4Power - 1.0) < 1e-6, `expected p4Power ≈ 1, got ${mP4.p4Power}`);
  assert.ok(mP4.dftP2Power < 1e-6);
});

test('T3: checkerboard detector scores 1.0 on (-1)^(i+j) and < 0.03 on smooth waves; seam detector catches cuts', () => {
  const N = 32;
  const cb = new Float32Array(N * N * 4);
  const sw = new Float32Array(N * N * 4);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = (j * N + i) * 4;
      cb[k] = (i + j) % 2 === 0 ? 1 : -1;
      sw[k] = Math.sin((2 * Math.PI * i) / N) * Math.cos((2 * Math.PI * j) / N);
    }
  }
  assert.ok(Math.abs(computeCheckerboard({ isCubemap: false, w: N, h: N, data: cb }, { channels: 1, wrapX: true, wrapY: true }).ratio - 1.0) < 1e-6);
  assert.ok(computeCheckerboard({ isCubemap: false, w: N, h: N, data: sw }, { channels: 1, wrapX: true, wrapY: true }).ratio < 0.03);

  // Broken periodic seam on E²: ramp x ∈ [0, 1) has jump 1 at i = N-1 -> 0 vs 1/N in interior -> seamRatio ≈ N!
  const ramp = new Float32Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) ramp[(j * N + i) * 4] = i / N;
  const spBroken = computeSpatialMetrics({ kind: 'E', vel: { isCubemap: false, w: N, h: N, data: ramp }, geom: { frieze: false } });
  assert.ok(spBroken.seamRatioVel > 10, `expected broken seamRatio > 10, got ${spBroken.seamRatioVel}`);
});

test('T4: orbifold symmetry & stabilizer checks pass on equivariant flow and fail on symmetry-breaking flow', () => {
  // Spherical 2*2 (D_2d, order 8: reflections across x=±y and 2-fold rotations)
  const domS = buildFluidDomain(makeModel(parseSignature('2*2')));
  const { mirrors, axes } = extractSphereStabilizers(domS.group);
  assert.ok(mirrors.length >= 2, `2*2 should have >= 2 mirror planes, got ${mirrors.length}`);
  assert.ok(axes.length >= 3, `2*2 should have >= 3 rotation axes, got ${axes.length}`);

  // Build an exact G-equivariant tangent velocity field on S² cubemap by group-averaging a smooth base field!
  const N = 24;
  const baseV = (p) => {
    const raw = [p[1] * p[2], -p[0] * p[2] + 0.3 * p[0] * p[1], p[0] * p[0] - p[1] * p[1]];
    const d = dot3(raw, p);
    return [raw[0] - d * p[0], raw[1] - d * p[1], raw[2] - d * p[2]];
  };
  const symV = (p) => {
    let sx = 0, sy = 0, sz = 0;
    for (const g of domS.group) {
      // g^T p
      const q = [g[0] * p[0] + g[3] * p[1] + g[6] * p[2], g[1] * p[0] + g[4] * p[1] + g[7] * p[2], g[2] * p[0] + g[5] * p[1] + g[8] * p[2]];
      const vq = baseV(q);
      // g vq
      sx += g[0] * vq[0] + g[1] * vq[1] + g[2] * vq[2];
      sy += g[3] * vq[0] + g[4] * vq[1] + g[5] * vq[2];
      sz += g[6] * vq[0] + g[7] * vq[1] + g[8] * vq[2];
    }
    const invG = 1 / domS.group.length;
    return [sx * invG, sy * invG, sz * invG];
  };
  const facesSym = Array.from({ length: 6 }, (_, f) => {
    const buf = new Float32Array(N * N * 4);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const p = cubeDir(f, (i + 0.5) / N, (j + 0.5) / N);
      const v = symV(p);
      const k = (j * N + i) * 4;
      buf[k] = v[0]; buf[k + 1] = v[1]; buf[k + 2] = v[2]; buf[k + 3] = 1;
    }
    return buf;
  });
  const t4Good = computeSymmetryMetrics({ kind: 'S', vel: { isCubemap: true, w: N, h: N, faces: facesSym }, geom: { group: domS.group } });
  assert.ok(t4Good.symVelErr < 0.03, `expected equivariant symVelErr < 0.03, got ${t4Good.symVelErr}`);
  assert.ok(t4Good.mirrorFluxErr < 0.03, `expected equivariant mirrorFluxErr < 0.03, got ${t4Good.mirrorFluxErr}`);
  assert.ok(t4Good.coneVelErr < 0.05, `expected equivariant coneVelErr < 0.05, got ${t4Good.coneVelErr}`);

  // Non-equivariant flow (rigid rotation around x-axis breaks 2*2 symmetry!)
  const facesBad = Array.from({ length: 6 }, (_, f) => {
    const buf = new Float32Array(N * N * 4);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const p = cubeDir(f, (i + 0.5) / N, (j + 0.5) / N);
      const v = cross3([1, 0.3, 0.2], p);
      const k = (j * N + i) * 4;
      buf[k] = v[0]; buf[k + 1] = v[1]; buf[k + 2] = v[2]; buf[k + 3] = 1;
    }
    return buf;
  });
  const t4Bad = computeSymmetryMetrics({ kind: 'S', vel: { isCubemap: true, w: N, h: N, faces: facesBad }, geom: { group: domS.group } });
  assert.ok(t4Bad.symVelErr > 0.5, `expected broken symVelErr > 0.5, got ${t4Bad.symVelErr}`);
});

test('gradeMetric and evaluateLiveRun compute exact margins and PASS/WARN/FAIL verdicts', () => {
  const gPass = gradeMetric('divNormRms', 0.10);
  assert.equal(gPass.status, 'PASS');
  assert.ok(gPass.margin > 0.7);
  const gWarn = gradeMetric('divNormRms', 0.30);
  assert.equal(gWarn.status, 'WARN');
  assert.ok(gWarn.margin > 0 && gWarn.margin < 0.5);
  const gFail = gradeMetric('divNormRms', 0.80);
  assert.equal(gFail.status, 'FAIL');
  assert.ok(Math.abs(gFail.ratio - 2.0) < 1e-9);
  assert.ok(Math.abs(gFail.margin - -1.0) < 1e-9);

  const v = evaluateLiveRun({
    t1: { divNormRms: 0.1, divNormMax: 3.0, tangencyErr: 0, speedClampFrac: 0, nanCount: 0 },
    t2Vel: { d1OverD2: 0.52, nyquistPower: 0.03, p2Frac: 0.005 },
    t2Div: { nyquistPower: 0.05 },
    t2Screen: { d1OverD2: 0.54, nyquistPower: 0.04, p2Frac: 0.005, p4Frac: 0, p4MaxAmp: 0 },
    t3: { checkerVel: 0.02, checkerPress: 0.05, seamRatioVel: 1.1, seamRatioDye: 1.2 },
    t4: { symVelErr: 0.02, symDyeErr: 0.02, mirrorFluxErr: 0.01, coneVelErr: 0.03 },
    screen: { centerDyePxP90: 1.2, dyePxP90: 1.5, centerSimPxP90: 3.8, visibleDeadFrac: 0 },
  });
  assert.equal(v.overall.status, 'PASS');
  assert.equal(v.screenVerdict.status, 'PASS');
  assert.ok(v.overall.margin > 0.5);
  assert.equal(Object.keys(THRESHOLDS).length > 20, true);
});

test('T2 & T3 screen-space detectors catch 15 Hz 1:3 strobe and center-vs-rim blurriness', () => {
  // Exact 1:3 duty-cycle 15 Hz strobe signal from oscillate.mov: [165, 231, 231, 231] repeated 3 cycles (12 frames)
  const K = 12, N = 32;
  const strobe = Array.from({ length: K }, (_, t) => {
    const a = new Uint8Array(N * 4);
    const g = (t % 4 === 0) ? 165 : 231;
    for (let i = 0; i < N; i++) { a[i * 4] = 100; a[i * 4 + 1] = g; a[i * 4 + 2] = 200; a[i * 4 + 3] = 255; }
    return a;
  });
  const ms = computeTemporalMetrics(strobe, { stride: 4, channels: 3, noiseFloor: 1.5, p4AmpFloor: 3.0 });
  assert.equal(ms.p4Frac, 1.0, `expected p4Frac=1.0, got ${ms.p4Frac}`);
  assert.ok(ms.p4MaxAmp > 25 && ms.p4MaxAmp < 40, `expected p4MaxAmp ≈ 33, got ${ms.p4MaxAmp}`);

  // Screen sharpness: sharp high-frequency checkerboard in rim, smooth low-frequency blur in center -> centerToRimSharpness < 0.3
  const W = 128, H = 128;
  const img = new Uint8Array(W * H * 4);
  const cx = W / 2, cy = H / 2, R = 0.45 * W;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const rn = Math.hypot(x - cx, y - cy) / R;
    const val = rn < 0.5
      ? Math.round(128 + 80 * Math.sin(x * 0.08) * Math.cos(y * 0.08))   // blurry low-freq in center
      : Math.round(128 + 80 * Math.sin(x * 0.85) * Math.cos(y * 0.85));  // crisp high-freq in rim
    const k = (y * W + x) * 4;
    img[k] = val; img[k + 1] = val; img[k + 2] = val; img[k + 3] = 255;
  }
  const sh = computeScreenSharpness(img, W, H, 'H', 'disc');
  assert.ok(sh.centerToRimSharpness < 0.3, `expected blurry center ratio < 0.3, got ${sh.centerToRimSharpness}`);
});
