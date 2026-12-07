import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AUDIT_THRESHOLDS,
  ALL_AUDIT_CHARTS,
  getAuditOrbifolds,
  computePercentile,
  classifyPpt,
  evaluateViewportJacobianGrid,
  analyzeGradientStripes,
  computeEmpiricalSharpness,
  detectMotionBlurAndGhosts,
  computeBrushNormalization,
  measureBrushStrokeRatio,
  summarizeTelemetryEpisodes,
} from '../tools/perceptual-audit.mjs';

function makeRgba(w, h, fn) {
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = fn(x, y);
      const i = (y * w + x) * 4;
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = 255;
    }
  }
  return out;
}

test('getAuditOrbifolds covers FAMOUS + CHIPS and all 12 active chart names', () => {
  const orbs = getAuditOrbifolds();
  assert.ok(orbs.length >= 128, `expected >= 128 unique orbifolds, got ${orbs.length}`);
  const chartSet = new Set();
  for (const o of orbs) {
    assert.ok(o.charts.length > 0);
    for (const c of o.charts) chartSet.add(c);
  }
  for (const ch of ALL_AUDIT_CHARTS) {
    assert.ok(chartSet.has(ch), `missing chart ${ch} in orbifold expansion`);
  }
});

test('computePercentile and classifyPpt honor Gate 1 thresholds', () => {
  assert.equal(computePercentile([1, 2, 3, 4, 5], 0.5), 3);
  assert.equal(computePercentile([10, 20, 30, 40], 0.95) > 37, true);
  assert.equal(classifyPpt(1.2), 'sharp');
  assert.equal(classifyPpt(AUDIT_THRESHOLDS.SHARP_MAX), 'sharp');
  assert.equal(classifyPpt(1.7), 'soft');
  assert.equal(classifyPpt(AUDIT_THRESHOLDS.SOFT_MAX), 'soft');
  assert.equal(classifyPpt(2.1), 'blurry');
});

test('evaluateViewportJacobianGrid computes 9x9 grid and captures UHP top stretch vs center', () => {
  const uhpOf = evaluateViewportJacobianGrid(
    { ascii: 'of', chart: 'uhp' },
    { name: 'desktop', W: 1280, H: 800, dpr: 2, isPhone: false, zoom: 1 },
  );
  assert.equal(uhpOf.samplesCount > 30, true);
  assert.ok(uhpOf.worstPpt >= uhpOf.centerPpt, `expected UHP worstPpt (${uhpOf.worstPpt}) >= centerPpt (${uhpOf.centerPpt})`);
  assert.ok(uhpOf.worstPpt > 1.45, `expected UHP of worstPpt (${uhpOf.worstPpt}) to flag soft/blurry`);

  const klein222i = evaluateViewportJacobianGrid(
    { ascii: '222i', chart: 'klein' },
    { name: 'desktop', W: 1280, H: 800, dpr: 2, isPhone: false, zoom: 1 },
  );
  assert.ok(klein222i.samplesCount > 30);
  assert.ok(klein222i.centerPpt > 1.45 && klein222i.maxPpt >= klein222i.worstPpt);

  const peirce532 = evaluateViewportJacobianGrid(
    { ascii: '*532', chart: 'peirce' },
    { name: 'desktop', W: 1280, H: 800, dpr: 2, isPhone: false, zoom: 1 },
  );
  assert.equal(peirce532.samplesCount, 81);
  assert.ok(peirce532.worstPpt > peirce532.centerPpt);

  const ringFrieze = evaluateViewportJacobianGrid(
    { ascii: '22i', chart: 'ring' },
    { name: 'desktop', W: 1280, H: 800, dpr: 2, isPhone: false, zoom: 1 },
  );
  assert.ok(ringFrieze.samplesCount > 0);

  const logpolarRos = evaluateViewportJacobianGrid(
    { ascii: '3.', chart: 'logpolar' },
    { name: 'desktop', W: 1280, H: 800, dpr: 2, isPhone: false, zoom: 1 },
  );
  assert.ok(logpolarRos.samplesCount > 0);
});

