import test from 'node:test';
import assert from 'node:assert/strict';

import {
  findBalancedBoundaryFromBuffer,
  computeDiveSteeringFromBuffer,
  computeFluidSplit,
  computeBoxCountingDimension,
  computeScalarSpectrum,
  computeGradientKurtosis,
  analyzePhiField,
} from '../src/stats.js';

function makeSeededRng(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function gaussianPair(rng) {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  const mag = Math.sqrt(-2 * Math.log(u1));
  return [mag * Math.cos(2 * Math.PI * u2), mag * Math.sin(2 * Math.PI * u2)];
}

function ifft1d(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (2 * Math.PI) / len;
    const wLenR = Math.cos(ang);
    const wLenI = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wR = 1;
      let wI = 0;
      for (let j = 0; j < half; j++) {
        const uIdx = i + j;
        const vIdx = uIdx + half;
        const vRe = re[vIdx] * wR - im[vIdx] * wI;
        const vIm = re[vIdx] * wI + im[vIdx] * wR;
        re[vIdx] = re[uIdx] - vRe;
        im[vIdx] = im[uIdx] - vIm;
        re[uIdx] += vRe;
        im[uIdx] += vIm;
        const nextR = wR * wLenR - wI * wLenI;
        wI = wR * wLenI + wI * wLenR;
        wR = nextR;
      }
    }
  }
}

// Synthesize an isotropic 2D Gaussian random field with shell-integrated E(k) ~ k^(-alpha)
function synthesizePowerLawGRF(N, alpha, seed = 42) {
  const rng = makeSeededRng(seed);
  const re = new Float64Array(N * N);
  const im = new Float64Array(N * N);
  // In 2D, shell integral E(k) ~ 2*pi*k * |phi_hat(k)|^2 ~ k^(-alpha)
  // => |phi_hat(k)| ~ k^(-(alpha + 1) / 2)
  const ampExp = -(alpha + 1) * 0.5;

  for (let y = 0; y < N; y++) {
    const ky = y <= N / 2 ? y : y - N;
    for (let x = 0; x < N; x++) {
      const kx = x <= N / 2 ? x : x - N;
      const k = Math.hypot(kx, ky);
      if (k < 1) continue;
      // Only fill half-plane and enforce Hermitian conjugate symmetry
      const cy = (N - y) % N;
      const cx = (N - x) % N;
      const idx = y * N + x;
      const cIdx = cy * N + cx;
      if (idx > cIdx) continue;
      const amp = Math.pow(k, ampExp);
      if (idx === cIdx) {
        const [g] = gaussianPair(rng);
        re[idx] = g * amp;
        im[idx] = 0;
      } else {
        const [g1, g2] = gaussianPair(rng);
        re[idx] = g1 * amp;
        im[idx] = g2 * amp;
        re[cIdx] = re[idx];
        im[cIdx] = -im[idx];
      }
    }
  }

  const rowR = new Float64Array(N);
  const rowI = new Float64Array(N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      rowR[x] = re[y * N + x];
      rowI[x] = im[y * N + x];
    }
    ifft1d(rowR, rowI);
    for (let x = 0; x < N; x++) {
      re[y * N + x] = rowR[x];
      im[y * N + x] = rowI[x];
    }
  }
  const colR = new Float64Array(N);
  const colI = new Float64Array(N);
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) {
      colR[y] = re[y * N + x];
      colI[y] = im[y * N + x];
    }
    ifft1d(colR, colI);
    for (let y = 0; y < N; y++) {
      re[y * N + x] = colR[y];
      im[y * N + x] = colI[y];
    }
  }
  return re;
}

