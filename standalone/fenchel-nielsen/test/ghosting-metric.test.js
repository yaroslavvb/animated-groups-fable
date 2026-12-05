import test from 'node:test';
import assert from 'node:assert/strict';

import {
  srgbByteToLin,
  kellyWatsonWeight,
  extractStripProfiles,
  estimateHorizontalShift,
  simulateRetina,
  rmsErrorPct,
  measureBrightLineImprints,
  evaluateMotionFrames,
  GHOSTING_SCENARIOS,
} from '../tools/perf/ghosting-metric.mjs';

function makeMovingWhiteLineFrames({
  width = 400,
  numFrames = 8,
  frameMs = 1000 / 60,
  speedPxPerFrame = 24,
  lineWidthPx = 1.6,
  shutter = 'sharp', // 'sharp' | 'box' | 'tent' | 'comb8'
  subSamples = 1,
}) {
  const frames = [];
  const totalSteps = numFrames * subSamples;
  const dtMs = frameMs / subSamples;
  const xStart = 80;
  const bg = 0.02;

  const evalLine = (x, xc) => {
    const d = Math.abs(x - xc);
    return bg + (1 - bg) * Math.exp(-0.5 * (d / (0.5 * lineWidthPx)) ** 2);
  };

  for (let i = 0; i < totalSteps; i++) {
    const t0 = i * dtMs;
    const t1 = (i + 1) * dtMs;
    const xc = xStart + (t0 / frameMs) * speedPxPerFrame;
    const lum = new Float32Array(width);
    const white = new Float32Array(width);

    for (let x = 0; x < width; x++) {
      let v = 0;
      if (shutter === 'sharp') {
        v = evalLine(x, xc);
      } else if (shutter === 'comb8') {
        // 8 discrete taps over [0, T] -> classic multi-imprint comb ghosting
        for (let k = 0; k < 8; k++) {
          v += evalLine(x, xc + ((k + 0.5) / 8) * speedPxPerFrame);
        }
        v /= 8;
      } else if (shutter === 'box') {
        const N = 64;
        for (let k = 0; k < N; k++) {
          v += evalLine(x, xc + ((k + 0.5) / N) * speedPxPerFrame);
        }
        v /= N;
      } else if (shutter === 'tent') {
        // Sinc^2 linear tent kernel on [-0.5T, +1.5T] centered at +0.5T (partition of unity!)
        const N = 64;
        let wSum = 0;
        for (let k = 0; k < N; k++) {
          const u = -0.5 + 2 * ((k + 0.5) / N); // [-0.5, 1.5]
          const w = Math.max(0, 1 - Math.abs(u - 0.5));
          v += w * evalLine(x, xc + u * speedPxPerFrame);
          wSum += w;
        }
        v /= wSum;
      }
      lum[x] = v;
      white[x] = v;
    }
    frames.push({ startMs: t0, endMs: t1, lum, white });
  }
  return frames;
}

test('ghosting-metric: sRGB-to-linear and Kelly-Watson temporal kernel properties', () => {
  assert.equal(srgbByteToLin(0), 0);
  assert.ok(Math.abs(srgbByteToLin(255) - 1) < 1e-6);
  assert.ok(srgbByteToLin(128) > 0.20 && srgbByteToLin(128) < 0.23, 'mid-gray linearizes near 0.215');

  assert.equal(kellyWatsonWeight(0), 0);
  assert.equal(kellyWatsonWeight(-5), 0);
  assert.ok(Math.abs(kellyWatsonWeight(15, 15) - 1) < 1e-9, 'peaks at 1.0 when age = tau0');
  assert.ok(kellyWatsonWeight(60, 15) < 0.25, 'decays smoothly by 60 ms');
});