test('analyzeGradientStripes distinguishes isotropic cells from diagonal-stripe collapse', () => {
  const W = 64, H = 64;
  // Isotropic grid / cell pattern
  const iso = makeRgba(W, H, (x, y) => {
    const v = ((Math.floor(x / 8) + Math.floor(y / 8)) % 2 === 0) ? 220 : 30;
    return [v, v, v];
  });
  const resIso = analyzeGradientStripes(iso, W, H);
  assert.equal(resIso.collapsed, false);
  assert.ok(resIso.diagDominance < 1.5);

  // Collapsed diagonal stripes along x - y = const (g135 >> g45, diag >> axis)
  const stripes = makeRgba(W, H, (x, y) => {
    const v = Math.round(128 + 110 * Math.sin((x - y) * 0.9));
    return [v, v, v];
  });
  const resStripe = analyzeGradientStripes(stripes, W, H);
  assert.equal(resStripe.collapsed, true);
  assert.ok(resStripe.diagDominance > 2.2);
});

test('detectMotionBlurAndGhosts flags unblurred moving frames and computes empirical sharpness', () => {
  const W = 64, H = 64;
  const sharpAt = (shift) => makeRgba(W, H, (x, y) => {
    const v = ((x + shift) % 8 < 4) !== (y % 8 < 4) ? 230 : 25;
    return [v, v, v];
  });
  const blurredAt = (shift) => makeRgba(W, H, (x, y) => {
    const v = Math.round(128 + 70 * Math.sin((x + shift) * 0.4) * Math.cos(y * 0.4));
    return [v, v, v];
  });

  const rest = sharpAt(0);
  const restStats = computeEmpiricalSharpness(rest, W, H);
  assert.ok(restStats.hfRatio > 0.5);

  // Properly blurred sequence: should have 0 unblurred moving frames
  const blurredSeq = detectMotionBlurAndGhosts([blurredAt(0), blurredAt(4), blurredAt(8)], W, H, rest);
  assert.equal(blurredSeq.unblurredCount, 0);

  // Unblurred fast-shifted sequence: retains 100% HF energy while moving -> flagged
  const unblurredSeq = detectMotionBlurAndGhosts([sharpAt(0), sharpAt(3), sharpAt(6)], W, H, rest);
  assert.ok(unblurredSeq.unblurredCount >= 1);
});

test('computeBrushNormalization and measureBrushStrokeRatio validate 1x vs 4x brush math', () => {
  const norm = computeBrushNormalization({ sig: '3333', chart: 'disc', W: 1280, H: 800, zoomLow: 1, zoomHigh: 4 });
  assert.equal(norm.consistentScreenWidth, true);
  assert.ok(Math.abs(norm.radiusRatio - 4) < 0.5);

  const W = 40, H = 40;
  const base = makeRgba(W, H, () => [20, 25, 30]);
  const s1 = makeRgba(W, H, (x, y) => (Math.abs(y - 20) <= 2 && x >= 10 && x <= 30 ? [200, 220, 230] : [20, 25, 30]));
  const s4 = makeRgba(W, H, (x, y) => (Math.abs(y - 20) <= 2 && x >= 10 && x <= 30 ? [110, 120, 125] : [20, 25, 30]));
  const ratio = measureBrushStrokeRatio(base, s1, s4, W, H);
  assert.ok(ratio.peakRatio4xTo1x > 0.4 && ratio.peakRatio4xTo1x < 0.6);
  assert.equal(ratio.areaRatio4xTo1x, 1);
});

test('summarizeTelemetryEpisodes aggregates skips by device, action, cause, and view', () => {
  const sum = summarizeTelemetryEpisodes([
    { deviceLabel: 'iPad', primaryAction: 'drag', skips: 10, frames: 100, sig: '*532', chart: 'globe', print: 'jets', causes: { clock: 10 } },
    { deviceLabel: 'iPad', primaryAction: 'play', skips: 2, frames: 200, sig: '*532', chart: 'globe', print: 'jets', causes: { clock: 2 } },
    { deviceLabel: 'Intel UHD', primaryAction: 'drag', skips: 8, frames: 80, sig: '3333', chart: 'disc', print: 'jets', causes: { handover: 8 } },
  ]);
  assert.equal(sum.episodeCount, 3);
  assert.equal(sum.totalSkips, 20);
  assert.equal(sum.totalFrames, 380);
  assert.equal(sum.devices[0].device, 'iPad');
  assert.equal(sum.devices[0].skips, 12);
  assert.equal(sum.actions[0].action, 'drag');
  assert.equal(sum.actions[0].skips, 18);
  assert.equal(sum.causes[0].cause, 'clock');
  assert.equal(sum.views[0].view, '*532|globe|jets');
});