test('findBalancedBoundaryFromBuffer selects 50/50 fractal branch over isolated decoy droplet', () => {
  const w = 128;
  const h = 128;

  // Pure fluid A -> not found
  const pureA = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    pureA[i * 4] = 255;
    pureA[i * 4 + 3] = 255;
  }
  assert.equal(findBalancedBoundaryFromBuffer(pureA, w, h).found, false);

  // Buffer with an isolated decoy droplet at (24, 96) inside pure fluid B,
  // and a rich 50/50 wavy boundary running horizontally at y = 40 (v ~ 0.31)
  const buf = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let phi;
      const distDrop = Math.hypot(x - 24, y - 96);
      if (y < 64) {
        // 50/50 wavy fractal-like interface around y = 36 + 8*sin(x*0.35) + 4*cos(x*0.8)
        const ifaceY = 36 + 8 * Math.sin(x * 0.35) + 4 * Math.cos(x * 0.8);
        phi = Math.tanh((ifaceY - y) / 1.5);
      } else if (distDrop < 8) {
        // Isolated decoy droplet of fluid A inside fluid B (phi = -1)
        phi = Math.tanh((8 - distDrop) / 1.2);
      } else {
        phi = -1;
      }
      const fA = 0.5 + 0.5 * phi;
      const zc = Math.max(0, 1 - phi * phi);
      const idx = (y * w + x) * 4;
      buf[idx] = Math.round(fA * 255);
      buf[idx + 1] = Math.round(zc * 255);
      buf[idx + 2] = 0;
      buf[idx + 3] = 255;
    }
  }

  const res = findBalancedBoundaryFromBuffer(buf, w, h);
  assert.equal(res.found, true);
  // Should lock onto the 50/50 wavy branch (y ~ 36, v < 0.45), NOT the decoy droplet at y = 96 (v = 0.75)
  assert.ok(res.v < 0.45, `expected v on 50/50 branch (< 0.45), got v=${res.v}`);
  assert.ok(res.balanceFA > 0.75, `expected strong balanceFA, got ${res.balanceFA}`);
  assert.ok(res.balanceFA2 > 0.75, `expected strong balanceFA2, got ${res.balanceFA2}`);
  assert.ok(res.score > 0.2);
});

test('computeFluidSplit detects crisp 50/50 bimodality vs gray washout and pure single fluid', () => {
  const w = 64;
  const h = 64;
  const splitField = new Float32Array(w * h);
  const washout = new Float32Array(w * h);
  const pureA = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      splitField[y * w + x] = x < w / 2 ? 1.0 : -1.0;
      washout[y * w + x] = 0.0;
      pureA[y * w + x] = 1.0;
    }
  }

  const s1 = computeFluidSplit(splitField, w, h);
  assert.ok(Math.abs(s1.fracA - 0.5) < 1e-6);
  assert.ok(Math.abs(s1.fracB - 0.5) < 1e-6);
  assert.equal(s1.mixedFrac, 0);
  assert.ok(Math.abs(s1.bimodality - 1.0) < 1e-6);

  const s2 = computeFluidSplit(washout, w, h);
  assert.equal(s2.mixedFrac, 1.0);
  assert.equal(s2.bimodality, 0.0);

  const s3 = computeFluidSplit(pureA, w, h);
  assert.equal(s3.fracA, 1.0);
  assert.equal(s3.fracB, 0.0);
  assert.equal(s3.bimodality, 0.0);
});