test('ghosting-metric: detects severe multi-imprint ghosting on unblurred & 8-tap comb white lines, and zero ghosting on tent shutter', () => {
  const speed = 28;
  const ref = makeMovingWhiteLineFrames({ speedPxPerFrame: speed, shutter: 'sharp', subSamples: 16 });
  const sharp60 = makeMovingWhiteLineFrames({ speedPxPerFrame: speed, shutter: 'sharp', subSamples: 1 });
  const comb8 = makeMovingWhiteLineFrames({ speedPxPerFrame: speed, shutter: 'comb8', subSamples: 1 });
  const box60 = makeMovingWhiteLineFrames({ speedPxPerFrame: speed, shutter: 'box', subSamples: 1 });
  const tent60 = makeMovingWhiteLineFrames({ speedPxPerFrame: speed, shutter: 'tent', subSamples: 1 });

  const speedPxMs = speed / (1000 / 60);
  const mSharp = evaluateMotionFrames(sharp60, ref, { speedPxMs });
  const mComb = evaluateMotionFrames(comb8, ref, { speedPxMs });
  const mBox = evaluateMotionFrames(box60, ref, { speedPxMs });
  const mTent = evaluateMotionFrames(tent60, ref, { speedPxMs });

  // Unblurred 60 Hz moving white line must produce multiple distinct retinal imprints & high SGI error
  assert.ok(mSharp.retinalImprints >= 3, `expected >= 3 sharp retinal imprints, got ${mSharp.retinalImprints}`);
  assert.ok(mSharp.retinalValleyPct > 60, `expected stark dark valleys > 60%, got ${mSharp.retinalValleyPct}%`);
  assert.ok(mSharp.whiteSgiPct > 50, `expected high white SGI > 50%, got ${mSharp.whiteSgiPct}%`);

  // 8-tap discrete comb shutter must catch intra-frame copies!
  assert.ok(mComb.singleCopies >= 4, `expected >= 4 single-frame comb copies on 8-tap, got ${mComb.singleCopies}`);

  // Continuous tent shutter must eliminate multi-imprints and beat box, comb8 & sharp decisively
  assert.equal(mTent.singleCopies, 1, `tent single-frame must have 1 streak, got ${mTent.singleCopies}`);
  assert.equal(mTent.retinalImprints, 1, `tent retinal profile must have 1 smooth streak, got ${mTent.retinalImprints}`);
  assert.equal(mTent.retinalValleyPct, 0, `tent must have 0% valley modulation, got ${mTent.retinalValleyPct}%`);
  assert.ok(mTent.whiteSgiPct < 28, `tent whiteSGI must be < 28%, got ${mTent.whiteSgiPct}%`);
  assert.ok(mTent.whiteSgiPct < mBox.whiteSgiPct, `tent (${mTent.whiteSgiPct}%) should beat box (${mBox.whiteSgiPct}%)`);
  assert.ok(mTent.fidelityScore > mBox.fidelityScore, `tent (${mTent.fidelityScore}) should beat box (${mBox.fidelityScore})`);
  assert.ok(mBox.fidelityScore > mComb.fidelityScore, `box (${mBox.fidelityScore}) should beat comb8 (${mComb.fidelityScore})`);
  assert.ok(mTent.fidelityScore > 75 && mSharp.fidelityScore < 20);
});

test('ghosting-metric: extractStripProfiles, estimateHorizontalShift, and GHOSTING_SCENARIOS sanity', () => {
  const W = 128, H = 4;
  const rgba = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      if (x === 40) { rgba[o] = 255; rgba[o + 1] = 255; rgba[o + 2] = 255; rgba[o + 3] = 255; }
      else if (x === 80) { rgba[o] = 255; rgba[o + 1] = 0; rgba[o + 2] = 0; rgba[o + 3] = 255; }
      else { rgba[o] = 10; rgba[o + 1] = 10; rgba[o + 2] = 10; rgba[o + 3] = 255; }
    }
  }
  const { lum, white } = extractStripProfiles(rgba, W, H);
  assert.ok(white[40] > 0.99, 'white mirror line registers at 1.0 in white channel');
  assert.equal(white[80], 0, 'pure red ribbon registers 0.0 in white channel');
  assert.ok(lum[80] > 0.2, 'pure red ribbon registers in lum channel');

  const a = new Float32Array(200);
  const b = new Float32Array(200);
  for (let x = 0; x < 200; x++) {
    a[x] = Math.exp(-0.5 * ((x - 80) / 3) ** 2);
    b[x] = Math.exp(-0.5 * ((x - 94.5) / 3) ** 2);
  }
  const lag = estimateHorizontalShift(a, b, 40, 20);
  assert.ok(Math.abs(lag - 14.5) < 0.25, `expected shift ~14.5 px, got ${lag}`);

  assert.ok(GHOSTING_SCENARIOS.length >= 8);
  assert.ok(GHOSTING_SCENARIOS.some((s) => s.id === 'star432-voronoi'));
  assert.ok(GHOSTING_SCENARIOS.some((s) => s.id === 'star532-pebbles'));
  assert.ok(GHOSTING_SCENARIOS.some((s) => s.id === 'star732-voronoi'));
});