test('computeBoxCountingDimension yields D_f ~ 1.0 for straight line and D_f > 1.2 for Koch-like curve', () => {
  const w = 256;
  const h = 256;

  // Straight diagonal line interface
  const lineField = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      lineField[y * w + x] = y >= x ? 1.0 : -1.0;
    }
  }
  const lineRes = computeBoxCountingDimension(lineField, w, h);
  assert.ok(lineRes.dimension > 0.94 && lineRes.dimension < 1.06, `expected D_f ~ 1.0, got ${lineRes.dimension}`);
  assert.ok(lineRes.r2 > 0.99);

  // Generate a 4-iteration Koch curve via midpoint displacement polygon, fill below curve as +1, above as -1
  function kochPoints(x0, y0, x1, y1, depth, out) {
    if (depth === 0) {
      out.push([x1, y1]);
      return;
    }
    const dx = x1 - x0;
    const dy = y1 - y0;
    const ax = x0 + dx / 3;
    const ay = y0 + dy / 3;
    const bx = x0 + (2 * dx) / 3;
    const by = y0 + (2 * dy) / 3;
    const px = 0.5 * (x0 + x1) + (Math.sqrt(3) / 6) * dy;
    const py = 0.5 * (y0 + y1) - (Math.sqrt(3) / 6) * dx;
    kochPoints(x0, y0, ax, ay, depth - 1, out);
    kochPoints(ax, ay, px, py, depth - 1, out);
    kochPoints(px, py, bx, by, depth - 1, out);
    kochPoints(bx, by, x1, y1, depth - 1, out);
  }

  const pts = [[0, h * 0.65]];
  kochPoints(0, h * 0.65, w - 1, h * 0.65, 5, pts);
  const kochField = new Float32Array(w * h).fill(1.0);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let s = 0; s <= steps; s++) {
      const x = Math.round(x0 + ((x1 - x0) * s) / steps);
      const y = Math.round(y0 + ((y1 - y0) * s) / steps);
      if (x >= 0 && x < w && y >= 0 && y < h) {
        kochField[y * w + x] = -1.0;
      }
    }
  }

  const kochRes = computeBoxCountingDimension(kochField, w, h);
  assert.ok(kochRes.dimension > 1.2 && kochRes.dimension < 1.38, `expected Koch D_f > 1.2, got ${kochRes.dimension}`);
  assert.ok(kochRes.r2 > 0.98, `expected high R^2 on Koch curve, got ${kochRes.r2}`);
});

test('computeScalarSpectrum recovers slope ~2 on smooth step and ~5/3 on k^-5/3 GRF', () => {
  const N = 128;

  // 1. Smooth centered tanh step across x = N/2 -> 1D step spectrum k^-2 => slope ~ 2.0
  const stepField = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      stepField[y * N + x] = Math.tanh((x - (N * 0.5 - 0.5)) / 0.25);
    }
  }
  const stepSpec = computeScalarSpectrum(stepField, N, N);
  assert.ok(
    stepSpec.slope > 1.75 && stepSpec.slope < 2.25,
    `expected smooth step slope ~ 2.0, got ${stepSpec.slope}`
  );
  assert.ok(stepSpec.r2 > 0.95);

  // 2. k^-5/3 isotropic Gaussian random field -> slope ~ 1.67
  const grf = synthesizePowerLawGRF(N, 5 / 3, 2026);
  const grfSpec = computeScalarSpectrum(grf, N, N);
  assert.ok(
    grfSpec.slope > 1.45 && grfSpec.slope < 1.9,
    `expected k^-5/3 GRF slope ~ 1.67, got ${grfSpec.slope}`
  );
  assert.ok(grfSpec.r2 > 0.90, `expected high spectral fit R^2, got ${grfSpec.r2}`);

  // Gradient kurtosis on GRF should be ~ 3.0 (Gaussian baseline)
  const grfKurt = computeGradientKurtosis(grf, N, N);
  assert.ok(
    grfKurt.kurtosis > 2.4 && grfKurt.kurtosis < 3.6,
    `expected Gaussian kurtosis ~ 3.0, got ${grfKurt.kurtosis}`
  );

  // Intermittency on sharp step should be >> 3.0
  const stepKurt = computeGradientKurtosis(stepField, N, N);
  assert.ok(stepKurt.kurtosis > 8.0, `expected intermittent step kurtosis > 8, got ${stepKurt.kurtosis}`);

  // Full analyzePhiField wrapper
  const full = analyzePhiField(grf, N, N);
  assert.ok(full.split && full.fractal && full.spectrum && full.intermittency);
});

test('findBalancedBoundaryFromBuffer prefers macro 50/50 dipole over fine-scale filament soup', () => {
  const w = 128;
  const h = 128;
  const buf = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let phi;
      if (y < 56) {
        // Fine-scale checkerboard/filament soup with 50/50 average but high zero-crossing density and ~0 macro dipole
        phi = Math.sin(x * 1.1) * Math.sin(y * 1.1) >= 0 ? 0.35 : -0.35;
      } else {
        // Clean macro 50/50 wavy dipole interface centered around y = 92 (v ~ 0.72)
        const ifaceY = 92 + 4 * Math.sin(x * 0.2);
        phi = Math.tanh((ifaceY - y) / 1.5);
      }
      const fA = 0.5 + 0.5 * phi;
      const zc = Math.max(0, 1 - phi * phi);
      const idx = (y * w + x) * 4;
      buf[idx] = Math.round(fA * 255);
      buf[idx + 1] = Math.round(zc * 255);
      buf[idx + 2] = 0;
      buf[idx + 3] = 255;
    }
  }

  const res = findBalancedBoundaryFromBuffer(buf, w, h);
  assert.equal(res.found, true);
  assert.ok(res.v > 0.55, `expected tracker to prefer macro dipole branch (v > 0.55), got v=${res.v}`);
  assert.ok(res.balanceFA > 0.65, `expected strong balanceFA, got ${res.balanceFA}`);
});

test('computeDiveSteeringFromBuffer persists smoothly on chosen eddy and rescues from pure fluid', () => {
  const w = 64;
  const h = 64;

  // Case 1: Two competing symmetric 50/50 fractal boundaries at x ~ 20 (u ~ 0.31) and x ~ 44 (u ~ 0.69)
  const twoEddies = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let phi;
      if (x < w * 0.5) {
        const ifaceX = 20 + 2.5 * Math.sin(y * 0.45);
        phi = Math.tanh((ifaceX - x) / 1.2);
      } else {
        const ifaceX = 44 + 2.5 * Math.sin(y * 0.45);
        phi = Math.tanh((x - ifaceX) / 1.2);
      }
      const fA = 0.5 + 0.5 * phi;
      const zc = Math.max(0, 1 - phi * phi);
      const idx = (y * w + x) * 4;
      twoEddies[idx] = Math.round(fA * 255);
      twoEddies[idx + 1] = Math.round(zc * 255);
      twoEddies[idx + 2] = 0;
      twoEddies[idx + 3] = 255;
    }
  }
  const stayLeft = computeDiveSteeringFromBuffer(twoEddies, w, h, { u: 0.31, v: 0.50 });
  assert.equal(stayLeft.found, true);
  assert.equal(stayLeft.emergency, false);
  assert.ok(stayLeft.u < 0.45, `expected persistence on left eddy (u < 0.45), got u=${stayLeft.u}`);

  const stayRight = computeDiveSteeringFromBuffer(twoEddies, w, h, { u: 0.69, v: 0.50 });
  assert.equal(stayRight.found, true);
  assert.ok(stayRight.u > 0.55, `expected persistence on right eddy (u > 0.55), got u=${stayRight.u}`);

  // Case 2: Solid single fluid in core & right (> 85% fluid A), boundary only near x ~ 8 (u ~ 0.125)
  const pureRescue = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ifaceX = 8 + 1.5 * Math.sin(y * 0.4);
      const phi = Math.tanh((x - ifaceX) / 1.0);
      const fA = 0.5 + 0.5 * phi;
      const zc = Math.max(0, 1 - phi * phi);
      const idx = (y * w + x) * 4;
      pureRescue[idx] = Math.round(fA * 255);
      pureRescue[idx + 1] = Math.round(zc * 255);
      pureRescue[idx + 2] = 0;
      pureRescue[idx + 3] = 255;
    }
  }
  const rescued = computeDiveSteeringFromBuffer(pureRescue, w, h, { u: 0.65, v: 0.50 });
  assert.equal(rescued.found, true);
  assert.equal(rescued.emergency, true);
  assert.ok(rescued.u < 0.40, `expected emergency rescue steering toward u < 0.40, got u=${rescued.u}`);
});
